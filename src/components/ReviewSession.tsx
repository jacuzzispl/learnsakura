import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart2,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  RotateCcw,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { FsrsRating, SkillFacet, SkillRecord } from '../lib/fsrsEngine.ts';
import {
  getKanjiAdditionalReadings,
  getKanjiMasteryStatus,
  getKanjiPrimaryReading,
  type KanjiItem,
  type WordItem,
} from '../types/kanji.ts';
import { HandwritingCanvas } from './HandwritingCanvas.tsx';
import { speakJapanese } from './LessonView.tsx';

export type ReviewQuestionType =
  | 'kanji_intro'
  | 'kanji_meaning'
  | 'english_kanji_grid'
  | 'kanji_reading'
  | 'vocab_recognition'
  | 'handwriting';

export interface ReviewQueueItem {
  uid: string;
  type: ReviewQuestionType;
  itemType: 'kanji' | 'word';
  itemId: number;
  skillFacet: SkillFacet;
  drawingStage?: 1 | 2 | 3;
  isRetry?: boolean;
  kanji?: KanjiItem;
  word?: WordItem;
}

interface ReviewSessionProps {
  queue: ReviewQueueItem[];
  allKanji: KanjiItem[];
  allWords: WordItem[];
  skills: SkillRecord[];
  preSessionSkills: SkillRecord[];
  streakCount: number;
  showFurigana: boolean;
  skipDrawing: boolean;
  audioEnabled: boolean;
  drawHoldKey: string;
  guideOpacity: number;
  sessionMode?: 'review' | 'learn';
  sessionSubtitle?: string;
  hasNextLesson?: boolean;
  onStartNextLesson?: () => void;
  onToggleFurigana: () => void;
  onToggleSkipDrawing: () => void;
  onGuideOpacityChange: (opacity: number) => void;
  onSubmitReview: (
    itemType: 'kanji' | 'word',
    itemId: number,
    skillFacet: SkillFacet,
    rating: FsrsRating,
    wasCorrect: boolean
  ) => void;
  onCompleteLearnBatch?: (kanjiIds: number[]) => void;
  onOpenStatistics: () => void;
  onFinish: () => void;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const ReviewSession: React.FC<ReviewSessionProps> = ({
  queue: initialQueue,
  allKanji,
  allWords,
  skills,
  preSessionSkills,
  streakCount,
  showFurigana,
  skipDrawing,
  audioEnabled,
  drawHoldKey,
  guideOpacity,
  sessionMode = 'review',
  sessionSubtitle,
  hasNextLesson = false,
  onStartNextLesson,
  onToggleFurigana,
  onToggleSkipDrawing,
  onGuideOpacityChange,
  onSubmitReview,
  onCompleteLearnBatch,
  onOpenStatistics,
  onFinish,
}) => {
  const [items, setItems] = useState<ReviewQueueItem[]>(initialQueue);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [answerState, setAnswerState] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [showExtraReadings, setShowExtraReadings] = useState(false);
  const [stats, setStats] = useState({ totalAttempts: 0, correctFirstTry: 0, completed: 0 });
  const learnCompletedRef = useRef(false);
  const stageGateRef = useRef<Map<number, { s1: boolean; s2: boolean }>>(new Map());

  const currentItem = items[currentIndex];
  const isComplete = !currentItem;

  // Unique kanji characters studied in this session (for grid distractors)
  const sessionKanjiChars = useMemo(() => {
    const seen = new Set<string>();
    const chars: string[] = [];
    for (const q of initialQueue) {
      if (q.kanji && !seen.has(q.kanji.character)) {
        seen.add(q.kanji.character);
        chars.push(q.kanji.character);
      }
    }
    return chars;
  }, [initialQueue]);

  useEffect(() => {
    setShowExtraReadings(false);
  }, [currentItem?.uid]);

  // Generate non-obvious options & plausible confounders per item
  const choices = useMemo(() => {
    if (!currentItem) return [];

    if (currentItem.type === 'kanji_reading' && currentItem.kanji) {
      const target = currentItem.kanji;
      const correctReading = getKanjiPrimaryReading(target);
      const confuserPool = allKanji
        .filter((k) => k.id !== target.id && (k.kunyomi.length > 0 || k.onyomi.length > 0))
        .sort((a, b) => {
          const aMatch = target.confounders.includes(a.character) ? 0 : 1;
          const bMatch = target.confounders.includes(b.character) ? 0 : 1;
          return aMatch - bMatch;
        });

      const distractors: string[] = [];
      for (const cand of confuserPool) {
        const r = getKanjiPrimaryReading(cand);
        if (r && r !== '—' && r !== correctReading && !distractors.includes(r)) {
          distractors.push(r);
        }
        if (distractors.length >= 3) break;
      }
      return shuffleArray([
        { label: correctReading, isCorrect: true },
        ...distractors.map((d) => ({ label: d, isCorrect: false })),
      ]);
    }

    if (currentItem.type === 'english_kanji_grid' && currentItem.kanji) {
      const target = currentItem.kanji;
      const distractors: string[] = [];
      // 1. Prioritize other kanji from the current session
      for (const ch of shuffleArray(sessionKanjiChars)) {
        if (ch !== target.character && !distractors.includes(ch)) {
          distractors.push(ch);
        }
        if (distractors.length >= 3) break;
      }
      // 2. Add visually similar confounders
      for (const conf of target.confounders) {
        if (conf !== target.character && !distractors.includes(conf)) {
          distractors.push(conf);
        }
        if (distractors.length >= 5) break;
      }
      // 3. Top up from curriculum if needed
      for (const other of allKanji) {
        if (distractors.length >= 5) break;
        if (other.character !== target.character && !distractors.includes(other.character)) {
          distractors.push(other.character);
        }
      }
      return shuffleArray([
        { label: target.character, isCorrect: true },
        ...distractors.slice(0, 5).map((c) => ({ label: c, isCorrect: false })),
      ]);
    }

    if (currentItem.type === 'kanji_meaning' && currentItem.kanji) {
      const target = currentItem.kanji;
      const correctMeaning = target.meanings.slice(0, 2).join(', ');
      const sameTheme = allKanji.filter((k) => k.id !== target.id);
      const distractors: string[] = [];
      for (const k of sameTheme.sort((a, b) =>
        a.theme === target.theme ? -1 : b.theme === target.theme ? 1 : 0
      )) {
        const m = k.meanings.slice(0, 2).join(', ');
        if (m && m !== correctMeaning && !distractors.includes(m)) {
          distractors.push(m);
        }
        if (distractors.length >= 3) break;
      }
      return shuffleArray([
        { label: correctMeaning, isCorrect: true },
        ...distractors.map((d) => ({ label: d, isCorrect: false })),
      ]);
    }

    if (currentItem.type === 'vocab_recognition' && currentItem.word) {
      const target = currentItem.word;
      const correct = target.meanings.slice(0, 2).join(', ');
      const distractors = shuffleArray(
        allWords.filter((w) => w.id !== target.id)
      )
        .slice(0, 3)
        .map((w) => w.meanings.slice(0, 2).join(', '));
      return shuffleArray([
        { label: correct, isCorrect: true },
        ...distractors.map((d) => ({ label: d, isCorrect: false })),
      ]);
    }

    return [];
  }, [currentItem, allKanji, allWords, sessionKanjiChars]);

  const handleSelectChoice = (label: string, isCorrect: boolean) => {
    if (answerState !== 'idle' || !currentItem) return;
    setSelectedOption(label);
    setAnswerState(isCorrect ? 'correct' : 'wrong');

    const wasFirstTry = !currentItem.isRetry;
    setStats((s) => ({
      totalAttempts: s.totalAttempts + 1,
      correctFirstTry: s.correctFirstTry + (isCorrect && wasFirstTry ? 1 : 0),
      completed: s.completed + (isCorrect ? 1 : 0),
    }));

    const rating: FsrsRating = isCorrect ? (wasFirstTry ? 3 : 2) : 1;
    onSubmitReview(
      currentItem.itemType,
      currentItem.itemId,
      currentItem.skillFacet,
      rating,
      isCorrect
    );

    if (!isCorrect) {
      setItems((prev) => {
        if (sessionMode === 'learn') {
          // Insert retry 2 cards ahead (before any trailing blank-canvas block)
          const stage3Start = prev.findIndex(
            (it, idx) =>
              idx > currentIndex &&
              it.type === 'handwriting' &&
              it.drawingStage === 3
          );
          const cap = stage3Start >= 0 ? stage3Start : prev.length;
          const insertAt = Math.min(cap, Math.min(prev.length, currentIndex + 3));
          const copy = [...prev];
          copy.splice(insertAt, 0, {
            ...currentItem,
            uid: `${currentItem.uid}-retry-${Date.now()}`,
            isRetry: true,
          });
          return copy;
        }
        return [
          ...prev,
          {
            ...currentItem,
            uid: `${currentItem.uid}-retry-${Date.now()}`,
            isRetry: true,
          },
        ];
      });
    }
  };

  const handleNext = useCallback(() => {
    setSelectedOption(null);
    setAnswerState('idle');
    setCurrentIndex((i) => i + 1);
  }, []);

  const handleHandwritingComplete = useCallback(
    (item: ReviewQueueItem, rating: FsrsRating, wasCorrect: boolean) => {
      if (!item.kanji) {
        handleNext();
        return;
      }

      const kId = item.kanji.id;
      const stage = item.drawingStage ?? 1;
      const wasFirstTry = !item.isRetry;

      onSubmitReview('kanji', kId, 'writing', rating, wasCorrect);
      setStats((s) => ({
        totalAttempts: s.totalAttempts + 1,
        correctFirstTry: s.correctFirstTry + (wasCorrect && wasFirstTry ? 1 : 0),
        completed: s.completed + (wasCorrect ? 1 : 0),
      }));

      if (sessionMode !== 'learn') {
        handleNext();
        return;
      }

      const gate = stageGateRef.current.get(kId) ?? { s1: false, s2: false };

      if (stage === 1) {
        if (wasCorrect) {
          stageGateRef.current.set(kId, { ...gate, s1: true });
          handleNext();
          return;
        }

        // Failed Stage 1 (outline + stroke order): must pass Stage 1 on first attempt before Stage 2
        stageGateRef.current.set(kId, { s1: false, s2: false });
        setItems((prev) => {
          const nextKanjiDrawIdx = prev.findIndex(
            (it, idx) =>
              idx > currentIndex &&
              it.itemType === 'kanji' &&
              it.itemId === kId &&
              it.type === 'handwriting'
          );
          const upperBound = nextKanjiDrawIdx >= 0 ? nextKanjiDrawIdx : prev.length;
          const insertAt = Math.min(
            upperBound,
            Math.min(prev.length, currentIndex + 3)
          );
          const copy = [...prev];
          copy.splice(insertAt, 0, {
            ...item,
            uid: `${item.uid}-s1retry-${Date.now()}`,
            drawingStage: 1,
            isRetry: true,
          });
          return copy;
        });
        handleNext();
        return;
      }

      if (stage === 2) {
        if (wasCorrect) {
          stageGateRef.current.set(kId, { s1: true, s2: true });
          handleNext();
          return;
        }

        // Failed Stage 2 (outline only): drop back to Stage 1 (stroke order), then re-require Stage 2 cleanly before Stage 3
        stageGateRef.current.set(kId, { s1: false, s2: false });
        setItems((prev) => {
          const stage3ForKanjiIdx = prev.findIndex(
            (it, idx) =>
              idx > currentIndex &&
              it.itemType === 'kanji' &&
              it.itemId === kId &&
              it.type === 'handwriting' &&
              it.drawingStage === 3
          );
          const firstStage3Idx = prev.findIndex(
            (it, idx) =>
              idx > currentIndex &&
              it.type === 'handwriting' &&
              it.drawingStage === 3
          );
          const upperBound =
            stage3ForKanjiIdx >= 0
              ? stage3ForKanjiIdx
              : firstStage3Idx >= 0
                ? firstStage3Idx
                : prev.length;

          const s1InsertAt = Math.min(
            upperBound,
            Math.min(prev.length, currentIndex + 2)
          );
          const copy = [...prev];
          const stamp = Date.now();
          copy.splice(s1InsertAt, 0, {
            ...item,
            uid: `${item.uid}-s2fail-s1-${stamp}`,
            drawingStage: 1,
            isRetry: true,
          });
          // Re-insert Stage 2 after s1InsertAt (mixed slightly ahead, still strictly before Stage 3)
          const updatedUpperBound = upperBound + 1;
          const s2InsertAt = Math.min(
            updatedUpperBound,
            Math.min(copy.length, s1InsertAt + 3)
          );
          copy.splice(s2InsertAt, 0, {
            ...item,
            uid: `${item.uid}-s2retry-${stamp}`,
            drawingStage: 2,
            isRetry: true,
          });
          return copy;
        });
        handleNext();
        return;
      }

      // Stage 3 (blank canvas at end of session)
      if (wasCorrect) {
        handleNext();
        return;
      }

      // Failed blank canvas: show outline with no stroke order (Stage 2), then blank canvas (Stage 3)
      stageGateRef.current.set(kId, { ...gate, s2: false });
      setItems((prev) => {
        const copy = [...prev];
        const stamp = Date.now();
        const s2InsertAt = Math.min(prev.length, currentIndex + 2);
        copy.splice(s2InsertAt, 0, {
          ...item,
          uid: `${item.uid}-s3fail-s2-${stamp}`,
          drawingStage: 2,
          isRetry: true,
        });
        copy.push({
          ...item,
          uid: `${item.uid}-s3retry-${stamp}`,
          drawingStage: 3,
          isRetry: true,
        });
        return copy;
      });
      handleNext();
    },
    [currentIndex, handleNext, onSubmitReview, sessionMode]
  );

  // Trigger batch completion callback once when a Learn session finishes
  useEffect(() => {
    if (!isComplete || sessionMode !== 'learn' || learnCompletedRef.current) return;
    learnCompletedRef.current = true;
    const batchIds = Array.from(
      new Set(initialQueue.filter((q) => q.itemType === 'kanji').map((q) => q.itemId))
    );
    if (batchIds.length > 0 && onCompleteLearnBatch) {
      onCompleteLearnBatch(batchIds);
    }
  }, [isComplete, sessionMode, initialQueue, onCompleteLearnBatch]);

  // Press Enter to move to next question once answered (or on kanji_intro cards)
  useEffect(() => {
    if (isComplete || !currentItem || currentItem.type === 'handwriting') return;
    if (currentItem.type !== 'kanji_intro' && answerState === 'idle') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT')
      ) {
        return;
      }
      e.preventDefault();
      handleNext();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isComplete, currentItem, answerState, handleNext]);

