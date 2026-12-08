import type { JlptLevel, KanjiTheme } from '../db/seedData.ts';
import type { FsrsRating, SkillFacet, SkillRecord, SkillStatus } from '../lib/fsrsEngine.ts';

export interface KanjiItem {
  id: number;
  character: string;
  meanings: string[];
  onyomi: string[];
  kunyomi: string[];
  strokeCount: number;
  jlptLevel: JlptLevel;
  theme: KanjiTheme;
  curriculumOrder: number;
  strokesSvg: string[];
  confounders: string[];
  wordIds: number[];
  locked: boolean;
}

export interface WordItem {
  id: number;
  expression: string;
  reading: string;
  meanings: string[];
  jlptLevel: JlptLevel;
  partOfSpeech: string;
  constituentKanjiIds: number[];
}

export interface SentenceItem {
  id: number;
  japanese: string;
  reading: string;
  english: string;
  targetWordId: number | null;
  targetKanjiId: number | null;
  blankPrompt: string;
  blankAnswer: string;
  jlptLevel: JlptLevel;
}

export interface ReviewLogItem {
  id?: number;
  itemType: 'kanji' | 'word';
  itemId: number;
  skillFacet: SkillFacet;
  rating: FsrsRating;
  wasCorrect: boolean;
  reviewedAt: string;
}

export interface UserSettingsData {
  dailyNewLimit: number;
  maxDailyReviews: number;
  timezone: string;
  streakCount: number;
  longestStreak: number;
  lastStudyDate: string | null;
  streakFreezeWeek: string | null;
  streakFreezesUsed: number;
  skipDrawing: boolean;
  showFurigana: boolean;
  guideOpacity: number;
  audioEnabled: boolean;
  drawHoldKey: string;
}

export interface EntitlementData {
  tier: 'free' | 'active_monthly' | 'cancelled' | 'lifetime';
  stripeCustomerId?: string | null;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
}

export interface GuestState {
  skills: SkillRecord[];
  reviewLogs: ReviewLogItem[];
  settings: UserSettingsData;
}

export function getKanjiMasteryStatus(
  kanjiId: number,
  skills: SkillRecord[]
): { learned: boolean; status: SkillStatus; progressPct: number } {
  const kSkills = skills.filter(
    (s) => s.itemType === 'kanji' && s.itemId === kanjiId
  );
  if (kSkills.length === 0) {
    return { learned: false, status: 'new', progressPct: 0 };
  }
  const active = kSkills.filter((s) => s.status !== 'new');
  if (active.length === 0) {
    return { learned: false, status: 'new', progressPct: 0 };
  }
  const scoreMap: Record<SkillStatus, number> = {
    new: 0,
    learning: 0.35,
    review: 0.7,
    mastered: 1,
  };
  const totalScore = kSkills.reduce((acc, s) => acc + scoreMap[s.status], 0);
  const progressPct = Math.round((totalScore / 4) * 100);
  const allMastered = kSkills.length >= 3 && kSkills.every((s) => s.status === 'mastered');
  const anyReview = kSkills.some((s) => s.status === 'review' || s.status === 'mastered');
  const status: SkillStatus = allMastered
    ? 'mastered'
    : anyReview
      ? 'review'
      : 'learning';
  return { learned: true, status, progressPct };
}

export function cleanReading(raw: string): string {
  return raw.replace(/\./g, '').replace(/^-+|-+$/g, '').trim();
}

export function cleanReadingsArray(readings: string[]): string[] {
  const standalone: string[] = [];
  const affixOnly: string[] = [];
  for (const raw of readings) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const isAffix = trimmed.startsWith('-') || trimmed.endsWith('-');
    const cleaned = cleanReading(trimmed);
    if (!cleaned) continue;
    if (isAffix) {
      affixOnly.push(cleaned);
    } else {
      standalone.push(cleaned);
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of [...standalone, ...affixOnly]) {
    if (!seen.has(r)) {
      seen.add(r);
      out.push(r);
    }
  }
  return out;
}

