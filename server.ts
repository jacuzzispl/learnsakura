import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  entitlements,
  kanji,
  kanjiWords,
  reviewLogs,
  sentences,
  userSettings,
  userSkills,
  users,
  words,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  computeStreakUpdate,
  createInitialSkill,
  scheduleSkillReview,
  type FsrsRating,
  type SkillFacet,
  type SkillRecord,
  type SkillStatus,
} from './src/lib/fsrsEngine.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { cleanReadingsArray } from './src/types/kanji.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const app = express();

// Simple in-memory sliding-window rate limiter for sensitive endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    bucket.count += 1;
    next();
  };
}

// Stripe webhook needs raw body for HMAC verification
app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const secret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    if (!secret) {
      return res.status(503).json({ error: 'Stripe webhook secret is not configured.' });
    }
    const sig = req.headers['stripe-signature'];
    if (typeof sig !== 'string') {
      return res.status(400).json({ error: 'Missing Stripe signature.' });
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body ?? '');
    const parts = Object.fromEntries(sig.split(',').map((p) => p.split('=')));
    const timestamp = parts.t;
    const v1 = parts.v1;
    if (!timestamp || !v1) {
      return res.status(400).json({ error: 'Malformed Stripe signature.' });
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');

    const sigBuf = Buffer.from(v1, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(400).json({ error: 'Invalid Stripe signature.' });
    }

    try {
      const event = JSON.parse(rawBody);
      if (event.type === 'checkout.session.completed') {
        const session = event.data?.object;
        const userId = Number(session?.metadata?.userId);
        const plan = session?.metadata?.plan;
        if (Number.isInteger(userId) && userId > 0) {
          const tier = plan === 'lifetime' ? 'lifetime' : 'active_monthly';
          await db
            .insert(entitlements)
            .values({
              userId,
              tier,
              stripeCustomerId: session.customer ?? null,
              stripeSubscriptionId: session.subscription ?? null,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: entitlements.userId,
              set: {
                tier,
                stripeCustomerId: session.customer ?? null,
                stripeSubscriptionId: session.subscription ?? null,
                updatedAt: new Date(),
              },
            });
        }
      } else if (event.type === 'customer.subscription.deleted') {
        const sub = event.data?.object;
        if (sub?.id) {
          await db
            .update(entitlements)
            .set({ tier: 'cancelled', updatedAt: new Date() })
            .where(eq(entitlements.stripeSubscriptionId, String(sub.id)));
        }
      }
      res.json({ received: true });
    } catch (error) {
      console.error('Stripe webhook handling failed:', error);
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  }
);

app.use(express.json({ limit: '1mb' }));

function isPaidTier(tier: string | null | undefined): boolean {
  return tier === 'active_monthly' || tier === 'lifetime';
}

async function resolveUserEntitlement(uid: string): Promise<{ userId: number; tier: string } | null> {
  const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (!userRows[0]) return null;
  const entRows = await db
    .select()
    .from(entitlements)
    .where(eq(entitlements.userId, userRows[0].id))
    .limit(1);
  return {
    userId: userRows[0].id,
    tier: entRows[0]?.tier ?? 'free',
  };
}

// Public / Optionally Authenticated Curriculum Endpoint (enforces N4-N1 content gating on server)
app.get('/api/curriculum', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();

    let paid = false;
    if (req.user?.uid) {
      const ent = await resolveUserEntitlement(req.user.uid);
      paid = isPaidTier(ent?.tier);
    }

    const allKanji = await db
      .select()
      .from(kanji)
      .orderBy(asc(kanji.curriculumOrder));
    const allWords = await db.select().from(words).orderBy(asc(words.id));
    const allLinks = await db.select().from(kanjiWords);
    const allSentences = await db.select().from(sentences).orderBy(asc(sentences.id));

    const wordIdsByKanji = new Map<number, number[]>();
    const kanjiIdsByWord = new Map<number, number[]>();
    for (const link of allLinks) {
      if (!wordIdsByKanji.has(link.kanjiId)) wordIdsByKanji.set(link.kanjiId, []);
      wordIdsByKanji.get(link.kanjiId)!.push(link.wordId);
      if (!kanjiIdsByWord.has(link.wordId)) kanjiIdsByWord.set(link.wordId, []);
      kanjiIdsByWord.get(link.wordId)!.push(link.kanjiId);
    }

    const safeKanji = allKanji.map((k) => {
      const locked = !paid && k.jlptLevel !== 'N5';
      return {
        ...k,
        onyomi: locked ? [] : cleanReadingsArray(k.onyomi),
        kunyomi: locked ? [] : cleanReadingsArray(k.kunyomi),
        strokesSvg: locked ? [] : k.strokesSvg,
        wordIds: locked ? [] : (wordIdsByKanji.get(k.id) ?? []),
        locked,
      };
    });

    const safeWords = allWords
      .filter((w) => paid || w.jlptLevel === 'N5')
      .map((w) => ({
        ...w,
        constituentKanjiIds: kanjiIdsByWord.get(w.id) ?? [],
      }));

    const safeSentences = allSentences.filter(
      (s) => paid || s.jlptLevel === 'N5'
    );

    res.json({
      kanji: safeKanji,
      words: safeWords,
      sentences: safeSentences,
      entitlement: paid ? 'paid' : 'free',
    });
  } catch (error) {
    console.error('Failed to load curriculum:', error);
    res.status(500).json({ error: 'Failed to load curriculum.' });
  }
});