  // Session completion insights: kanji stage progressions & next review forecast
  const sessionSummary = useMemo(() => {
    if (!isComplete) return null;

    const touchedKanjiIds = Array.from(
      new Set(initialQueue.filter((q) => q.itemType === 'kanji').map((q) => q.itemId))
    );

    let movedToMastered = 0;
    let movedToReview = 0;
    let movedToLearning = 0;

    for (const kId of touchedKanjiIds) {
      const before = getKanjiMasteryStatus(kId, preSessionSkills).status;
      const after = getKanjiMasteryStatus(kId, skills).status;
      if (before !== after) {
        if (after === 'mastered') movedToMastered += 1;
        else if (after === 'review') movedToReview += 1;
        else if (after === 'learning') movedToLearning += 1;
      }
    }

    const nowMs = Date.now();
    const tomorrowEndMs = nowMs + 36 * 3600 * 1000;
    const activeSkills = skills.filter((s) => s.status !== 'new');
    const dueNowCount = activeSkills.filter((s) => new Date(s.due).getTime() <= nowMs).length;
    const dueTomorrowCount = activeSkills.filter((s) => {
      const d = new Date(s.due).getTime();
      return d > nowMs && d <= tomorrowEndMs;
    }).length;

    let forecastText = '';
    if (dueNowCount > 0) {
      forecastText = `${dueNowCount} skill${dueNowCount === 1 ? '' : 's'} still due today`;
    } else if (dueTomorrowCount > 0) {
      forecastText = `Next review tomorrow, ${dueTomorrowCount} due`;
    } else {
      const upcoming = activeSkills
        .map((s) => new Date(s.due).getTime())
        .filter((t) => t > nowMs)
        .sort((a, b) => a - b);
      if (upcoming.length > 0) {
        const firstDue = upcoming[0];
        const daysAway = Math.max(1, Math.round((firstDue - nowMs) / 86400000));
        const sameWindow = upcoming.filter((t) => t <= firstDue + 24 * 3600 * 1000).length;
        forecastText = `Next review in ${daysAway} day${daysAway === 1 ? '' : 's'}, ${sameWindow} due`;
      } else {
        forecastText = 'Learn kanji from the theme tree to schedule your next review';
      }
    }

    const highlights: string[] = [];
    if (sessionMode === 'learn' && touchedKanjiIds.length > 0) {
      highlights.push(
        `${touchedKanjiIds.length} kanji added to your review pool`
      );
    } else {
      if (movedToMastered > 0) {
        highlights.push(`${movedToMastered} kanji mastered`);
      }
      if (movedToReview > 0) {
        highlights.push(`${movedToReview} kanji moved to Review`);
      }
      if (movedToLearning > 0) {
        highlights.push(`${movedToLearning} kanji entered Learning`);
      }
      if (highlights.length === 0 && touchedKanjiIds.length > 0) {
        highlights.push(`${touchedKanjiIds.length} kanji strengthened`);
      }
    }

    return { forecastText, highlights };
  }, [isComplete, initialQueue, preSessionSkills, skills, sessionMode]);

