import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { JlptLevel, KanjiTheme } from './db/seedData.ts';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { type FsrsRating, type SkillFacet, type SkillRecord } from './lib/fsrsEngine.ts';
import {
  applyGuestReview,
  clearGuestState,
  graduateGuestLearnBatch,
  loadGuestState,
  markGuestKanjiLearned,
  saveGuestMnemonic,
  saveGuestState,
  syncLocalCanvasPrefs,
} from './lib/guestStore.ts';
import { PROGRESS_TREE_LAYOUTS } from './lib/progressTreeConfig.ts';
import {
  getKanjiMasteryStatus,
  type EntitlementData,
  type KanjiItem,
  type ReviewLogItem,
  type SentenceItem,
  type UserProfile,
  type UserSettingsData,
  type WordItem,
} from './types/kanji.ts';
import { DashboardView } from './components/DashboardView.tsx';
import { HeroLanding } from './components/HeroLanding.tsx';
import { KanaView } from './components/KanaView.tsx';
import { LessonView } from './components/LessonView.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import {
  ReviewSession,
  type ReviewQuestionType,
  type ReviewQueueItem,
} from './components/ReviewSession.tsx';
import { StatisticsView } from './components/StatisticsView.tsx';
import { ProgressDataModal, UpgradeModal } from './components/StudioModals.tsx';