// Authenticated User Bootstrap
app.get('/api/me', requireAuth, rateLimit(60, 60_000), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const uid = req.user!.uid;
    const email = req.user!.email ?? `${uid}@user.local`;
    const user = await getOrCreateUser(uid, email, req.user!.name ?? null);

    const [settingsRows, entRows, skillsRows, logsRows] = await Promise.all([
      db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1),
      db.select().from(entitlements).where(eq(entitlements.userId, user.id)).limit(1),
      db.select().from(userSkills).where(eq(userSkills.userId, user.id)),
      db
        .select()
        .from(reviewLogs)
        .where(eq(reviewLogs.userId, user.id))
        .orderBy(desc(reviewLogs.reviewedAt))
        .limit(1000),
    ]);

    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      },
      settings: settingsRows[0],
      entitlement: entRows[0],
      skills: skillsRows.map((s) => ({
        ...s,
        due: s.due.toISOString(),
        lastReview: s.lastReview ? s.lastReview.toISOString() : null,
      })),
      reviewLogs: logsRows.map((l) => ({
        ...l,
        reviewedAt: l.reviewedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Failed to load user profile:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

const skillFacetSchema = z.enum(['meaning', 'reading', 'recognition', 'writing']);
const itemTypeSchema = z.enum(['kanji', 'word']);

const reviewPayloadSchema = z.object({
  itemType: itemTypeSchema,
  itemId: z.number().int().positive(),
  skillFacet: skillFacetSchema,
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  wasCorrect: z.boolean(),
});

// Submit an SRS or Custom Review and persist FSRS state + streak + log
app.post('/api/review', requireAuth, rateLimit(180, 60_000), async (req: AuthRequest, res) => {
  const parsed = reviewPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid review payload.' });
  }

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);

    const ent = await resolveUserEntitlement(uid);
    const paid = isPaidTier(ent?.tier);

    // Verify target exists and enforce N4-N1 entitlement gating
    if (parsed.data.itemType === 'kanji') {
      const kRows = await db
        .select({ jlptLevel: kanji.jlptLevel })
        .from(kanji)
        .where(eq(kanji.id, parsed.data.itemId))
        .limit(1);
      if (!kRows[0]) return res.status(404).json({ error: 'Kanji not found.' });
      if (!paid && kRows[0].jlptLevel !== 'N5') {
        return res.status(403).json({ error: 'Upgrade to Studio Pass to unlock N4–N1.' });
      }
    } else {
      const wRows = await db
        .select({ jlptLevel: words.jlptLevel })
        .from(words)
        .where(eq(words.id, parsed.data.itemId))
        .limit(1);
      if (!wRows[0]) return res.status(404).json({ error: 'Word not found.' });
      if (!paid && wRows[0].jlptLevel !== 'N5') {
        return res.status(403).json({ error: 'Upgrade to Studio Pass to unlock N4–N1.' });
      }
    }

    const existingRows = await db
      .select()
      .from(userSkills)
      .where(
        and(
          eq(userSkills.userId, user.id),
          eq(userSkills.itemType, parsed.data.itemType),
          eq(userSkills.itemId, parsed.data.itemId),
          eq(userSkills.skillFacet, parsed.data.skillFacet)
        )
      )
      .limit(1);

    const now = new Date();
    const baseSkill: SkillRecord = existingRows[0]
      ? {
          itemType: existingRows[0].itemType as 'kanji' | 'word',
          itemId: existingRows[0].itemId,
          skillFacet: existingRows[0].skillFacet as SkillFacet,
          stability: existingRows[0].stability,
          difficulty: existingRows[0].difficulty,
          elapsedDays: existingRows[0].elapsedDays,
          scheduledDays: existingRows[0].scheduledDays,
          reps: existingRows[0].reps,
          lapses: existingRows[0].lapses,
          state: existingRows[0].state,
          due: existingRows[0].due.toISOString(),
          lastReview: existingRows[0].lastReview
            ? existingRows[0].lastReview.toISOString()
            : null,
          status: existingRows[0].status as SkillStatus,
          leechCount: existingRows[0].leechCount,
          mnemonicNote: existingRows[0].mnemonicNote,
        }
      : createInitialSkill(
          parsed.data.itemType,
          parsed.data.itemId,
          parsed.data.skillFacet,
          now
        );

    const nextSkill = scheduleSkillReview(
      baseSkill,
      parsed.data.rating as FsrsRating,
      now
    );

    const [savedSkill] = await db
      .insert(userSkills)
      .values({
        userId: user.id,
        itemType: nextSkill.itemType,
        itemId: nextSkill.itemId,
        skillFacet: nextSkill.skillFacet,
        stability: nextSkill.stability,
        difficulty: nextSkill.difficulty,
        elapsedDays: nextSkill.elapsedDays,
        scheduledDays: nextSkill.scheduledDays,
        reps: nextSkill.reps,
        lapses: nextSkill.lapses,
        state: nextSkill.state,
        due: new Date(nextSkill.due),
        lastReview: nextSkill.lastReview ? new Date(nextSkill.lastReview) : now,
        status: nextSkill.status,
        leechCount: nextSkill.leechCount,
        mnemonicNote: nextSkill.mnemonicNote,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          userSkills.userId,
          userSkills.itemType,
          userSkills.itemId,
          userSkills.skillFacet,
        ],
        set: {
          stability: nextSkill.stability,
          difficulty: nextSkill.difficulty,
          elapsedDays: nextSkill.elapsedDays,
          scheduledDays: nextSkill.scheduledDays,
          reps: nextSkill.reps,
          lapses: nextSkill.lapses,
          state: nextSkill.state,
          due: new Date(nextSkill.due),
          lastReview: nextSkill.lastReview ? new Date(nextSkill.lastReview) : now,
          status: nextSkill.status,
          leechCount: nextSkill.leechCount,
          updatedAt: now,
        },
      })
      .returning();

    const [logRow] = await db
      .insert(reviewLogs)
      .values({
        userId: user.id,
        itemType: parsed.data.itemType,
        itemId: parsed.data.itemId,
        skillFacet: parsed.data.skillFacet,
        rating: parsed.data.rating,
        wasCorrect: parsed.data.wasCorrect,
        reviewedAt: now,
      })
      .returning();

    // Update timezone-aware streak
    const [settings] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    let updatedSettings = settings;
    if (settings) {
      const nextStreak = computeStreakUpdate(
        {
          streakCount: settings.streakCount,
          longestStreak: settings.longestStreak,
          lastStudyDate: settings.lastStudyDate,
          streakFreezeWeek: settings.streakFreezeWeek,
          streakFreezesUsed: settings.streakFreezesUsed,
        },
        settings.timezone,
        now
      );

      const [savedSettings] = await db
        .update(userSettings)
        .set(nextStreak)
        .where(eq(userSettings.userId, user.id))
        .returning();
      updatedSettings = savedSettings;
    }

    res.json({
      skill: {
        ...savedSkill,
        due: savedSkill.due.toISOString(),
        lastReview: savedSkill.lastReview ? savedSkill.lastReview.toISOString() : null,
      },
      reviewLog: {
        ...logRow,
        reviewedAt: logRow.reviewedAt.toISOString(),
      },
      settings: updatedSettings,
    });
  } catch (error) {
    console.error('Review submission failed:', error);
    res.status(500).json({ error: 'Failed to save review.' });
  }
});

