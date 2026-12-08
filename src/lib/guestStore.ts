import {
  computeStreakUpdate,
  createInitialSkill,
  scheduleSkillReview,
  type FsrsRating,
  type SkillFacet,
  type SkillRecord,
} from './fsrsEngine.ts';
import type { GuestState, ReviewLogItem, UserSettingsData } from '../types/kanji.ts';

const GUEST_STORAGE_KEY = 'sakura_kanji_guest_v1';
const SHARED_PREFS_KEY = 'sakura_prefs_v1';

export function syncLocalCanvasPrefs(prefs: {
  audioEnabled?: boolean;
  drawHoldKey?: string;
}): void {
  try {
    const existingRaw = localStorage.getItem(SHARED_PREFS_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as Record<string, unknown>) : {};
    const next = {
      audioEnabled: prefs.audioEnabled ?? existing.audioEnabled ?? true,
      drawHoldKey: (prefs.drawHoldKey ?? (existing.drawHoldKey as string) ?? 'd')
        .slice(0, 1)
        .toLowerCase() || 'd',
    };
    localStorage.setItem(SHARED_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function getDefaultSettings(): UserSettingsData {
  let tz = 'UTC';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    tz = 'UTC';
  }
  return {
    dailyNewLimit: 10,
    maxDailyReviews: 100,
    timezone: tz,
    streakCount: 0,
    longestStreak: 0,
    lastStudyDate: null,
    streakFreezeWeek: null,
    streakFreezesUsed: 0,
    skipDrawing: false,
    showFurigana: true,
    guideOpacity: 0.28,
    audioEnabled: true,
    drawHoldKey: 'd',
  };
}

export function loadGuestState(): GuestState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      return {
        skills: [],
        reviewLogs: [],
        settings: getDefaultSettings(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<GuestState>;
    return {
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      reviewLogs: Array.isArray(parsed.reviewLogs) ? parsed.reviewLogs : [],
      settings: { ...getDefaultSettings(), ...(parsed.settings ?? {}) },
    };
  } catch {
    return {
      skills: [],
      reviewLogs: [],
      settings: getDefaultSettings(),
    };
  }
}

export function saveGuestState(state: GuestState): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
    syncLocalCanvasPrefs({
      audioEnabled: state.settings.audioEnabled,
      drawHoldKey: state.settings.drawHoldKey,
    });
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearGuestState(): void {
  try {
    localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function applyGuestReview(
  state: GuestState,
  itemType: 'kanji' | 'word',
  itemId: number,
  skillFacet: SkillFacet,
  rating: FsrsRating,
  wasCorrect: boolean
): GuestState {
  const now = new Date();
  const idx = state.skills.findIndex(
    (s) =>
      s.itemType === itemType &&
      s.itemId === itemId &&
      s.skillFacet === skillFacet
  );
  const existing =
    idx >= 0 ? state.skills[idx] : createInitialSkill(itemType, itemId, skillFacet, now);
  const updatedSkill = scheduleSkillReview(existing, rating, now);

  const nextSkills = [...state.skills];
  if (idx >= 0) {
    nextSkills[idx] = updatedSkill;
  } else {
    nextSkills.push(updatedSkill);
  }

  const nextLog: ReviewLogItem = {
    itemType,
    itemId,
    skillFacet,
    rating,
    wasCorrect,
    reviewedAt: now.toISOString(),
  };

  const nextStreak = computeStreakUpdate(
    {
      streakCount: state.settings.streakCount,
      longestStreak: state.settings.longestStreak,
      lastStudyDate: state.settings.lastStudyDate,
      streakFreezeWeek: state.settings.streakFreezeWeek,
      streakFreezesUsed: state.settings.streakFreezesUsed,
    },
    state.settings.timezone,
    now
  );

  const nextState: GuestState = {
    skills: nextSkills,
    reviewLogs: [nextLog, ...state.reviewLogs].slice(0, 1000),
    settings: {
      ...state.settings,
      ...nextStreak,
    },
  };
  saveGuestState(nextState);
  return nextState;
}

export function markGuestKanjiLearned(
  state: GuestState,
  kanjiId: number,
  opts?: { graduate?: boolean }
): GuestState {
  const now = new Date();
  const tomorrowIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const minGraduateMs = now.getTime() + 12 * 60 * 60 * 1000;
  const facets: SkillFacet[] = ['meaning', 'reading', 'recognition', 'writing'];
  const nextSkills = [...state.skills];

  for (const facet of facets) {
    const idx = nextSkills.findIndex(
      (s) => s.itemType === 'kanji' && s.itemId === kanjiId && s.skillFacet === facet
    );
    if (idx === -1) {
      const init = scheduleSkillReview(
        createInitialSkill('kanji', kanjiId, facet, now),
        3,
        now
      );
      init.status = 'learning';
      init.scheduledDays = Math.max(1, init.scheduledDays);
      init.due = tomorrowIso;
      nextSkills.push(init);
    } else if (
      opts?.graduate &&
      nextSkills[idx].reps <= 1 &&
      new Date(nextSkills[idx].due).getTime() < minGraduateMs
    ) {
      nextSkills[idx] = {
        ...nextSkills[idx],
        due: tomorrowIso,
        scheduledDays: Math.max(1, nextSkills[idx].scheduledDays),
      };
    }
  }

  const nextState: GuestState = {
    ...state,
    skills: nextSkills,
  };
  saveGuestState(nextState);
  return nextState;
}

export function graduateGuestLearnBatch(
  state: GuestState,
  kanjiIds: number[]
): GuestState {
  let current = state;
  for (const id of kanjiIds) {
    current = markGuestKanjiLearned(current, id, { graduate: true });
  }
  return current;
}

export function saveGuestMnemonic(
  state: GuestState,
  kanjiId: number,
  mnemonicNote: string
): GuestState {
  const now = new Date();
  const nextSkills: SkillRecord[] = [...state.skills];
  const idx = nextSkills.findIndex(
    (s) => s.itemType === 'kanji' && s.itemId === kanjiId && s.skillFacet === 'meaning'
  );
  if (idx >= 0) {
    nextSkills[idx] = { ...nextSkills[idx], mnemonicNote };
  } else {
    const base = createInitialSkill('kanji', kanjiId, 'meaning', now);
    base.mnemonicNote = mnemonicNote;
    nextSkills.push(base);
  }
  const nextState: GuestState = { ...state, skills: nextSkills };
  saveGuestState(nextState);
  return nextState;
}