type AppScreen = 'hero' | 'dashboard' | 'lesson' | 'review' | 'statistics' | 'kana';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('hero');
  const [kanjiList, setKanjiList] = useState<KanjiItem[]>([]);
  const [wordsList, setWordsList] = useState<WordItem[]>([]);
  const [sentencesList, setSentencesList] = useState<SentenceItem[]>([]);
  const [curriculumLoading, setCurriculumLoading] = useState(true);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const idTokenRef = useRef<string | null>(null);

  const [skills, setSkills] = useState<SkillRecord[]>(() => loadGuestState().skills);
  const [reviewLogs, setReviewLogs] = useState<ReviewLogItem[]>(
    () => loadGuestState().reviewLogs
  );
  const [settings, setSettings] = useState<UserSettingsData>(
    () => loadGuestState().settings
  );
  const [entitlement, setEntitlement] = useState<EntitlementData>({ tier: 'free' });

  const [activeKanji, setActiveKanji] = useState<KanjiItem | null>(null);
  const [lessonQueue, setLessonQueue] = useState<KanjiItem[]>([]);
  const [lessonIndex, setLessonIndex] = useState(0);
  const [dashboardLevel, setDashboardLevel] = useState<JlptLevel>('N5');
  const [dashboardTheme, setDashboardTheme] = useState<KanjiTheme | 'ALL'>('ALL');
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueItem[]>([]);
  const [reviewSessionId, setReviewSessionId] = useState(0);
  const [reviewSessionMode, setReviewSessionMode] = useState<'review' | 'learn'>('review');
  const [reviewSessionSubtitle, setReviewSessionSubtitle] = useState<string | undefined>(undefined);
  const [learnContext, setLearnContext] = useState<{
    level: JlptLevel;
    theme: KanjiTheme;
    kanjiIds?: number[];
    label?: string;
  } | null>(null);
  const [preSessionSkills, setPreSessionSkills] = useState<SkillRecord[]>([]);

  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3400);
  }, []);

  // Keep shared lightweight prefs synced for static /kanji* islands
  useEffect(() => {
    syncLocalCanvasPrefs({
      audioEnabled: settings.audioEnabled,
      drawHoldKey: settings.drawHoldKey,
    });
  }, [settings.audioEnabled, settings.drawHoldKey]);

  // Support deep links from /kanji* static pages
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const scr = params.get('screen');
    if (scr === 'dashboard') {
      setScreen('dashboard');
    } else if (scr === 'kana') {
      setScreen('kana');
    }
    if (view === 'statistics') {
      setScreen('statistics');
    } else if (view === 'kana') {
      setScreen('kana');
    } else if (view === 'settings') {
      setScreen('dashboard');
      setShowSettingsModal(true);
    } else if (params.get('signin') === '1') {
      setScreen('dashboard');
    }
    const checkoutState = params.get('checkout');
    if (checkoutState === 'success') {
      setScreen('dashboard');
      showToast('Studio Pass active — N4–N1 unlocked.');
      window.history.replaceState({}, '', '/');
    } else if (checkoutState === 'cancelled') {
      setScreen('dashboard');
      showToast('Checkout cancelled.');
      window.history.replaceState({}, '', '/');
    }
  }, [showToast]);

  const fetchCurriculum = useCallback(async (token: string | null) => {
    try {
      const res = await fetch('/api/curriculum', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to load curriculum');
      const data = await res.json();
      setKanjiList(data.kanji ?? []);
      setWordsList(data.words ?? []);
      setSentencesList(data.sentences ?? []);
    } catch (err) {
      console.error(err);
    } finally {
      setCurriculumLoading(false);
    }
  }, []);

  const fetchMe = useCallback(async (token: string) => {
    const res = await fetch('/api/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Failed to fetch user profile');
    const data = await res.json();
    setUser(data.user);
    setSkills(data.skills ?? []);
    setReviewLogs(data.reviewLogs ?? []);
    if (data.settings) {
      setSettings((prev) => ({ ...prev, ...data.settings }));
    }
    if (data.entitlement) setEntitlement(data.entitlement);
  }, []);

  // Auth listener with atomic Guest -> Cloud SQL merge on sign-in
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        idTokenRef.current = null;
        setUser(null);
        setEntitlement({ tier: 'free' });
        const guest = loadGuestState();
        setSkills(guest.skills);
        setReviewLogs(guest.reviewLogs);
        setSettings(guest.settings);
        fetchCurriculum(null);
        return;
      }

      try {
        const token = await fbUser.getIdToken();
        idTokenRef.current = token;

        // If local guest progress exists, atomically merge into PostgreSQL
        const guest = loadGuestState();
        if (guest.skills.length > 0 || guest.reviewLogs.length > 0) {
          const syncRes = await fetch('/api/sync/guest', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              skills: guest.skills,
              reviewLogs: guest.reviewLogs,
              settings: guest.settings,
            }),
          });
          if (syncRes.ok) {
            clearGuestState();
            showToast('Guest N5 progress synced to your account.');
          }
        }

        await Promise.all([fetchMe(token), fetchCurriculum(token)]);
      } catch (err) {
        console.error('Auth bootstrap error:', err);
        fetchCurriculum(null);
      }
    });
    return () => unsub();
  }, [fetchCurriculum, fetchMe, showToast]);

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      console.error('Google sign-in failed:', err);
      showToast('Sign-in popup was cancelled or blocked.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setScreen('hero');
    showToast('Signed out. Guest N5 mode active.');
  };

  const handleMarkLearned = async (
    kanjiId: number,
    opts?: { silent?: boolean; graduate?: boolean }
  ) => {
    if (user && idTokenRef.current) {
      const res = await fetch('/api/lesson/learn', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idTokenRef.current}`,
        },
        body: JSON.stringify({ kanjiId, graduate: Boolean(opts?.graduate) }),
      });
      if (res.ok) {
        const data = await res.json();
        setSkills((prev) => {
          const filtered = prev.filter(
            (s) => !(s.itemType === 'kanji' && s.itemId === kanjiId)
          );
          return [...filtered, ...(data.skills ?? [])];
        });
        if (!opts?.silent) {
          showToast('Added kanji to your review pool & unlocked words.');
        }
      }
      return;
    }

    const guest = loadGuestState();
    const next = markGuestKanjiLearned(guest, kanjiId, {
      graduate: Boolean(opts?.graduate),
    });
    setSkills(next.skills);
    if (!opts?.silent) {
      showToast('Added kanji to your N5 review pool & unlocked words.');
    }
  };

  const handleCompleteLearnBatch = async (kanjiIds: number[]) => {
    if (user && idTokenRef.current) {
      for (const id of kanjiIds) {
        await handleMarkLearned(id, { silent: true, graduate: true });
      }
    } else if (kanjiIds.length > 0) {
      const guest = loadGuestState();
      const next = graduateGuestLearnBatch(guest, kanjiIds);
      setSkills(next.skills);
    }
    if (kanjiIds.length > 0) {
      showToast(`${kanjiIds.length} kanji added to your review pool for tomorrow.`);
    }
  };

  const handleSaveMnemonic = async (kanjiId: number, note: string) => {
    if (user && idTokenRef.current) {
      const res = await fetch('/api/notes', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idTokenRef.current}`,
        },
        body: JSON.stringify({ kanjiId, mnemonicNote: note }),
      });
      if (res.ok) {
        const data = await res.json();
        setSkills((prev) => {
          const idx = prev.findIndex(
            (s) =>
              s.itemType === 'kanji' &&
              s.itemId === kanjiId &&
              s.skillFacet === 'meaning'
          );
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = data.skill;
            return copy;
          }
          return [...prev, data.skill];
        });
      }
      return;
    }

    const guest = loadGuestState();
    const next = saveGuestMnemonic(guest, kanjiId, note);
    setSkills(next.skills);
  };

  const handleSubmitReview = async (
    itemType: 'kanji' | 'word',
    itemId: number,
    skillFacet: SkillFacet,
    rating: FsrsRating,
    wasCorrect: boolean
  ) => {
    if (user && idTokenRef.current) {
      const res = await fetch('/api/review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idTokenRef.current}`,
        },
        body: JSON.stringify({ itemType, itemId, skillFacet, rating, wasCorrect }),
      });
      if (res.ok) {
        const data = await res.json();
        setSkills((prev) => {
          const idx = prev.findIndex(
            (s) =>
              s.itemType === itemType &&
              s.itemId === itemId &&
              s.skillFacet === skillFacet
          );
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = data.skill;
            return copy;
          }
          return [...prev, data.skill];
        });
        if (data.reviewLog) {
          setReviewLogs((prev) => [data.reviewLog, ...prev]);
        }
        if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
      }
      return;
    }

    const guest = loadGuestState();
    const next = applyGuestReview(
      guest,
      itemType,
      itemId,
      skillFacet,
      rating,
      wasCorrect
    );
    setSkills(next.skills);
    setReviewLogs(next.reviewLogs);
    setSettings(next.settings);
  };

  const handleUpdateSettings = async (patch: Partial<UserSettingsData>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    syncLocalCanvasPrefs({
      audioEnabled: next.audioEnabled,
      drawHoldKey: next.drawHoldKey,
    });

    if (user && idTokenRef.current) {
      await fetch('/api/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idTokenRef.current}`,
        },
        body: JSON.stringify(patch),
      });
      return;
    }

    const guest = loadGuestState();
    saveGuestState({ ...guest, settings: next });
  };

  // Due FSRS items (only items already in the user's review pool)
  const dueSkills = useMemo(() => {
    const nowMs = Date.now();
    const unlockedMap = new Map(kanjiList.map((k) => [k.id, !k.locked]));
    return skills.filter((s) => {
      if (s.status === 'new') return false;
      if (s.itemType === 'kanji' && !unlockedMap.get(s.itemId)) return false;
      return new Date(s.due).getTime() <= nowMs;
    });
  }, [skills, kanjiList]);

  // Distinct kanji/word items due right now (each kanji tracks 4 skill facets)
  const distinctDueCount = useMemo(
    () => new Set(dueSkills.map((s) => `${s.itemType}:${s.itemId}`)).size,
    [dueSkills]
  );

  const unlockedKanji = useMemo(
    () => kanjiList.filter((k) => !k.locked),
    [kanjiList]
  );

  const learnedKanjiIds = useMemo(() => {
    const set = new Set<number>();
    for (const k of unlockedKanji) {
      if (getKanjiMasteryStatus(k.id, skills).learned) set.add(k.id);
    }
    return set;
  }, [unlockedKanji, skills]);

  const facetToQuestionType = (
    facet: SkillFacet,
    kanjiItem?: KanjiItem
  ): ReviewQuestionType => {
    if (facet === 'writing') {
      return settings.skipDrawing ? 'english_kanji_grid' : 'handwriting';
    }
    if (facet === 'reading') return 'kanji_reading';
    if (facet === 'recognition') return 'english_kanji_grid';
    return kanjiItem ? 'kanji_meaning' : 'vocab_recognition';
  };

  // Start an interactive Learn session for a tree node / theme (5 kanji default, min 3, max 8)
  const startThemeLearn = (
    level: JlptLevel,
    theme: KanjiTheme,
    nodeKanjiIds?: number[],
    nodeLabel?: string
  ) => {
    const idFilter =
      nodeKanjiIds && nodeKanjiIds.length > 0 ? new Set(nodeKanjiIds) : null;
    const themeKanji = kanjiList.filter((k) => {
      if (k.locked) return false;
      if (idFilter) return idFilter.has(k.id);
      return k.jlptLevel === level && k.theme === theme;
    });
    if (themeKanji.length === 0) return;

    const unlearned = themeKanji.filter((k) => !learnedKanjiIds.has(k.id));
    const learned = themeKanji.filter((k) => learnedKanjiIds.has(k.id));

    const TARGET_BATCH = 5;
    const MIN_BATCH = Math.min(3, themeKanji.length);
    const MAX_BATCH = 8;

    let batch: KanjiItem[];
    if (unlearned.length >= TARGET_BATCH) {
      batch = unlearned.slice(0, Math.min(TARGET_BATCH, MAX_BATCH));
    } else if (unlearned.length >= MIN_BATCH) {
      batch = unlearned;
    } else if (unlearned.length > 0) {
      batch = [
        ...unlearned,
        ...learned.slice(0, Math.max(0, MIN_BATCH - unlearned.length)),
      ];
    } else {
      batch = themeKanji.slice(
        0,
        Math.min(TARGET_BATCH, Math.max(MIN_BATCH, themeKanji.length), MAX_BATCH)
      );
    }

    const items: ReviewQueueItem[] = [];

    // Introduce and test 2 kanji at a time, then move to the next pair
    const CHUNK_SIZE = 2;
    for (let start = 0; start < batch.length; start += CHUNK_SIZE) {
      const chunk = batch.slice(start, start + CHUNK_SIZE);

      // Intro for this 1-2 kanji chunk
      chunk.forEach((k, offset) => {
        const idx = start + offset;
        items.push({
          uid: `learn-intro-${k.id}-${idx}`,
          type: 'kanji_intro',
          itemType: 'kanji',
          itemId: k.id,
          skillFacet: 'meaning',
          kanji: k,
        });
      });

      // Interleaved meaning + Stage 1 drawing (outline + stroke order) for this chunk
      chunk.forEach((k, offset) => {
        const idx = start + offset;
        items.push({
          uid: `learn-meaning-${k.id}-${idx}`,
          type: 'kanji_meaning',
          itemType: 'kanji',
          itemId: k.id,
          skillFacet: 'meaning',
          kanji: k,
        });
        if (!settings.skipDrawing && k.strokesSvg.length > 0) {
          items.push({
            uid: `learn-write-s1-${k.id}-${idx}`,
            type: 'handwriting',
            itemType: 'kanji',
            itemId: k.id,
            skillFacet: 'writing',
            drawingStage: 1,
            kanji: k,
          });
        }
      });

      // Interleaved reading + Stage 2 drawing (outline only) + recognition grid for this chunk
      chunk.forEach((k, offset) => {
        const idx = start + offset;
        items.push({
          uid: `learn-reading-${k.id}-${idx}`,
          type: 'kanji_reading',
          itemType: 'kanji',
          itemId: k.id,
          skillFacet: 'reading',
          kanji: k,
        });
        if (!settings.skipDrawing && k.strokesSvg.length > 0) {
          items.push({
            uid: `learn-write-s2-${k.id}-${idx}`,
            type: 'handwriting',
            itemType: 'kanji',
            itemId: k.id,
            skillFacet: 'writing',
            drawingStage: 2,
            kanji: k,
          });
        }
        items.push({
          uid: `learn-recog-${k.id}-${idx}`,
          type: 'english_kanji_grid',
          itemType: 'kanji',
          itemId: k.id,
          skillFacet: 'recognition',
          kanji: k,
        });
      });
    }

    // All Stage 3 blank-canvas questions grouped at the end of the session
    if (!settings.skipDrawing) {
      batch.forEach((k, idx) => {
        if (k.strokesSvg.length > 0) {
          items.push({
            uid: `learn-write-s3-${k.id}-${idx}`,
            type: 'handwriting',
            itemType: 'kanji',
            itemId: k.id,
            skillFacet: 'writing',
            drawingStage: 3,
            kanji: k,
          });
        }
      });
    }

    setPreSessionSkills(skills.map((s) => ({ ...s })));
    setReviewSessionMode('learn');
    setReviewSessionSubtitle(
      nodeLabel && nodeLabel !== theme
        ? `${level} · ${theme} · ${nodeLabel}`
        : `${level} · ${theme}`
    );
    setLearnContext({ level, theme, kanjiIds: nodeKanjiIds, label: nodeLabel });
    setReviewSessionId((id) => id + 1);
    setReviewQueue(items);
    setScreen('review');
  };

  const nextLessonTarget = useMemo(() => {
    if (!learnContext) return null;
    const { level, theme, kanjiIds, label } = learnContext;
    const idFilter = kanjiIds && kanjiIds.length > 0 ? new Set(kanjiIds) : null;
    const currentThemeRemaining = kanjiList.some((k) => {
      if (k.locked || learnedKanjiIds.has(k.id)) return false;
      if (idFilter) return idFilter.has(k.id);
      return k.jlptLevel === level && k.theme === theme;
    });
    if (currentThemeRemaining) {
      return { level, theme, kanjiIds, label };
    }
    const levelNodes = PROGRESS_TREE_LAYOUTS[level] ?? [];
    for (const node of levelNodes) {
      if (node.theme === theme && (!label || node.label === label)) continue;
      const hasUnlearned = kanjiList.some(
        (k) =>
          k.jlptLevel === level &&
          k.theme === node.theme &&
          !k.locked &&
          !learnedKanjiIds.has(k.id)
      );
      if (hasUnlearned) {
        return { level, theme: node.theme, label: node.label };
      }
    }
    return null;
  }, [learnContext, kanjiList, learnedKanjiIds]);

  const advanceLessonQueue = () => {
    const nextIdx = lessonIndex + 1;
    if (nextIdx < lessonQueue.length) {
      setLessonIndex(nextIdx);
      setActiveKanji(lessonQueue[nextIdx]);
    } else {
      setLessonQueue([]);
      setLessonIndex(0);
      setScreen('dashboard');
      showToast('Theme lesson complete.');
    }
  };

  // SRS Review strictly reviews due items + ensures kanji writing practice is included
  const startSrsReview = () => {
    if (dueSkills.length === 0) {
      showToast('No items due yet — pick a branch on the tree to learn kanji.');
      return;
    }

    const items: ReviewQueueItem[] = [];
    const kanjiById = new Map(unlockedKanji.map((k) => [k.id, k]));
    const wordsById = new Map(wordsList.map((w) => [w.id, w]));

    const sortedDue = [...dueSkills].sort((a, b) => {
      if (a.skillFacet === 'writing' && b.skillFacet !== 'writing') return -1;
      if (b.skillFacet === 'writing' && a.skillFacet !== 'writing') return 1;
      return new Date(a.due).getTime() - new Date(b.due).getTime();
    });

    const reviewedKanjiIds = new Set<number>();
    const writingIncludedKanjiIds = new Set<number>();

    for (const s of sortedDue.slice(0, settings.maxDailyReviews)) {
      if (s.itemType === 'kanji') {
        const k = kanjiById.get(s.itemId);
        if (!k) continue;
        reviewedKanjiIds.add(k.id);
        if (s.skillFacet === 'writing') writingIncludedKanjiIds.add(k.id);
        items.push({
          uid: `srs-k-${k.id}-${s.skillFacet}`,
          type: facetToQuestionType(s.skillFacet, k),
          itemType: 'kanji',
          itemId: k.id,
          skillFacet: s.skillFacet,
          drawingStage: s.skillFacet === 'writing' ? 3 : undefined,
          kanji: k,
        });
      } else {
        const w = wordsById.get(s.itemId);
        if (!w) continue;
        items.push({
          uid: `srs-w-${w.id}-${s.skillFacet}`,
          type: 'vocab_recognition',
          itemType: 'word',
          itemId: w.id,
          skillFacet: s.skillFacet,
          word: w,
        });
      }
    }

    // Ensure kanji in this review session always get a blank-canvas writing question unless skipDrawing is enabled
    if (!settings.skipDrawing) {
      for (const kId of reviewedKanjiIds) {
        if (!writingIncludedKanjiIds.has(kId)) {
          const k = kanjiById.get(kId);
          if (k && k.strokesSvg.length > 0) {
            items.push({
              uid: `srs-k-${k.id}-writing-ensure`,
              type: 'handwriting',
              itemType: 'kanji',
              itemId: k.id,
              skillFacet: 'writing',
              drawingStage: 3,
              kanji: k,
            });
          }
        }
      }
    }

    // Also include up to 3 unlocked words composed of learned kanji
    const unlockedWords = wordsList.filter(
      (w) =>
        w.constituentKanjiIds.length > 0 &&
        w.constituentKanjiIds.every((id) => learnedKanjiIds.has(id))
    );
    for (const w of unlockedWords.slice(0, 3)) {
      if (!items.some((it) => it.itemType === 'word' && it.itemId === w.id)) {
        items.push({
          uid: `word-${w.id}`,
          type: 'vocab_recognition',
          itemType: 'word',
          itemId: w.id,
          skillFacet: 'meaning',
          word: w,
        });
      }
    }

    setPreSessionSkills(skills.map((s) => ({ ...s })));
    setReviewSessionMode('review');
    setReviewSessionSubtitle(undefined);
    setLearnContext(null);
    setReviewSessionId((id) => id + 1);
    setReviewQueue(items);
    setScreen('review');
  };

  // Custom session includes reading/recognition/meaning AND handwriting practice for selected kanji
  const startCustomReview = (selectedKanjiIds: number[]) => {
    const idSet = new Set(selectedKanjiIds);
    const targetPool = unlockedKanji.filter((k) => idSet.has(k.id));

    if (targetPool.length === 0) {
      showToast('Select at least one kanji.');
      return;
    }

    const items: ReviewQueueItem[] = [];
    const recallModes: ReviewQuestionType[] = [
      'kanji_reading',
      'english_kanji_grid',
      'kanji_meaning',
    ];

    targetPool.forEach((k, idx) => {
      const mode = recallModes[idx % recallModes.length];
      const facet: SkillFacet =
        mode === 'kanji_reading'
          ? 'reading'
          : mode === 'english_kanji_grid'
            ? 'recognition'
            : 'meaning';

      items.push({
        uid: `custom-${k.id}-${mode}-${idx}`,
        type: mode,
        itemType: 'kanji',
        itemId: k.id,
        skillFacet: facet,
        kanji: k,
      });

      if (!settings.skipDrawing && k.strokesSvg.length > 0) {
        items.push({
          uid: `custom-${k.id}-handwriting-${idx}`,
          type: 'handwriting',
          itemType: 'kanji',
          itemId: k.id,
          skillFacet: 'writing',
          drawingStage: 3,
          kanji: k,
        });
      }
    });

    setPreSessionSkills(skills.map((s) => ({ ...s })));
    setReviewSessionMode('review');
    setReviewSessionSubtitle(undefined);
    setLearnContext(null);
    setReviewSessionId((id) => id + 1);
    setReviewQueue(items);
    setScreen('review');
  };

  const startSingleKanjiWriting = (k: KanjiItem) => {
    setPreSessionSkills(skills.map((s) => ({ ...s })));
    setReviewSessionMode('review');
    setReviewSessionSubtitle(undefined);
    setLearnContext(null);
    setReviewSessionId((id) => id + 1);
    setReviewQueue([
      {
        uid: `practice-write-${k.id}-${Date.now()}`,
        type: 'handwriting',
        itemType: 'kanji',
        itemId: k.id,
        skillFacet: 'writing',
        drawingStage: 3,
        kanji: k,
      },
    ]);
    setScreen('review');
  };

  const handleExport = async (format: 'json' | 'csv') => {
    if (user && idTokenRef.current) {
      const res = await fetch(`/api/export?format=${format}`, {
        headers: { Authorization: `Bearer ${idTokenRef.current}` },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sakura-progress.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const payload =
      format === 'csv'
        ? [
            'itemType,itemId,skillFacet,status,reps,lapses,due',
            ...skills.map((s) =>
              [s.itemType, s.itemId, s.skillFacet, s.status, s.reps, s.lapses, s.due].join(',')
            ),
          ].join('\n')
        : JSON.stringify({ exportedAt: new Date().toISOString(), settings, skills, reviewLogs }, null, 2);
    const blob = new Blob([payload], {
      type: format === 'csv' ? 'text/csv' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakura-guest-progress.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    if (!user || !idTokenRef.current) return;
    const res = await fetch('/api/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idTokenRef.current}` },
    });
    if (res.ok) {
      clearGuestState();
      await signOut(auth);
      setShowSettingsModal(false);
      setScreen('hero');
      showToast('Account data deleted.');
    }
  };

  const parseJsonSafe = (rawText: string): { error?: string; url?: string } => {
    if (!rawText) return {};
    try {
      const parsed = JSON.parse(rawText);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const getFreshToken = async (): Promise<string | null> => {
    const current = auth.currentUser;
    if (current) {
      const fresh = (await current.getIdToken()).trim();
      idTokenRef.current = fresh;
      return fresh;
    }
    return idTokenRef.current ? idTokenRef.current.trim() : null;
  };

  const navigateExternalCheckout = (rawUrl: string): string | void => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw new Error('Stripe returned an invalid checkout URL.');
    }
    if (parsedUrl.protocol !== 'https:') {
      throw new Error('Stripe checkout URL must use HTTPS.');
    }
    const safeUrl = parsedUrl.toString();
    try {
      if (window.top && window.top !== window) {
        window.top.location.assign(safeUrl);
        return;
      }
      window.location.assign(safeUrl);
    } catch {
      return safeUrl;
    }
  };

  const handleCheckout = async (plan: 'monthly' | 'lifetime'): Promise<string | void> => {
    const token = await getFreshToken();
    if (!token) {
      throw new Error('Please sign in with Google first.');
    }
    const res = await fetch('/api/billing/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ plan }),
    });
    const rawText = await res.text();
    const data = parseJsonSafe(rawText);
    if (!res.ok) {
      if (data.error) throw new Error(data.error);
      if (res.status === 502 || res.status === 503) {
        throw new Error(
          'Stripe checkout is not configured yet. Add STRIPE_SECRET_KEY in Settings → Secrets.'
        );
      }
      throw new Error(`Checkout failed (HTTP ${res.status}).`);
    }
    if (!data.url) {
      throw new Error('Stripe did not return a checkout URL.');
    }
    return navigateExternalCheckout(data.url);
  };

  const handleOpenPortal = async () => {
    const token = await getFreshToken();
    if (!token) {
      showToast('Please sign in with Google first.');
      return;
    }
    const res = await fetch('/api/billing/portal', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const rawText = await res.text();
    const data = parseJsonSafe(rawText);
    if (res.ok && data.url) {
      const manual = navigateExternalCheckout(data.url);
      if (manual) {
        showToast('Could not redirect automatically from preview frame.');
      }
      return;
    }
    showToast(data.error || `Billing portal failed (HTTP ${res.status}).`);
  };

  const openStatisticsPage = () => {
    setScreen('statistics');
  };

  const openSettingsModal = () => {
    setShowSettingsModal(true);
  };

  const openKanaPage = () => {
    setScreen('kana');
  };

  if (screen === 'hero') {
    return (
      <>
        <HeroLanding
          user={user}
          authLoading={authLoading}
          onEnterStudio={() => {
            setDashboardLevel('N5');
            setDashboardTheme('ALL');
            setScreen('dashboard');
          }}
          onSignInGoogle={handleSignInGoogle}
          onSignOut={handleSignOut}
          onOpenKana={openKanaPage}
          onOpenStatistics={openStatisticsPage}
          onOpenSettings={openSettingsModal}
        />
        <ProgressDataModal
          open={showSettingsModal}
          user={user}
          settings={settings}
          onClose={() => setShowSettingsModal(false)}
          onUpdateSettings={handleUpdateSettings}
          onExport={handleExport}
          onDeleteAccount={handleDeleteAccount}
        />
        <OfflineIndicator />
      </>
    );
  }

  const shellWidthClass = screen === 'dashboard' ? 'max-w-[1380px]' : 'max-w-[1140px]';

  return (
    <div className="min-h-screen w-full overflow-x-hidden text-[var(--text)]">
      <div className="flex min-h-screen flex-col justify-between">
        {/* Minimal navigation header */}
        <header className={`mx-auto flex w-full ${shellWidthClass} items-center justify-between gap-6 px-6 pt-7 md:px-14`}>
          <button
            type="button"
            onClick={() => setScreen('dashboard')}
            className="flex items-center gap-3 text-left"
          >
            <span className="sakura-seal" aria-hidden="true">
              桜
            </span>
            <span className="font-kanji text-[20px] font-normal text-[var(--text)]">
              Sakura
            </span>
          </button>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-6 text-[14px]">
            <a
              href="/kanji"
              className="text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)]"
            >
              Library
            </a>
            <button
              type="button"
              onClick={openKanaPage}
              className={`transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)] ${
                screen === 'kana' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              Kana
            </button>
            <button
              type="button"
              onClick={openStatisticsPage}
              className={`transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)] ${
                screen === 'statistics' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              Statistics
            </button>
            <button
              type="button"
              onClick={openSettingsModal}
              className="text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)]"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)]"
            >
              {entitlement.tier === 'free' ? 'Upgrade' : 'Pro'}
            </button>
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)]"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignInGoogle}
                disabled={authLoading}
                className="italic text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)] disabled:opacity-50"
              >
                {authLoading ? 'Signing in...' : 'Sign in'}
              </button>
            )}
          </nav>
        </header>

        <main className="flex-1">
          {curriculumLoading ? (
            <div className="flex min-h-[60vh] items-center justify-center text-[14px] text-[var(--text-muted)]">
              Loading curriculum...
            </div>
          ) : screen === 'dashboard' ? (
            <DashboardView
              user={user}
              entitlement={entitlement}
              kanjiList={kanjiList}
              skills={skills}
              dueCount={distinctDueCount}
              initialLevel={dashboardLevel}
              initialTheme={dashboardTheme}
              onStartSrsReview={startSrsReview}
              onStartCustomReview={startCustomReview}
              onStartThemeLearn={startThemeLearn}
              onSelectKanji={(k) => {
                if (k.locked) {
                  setShowUpgradeModal(true);
                  return;
                }
                setLessonQueue([]);
                setLessonIndex(0);
                setActiveKanji(k);
                setScreen('lesson');
              }}
              onOpenUpgrade={() => setShowUpgradeModal(true)}
            />
          ) : screen === 'kana' ? (
            <KanaView
              audioEnabled={settings.audioEnabled}
              skipDrawing={settings.skipDrawing}
              drawHoldKey={settings.drawHoldKey}
              onBack={() => setScreen('dashboard')}
            />
          ) : screen === 'statistics' ? (
            <StatisticsView
              kanjiList={kanjiList}
              wordsList={wordsList}
              skills={skills}
              reviewLogs={reviewLogs}
              settings={settings}
              onBack={() => setScreen('dashboard')}
            />
          ) : screen === 'lesson' && activeKanji ? (
            <LessonView
              kanji={activeKanji}
              allKanji={kanjiList}
              words={wordsList}
              sentences={sentencesList}
              skills={skills}
              showFurigana={settings.showFurigana}
              audioEnabled={settings.audioEnabled}
              lessonQueue={lessonQueue}
              lessonIndex={lessonIndex}
              onToggleFurigana={() =>
                handleUpdateSettings({ showFurigana: !settings.showFurigana })
              }
              onBack={() => {
                setLessonQueue([]);
                setScreen('dashboard');
              }}
              onMarkLearned={handleMarkLearned}
              onNextInQueue={advanceLessonQueue}
              onPracticeWriting={startSingleKanjiWriting}
              onSaveMnemonic={handleSaveMnemonic}
            />
          ) : screen === 'review' ? (
            <ReviewSession
              key={reviewSessionId}
              queue={reviewQueue}
              allKanji={kanjiList}
              allWords={wordsList}
              skills={skills}
              preSessionSkills={preSessionSkills}
              streakCount={settings.streakCount}
              showFurigana={settings.showFurigana}
              skipDrawing={settings.skipDrawing}
              audioEnabled={settings.audioEnabled}
              drawHoldKey={settings.drawHoldKey}
              guideOpacity={settings.guideOpacity}
              sessionMode={reviewSessionMode}
              sessionSubtitle={reviewSessionSubtitle}
              hasNextLesson={Boolean(nextLessonTarget)}
              onStartNextLesson={
                nextLessonTarget
                  ? () => {
                      setDashboardLevel(nextLessonTarget.level);
                      setDashboardTheme(nextLessonTarget.theme);
                      startThemeLearn(
                        nextLessonTarget.level,
                        nextLessonTarget.theme,
                        nextLessonTarget.kanjiIds,
                        nextLessonTarget.label
                      );
                    }
                  : undefined
              }
              onToggleFurigana={() =>
                handleUpdateSettings({ showFurigana: !settings.showFurigana })
              }
              onToggleSkipDrawing={() =>
                handleUpdateSettings({ skipDrawing: !settings.skipDrawing })
              }
              onGuideOpacityChange={(guideOpacity) =>
                handleUpdateSettings({ guideOpacity })
              }
              onSubmitReview={handleSubmitReview}
              onCompleteLearnBatch={handleCompleteLearnBatch}
              onOpenStatistics={openStatisticsPage}
              onFinish={() => setScreen('dashboard')}
            />
          ) : null}
        </main>

        {/* Attribution Footer */}
        <footer className={`mx-auto mt-6 flex w-full ${shellWidthClass} flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] px-6 py-5 text-[14px] italic text-[var(--text-muted)] md:px-14`}>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setScreen('hero')}
              className="hover:text-[var(--text)]"
            >
              Home
            </button>
            <a href="/credits" className="hover:text-[var(--text)]">
              Credits &amp; Licenses
            </a>
            <PWAInstallButton />
          </div>

          <p>
            KANJIDIC2 · KanjiVG (CC BY-SA 3.0) · JMdict · Tatoeba (CC BY 2.0 FR)
          </p>
        </footer>
      </div>

      {/* Modals */}
      <UpgradeModal
        open={showUpgradeModal}
        user={user}
        entitlement={entitlement}
        onClose={() => setShowUpgradeModal(false)}
        onSignIn={handleSignInGoogle}
        onCheckout={handleCheckout}
        onOpenPortal={handleOpenPortal}
      />

      <ProgressDataModal
        open={showSettingsModal}
        user={user}
        settings={settings}
        onClose={() => setShowSettingsModal(false)}
        onUpdateSettings={handleUpdateSettings}
        onExport={handleExport}
        onDeleteAccount={handleDeleteAccount}
      />

      {toastMsg && (
        <div className="fixed bottom-16 right-5 z-50 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-[14px] text-[var(--text)]">
          {toastMsg}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}