const learnSchema = z.union([
  z.object({ kanjiId: z.number().int().positive() }),
  z.object({ character: z.string().min(1).max(4) }),
]);

interface CompiledJoyoEntry {
  character: string;
  meanings: string[];
  onyomi: string[];
  kunyomi: string[];
  jlpt: string | null;
  strokes: number;
  theme: string;
  confounders: string[];
}

// Mark a kanji as learned (initializes meaning, reading, recognition, writing to 'learning')
app.post('/api/lesson/learn', requireAuth, rateLimit(120, 60_000), async (req: AuthRequest, res) => {
  const parsed = learnSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid kanji identifier.' });

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);

    let targetKanji;
    if ('kanjiId' in parsed.data) {
      const kRows = await db
        .select()
        .from(kanji)
        .where(eq(kanji.id, parsed.data.kanjiId))
        .limit(1);
      targetKanji = kRows[0];
    } else {
      const char = parsed.data.character;
      const existing = await db
        .select()
        .from(kanji)
        .where(eq(kanji.character, char))
        .limit(1);
      if (existing[0]) {
        targetKanji = existing[0];
      } else {
        // Resolve from compiled 2,136 Joyo dataset and upsert on demand
        const joyoPath = path.resolve(__dirname, 'data/joyo-kanji.json');
        const strokesPath = path.resolve(__dirname, 'data/joyo-strokes.json');
        if (fs.existsSync(joyoPath) && fs.existsSync(strokesPath)) {
          const list: CompiledJoyoEntry[] = JSON.parse(fs.readFileSync(joyoPath, 'utf8'));
          const idx = list.findIndex((item) => item.character === char);
          if (idx >= 0) {
            const entry = list[idx];
            const strokesMap: Record<string, string[]> = JSON.parse(
              fs.readFileSync(strokesPath, 'utf8')
            );
            const resolvedLevel = entry.jlpt ?? 'N1';
            const [inserted] = await db
              .insert(kanji)
              .values({
                character: entry.character,
                meanings: entry.meanings,
                onyomi: cleanReadingsArray(entry.onyomi),
                kunyomi: cleanReadingsArray(entry.kunyomi),
                strokeCount: entry.strokes,
                jlptLevel: resolvedLevel,
                theme: entry.theme,
                curriculumOrder: 1000 + idx,
                strokesSvg: strokesMap[char] ?? [],
                confounders: entry.confounders,
              })
              .onConflictDoUpdate({
                target: kanji.character,
                set: {
                  meanings: entry.meanings,
                  onyomi: cleanReadingsArray(entry.onyomi),
                  kunyomi: cleanReadingsArray(entry.kunyomi),
                },
              })
              .returning();
            targetKanji = inserted;
          }
        }
      }
    }

    if (!targetKanji) return res.status(404).json({ error: 'Kanji not found.' });

    const ent = await resolveUserEntitlement(uid);
    const paid = isPaidTier(ent?.tier);
    if (!paid && targetKanji.jlptLevel !== 'N5') {
      return res.status(403).json({ error: 'Upgrade to Studio Pass to unlock N4–N1.' });
    }

    const facets: SkillFacet[] = ['meaning', 'reading', 'recognition', 'writing'];
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const minGraduateMs = now.getTime() + 12 * 60 * 60 * 1000;
    const graduateAfterBatch = Boolean((req.body as { graduate?: boolean })?.graduate);
    const updatedSkills = [];

    for (const facet of facets) {
      const existing = await db
        .select()
        .from(userSkills)
        .where(
          and(
            eq(userSkills.userId, user.id),
            eq(userSkills.itemType, 'kanji'),
            eq(userSkills.itemId, targetKanji.id),
            eq(userSkills.skillFacet, facet)
          )
        )
        .limit(1);

      if (!existing[0]) {
        const init = scheduleSkillReview(
          createInitialSkill('kanji', targetKanji.id, facet, now),
          3,
          now
        );
        const [inserted] = await db
          .insert(userSkills)
          .values({
            userId: user.id,
            itemType: 'kanji',
            itemId: targetKanji.id,
            skillFacet: facet,
            stability: init.stability,
            difficulty: init.difficulty,
            elapsedDays: init.elapsedDays,
            scheduledDays: Math.max(1, init.scheduledDays),
            reps: init.reps,
            lapses: init.lapses,
            state: init.state,
            due: tomorrow,
            lastReview: now,
            status: 'learning',
            leechCount: 0,
            mnemonicNote: '',
            updatedAt: now,
          })
          .returning();
        updatedSkills.push(inserted);
      } else if (
        graduateAfterBatch &&
        existing[0].reps <= 1 &&
        existing[0].due.getTime() < minGraduateMs
      ) {
        // After finishing a guided Learn session, schedule first SRS review for tomorrow
        const [graduated] = await db
          .update(userSkills)
          .set({
            due: tomorrow,
            scheduledDays: Math.max(1, existing[0].scheduledDays),
            updatedAt: now,
          })
          .where(eq(userSkills.id, existing[0].id))
          .returning();
        updatedSkills.push(graduated);
      } else {
        updatedSkills.push(existing[0]);
      }
    }

    res.json({
      skills: updatedSkills.map((s) => ({
        ...s,
        due: s.due.toISOString(),
        lastReview: s.lastReview ? s.lastReview.toISOString() : null,
      })),
    });
  } catch (error) {
    console.error('Learn kanji failed:', error);
    res.status(500).json({ error: 'Failed to mark kanji as learned.' });
  }
});

