import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';

export type SkillFacet = 'meaning' | 'reading' | 'recognition' | 'writing';
export type SkillStatus = 'new' | 'learning' | 'review' | 'mastered';
export type FsrsRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export interface SkillRecord {
  itemType: 'kanji' | 'word';
  itemId: number;
  skillFacet: SkillFacet;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: number;
  due: string; // ISO string
  lastReview: string | null;
  status: SkillStatus;
  leechCount: number;
  mnemonicNote: string;
}

const params = generatorParameters({
  enable_fuzz: true,
  maximum_interval: 365,
});

const scheduler = fsrs(params);

export const LEECH_LAPSE_THRESHOLD = 4;

export function createInitialSkill(
  itemType: 'kanji' | 'word',
  itemId: number,
  skillFacet: SkillFacet,
  now = new Date()
): SkillRecord {
  const card = createEmptyCard(now);
  return {
    itemType,
    itemId,
    skillFacet,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: 0,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    due: card.due.toISOString(),
    lastReview: null,
    status: 'new',
    leechCount: 0,
    mnemonicNote: '',
  };
}

function toFsrsCard(skill: SkillRecord): Card {
  return {
    due: new Date(skill.due),
    stability: skill.stability,
    difficulty: skill.difficulty,
    scheduled_days: skill.scheduledDays,
    learning_steps: 0,
    reps: skill.reps,
    lapses: skill.lapses,
    state: skill.state as State,
    last_review: skill.lastReview ? new Date(skill.lastReview) : undefined,
  };
}

export function deriveSkillStatus(card: Card): SkillStatus {
  if (card.reps === 0 && card.state === State.New) return 'new';
  if (card.state === State.Learning || card.state === State.Relearning) {
    return 'learning';
  }
  if (card.state === State.Review && card.stability >= 21 && card.reps >= 3) {
    return 'mastered';
  }
  return 'review';
}

export function scheduleSkillReview(
  current: SkillRecord,
  rating: FsrsRating,
  now = new Date()
): SkillRecord {
  const card = toFsrsCard(current);
  const gradeMap: Record<FsrsRating, Grade> = {
    1: Rating.Again,
    2: Rating.Hard,
    3: Rating.Good,
    4: Rating.Easy,
  };

  const result = scheduler.next(card, now, gradeMap[rating]);
  const updated = result.card;

  const isLeechBump =
    rating === 1 && updated.lapses >= LEECH_LAPSE_THRESHOLD ? 1 : 0;

  const elapsedDays = current.lastReview
    ? Math.max(
        0,
        Math.round((now.getTime() - new Date(current.lastReview).getTime()) / 86400000)
      )
    : 0;

  return {
    ...current,
    stability: updated.stability,
    difficulty: updated.difficulty,
    elapsedDays,
    scheduledDays: updated.scheduled_days,
    reps: updated.reps,
    lapses: updated.lapses,
    state: updated.state,
    due: updated.due.toISOString(),
    lastReview: now.toISOString(),
    status: deriveSkillStatus(updated),
    leechCount: current.leechCount + isLeechBump,
  };
}

export function previewIntervals(
  current: SkillRecord,
  now = new Date()
): Record<FsrsRating, string> {
  const card = toFsrsCard(current);
  const res = scheduler.repeat(card, now);

  const formatDiff = (target: Date): string => {
    const mins = Math.max(1, Math.round((target.getTime() - now.getTime()) / 60000));
    if (mins < 60) return `${mins}m`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days}d`;
    const months = Math.round(days / 30);
    return `${months}mo`;
  };

  return {
    1: formatDiff(res[Rating.Again].card.due),
    2: formatDiff(res[Rating.Hard].card.due),
    3: formatDiff(res[Rating.Good].card.due),
    4: formatDiff(res[Rating.Easy].card.due),
  };
}

export function getLocalDateString(date: Date, timezone = 'UTC'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getIsoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export interface StreakState {
  streakCount: number;
  longestStreak: number;
  lastStudyDate: string | null;
  streakFreezeWeek: string | null;
  streakFreezesUsed: number;
}

export function computeStreakUpdate(
  state: StreakState,
  timezone = 'UTC',
  now = new Date()
): StreakState {
  const today = getLocalDateString(now, timezone);
  const currentWeek = getIsoWeekKey(today);

  if (state.lastStudyDate === today) {
    return state;
  }

  let newStreak = 1;
  let freezesUsed = state.streakFreezeWeek === currentWeek ? state.streakFreezesUsed : 0;
  let freezeWeek = currentWeek;

  if (state.lastStudyDate) {
    const lastMs = new Date(`${state.lastStudyDate}T12:00:00Z`).getTime();
    const todayMs = new Date(`${today}T12:00:00Z`).getTime();
    const diffDays = Math.round((todayMs - lastMs) / 86400000);

    if (diffDays === 1) {
      newStreak = state.streakCount + 1;
    } else if (diffDays === 2 && freezesUsed < 1) {
      // Automatic 1 streak freeze per week
      newStreak = state.streakCount + 1;
      freezesUsed += 1;
    } else {
      newStreak = 1;
    }
  }

  return {
    streakCount: newStreak,
    longestStreak: Math.max(state.longestStreak, newStreak),
    lastStudyDate: today,
    streakFreezeWeek: freezeWeek,
    streakFreezesUsed: freezesUsed,
  };
}
