import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { count, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { kanji, kanjiWords, sentences, words } from './schema.ts';
import { cleanReadingsArray } from '../types/kanji.ts';
import {
  SEED_KANJI,
  SEED_SENTENCES,
  SEED_WORDS,
  type JlptLevel,
  type KanjiTheme,
  type SeedKanjiItem,
} from './seedData.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

interface JoyoJsonEntry {
  character: string;
  meanings: string[];
  onyomi: string[];
  kunyomi: string[];
  jlpt: JlptLevel | null;
  strokes: number;
  theme: KanjiTheme;
  confounders: string[];
}

const JLPT_SORT_ORDER: Record<JlptLevel, number> = {
  N5: 1,
  N4: 2,
  N3: 3,
  N2: 4,
  N1: 5,
};

function buildFullJlptSeedList(): SeedKanjiItem[] {
  const joyoPath = path.join(ROOT_DIR, 'data/joyo-kanji.json');
  const strokesPath = path.join(ROOT_DIR, 'data/joyo-strokes.json');

  const strokesMap: Record<string, string[]> = fs.existsSync(strokesPath)
    ? (JSON.parse(fs.readFileSync(strokesPath, 'utf8')) as Record<string, string[]>)
    : {};

  const fullList: SeedKanjiItem[] = SEED_KANJI.map((item) => {
    const authenticStrokes = strokesMap[item.character];
    const baseItem: SeedKanjiItem = {
      ...item,
      onyomi: cleanReadingsArray(item.onyomi),
      kunyomi: cleanReadingsArray(item.kunyomi),
    };
    if (authenticStrokes && authenticStrokes.length > 0) {
      return {
        ...baseItem,
        strokeCount: authenticStrokes.length,
        strokesSvg: authenticStrokes,
      };
    }
    return baseItem;
  });

  const byChar = new Map<string, SeedKanjiItem>();
  for (const item of fullList) {
    byChar.set(item.character, item);
  }

  if (!fs.existsSync(joyoPath)) {
    return fullList;
  }

  const joyoEntries = JSON.parse(
    fs.readFileSync(joyoPath, 'utf8')
  ) as JoyoJsonEntry[];

  const additionalEntries = joyoEntries
    .filter(
      (entry): entry is JoyoJsonEntry & { jlpt: JlptLevel } =>
        entry.jlpt !== null &&
        entry.jlpt in JLPT_SORT_ORDER &&
        !byChar.has(entry.character)
    )
    .sort((a, b) => JLPT_SORT_ORDER[a.jlpt] - JLPT_SORT_ORDER[b.jlpt]);

  let nextOrder = SEED_KANJI.length + 1;

  for (const entry of additionalEntries) {
    // Fold single-item N5 Culture & Media ('語') into Society & Work so every N5 tree node has a full study set
    const normalizedTheme: KanjiTheme =
      entry.jlpt === 'N5' && entry.theme === 'Culture & Media'
        ? 'Society & Work'
        : entry.theme;

    const svgPaths = strokesMap[entry.character] ?? [];
    fullList.push({
      character: entry.character,
      meanings: entry.meanings.length > 0 ? entry.meanings : [entry.character],
      onyomi: cleanReadingsArray(entry.onyomi),
      kunyomi: cleanReadingsArray(entry.kunyomi),
      strokeCount: entry.strokes || svgPaths.length || 1,
      jlptLevel: entry.jlpt,
      theme: normalizedTheme,
      curriculumOrder: nextOrder++,
      strokesSvg: svgPaths,
      confounders: entry.confounders ?? [],
    });
  }

  return fullList;
}

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

export async function runSeed(force = false): Promise<void> {
  const fullKanjiList = buildFullJlptSeedList();

  if (!force) {
    const existing = await db.select({ value: count() }).from(kanji);
    const dirtyReadings = await db
      .select({ value: count() })
      .from(kanji)
      .where(sql`${kanji.kunyomi}::text LIKE '%.%' OR ${kanji.kunyomi}::text LIKE '%-%' OR ${kanji.onyomi}::text LIKE '%-%'`);
    if (
      (existing[0]?.value ?? 0) >= fullKanjiList.length &&
      (dirtyReadings[0]?.value ?? 0) === 0
    ) {
      return;
    }
  }

  const kanjiIdByChar = new Map<string, number>();

  // Upsert in chunks inside a single transaction for fast, atomic seeding
  const CHUNK_SIZE = 100;
  for (let i = 0; i < fullKanjiList.length; i += CHUNK_SIZE) {
    const chunk = fullKanjiList.slice(i, i + CHUNK_SIZE);
    for (const item of chunk) {
      const [row] = await db
        .insert(kanji)
        .values({
          character: item.character,
          meanings: item.meanings,
          onyomi: item.onyomi,
          kunyomi: item.kunyomi,
          strokeCount: item.strokeCount,
          jlptLevel: item.jlptLevel,
          theme: item.theme,
          curriculumOrder: item.curriculumOrder,
          strokesSvg: item.strokesSvg,
          confounders: item.confounders,
        })
        .onConflictDoUpdate({
          target: kanji.character,
          set: {
            meanings: item.meanings,
            onyomi: item.onyomi,
            kunyomi: item.kunyomi,
            strokeCount: item.strokeCount,
            jlptLevel: item.jlptLevel,
            theme: item.theme,
            curriculumOrder: item.curriculumOrder,
            strokesSvg: item.strokesSvg,
            confounders: item.confounders,
          },
        })
        .returning({ id: kanji.id, character: kanji.character });
      kanjiIdByChar.set(row.character, row.id);
    }
  }

  const wordIdByExpr = new Map<string, number>();
  for (const w of SEED_WORDS) {
    const [row] = await db
      .insert(words)
      .values({
        expression: w.expression,
        reading: w.reading,
        meanings: w.meanings,
        jlptLevel: w.jlptLevel,
        partOfSpeech: w.partOfSpeech,
      })
      .onConflictDoUpdate({
        target: words.expression,
        set: {
          reading: w.reading,
          meanings: w.meanings,
          jlptLevel: w.jlptLevel,
          partOfSpeech: w.partOfSpeech,
        },
      })
      .returning();
    wordIdByExpr.set(w.expression, row.id);

    for (const char of w.constituentKanji) {
      const kId = kanjiIdByChar.get(char);
      if (kId) {
        await db
          .insert(kanjiWords)
          .values({ kanjiId: kId, wordId: row.id })
          .onConflictDoNothing();
      }
    }
  }

  for (const s of SEED_SENTENCES) {
    const wId = wordIdByExpr.get(s.targetWordExpression) ?? null;
    const kId = kanjiIdByChar.get(s.targetKanjiChar) ?? null;
    await db
      .insert(sentences)
      .values({
        japanese: s.japanese,
        reading: s.reading,
        english: s.english,
        targetWordId: wId,
        targetKanjiId: kId,
        blankPrompt: s.blankPrompt,
        blankAnswer: s.blankAnswer,
        jlptLevel: s.jlptLevel,
      })
      .onConflictDoUpdate({
        target: sentences.japanese,
        set: {
          reading: s.reading,
          english: s.english,
          targetWordId: wId,
          targetKanjiId: kId,
          blankPrompt: s.blankPrompt,
          blankAnswer: s.blankAnswer,
          jlptLevel: s.jlptLevel,
        },
      });
  }
}

// Allow running directly via `npx tsx src/db/seed.ts`
if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('seed.ts')
) {
  runSeed(true)
    .then(() => {
      console.log('Seeded Sakura Kanji database successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