const noteSchema = z.object({
  kanjiId: z.number().int().positive(),
  mnemonicNote: z.string().max(1000),
});

app.put('/api/notes', requireAuth, async (req: AuthRequest, res) => {
  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid mnemonic note.' });

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);
    const now = new Date();
    const base = createInitialSkill('kanji', parsed.data.kanjiId, 'meaning', now);

    const [saved] = await db
      .insert(userSkills)
      .values({
        userId: user.id,
        itemType: 'kanji',
        itemId: parsed.data.kanjiId,
        skillFacet: 'meaning',
        stability: base.stability,
        difficulty: base.difficulty,
        elapsedDays: base.elapsedDays,
        scheduledDays: base.scheduledDays,
        reps: base.reps,
        lapses: base.lapses,
        state: base.state,
        due: now,
        status: 'new',
        leechCount: 0,
        mnemonicNote: parsed.data.mnemonicNote,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          userSkills.userId,
          userSkills.itemType,
          userSkills.itemId,
          userSkills.skillFacet,
        ],
        set: {
          mnemonicNote: parsed.data.mnemonicNote,
          updatedAt: now,
        },
      })
      .returning();

    res.json({
      skill: {
        ...saved,
        due: saved.due.toISOString(),
        lastReview: saved.lastReview ? saved.lastReview.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('Save mnemonic failed:', error);
    res.status(500).json({ error: 'Failed to save mnemonic note.' });
  }
});