/**
 * Most natural beginner reading shown initially in Learn sessions and tested in reading quizzes.
 */
export const PREFERRED_PRIMARY_READINGS: Record<string, string> = {
  // N5
  火: 'ひ',
  水: 'みず',
  木: 'き',
  山: 'やま',
  川: 'かわ',
  土: 'つち',
  気: 'キ',
  雨: 'あめ',
  空: 'そら',
  天: 'テン',
  一: 'イチ',
  二: 'ニ',
  三: 'サン',
  四: 'シ',
  五: 'ゴ',
  六: 'ロク',
  七: 'シチ',
  八: 'ハチ',
  九: 'キュウ',
  十: 'ジュウ',
  百: 'ヒャク',
  千: 'セン',
  万: 'マン',
  円: 'エン',
  日: 'ひ',
  月: 'つき',
  年: 'とし',
  時: 'とき',
  分: 'フン',
  半: 'ハン',
  午: 'ゴ',
  毎: 'マイ',
  今: 'いま',
  先: 'さき',
  前: 'まえ',
  後: 'あと',
  間: 'あいだ',
  人: 'ひと',
  口: 'くち',
  目: 'め',
  手: 'て',
  耳: 'みみ',
  足: 'あし',
  子: 'こ',
  女: 'おんな',
  男: 'おとこ',
  父: 'ちち',
  母: 'はは',
  友: 'とも',
  名: 'な',
  見: 'みる',
  行: 'いく',
  来: 'くる',
  書: 'かく',
  読: 'よむ',
  聞: 'きく',
  話: 'はなす',
  語: 'ゴ',
  食: 'たべる',
  飲: 'のむ',
  休: 'やすむ',
  出: 'でる',
  入: 'はいる',
  立: 'たつ',
  生: 'いきる',
  買: 'かう',
  茶: 'チャ',
  本: 'ホン',
  大: 'おおきい',
  小: 'ちいさい',
  上: 'うえ',
  下: 'した',
  中: 'なか',
  外: 'そと',
  右: 'みぎ',
  左: 'ひだり',
  長: 'ながい',
  高: 'たかい',
  白: 'しろ',
  車: 'くるま',
  電: 'デン',
  国: 'くに',
  東: 'ひがし',
  西: 'にし',
  南: 'みなみ',
  北: 'きた',
  学: 'ガク',
  校: 'コウ',
  何: 'なに',
  新: 'あたらしい',
  古: 'ふるい',
  多: 'おおい',
  少: 'すくない',
  駅: 'エキ',
  社: 'シャ',
  会: 'あう',
  店: 'みせ',
};

export function getKanjiPrimaryReading(
  kanjiItem: Pick<KanjiItem, 'character' | 'kunyomi' | 'onyomi'>
): string {
  const preferred = PREFERRED_PRIMARY_READINGS[kanjiItem.character];
  if (preferred) return preferred;
  const kun = cleanReadingsArray(kanjiItem.kunyomi);
  const on = cleanReadingsArray(kanjiItem.onyomi);
  return kun[0] || on[0] || '—';
}

export function getKanjiAllReadings(
  kanjiItem: Pick<KanjiItem, 'character' | 'kunyomi' | 'onyomi'>
): string[] {
  const primary = getKanjiPrimaryReading(kanjiItem);
  const kun = cleanReadingsArray(kanjiItem.kunyomi);
  const on = cleanReadingsArray(kanjiItem.onyomi);
  const merged = primary !== '—' ? [primary, ...kun, ...on] : [...kun, ...on];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of merged) {
    if (r && !seen.has(r)) {
      seen.add(r);
      out.push(r);
    }
  }
  return out;
}

export function getKanjiAdditionalReadings(
  kanjiItem: Pick<KanjiItem, 'character' | 'kunyomi' | 'onyomi'>
): string[] {
  const primary = getKanjiPrimaryReading(kanjiItem);
  return getKanjiAllReadings(kanjiItem).filter((r) => r !== primary);
}