  if (isComplete && sessionSummary) {
    const gradedCount = initialQueue.filter((q) => q.type !== 'kanji_intro').length;
    const accuracy =
      stats.totalAttempts > 0 && gradedCount > 0
        ? Math.round((stats.correctFirstTry / gradedCount) * 100)
        : 100;

    return (
      <div className="mx-auto max-w-[600px] px-4 py-14 text-center">
        <div className="p-6 sm:p-10">
          <h2 className="text-[34px] font-normal text-[var(--text)]">
            {sessionMode === 'learn' ? 'Lesson session complete!' : 'Session complete'}
          </h2>
          <p className="mt-2 text-[17px] italic text-[var(--text-muted)]">
            {sessionSummary.forecastText}
          </p>

          <div className="mt-8 grid grid-cols-3 gap-4 border-y border-[var(--line)] py-6">
            <div>
              <p className="text-[20px] font-medium text-[var(--text)] tabular-nums">
                {Math.min(100, accuracy)}%
              </p>
              <p className="mt-1 text-[14px] italic text-[var(--text-muted)]">Accuracy</p>
            </div>
            <div>
              <p className="text-[20px] font-medium text-[var(--text)] tabular-nums">
                {stats.completed}
              </p>
              <p className="mt-1 text-[14px] italic text-[var(--text-muted)]">Cleared</p>
            </div>
            <div>
              <p className="text-[20px] font-medium text-[var(--text)] tabular-nums">
                {streakCount}d
              </p>
              <p className="mt-1 text-[14px] italic text-[var(--text-muted)]">Streak</p>
            </div>
          </div>

          {sessionSummary.highlights.length > 0 && (
            <div className="mt-6 space-y-1.5 text-[15px] text-[var(--accent)]">
              {sessionSummary.highlights.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {sessionMode === 'learn' && hasNextLesson && onStartNextLesson && (
              <button
                type="button"
                onClick={onStartNextLesson}
                className="flex items-center gap-2 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-6 py-3 text-[16px] font-medium text-[var(--bg)] transition-opacity duration-[var(--duration-feedback)] hover:opacity-90"
              >
                <span>Next lesson</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenStatistics}
              className="flex items-center gap-2 rounded-[var(--radius)] border border-[var(--line-strong)] bg-transparent px-5 py-3 text-[16px] font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
            >
              <BarChart2 className="h-4 w-4 text-[var(--accent)]" />
              <span>Check statistics</span>
            </button>

            <button
              type="button"
              onClick={onFinish}
              className="rounded-[var(--radius)] border border-[var(--line-strong)] bg-transparent px-6 py-3 text-[16px] font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
            >
              Back to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  const progressPct = Math.round(((currentIndex + 1) / items.length) * 100);

  const renderChoiceButton = (c: { label: string; isCorrect: boolean }, isKanjiTile = false) => {
    const isSelected = selectedOption === c.label;
    const isAnswered = answerState !== 'idle';

    let stateClasses =
      'bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-2)]';
    if (isAnswered) {
      if (c.isCorrect) {
        stateClasses =
          'border border-[var(--line)] bg-[var(--surface-2)] text-[var(--accent)]';
      } else if (isSelected) {
        stateClasses =
          'border border-[var(--error)] bg-[var(--surface-2)] text-[var(--error)]';
      } else {
        stateClasses = 'bg-[var(--surface)] text-[var(--text-muted)] opacity-50';
      }
    }

    return (
      <button
        key={c.label}
        type="button"
        disabled={isAnswered}
        onClick={() => handleSelectChoice(c.label, c.isCorrect)}
        className={`relative flex items-center justify-center rounded-[var(--radius)] px-4 transition-colors duration-[var(--duration-feedback)] ${
          isKanjiTile
            ? 'h-[96px] font-kanji text-[44px] leading-none sm:h-[112px] sm:text-[56px]'
            : 'min-h-[56px] py-3 text-[20px] font-normal'
        } ${stateClasses}`}
      >
        <span
          className={
            isAnswered && c.isCorrect && !isKanjiTile
              ? 'underline decoration-[var(--accent)] underline-offset-4'
              : ''
          }
        >
          {c.label}
        </span>

        {isAnswered && c.isCorrect && (
          <Check
            className="ml-2.5 h-4 w-4 shrink-0 text-[var(--accent)]"
            aria-label="Correct"
          />
        )}

        {isAnswered && isSelected && !c.isCorrect && (
          <span className="ml-2.5 inline-flex items-center gap-1 text-[12px] font-normal text-[var(--error)]">
            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Incorrect</span>
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="relative">
      {/* Thin accent progress line flush at very top of viewport */}
      <div className="fixed left-0 top-0 z-30 h-[2px] w-full bg-[var(--line)]">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-[var(--duration-feedback)]"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="mx-auto max-w-[720px] px-4 pb-16 pt-6 md:px-8">
        {/* Top utility controls */}
        <div className="mb-12 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onFinish}
            className="flex items-center gap-2 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>End</span>
          </button>

          <span className="text-[14px] text-[var(--text-muted)] tabular-nums">
            {currentIndex + 1} / {items.length}
          </span>

          <button
            type="button"
            onClick={onToggleFurigana}
            className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            {showFurigana ? (
              <Eye className="h-4 w-4 text-[var(--text)]" />
            ) : (
              <EyeOff className="h-4 w-4 text-[var(--text-muted)]" />
            )}
            <span className="hidden sm:inline">Furigana</span>
          </button>
        </div>

        <div key={currentItem.uid} className="animate-card-fade">
          {/* MODE 0: Kanji Intro Card (single primary reading + expandable additional readings dropdown) */}
          {currentItem.type === 'kanji_intro' && currentItem.kanji && (() => {
            const primaryReading = getKanjiPrimaryReading(currentItem.kanji);
            const extraReadings = getKanjiAdditionalReadings(currentItem.kanji);
            return (
              <div className="mx-auto max-w-[560px] text-center">
                <p className="text-[14px] italic text-[var(--text-muted)]">
                  {sessionSubtitle || `${currentItem.kanji.jlptLevel} · ${currentItem.kanji.theme}`}
                </p>

                <div className="mt-8 flex flex-col items-center">
                  <span className="font-kanji text-[96px] font-normal leading-none text-[var(--text)] sm:text-[120px]">
                    {currentItem.kanji.character}
                  </span>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-[20px] text-[var(--text)]">
                    <span className="font-kanji">{primaryReading}</span>
                    {audioEnabled && (
                      <button
                        type="button"
                        aria-label="Play audio"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          speakJapanese(
                            primaryReading !== '—'
                              ? primaryReading
                              : currentItem.kanji!.character,
                            audioEnabled
                          );
                        }}
                        className="rounded-[var(--radius)] border border-[var(--line)] p-2 text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {extraReadings.length > 0 && (
                    <div className="mt-3 flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => setShowExtraReadings((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[14px] italic text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
                      >
                        <span>Additional readings ({extraReadings.length})</span>
                        {showExtraReadings ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {showExtraReadings && (
                        <p className="mt-2 font-kanji text-[15px] text-[var(--text-muted)]">
                          {extraReadings.join(' / ')}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="mt-8 w-full border-y border-[var(--line)] px-6 py-6">
                    <p className="text-[28px] font-normal leading-snug text-[var(--text)] sm:text-[34px]">
                      {currentItem.kanji.meanings.slice(0, 3).join(', ')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleNext}
                    className="mt-8 flex items-center gap-2 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-7 py-3 text-[15px] font-medium text-[var(--bg)] transition-opacity duration-[var(--duration-feedback)] hover:opacity-90"
                  >
                    <span>Next</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* MODE 1: Handwriting Recall */}
          {currentItem.type === 'handwriting' && currentItem.kanji && (
            <HandwritingCanvas
              key={currentItem.uid}
              kanji={currentItem.kanji}
              stage={
                currentItem.drawingStage ?? (sessionMode === 'learn' ? 1 : 3)
              }
              lockStage={sessionMode === 'learn'}
              progressiveReviewFallback={sessionMode !== 'learn'}
              guideOpacity={guideOpacity}
              skipDrawing={skipDrawing}
              drawHoldKey={drawHoldKey}
              onGuideOpacityChange={onGuideOpacityChange}
              onToggleSkipDrawing={onToggleSkipDrawing}
              onComplete={({ rating, wasCorrect }) =>
                handleHandwritingComplete(currentItem, rating, wasCorrect)
              }
            />
          )}

          {/* MODE 2: Select the correct reading */}
          {currentItem.type === 'kanji_reading' && currentItem.kanji && (
            <div className="text-center">
              <p className="text-[14px] text-[var(--text-muted)]">
                Select the correct reading
              </p>

              <div className="mt-8 flex flex-col items-center">
                <span className="font-kanji text-[88px] font-normal leading-none text-[var(--text)] sm:text-[120px]">
                  {currentItem.kanji.character}
                </span>
                {audioEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      const primary = getKanjiPrimaryReading(currentItem.kanji!);
                      speakJapanese(
                        primary !== '—' ? primary : currentItem.kanji!.character,
                        audioEnabled
                      );
                    }}
                    className="mt-5 flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-1.5 text-[14px] text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>Audio</span>
                  </button>
                )}
              </div>

              <div className="mx-auto mt-10 grid max-w-[600px] grid-cols-1 gap-3 sm:grid-cols-2">
                {choices.map((c) => renderChoiceButton(c))}
              </div>
            </div>
          )}

          {/* MODE 3: Select the correct kanji (2x3 grid, 56px Mincho) */}
          {currentItem.type === 'english_kanji_grid' && currentItem.kanji && (
            <div className="text-center">
              <p className="text-[14px] text-[var(--text-muted)]">
                Select the correct kanji
              </p>

              <p className="mt-6 text-[36px] font-normal leading-tight text-[var(--text)] sm:text-[56px]">
                {currentItem.kanji.meanings.slice(0, 2).join(', ')}
              </p>

              <div className="mx-auto mt-10 grid max-w-[480px] grid-cols-3 gap-3">
                {choices.map((c) => renderChoiceButton(c, true))}
              </div>
            </div>
          )}

          {/* MODE 4: Kanji -> Meaning */}
          {currentItem.type === 'kanji_meaning' && currentItem.kanji && (
            <div className="text-center">
              <p className="text-[14px] text-[var(--text-muted)]">
                Select the meaning
              </p>

              <div className="mt-8 flex justify-center">
                <span className="font-kanji text-[88px] font-normal leading-none text-[var(--text)] sm:text-[120px]">
                  {currentItem.kanji.character}
                </span>
              </div>

              <div className="mx-auto mt-10 grid max-w-[600px] grid-cols-1 gap-3 sm:grid-cols-2">
                {choices.map((c) => renderChoiceButton(c))}
              </div>
            </div>
          )}

          {/* MODE 5: Vocabulary Recognition */}
          {currentItem.type === 'vocab_recognition' && currentItem.word && (
            <div className="text-center">
              <p className="text-[14px] text-[var(--text-muted)]">
                Select the word meaning
              </p>

              <div className="mt-8 flex flex-col items-center">
                <div className="font-kanji text-[56px] font-normal leading-tight text-[var(--text)]">
                  {showFurigana ? (
                    <ruby>
                      {currentItem.word.expression}
                      <rt className="text-[16px] text-[var(--text-muted)]">
                        {currentItem.word.reading}
                      </rt>
                    </ruby>
                  ) : (
                    currentItem.word.expression
                  )}
                </div>
                {audioEnabled && (
                  <button
                    type="button"
                    onClick={() => speakJapanese(currentItem.word!.expression, audioEnabled)}
                    className="mt-5 flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-1.5 text-[14px] text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>Audio</span>
                  </button>
                )}
              </div>

              <div className="mx-auto mt-10 grid max-w-[600px] grid-cols-1 gap-3 sm:grid-cols-2">
                {choices.map((c) => renderChoiceButton(c))}
              </div>
            </div>
          )}

          {/* Post-answer feedback strip */}
          {currentItem.type !== 'handwriting' &&
            currentItem.type !== 'kanji_intro' &&
            answerState !== 'idle' && (
              <div className="mx-auto mt-8 flex max-w-[600px] items-center justify-between rounded-[var(--radius)] bg-[var(--surface)] px-5 py-4">
                <div className="flex items-center gap-2.5">
                  {answerState === 'correct' ? (
                    <>
                      <Check className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                      <span className="text-[14px] font-medium text-[var(--accent)]">
                        Correct
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 text-[var(--error)]" aria-hidden="true" />
                      <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--error)]">
                        <span>Incorrect</span>
                        <span aria-hidden="true">·</span>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Re-queued</span>
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleNext}
                  className="rounded-[var(--radius)] bg-[var(--text)] px-5 py-2 text-[14px] font-medium text-[var(--bg)] transition-opacity duration-[var(--duration-feedback)] hover:opacity-90"
                >
                  Next (Enter)
                </button>
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