const settingsSchema = z.object({
  dailyNewLimit: z.number().int().min(1).max(50).optional(),
  maxDailyReviews: z.number().int().min(10).max(500).optional(),
  timezone: z.string().min(1).max(64).optional(),
  skipDrawing: z.boolean().optional(),
  showFurigana: z.boolean().optional(),
  guideOpacity: z.number().min(0).max(0.8).optional(),
  audioEnabled: z.boolean().optional(),
  drawHoldKey: z
    .string()
    .trim()
    .min(1)
    .max(1)
    .regex(/^[a-zA-Z]$/)
    .transform((v) => v.toLowerCase())
    .optional(),
});

app.patch('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid settings.' });

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);
    const [updated] = await db
      .update(userSettings)
      .set(parsed.data)
      .where(eq(userSettings.userId, user.id))
      .returning();
    res.json({ settings: updated });
  } catch (error) {
    console.error('Update settings failed:', error);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

const guestSyncSchema = z.object({
  skills: z.array(
    z.object({
      itemType: itemTypeSchema,
      itemId: z.number().int().positive(),
      skillFacet: skillFacetSchema,
      stability: z.number(),
      difficulty: z.number(),
      elapsedDays: z.number().int(),
      scheduledDays: z.number().int(),
      reps: z.number().int(),
      lapses: z.number().int(),
      state: z.number().int(),
      due: z.string(),
      lastReview: z.string().nullable(),
      status: z.enum(['new', 'learning', 'review', 'mastered']),
      leechCount: z.number().int(),
      mnemonicNote: z.string().max(1000).default(''),
    })
  ),
  reviewLogs: z
    .array(
      z.object({
        itemType: itemTypeSchema,
        itemId: z.number().int().positive(),
        skillFacet: skillFacetSchema,
        rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        wasCorrect: z.boolean(),
        reviewedAt: z.string(),
      })
    )
    .max(500),
  settings: z
    .object({
      skipDrawing: z.boolean().optional(),
      showFurigana: z.boolean().optional(),
      guideOpacity: z.number().optional(),
      audioEnabled: z.boolean().optional(),
      drawHoldKey: z
        .string()
        .trim()
        .min(1)
        .max(1)
        .regex(/^[a-zA-Z]$/)
        .transform((v) => v.toLowerCase())
        .optional(),
      timezone: z.string().optional(),
      streakCount: z.number().int().optional(),
      longestStreak: z.number().int().optional(),
      lastStudyDate: z.string().nullable().optional(),
    })
    .optional(),
});

// Atomic Guest LocalStorage -> Cloud SQL merge on Sign-In
app.post('/api/sync/guest', requireAuth, rateLimit(20, 60_000), async (req: AuthRequest, res) => {
  const parsed = guestSyncSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid guest sync payload.' });

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);

    await db.transaction(async (tx) => {
      const existingSkills = await tx
        .select()
        .from(userSkills)
        .where(eq(userSkills.userId, user.id));

      const existingMap = new Map(
        existingSkills.map((s) => [`${s.itemType}:${s.itemId}:${s.skillFacet}`, s])
      );

      for (const gs of parsed.data.skills) {
        const key = `${gs.itemType}:${gs.itemId}:${gs.skillFacet}`;
        const cloud = existingMap.get(key);
        // Merge rule: keep whichever has higher reps or non-empty mnemonic
        const shouldUseGuest =
          !cloud || gs.reps > cloud.reps || (gs.mnemonicNote && !cloud.mnemonicNote);

        if (shouldUseGuest) {
          await tx
            .insert(userSkills)
            .values({
              userId: user.id,
              itemType: gs.itemType,
              itemId: gs.itemId,
              skillFacet: gs.skillFacet,
              stability: gs.stability,
              difficulty: gs.difficulty,
              elapsedDays: gs.elapsedDays,
              scheduledDays: gs.scheduledDays,
              reps: gs.reps,
              lapses: gs.lapses,
              state: gs.state,
              due: new Date(gs.due),
              lastReview: gs.lastReview ? new Date(gs.lastReview) : null,
              status: gs.status,
              leechCount: gs.leechCount,
              mnemonicNote: gs.mnemonicNote || cloud?.mnemonicNote || '',
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                userSkills.userId,
                userSkills.itemType,
                userSkills.itemId,
                userSkills.skillFacet,
              ],
              set: {
                stability: gs.stability,
                difficulty: gs.difficulty,
                elapsedDays: gs.elapsedDays,
                scheduledDays: gs.scheduledDays,
                reps: gs.reps,
                lapses: gs.lapses,
                state: gs.state,
                due: new Date(gs.due),
                lastReview: gs.lastReview ? new Date(gs.lastReview) : null,
                status: gs.status,
                leechCount: gs.leechCount,
                mnemonicNote: gs.mnemonicNote || cloud?.mnemonicNote || '',
                updatedAt: new Date(),
              },
            });
        }
      }

      if (parsed.data.reviewLogs.length > 0) {
        await tx.insert(reviewLogs).values(
          parsed.data.reviewLogs.map((l) => ({
            userId: user.id,
            itemType: l.itemType,
            itemId: l.itemId,
            skillFacet: l.skillFacet,
            rating: l.rating,
            wasCorrect: l.wasCorrect,
            reviewedAt: new Date(l.reviewedAt),
          }))
        );
      }

      if (parsed.data.settings) {
        const currentSettings = await tx
          .select()
          .from(userSettings)
          .where(eq(userSettings.userId, user.id))
          .limit(1);
        const cur = currentSettings[0];
        if (cur) {
          await tx
            .update(userSettings)
            .set({
              skipDrawing: parsed.data.settings.skipDrawing ?? cur.skipDrawing,
              showFurigana: parsed.data.settings.showFurigana ?? cur.showFurigana,
              guideOpacity: parsed.data.settings.guideOpacity ?? cur.guideOpacity,
              audioEnabled: parsed.data.settings.audioEnabled ?? cur.audioEnabled,
              drawHoldKey: parsed.data.settings.drawHoldKey ?? cur.drawHoldKey,
              timezone: parsed.data.settings.timezone ?? cur.timezone,
              streakCount: Math.max(
                cur.streakCount,
                parsed.data.settings.streakCount ?? 0
              ),
              longestStreak: Math.max(
                cur.longestStreak,
                parsed.data.settings.longestStreak ?? 0
              ),
              lastStudyDate:
                cur.lastStudyDate ?? parsed.data.settings.lastStudyDate ?? null,
            })
            .where(eq(userSettings.userId, user.id));
        }
      }
    });

    res.json({ merged: true });
  } catch (error) {
    console.error('Guest sync failed:', error);
    res.status(500).json({ error: 'Failed to sync guest progress.' });
  }
});

