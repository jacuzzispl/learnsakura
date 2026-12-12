import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eraser,
  HelpCircle,
  RotateCcw,
  Shuffle,
  Volume2,
} from 'lucide-react';
import {
  ALL_KANA_ENTRIES,
  BASIC_ROWS,
  COMBO_ROWS,
  COMBO_ROW_META,
  DAKUTEN_ROW_META,
  HIRAGANA_ENTRIES,
  KATAKANA_ENTRIES,
  MAIN_ROW_META,
  VOICED_ROWS,
  isKanaAnswerMatch,
  type KanaEntry,
  type KanaRowMeta,
  type KanaScript,
} from '../data/kanaData.ts';
import { speakJapanese } from './LessonView.tsx';

interface KanaViewProps {
  audioEnabled: boolean;
  skipDrawing: boolean;
  drawHoldKey: string;
  onBack: () => void;
}

type PracticeScriptFilter = 'hiragana' | 'katakana' | 'both';

interface PracticeGridItem {
  uid: string;
  entry: KanaEntry;
  input: string;
  status: 'idle' | 'wrong' | 'correct' | 'revealed';
  hadMistake: boolean;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function toSvgPoint(
  svgEl: SVGSVGElement | null,
  clientX: number,
  clientY: number
): { x: number; y: number } | null {
  if (!svgEl) return null;
  const ctm = typeof svgEl.getScreenCTM === 'function' ? svgEl.getScreenCTM() : null;
  if (ctm && typeof DOMPoint !== 'undefined') {
    try {
      const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
      return {
        x: Math.max(0, Math.min(109, pt.x)),
        y: Math.max(0, Math.min(109, pt.y)),
      };
    } catch {
      // Fallback below
    }
  }
  const rect = svgEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    x: Math.max(0, Math.min(109, ((clientX - rect.left) / rect.width) * 109)),
    y: Math.max(0, Math.min(109, ((clientY - rect.top) / rect.height) * 109)),
  };
}

function pointsToPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} l 0.1 0.1`;
  return pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

export const KanaView: React.FC<KanaViewProps> = ({
  audioEnabled,
  skipDrawing,
  drawHoldKey,
  onBack,
}) => {
  const [tab, setTab] = useState<'practice' | 'charts'>('practice');

  // Selector state matching reference layout (Practice Hiragana / Katakana / All Kana + 3 columns)
  const [practiceScript, setPracticeScript] = useState<PracticeScriptFilter>('hiragana');
  const [selectedRows, setSelectedRows] = useState<string[]>(() => [...BASIC_ROWS]);
  const [practiceStarted, setPracticeStarted] = useState(false);

  // Active Grid Practice state (matching card grid screenshot)
  const [gridItems, setGridItems] = useState<PracticeGridItem[]>([]);
  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Reference Charts state
  const [chartScript, setChartScript] = useState<KanaScript>('hiragana');
  const [chartGroup, setChartGroup] = useState<'basic' | 'voiced' | 'combo'>('basic');
  const [selectedKana, setSelectedKana] = useState<KanaEntry | null>(
    HIRAGANA_ENTRIES[0] ?? null
  );

  // Freehand kana scratchpad state (used in chart inspection)
  const [strokes, setStrokes] = useState<string[]>([]);
  const [activePoints, setActivePoints] = useState<Array<{ x: number; y: number }>>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const isDrawingRef = useRef(false);
  const keyDrawingRef = useRef(false);
  const rawPtsRef = useRef<Array<{ x: number; y: number }>>([]);
  const lastCursorRef = useRef<{ x: number; y: number } | null>(null);

  const normalizedHoldKey = (drawHoldKey || 'd').slice(0, 1).toLowerCase();

  const clearPad = useCallback(() => {
    setStrokes([]);
    setActivePoints([]);
    rawPtsRef.current = [];
  }, []);

  useEffect(() => {
    clearPad();
  }, [selectedKana, clearPad]);

  const finishStroke = useCallback(() => {
    if (!isDrawingRef.current && !keyDrawingRef.current) return;
    isDrawingRef.current = false;
    keyDrawingRef.current = false;
    const pts = rawPtsRef.current;
    rawPtsRef.current = [];
    setActivePoints([]);
    if (pts.length >= 2) {
      setStrokes((prev) => [...prev, pointsToPath(pts)]);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() !== normalizedHoldKey) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT')
      ) {
        return;
      }
      if (!svgRef.current) return;
      keyDrawingRef.current = true;
      rawPtsRef.current = [];
      if (lastCursorRef.current) {
        const pt = toSvgPoint(svgRef.current, lastCursorRef.current.x, lastCursorRef.current.y);
        if (pt) {
          rawPtsRef.current = [pt];
          setActivePoints([pt]);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== normalizedHoldKey) return;
      if (keyDrawingRef.current) finishStroke();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', finishStroke);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', finishStroke);
    };
  }, [normalizedHoldKey, finishStroke]);

  // Row selection helpers for the 3-column selector
  const selectedRowSet = useMemo(() => new Set(selectedRows), [selectedRows]);

  const allMainSelected = BASIC_ROWS.every((r) => selectedRowSet.has(r));
  const allDakutenSelected = VOICED_ROWS.every((r) => selectedRowSet.has(r));
  const allComboSelected = COMBO_ROWS.every((r) => selectedRowSet.has(r));

  const toggleSingleRow = (rowKey: string) => {
    setSelectedRows((prev) =>
      prev.includes(rowKey) ? prev.filter((r) => r !== rowKey) : [...prev, rowKey]
    );
  };

  const toggleGroupRows = (groupRows: readonly string[], currentlyAllSelected: boolean) => {
    setSelectedRows((prev) => {
      if (currentlyAllSelected) {
        return prev.filter((r) => !groupRows.includes(r));
      }
      const next = new Set(prev);
      for (const r of groupRows) next.add(r);
      return Array.from(next);
    });
  };

  const formatRowButtonLabel = (meta: KanaRowMeta) => {
    if (practiceScript === 'hiragana') {
      return `${meta.hiraganaLabel}/${meta.romaji}`;
    }
    if (practiceScript === 'katakana') {
      return `${meta.katakanaLabel}/${meta.romaji}`;
    }
    return `${meta.hiraganaLabel}・${meta.katakanaLabel}/${meta.romaji}`;
  };

  const practicePool = useMemo(() => {
    return ALL_KANA_ENTRIES.filter((entry) => {
      if (practiceScript !== 'both' && entry.script !== practiceScript) return false;
      return selectedRowSet.has(entry.row);
    });
  }, [practiceScript, selectedRowSet]);

  const startPracticeGrid = useCallback(() => {
    if (practicePool.length === 0) return;
    const timestamp = Date.now();
    const shuffled = shuffle(practicePool).map((entry, idx) => ({
      uid: `kana-grid-${entry.script}-${entry.kana}-${idx}-${timestamp}`,
      entry,
      input: '',
      status: 'idle' as const,
      hadMistake: false,
    }));
    setGridItems(shuffled);
    setFocusedUid(shuffled[0]?.uid ?? null);
    setPracticeStarted(true);
    setTab('practice');

    requestAnimationFrame(() => {
      const firstUid = shuffled[0]?.uid;
      if (firstUid && inputRefs.current[firstUid]) {
        inputRefs.current[firstUid]?.focus();
      }
    });
  }, [practicePool]);

  const focusNextPendingCard = useCallback((items: PracticeGridItem[], afterUid: string) => {
    const currentIdx = items.findIndex((it) => it.uid === afterUid);
    const ordered = [
      ...items.slice(currentIdx + 1),
      ...items.slice(0, Math.max(0, currentIdx)),
    ];
    const nextPending = ordered.find(
      (it) => it.status !== 'correct' && it.status !== 'revealed'
    );
    if (nextPending) {
      setFocusedUid(nextPending.uid);
      requestAnimationFrame(() => {
        inputRefs.current[nextPending.uid]?.focus();
      });
    } else {
      setFocusedUid(null);
    }
  }, []);

  const submitCardInput = useCallback(
    (uid: string) => {
      const target = gridItems.find((it) => it.uid === uid);
      if (!target || target.status === 'correct' || target.status === 'revealed') return;
      const trimmed = target.input.trim();
      if (!trimmed) return;

      const matched = isKanaAnswerMatch(target.entry, trimmed);
      if (matched) {
        if (audioEnabled) {
          speakJapanese(target.entry.kana, true);
        }
        const updated = gridItems.map((it) =>
          it.uid === uid
            ? { ...it, status: 'correct' as const, input: target.entry.romaji }
            : it
        );
        setGridItems(updated);
        focusNextPendingCard(updated, uid);
      } else {
        const updated = gridItems.map((it) =>
          it.uid === uid
            ? { ...it, status: 'wrong' as const, hadMistake: true, input: '' }
            : it
        );
        setGridItems(updated);
        requestAnimationFrame(() => {
          inputRefs.current[uid]?.focus();
        });
      }
    },
    [gridItems, audioEnabled, focusNextPendingCard]
  );

  const revealCardAnswer = useCallback(
    (uid: string) => {
      const target = gridItems.find((it) => it.uid === uid);
      if (!target || target.status === 'correct' || target.status === 'revealed') return;
      if (audioEnabled) {
        speakJapanese(target.entry.kana, true);
      }
      const updated = gridItems.map((it) =>
        it.uid === uid
          ? {
              ...it,
              status: 'revealed' as const,
              hadMistake: true,
              input: target.entry.romaji,
            }
          : it
      );
      setGridItems(updated);
      focusNextPendingCard(updated, uid);
    },
    [gridItems, audioEnabled, focusNextPendingCard]
  );

  const completedCount = useMemo(
    () => gridItems.filter((it) => it.status === 'correct' || it.status === 'revealed').length,
    [gridItems]
  );
  const firstTryCorrectCount = useMemo(
    () => gridItems.filter((it) => it.status === 'correct' && !it.hadMistake).length,
    [gridItems]
  );
  const isGridComplete = practiceStarted && gridItems.length > 0 && completedCount === gridItems.length;
  const accuracyPct =
    completedCount > 0 ? Math.round((firstTryCorrectCount / completedCount) * 100) : 100;

  // Chart derived state
  const chartPool = useMemo(() => {
    const base = chartScript === 'hiragana' ? HIRAGANA_ENTRIES : KATAKANA_ENTRIES;
    return base.filter((e) => e.group === chartGroup);
  }, [chartScript, chartGroup]);

  const chartRowOrder = useMemo(() => {
    if (chartGroup === 'basic') return [...BASIC_ROWS];
    if (chartGroup === 'voiced') return [...VOICED_ROWS];
    return [...COMBO_ROWS];
  }, [chartGroup]);

  const chartCols = chartGroup === 'combo' ? [0, 2, 4] : [0, 1, 2, 3, 4];

  return (
    <div className="mx-auto max-w-[1160px] px-6 pb-20 pt-8 md:px-14">
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 text-[14px] text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Dashboard</span>
          </button>
          <h1 className="text-[28px] font-normal text-[var(--text)]">
            Kana
          </h1>
        </div>

        <div className="flex items-center gap-6 text-[15px]">
          <button
            type="button"
            onClick={() => setTab('practice')}
            className={`transition-colors ${
              tab === 'practice'
                ? 'text-[var(--text)] underline decoration-[var(--accent)] underline-offset-8'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            Practice
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('charts');
              setPracticeStarted(false);
            }}
            className={`transition-colors ${
              tab === 'charts'
                ? 'text-[var(--text)] underline decoration-[var(--accent)] underline-offset-8'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            Charts
          </button>
        </div>
      </div>

      {/* TAB 1A: Practice Selector */}
      {tab === 'practice' && !practiceStarted && (
        <div className="mt-8">
          {/* Top script bar: Practice Hiragana | Practice Katakana + full-width All Kana */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPracticeScript('hiragana')}
                className={`rounded-[var(--radius)] border py-3 text-[16px] transition-colors ${
                  practiceScript === 'hiragana'
                    ? 'border-[var(--accent)] bg-[var(--accent)] font-medium text-[var(--bg)]'
                    : 'border-[var(--line-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]'
                }`}
              >
                Practice Hiragana
              </button>
              <button
                type="button"
                onClick={() => setPracticeScript('katakana')}
                className={`rounded-[var(--radius)] border py-3 text-[16px] transition-colors ${
                  practiceScript === 'katakana'
                    ? 'border-[var(--accent)] bg-[var(--accent)] font-medium text-[var(--bg)]'
                    : 'border-[var(--line-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]'
                }`}
              >
                Practice Katakana
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPracticeScript('both')}
              className={`w-full rounded-[var(--radius)] border py-2.5 text-[15px] transition-colors ${
                practiceScript === 'both'
                  ? 'border-[var(--accent)] bg-[var(--accent)] font-medium text-[var(--bg)]'
                  : 'border-[var(--line-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]'
              }`}
            >
              All Kana
            </button>
          </div>

          {/* 3-Column Kana Group Selector */}
          <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
            {/* Column 1: Main Kana */}
            <div>
              <h2 className="mb-4 text-center text-[22px] font-normal text-[var(--text)]">
                Main Kana
              </h2>
              <button
                type="button"
                onClick={() => toggleGroupRows(BASIC_ROWS, allMainSelected)}
                className={`mb-3 w-full rounded-[var(--radius)] border py-2.5 text-[14px] transition-colors ${
                  allMainSelected
                    ? 'border-[var(--accent)] bg-[var(--surface-2)] text-[var(--accent)]'
                    : 'border-[var(--line-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]'
                }`}
              >
                Select all Main
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                {MAIN_ROW_META.map((meta) => {
                  const active = selectedRowSet.has(meta.row);
                  return (
                    <button
                      key={meta.row}
                      type="button"
                      onClick={() => toggleSingleRow(meta.row)}
                      className={`rounded-[var(--radius)] border px-3 py-2.5 text-[15px] transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--surface-2)] text-[var(--text)]'
                          : 'border-[var(--line)] bg-[var(--surface)]/40 text-[var(--text-muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)]'
                      }`}
                    >
                      <span className="font-kanji">{formatRowButtonLabel(meta)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column 2: Dakuten Kana */}
            <div>
              <h2 className="mb-4 text-center text-[22px] font-normal text-[var(--text)]">
                Dakuten Kana
              </h2>
              <button
                type="button"
                onClick={() => toggleGroupRows(VOICED_ROWS, allDakutenSelected)}
                className={`mb-3 w-full rounded-[var(--radius)] border py-2.5 text-[14px] transition-colors ${
                  allDakutenSelected
                    ? 'border-[var(--accent)] bg-[var(--surface-2)] text-[var(--accent)]'
                    : 'border-[var(--line-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]'
                }`}
              >
                Select all Dakuten
              </button>

              <div className="grid grid-cols-1 gap-2.5">
                {DAKUTEN_ROW_META.map((meta) => {
                  const active = selectedRowSet.has(meta.row);
                  return (
                    <button
                      key={meta.row}
                      type="button"
                      onClick={() => toggleSingleRow(meta.row)}
                      className={`rounded-[var(--radius)] border px-3 py-2.5 text-[15px] transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--surface-2)] text-[var(--text)]'
                          : 'border-[var(--line)] bg-[var(--surface)]/40 text-[var(--text-muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)]'
                      }`}
                    >
                      <span className="font-kanji">{formatRowButtonLabel(meta)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column 3: Combination Kana */}
            <div>
              <h2 className="mb-4 text-center text-[22px] font-normal text-[var(--text)]">
                Combination Kana
              </h2>
              <button
                type="button"
                onClick={() => toggleGroupRows(COMBO_ROWS, allComboSelected)}
                className={`mb-3 w-full rounded-[var(--radius)] border py-2.5 text-[14px] transition-colors ${
                  allComboSelected
                    ? 'border-[var(--accent)] bg-[var(--surface-2)] text-[var(--accent)]'
                    : 'border-[var(--line-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]'
                }`}
              >
                Select all Combinations
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                {COMBO_ROW_META.map((meta) => {
                  const active = selectedRowSet.has(meta.row);
                  return (
                    <button
                      key={meta.row}
                      type="button"
                      onClick={() => toggleSingleRow(meta.row)}
                      className={`rounded-[var(--radius)] border px-3 py-2.5 text-[15px] transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--surface-2)] text-[var(--text)]'
                          : 'border-[var(--line)] bg-[var(--surface)]/40 text-[var(--text-muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)]'
                      }`}
                    >
                      <span className="font-kanji">{formatRowButtonLabel(meta)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Start Action Bar */}
          <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-[var(--line)] pt-6 sm:flex-row">
            <div className="flex flex-wrap items-center gap-4 text-[14px] italic text-[var(--text-muted)]">
              <span className="tabular-nums">{practicePool.length} kana selected</span>
              {selectedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedRows([])}
                  className="underline underline-offset-4 hover:text-[var(--text)]"
                >
                  Clear selection
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={practicePool.length === 0}
              onClick={startPracticeGrid}
              className="w-full rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-8 py-3 text-[15px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              {practicePool.length === 0
                ? 'Select at least one row'
                : `Start practice (${practicePool.length})`}
            </button>
          </div>
        </div>
      )}

      {/* TAB 1B: Active Card Grid Practice */}
      {tab === 'practice' && practiceStarted && (
        <div className="mt-8">
          {/* Practice Toolbar */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
            <button
              type="button"
              onClick={() => setPracticeStarted(false)}
              className="flex items-center gap-1.5 text-[14px] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Change rows</span>
            </button>

            <div className="flex flex-wrap items-center gap-5 text-[14px] italic text-[var(--text-muted)]">
              <span>Type romaji and press Enter or Space</span>
              <span className="not-italic tabular-nums text-[var(--text)]">
                {completedCount} / {gridItems.length}
              </span>
              {completedCount > 0 && (
                <span className="not-italic tabular-nums text-[var(--accent)]">
                  {accuracyPct}% accuracy
                </span>
              )}
              <button
                type="button"
                onClick={startPracticeGrid}
                className="flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--line-strong)] px-3 py-1.5 not-italic text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Shuffle</span>
              </button>
            </div>
          </div>

          {/* Completion Summary Banner */}
          {isGridComplete && (
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] px-6 py-5">
              <div>
                <h2 className="text-[22px] font-normal text-[var(--text)]">
                  Practice complete
                </h2>
                <p className="mt-1 text-[14px] italic text-[var(--text-muted)] tabular-nums">
                  {firstTryCorrectCount} of {gridItems.length} correct on first try ({accuracyPct}%)
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPracticeStarted(false)}
                  className="rounded-[var(--radius)] border border-[var(--line-strong)] px-4 py-2 text-[14px] text-[var(--text)] hover:bg-[var(--surface-2)]"
                >
                  Change rows
                </button>
                <button
                  type="button"
                  onClick={startPracticeGrid}
                  className="flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-5 py-2 text-[14px] font-medium text-[var(--bg)] hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Practice again</span>
                </button>
              </div>
            </div>
          )}

          {/* Shuffled Card Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
            {gridItems.map((item) => {
              const isFocused = focusedUid === item.uid;
              const isDone = item.status === 'correct' || item.status === 'revealed';
              const isWrong = item.status === 'wrong';

              let cardBorder = 'border-[var(--line)] bg-[var(--surface)]';
              if (item.status === 'correct') {
                cardBorder = 'border-[var(--accent)]/50 bg-[var(--surface)]/55';
              } else if (item.status === 'revealed') {
                cardBorder = 'border-[var(--line-strong)] bg-[var(--surface)]/45';
              } else if (isWrong) {
                cardBorder = 'border-[var(--error)] bg-[var(--surface-2)]';
              } else if (isFocused) {
                cardBorder = 'border-[var(--accent)] bg-[var(--surface-2)] ring-1 ring-[var(--accent)]/40';
              }

              return (
                <div
                  key={item.uid}
                  onClick={() => {
                    if (!isDone) {
                      setFocusedUid(item.uid);
                      inputRefs.current[item.uid]?.focus();
                    } else if (audioEnabled) {
                      speakJapanese(item.entry.kana, true);
                    }
                  }}
                  className={`relative flex flex-col items-center justify-between rounded-[var(--radius)] border px-3 pb-3 pt-4 transition-colors ${cardBorder} ${
                    isDone ? 'cursor-default' : 'cursor-text'
                  }`}
                >
                  {/* Optional reveal button after a wrong attempt */}
                  {isWrong && (
                    <button
                      type="button"
                      title="Reveal answer"
                      aria-label={`Reveal ${item.entry.kana}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        revealCardAnswer(item.uid);
                      }}
                      className="absolute right-1.5 top-1.5 text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {/* Large Kana Glyph */}
                  <div className="flex min-h-[58px] items-center justify-center">
                    <span
                      className={`font-kanji leading-none text-[var(--text)] ${
                        item.entry.kana.length > 1 ? 'text-[34px]' : 'text-[44px]'
                      } ${isDone ? 'opacity-65' : ''}`}
                    >
                      {item.entry.kana}
                    </span>
                  </div>

                  {/* Input / Completed State */}
                  <div className="mt-3 w-full">
                    {isDone ? (
                      <div
                        className={`flex h-9 w-full items-center justify-center gap-1 rounded-[4px] border text-[13.5px] font-medium ${
                          item.status === 'correct'
                            ? 'border-[var(--accent)]/40 bg-[var(--bg)]/60 text-[var(--accent)]'
                            : 'border-[var(--line)] bg-[var(--bg)]/60 text-[var(--text-muted)]'
                        }`}
                      >
                        {item.status === 'correct' && <Check className="h-3.5 w-3.5" />}
                        <span>{item.entry.romaji}</span>
                      </div>
                    ) : (
                      <input
                        ref={(el) => {
                          inputRefs.current[item.uid] = el;
                        }}
                        type="text"
                        value={item.input}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="next"
                        aria-label={`Romaji for ${item.entry.kana}`}
                        onFocus={() => setFocusedUid(item.uid)}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val.endsWith(' ')) {
                            submitCardInput(item.uid);
                            return;
                          }
                          setGridItems((prev) =>
                            prev.map((it) =>
                              it.uid === item.uid
                                ? { ...it, input: val, status: 'idle' }
                                : it
                            )
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            submitCardInput(item.uid);
                          } else if (e.key === '?') {
                            e.preventDefault();
                            revealCardAnswer(item.uid);
                          }
                        }}
                        className="h-9 w-full rounded-[4px] border border-[var(--line-strong)] bg-[var(--bg)] px-2 text-center text-[14.5px] font-medium text-[var(--text)] placeholder-[var(--text-muted)]/40 focus:border-[var(--accent)] focus:outline-none"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Reference Charts */}
      {tab === 'charts' && (
        <div className="mt-8 grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-5 text-[15px]">
                {(['hiragana', 'katakana'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setChartScript(s);
                      const pool = s === 'hiragana' ? HIRAGANA_ENTRIES : KATAKANA_ENTRIES;
                      const match = pool.find((e) => e.group === chartGroup) ?? pool[0];
                      setSelectedKana(match ?? null);
                    }}
                    className={`capitalize transition-colors ${
                      chartScript === s
                        ? 'text-[var(--text)] underline decoration-[var(--accent)] underline-offset-4'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'basic', label: 'Basic' },
                    { id: 'voiced', label: 'Voiced (Dakuten)' },
                    { id: 'combo', label: 'Combinations (Yōon)' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setChartGroup(g.id);
                      const pool =
                        chartScript === 'hiragana' ? HIRAGANA_ENTRIES : KATAKANA_ENTRIES;
                      const first = pool.find((e) => e.group === g.id);
                      if (first) setSelectedKana(first);
                    }}
                    className={`rounded-[var(--radius)] border px-3 py-1 text-[13px] transition-colors ${
                      chartGroup === g.id
                        ? 'border-[var(--accent)] text-[var(--accent)]'
                        : 'border-[var(--line)] text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {chartRowOrder.map((rowKey) => {
                const entries = chartPool.filter((e) => e.row === rowKey);
                return (
                  <div
                    key={rowKey}
                    className={`grid gap-2 ${
                      chartGroup === 'combo' ? 'grid-cols-3' : 'grid-cols-5'
                    }`}
                  >
                    {chartCols.map((colIdx) => {
                      const entry = entries.find((e) => e.colIndex === colIdx);
                      if (!entry) {
                        return (
                          <div
                            key={`${rowKey}-${colIdx}`}
                            className="h-[68px] rounded-[var(--radius)] border border-transparent"
                          />
                        );
                      }
                      const isSel =
                        selectedKana?.kana === entry.kana &&
                        selectedKana?.script === entry.script;
                      return (
                        <button
                          key={entry.kana}
                          type="button"
                          onClick={() => {
                            setSelectedKana(entry);
                            speakJapanese(entry.kana, audioEnabled);
                          }}
                          className={`flex h-[68px] flex-col items-center justify-center rounded-[var(--radius)] border transition-colors ${
                            isSel
                              ? 'border-[var(--accent)] bg-[var(--surface-2)]'
                              : 'border-[var(--line)] bg-[var(--surface)]/50 hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          <span
                            className={`font-kanji leading-none text-[var(--text)] ${
                              entry.kana.length > 1 ? 'text-[22px]' : 'text-[26px]'
                            }`}
                          >
                            {entry.kana}
                          </span>
                          <span className="mt-1 text-[12px] font-medium text-[var(--text-muted)]">
                            {entry.romaji}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right detail & inkstone practice pad */}
          <aside className="lg:col-span-5 lg:sticky lg:top-8">
            {selectedKana && (
              <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]/45 p-6 text-center">
                <p className="text-[14px] italic text-[var(--text-muted)]">
                  {selectedKana.script} ·{' '}
                  {selectedKana.group === 'basic'
                    ? 'basic'
                    : selectedKana.group === 'voiced'
                      ? 'voiced'
                      : 'combination'}
                </p>

                <div className="mt-4 flex items-center justify-center gap-4">
                  <span
                    className={`font-kanji leading-none text-[var(--text)] ${
                      selectedKana.kana.length > 1 ? 'text-[60px]' : 'text-[76px]'
                    }`}
                  >
                    {selectedKana.kana}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-center gap-3">
                  <span className="text-[22px] italic text-[var(--accent)]">
                    {selectedKana.romaji}
                  </span>
                  {audioEnabled && (
                    <button
                      type="button"
                      aria-label="Play audio"
                      onClick={() => speakJapanese(selectedKana.kana, audioEnabled)}
                      className="rounded-[var(--radius)] border border-[var(--line)] p-2 text-[var(--text)] hover:bg-[var(--surface-2)]"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {!skipDrawing && (
                  <div className="mt-6 border-t border-[var(--line)] pt-6">
                    <div className="flex flex-col items-center">
                      <div className="inkstone-pad p-3.5">
                        <div className="inkstone-well relative aspect-square w-[230px] overflow-hidden sm:w-[250px]">
                          <div
                            aria-hidden="true"
                            className="inkstone-grain pointer-events-none absolute inset-0 z-0"
                          />
                          <svg
                            ref={svgRef}
                            viewBox="0 0 109 109"
                            className="relative z-10 h-full w-full cursor-crosshair touch-none select-none bg-transparent"
                            onPointerDown={(e) => {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              isDrawingRef.current = true;
                              const pt = toSvgPoint(svgRef.current, e.clientX, e.clientY);
                              if (pt) {
                                rawPtsRef.current = [pt];
                                setActivePoints([pt]);
                              }
                            }}
                            onPointerMove={(e) => {
                              lastCursorRef.current = { x: e.clientX, y: e.clientY };
                              if (!isDrawingRef.current && !keyDrawingRef.current) return;
                              const pt = toSvgPoint(svgRef.current, e.clientX, e.clientY);
                              if (pt) {
                                rawPtsRef.current = [...rawPtsRef.current, pt];
                                setActivePoints([...rawPtsRef.current]);
                              }
                            }}
                            onPointerUp={finishStroke}
                            onPointerCancel={finishStroke}
                          >
                            <line
                              x1="54.5"
                              y1="0"
                              x2="54.5"
                              y2="109"
                              stroke="var(--line-strong)"
                              strokeOpacity="0.45"
                              strokeWidth="0.55"
                              strokeDasharray="3 3"
                            />
                            <line
                              x1="0"
                              y1="54.5"
                              x2="109"
                              y2="54.5"
                              stroke="var(--line-strong)"
                              strokeOpacity="0.45"
                              strokeWidth="0.55"
                              strokeDasharray="3 3"
                            />

                            <text
                              x="54.5"
                              y="76"
                              textAnchor="middle"
                              fill="var(--text-muted)"
                              fillOpacity="0.2"
                              style={{
                                fontFamily: 'var(--font-kanji)',
                                fontSize: selectedKana.kana.length > 1 ? '44px' : '68px',
                              }}
                            >
                              {selectedKana.kana}
                            </text>

                            {strokes.map((d, i) => (
                              <path
                                key={i}
                                d={d}
                                fill="none"
                                stroke="var(--text)"
                                strokeWidth="4.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            ))}

                            {activePoints.length > 0 && (
                              <path
                                d={pointsToPath(activePoints)}
                                fill="none"
                                stroke="var(--accent)"
                                strokeWidth="4.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            )}
                          </svg>
                        </div>
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={clearPad}
                          className="flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--line)] px-3 py-1.5 text-[13px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                        >
                          <Eraser className="h-3.5 w-3.5" />
                          <span>Clear</span>
                        </button>
                        <span className="text-[13px] italic text-[var(--text-muted)]">
                          Hold {normalizedHoldKey.toUpperCase()} or drag
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setPracticeScript(chartScript);
                    setTab('practice');
                    setPracticeStarted(false);
                  }}
                  className="mt-6 w-full rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-5 py-2.5 text-[15px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
                >
                  Practice {chartScript}
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};