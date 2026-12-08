import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const kanji = pgTable('kanji', {
  id: serial('id').primaryKey(),
  character: text('character').notNull().unique(),
  meanings: jsonb('meanings').$type<string[]>().notNull(),
  onyomi: jsonb('onyomi').$type<string[]>().notNull(),
  kunyomi: jsonb('kunyomi').$type<string[]>().notNull(),
  strokeCount: integer('stroke_count').notNull(),
  jlptLevel: text('jlpt_level').notNull(), // 'N5' | 'N4' | 'N3' | 'N2' | 'N1'
  theme: text('theme').notNull(),
  curriculumOrder: integer('curriculum_order').notNull(),
  strokesSvg: jsonb('strokes_svg').$type<string[]>().notNull(),
  confounders: jsonb('confounders').$type<string[]>().notNull(),
});

export const words = pgTable('words', {
  id: serial('id').primaryKey(),
  expression: text('expression').notNull().unique(),
  reading: text('reading').notNull(),
  meanings: jsonb('meanings').$type<string[]>().notNull(),
  jlptLevel: text('jlpt_level').notNull(),
  partOfSpeech: text('part_of_speech').default('noun').notNull(),
});

export const kanjiWords = pgTable(
  'kanji_words',
  {
    id: serial('id').primaryKey(),
    kanjiId: integer('kanji_id')
      .references(() => kanji.id, { onDelete: 'cascade' })
      .notNull(),
    wordId: integer('word_id')
      .references(() => words.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [
    uniqueIndex('kanji_words_unique_idx').on(table.kanjiId, table.wordId),
  ]
);

export const sentences = pgTable('sentences', {
  id: serial('id').primaryKey(),
  japanese: text('japanese').notNull().unique(),
  reading: text('reading').notNull(),
  english: text('english').notNull(),
  targetWordId: integer('target_word_id').references(() => words.id, {
    onDelete: 'set null',
  }),
  targetKanjiId: integer('target_kanji_id').references(() => kanji.id, {
    onDelete: 'set null',
  }),
  blankPrompt: text('blank_prompt').notNull(),
  blankAnswer: text('blank_answer').notNull(),
  jlptLevel: text('jlpt_level').notNull(),
});

export const userSkills = pgTable(
  'user_skills',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemType: text('item_type').notNull(), // 'kanji' | 'word'
    itemId: integer('item_id').notNull(),
    skillFacet: text('skill_facet').notNull(), // 'meaning' | 'reading' | 'recognition' | 'writing'
    stability: real('stability').default(0).notNull(),
    difficulty: real('difficulty').default(0).notNull(),
    elapsedDays: integer('elapsed_days').default(0).notNull(),
    scheduledDays: integer('scheduled_days').default(0).notNull(),
    reps: integer('reps').default(0).notNull(),
    lapses: integer('lapses').default(0).notNull(),
    state: integer('state').default(0).notNull(), // 0=New, 1=Learning, 2=Review, 3=Relearning
    due: timestamp('due').defaultNow().notNull(),
    lastReview: timestamp('last_review'),
    status: text('status').default('new').notNull(), // 'new' | 'learning' | 'review' | 'mastered'
    leechCount: integer('leech_count').default(0).notNull(),
    mnemonicNote: text('mnemonic_note').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_skills_unique_idx').on(
      table.userId,
      table.itemType,
      table.itemId,
      table.skillFacet
    ),
  ]
);

export const reviewLogs = pgTable('review_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  itemType: text('item_type').notNull(),
  itemId: integer('item_id').notNull(),
  skillFacet: text('skill_facet').notNull(),
  rating: integer('rating').notNull(), // 1=Again, 2=Hard, 3=Good, 4=Easy
  wasCorrect: boolean('was_correct').notNull(),
  reviewedAt: timestamp('reviewed_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  dailyNewLimit: integer('daily_new_limit').default(10).notNull(),
  maxDailyReviews: integer('max_daily_reviews').default(100).notNull(),
  timezone: text('timezone').default('UTC').notNull(),
  streakCount: integer('streak_count').default(0).notNull(),
  longestStreak: integer('longest_streak').default(0).notNull(),
  lastStudyDate: text('last_study_date'),
  streakFreezeWeek: text('streak_freeze_week'),
  streakFreezesUsed: integer('streak_freezes_used').default(0).notNull(),
  skipDrawing: boolean('skip_drawing').default(false).notNull(),
  showFurigana: boolean('show_furigana').default(true).notNull(),
  guideOpacity: real('guide_opacity').default(0.28).notNull(),
  audioEnabled: boolean('audio_enabled').default(true).notNull(),
  drawHoldKey: text('draw_hold_key').default('d').notNull(),
});

export const entitlements = pgTable('entitlements', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  tier: text('tier').default('free').notNull(), // 'free' | 'active_monthly' | 'cancelled' | 'lifetime'
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  skills: many(userSkills),
  reviewLogs: many(reviewLogs),
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId],
  }),
  entitlement: one(entitlements, {
    fields: [users.id],
    references: [entitlements.userId],
  }),
}));

export const kanjiRelations = relations(kanji, ({ many }) => ({
  kanjiWords: many(kanjiWords),
  sentences: many(sentences),
}));

export const wordsRelations = relations(words, ({ many }) => ({
  kanjiWords: many(kanjiWords),
  sentences: many(sentences),
}));

export const kanjiWordsRelations = relations(kanjiWords, ({ one }) => ({
  kanji: one(kanji, {
    fields: [kanjiWords.kanjiId],
    references: [kanji.id],
  }),
  word: one(words, {
    fields: [kanjiWords.wordId],
    references: [words.id],
  }),
}));