// GDPR Export (JSON / CSV)
app.get('/api/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);
    const [settingsRows, skillsRows, logsRows] = await Promise.all([
      db.select().from(userSettings).where(eq(userSettings.userId, user.id)),
      db.select().from(userSkills).where(eq(userSkills.userId, user.id)),
      db.select().from(reviewLogs).where(eq(reviewLogs.userId, user.id)),
    ]);

    if (req.query.format === 'csv') {
      const header = 'itemType,itemId,skillFacet,status,reps,lapses,stability,difficulty,due';
      const rows = skillsRows.map((s) =>
        [
          s.itemType,
          s.itemId,
          s.skillFacet,
          s.status,
          s.reps,
          s.lapses,
          s.stability.toFixed(2),
          s.difficulty.toFixed(2),
          s.due.toISOString(),
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="sakura-progress.csv"');
      return res.send([header, ...rows].join('\n'));
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="sakura-progress.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      user: { email: user.email, displayName: user.displayName },
      settings: settingsRows[0],
      skills: skillsRows,
      reviewLogs: logsRows,
    });
  } catch (error) {
    console.error('Export failed:', error);
    res.status(500).json({ error: 'Failed to export user data.' });
  }
});

// GDPR Account Deletion
app.delete('/api/account', requireAuth, rateLimit(5, 60_000), async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await db.delete(users).where(eq(users.uid, uid));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Account deletion failed:', error);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

// Stripe Checkout Session (£4/month or £25 lifetime)
const checkoutSchema = z.object({
  plan: z.enum(['monthly', 'lifetime']),
});

function resolveSafeAppUrl(port: number): string {
  const candidate = (process.env.APP_URL || `http://localhost:${port}`).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // Fall back to localhost when APP_URL is malformed
  }
  return `http://localhost:${port}`;
}

function safeParseJson(rawText: string): any {
  if (!rawText) return {};
  try {
    return JSON.parse(rawText);
  } catch {
    return {};
  }
}

app.post('/api/billing/checkout', requireAuth, rateLimit(10, 60_000), async (req: AuthRequest, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid plan.' });

  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const rawPriceId =
    parsed.data.plan === 'lifetime'
      ? process.env.STRIPE_PRICE_LIFETIME
      : process.env.STRIPE_PRICE_MONTHLY;
  const priceId = (rawPriceId || '').trim();

  if (!stripeKey) {
    return res.status(503).json({
      error:
        'Stripe checkout is not configured yet. Add STRIPE_SECRET_KEY in Settings → Secrets.',
    });
  }

  if (!stripeKey.startsWith('sk_') && !stripeKey.startsWith('rk_')) {
    return res.status(400).json({
      error: 'Invalid STRIPE_SECRET_KEY format (expected a key starting with sk_test_ or sk_live_).',
    });
  }

  const isPriceObjectId = priceId.startsWith('price_');
  const isNumericPriceLiteral = /^£?\d+(\.\d{1,2})?$/.test(priceId);
  if (priceId && !isPriceObjectId && !isNumericPriceLiteral) {
    return res.status(400).json({
      error: 'Invalid Stripe Price ID format (expected price_..., not prod_... or a URL).',
    });
  }

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);
    const appUrl = resolveSafeAppUrl(PORT);

    const isLifetime = parsed.data.plan === 'lifetime';
    const params: Record<string, string> = {
      mode: isLifetime ? 'payment' : 'subscription',
      'line_items[0][quantity]': '1',
      success_url: `${appUrl}/?checkout=success`,
      cancel_url: `${appUrl}/?checkout=cancelled`,
      'metadata[userId]': String(user.id),
      'metadata[plan]': parsed.data.plan,
    };

    if (isPriceObjectId) {
      params['line_items[0][price]'] = priceId;
    } else {
      // Use inline Stripe price_data when no price_... object ID is supplied
      params['line_items[0][price_data][currency]'] = 'gbp';
      params['line_items[0][price_data][unit_amount]'] = isLifetime ? '2500' : '400';
      params['line_items[0][price_data][tax_behavior]'] = 'inclusive';
      params['line_items[0][price_data][product_data][name]'] = isLifetime
        ? 'Sakura Studio Pass (Lifetime)'
        : 'Sakura Studio Pass (Monthly)';
      params['line_items[0][price_data][product_data][tax_code]'] = 'txcd_10103100';
      if (!isLifetime) {
        params['line_items[0][price_data][recurring][interval]'] = 'month';
      }
    }

    if (
      user.email &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) &&
      !user.email.endsWith('@user.local')
    ) {
      params.customer_email = user.email;
    }

    const createSession = async (sessionParams: Record<string, string>) => {
      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(sessionParams).toString(),
      });
      return {
        ok: stripeRes.ok,
        data: safeParseJson(await stripeRes.text()),
      };
    };

    let result = await createSession(params);
    const errMsg = String(result.data?.error?.message || '');
    if (!result.ok && errMsg.includes('managed_payments[enabled]=false')) {
      result = await createSession({
        ...params,
        'managed_payments[enabled]': 'false',
      });
    }

    if (!result.ok) {
      return res.status(502).json({ error: result.data?.error?.message || 'Stripe error.' });
    }
    if (typeof result.data?.url !== 'string' || !result.data.url.startsWith('https://')) {
      return res.status(502).json({ error: 'Stripe returned an invalid checkout URL.' });
    }
    res.json({ url: result.data.url });
  } catch (error) {
    console.error('Checkout creation failed:', error);
    res.status(500).json({ error: 'Failed to create checkout session.' });
  }
});

app.post('/api/billing/portal', requireAuth, async (req: AuthRequest, res) => {
  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!stripeKey) {
    return res.status(503).json({ error: 'Stripe is not configured yet.' });
  }

  try {
    const uid = req.user!.uid;
    const user = await getOrCreateUser(uid, req.user!.email ?? `${uid}@user.local`);
    const [ent] = await db
      .select()
      .from(entitlements)
      .where(eq(entitlements.userId, user.id))
      .limit(1);

    if (!ent?.stripeCustomerId) {
      return res.status(400).json({ error: 'No active Stripe customer record found.' });
    }

    const appUrl = resolveSafeAppUrl(PORT);
    const body = new URLSearchParams({
      customer: ent.stripeCustomerId,
      return_url: appUrl,
    });

    const stripeRes = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = safeParseJson(await stripeRes.text());
    if (!stripeRes.ok) {
      return res.status(502).json({ error: data?.error?.message || 'Stripe portal error.' });
    }
    res.json({ url: data.url });
  } catch (error) {
    console.error('Billing portal failed:', error);
    res.status(500).json({ error: 'Failed to open billing portal.' });
  }
});

async function startServer() {
  const ssgPath = path.resolve(__dirname, 'dist-ssg');

  // Generate SSG static pages in the background so port 3000 binds immediately
  const ssgDoneSentinel = path.join(ssgPath, 'robots.txt');
  let ssgPromise: Promise<void> | null = null;
  const ensureSsgReady = (): Promise<void> => {
    if (fs.existsSync(ssgDoneSentinel)) {
      return Promise.resolve();
    }
    if (!ssgPromise) {
      ssgPromise = import('./scripts/buildKanjiSsg.ts')
        .then(({ buildKanjiSsg }) => buildKanjiSsg())
        .catch((err) => {
          console.error('SSG auto-build warning:', err);
        });
    }
    return ssgPromise;
  };

  if (!fs.existsSync(ssgDoneSentinel)) {
    // Triggered after app.listen binds port 3000 below
  }

  // Ensure SSG assets are ready when static library/SEO paths are requested before background build finishes
  app.use(
    [
      '/kanji',
      '/credits',
      '/kanji-index.json',
      '/kanji-island.js',
      '/sitemap.xml',
      '/robots.txt',
    ],
    async (_req, _res, next) => {
      await ensureSsgReady();
      next();
    }
  );

  // Filtered or paginated /kanji URLs inject <meta name="robots" content="noindex,follow"> while keeping canonical=/kanji
  app.get(['/kanji', '/kanji/'], (req, res, next) => {
    const htmlPath = path.join(ssgPath, 'kanji', 'index.html');
    if (!fs.existsSync(htmlPath)) return next();

    const hasQuery = Object.keys(req.query).length > 0;
    if (!hasQuery) {
      return res.sendFile(htmlPath);
    }

    let html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('name="robots"')) {
      html = html.replace(
        '</head>',
        '  <meta name="robots" content="noindex,follow" />\n</head>'
      );
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  });

  app.get('/kanji/jlpt/:level', (req, res, next) => {
    const level = path.basename(req.params.level).toLowerCase();
    const htmlPath = path.join(ssgPath, 'kanji', 'jlpt', level, 'index.html');
    if (!fs.existsSync(htmlPath)) return next();
    res.sendFile(htmlPath);
  });

  app.get('/kanji/grade/:grade', (req, res, next) => {
    const grade = path.basename(req.params.grade);
    const htmlPath = path.join(ssgPath, 'kanji', 'grade', grade, 'index.html');
    if (!fs.existsSync(htmlPath)) return next();
    res.sendFile(htmlPath);
  });

  app.get('/kanji/:char', (req, res, next) => {
    const ch = path.basename(req.params.char);
    const htmlPath = path.join(ssgPath, 'kanji', ch, 'index.html');
    if (!fs.existsSync(htmlPath)) return next();
    res.sendFile(htmlPath);
  });

  app.get(['/credits', '/credits/'], (_req, res, next) => {
    const htmlPath = path.join(ssgPath, 'credits', 'index.html');
    if (!fs.existsSync(htmlPath)) return next();
    res.sendFile(htmlPath);
  });

  // Serve pre-generated SSG assets (/sitemap.xml, /robots.txt, /kanji-index.json, /kanji-island.js)
  app.use(express.static(ssgPath, { extensions: ['html'], redirect: false }));

  // Never fall through unmatched /api, /kanji, or /credits requests to the SPA Hero fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });
  app.use('/kanji', (_req, res) => {
    const fallback = path.join(ssgPath, 'kanji', 'index.html');
    if (fs.existsSync(fallback)) {
      return res.status(404).sendFile(fallback);
    }
    return res.status(404).send('Kanji page not found.');
  });
  app.use('/credits', (_req, res) => {
    const fallback = path.join(ssgPath, 'credits', 'index.html');
    if (fs.existsSync(fallback)) {
      return res.sendFile(fallback);
    }
    return res.status(404).send('Credits page not found.');
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sakura Kanji server listening on http://0.0.0.0:${PORT}`);
    if (!fs.existsSync(ssgDoneSentinel)) {
      setImmediate(() => {
        void ensureSsgReady();
      });
    }
  });
}

startServer();
