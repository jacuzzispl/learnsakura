import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eraser,
  Eye,
  Lightbulb,
  Play,
  RotateCcw,
  SkipForward,
  Undo2,
} from 'lucide-react';
import {
  computeWritingRating,
  matchStroke,
  parseSvgPathToPolyline,
  smoothPointsToSvgPath,
  type Point,
} from '../lib/handwritingMatcher.ts';
import type { FsrsRating } from '../lib/fsrsEngine.ts';
import type { KanjiItem } from '../types/kanji.ts';

interface HandwritingCanvasProps {
  kanji: KanjiItem;
  stage?: 1 | 2 | 3;
  lockStage?: boolean;
  progressiveReviewFallback?: boolean;
  guideOpacity: number;
  skipDrawing: boolean;
  drawHoldKey?: string;
  onGuideOpacityChange?: (opacity: number) => void;
  onToggleSkipDrawing?: () => void;
  onComplete: (result: {
    rating: FsrsRating;
    mistakes: number;
    hintsUsed: number;
    wasCorrect: boolean;
  }) => void;
}

const CANVAS_VIEWBOX = 109;

export const HandwritingCanvas: React.FC<HandwritingCanvasProps> = ({
  kanji,
  stage: initialStage = 1,
  lockStage = false,
  progressiveReviewFallback = false,
  guideOpacity,
  skipDrawing,
  drawHoldKey = 'd',
  onGuideOpacityChange,
  onToggleSkipDrawing,
  onComplete,
}) => {
  const [stage, setStage] = useState<1 | 2 | 3>(initialStage);
  const [completedStrokes, setCompletedStrokes] = useState<string[]>([]);
  const [currentPoints, setCurrentPoints] = useState<Point[]>([]);
  const [failedStrokePath, setFailedStrokePath] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [attemptsOnStroke, setAttemptsOnStroke] = useState(0);
  const [totalMistakes, setTotalMistakes] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [animatingStrokeIdx, setAnimatingStrokeIdx] = useState<number | null>(null);
  const [replayingAll, setReplayingAll] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const isDrawingRef = useRef(false);
  const keyDrawingRef = useRef(false);
  const rawPointsRef = useRef<Point[]>([]);
  const lastCursorClientRef = useRef<{ x: number; y: number } | null>(null);

  const normalizedHoldKey = (drawHoldKey || 'd').slice(0, 1).toLowerCase();

  useEffect(() => {
    setStage(initialStage);
  }, [initialStage]);

  useEffect(() => {
    setCompletedStrokes([]);
    setCurrentPoints([]);
    setFailedStrokePath(null);
    setFeedbackMsg(null);
    setAttemptsOnStroke(0);
    setTotalMistakes(0);
    setHintsUsed(0);
    setAnimatingStrokeIdx(null);
    setReplayingAll(false);
    isDrawingRef.current = false;
    keyDrawingRef.current = false;
    rawPointsRef.current = [];
  }, [kanji.id, initialStage]);

  const activeStrokeIdx = completedStrokes.length;
  const totalStrokes = kanji.strokesSvg.length;
  const isFinished = activeStrokeIdx >= totalStrokes && totalStrokes > 0;

  // Only Stage 1 shows stroke order numbers & endpoint badges; Stage 2 shows outline only; Stage 3 is blank
  const activeEndpoints = useMemo(() => {
    if (stage !== 1 || activeStrokeIdx >= totalStrokes) return null;
    const poly = parseSvgPathToPolyline(kanji.strokesSvg[activeStrokeIdx], 8);
    if (poly.length === 0) return null;
    return {
      start: poly[0],
      end: poly[poly.length - 1],
    };
  }, [kanji.strokesSvg, activeStrokeIdx, stage, totalStrokes]);

  const isInsideCanvas = useCallback((clientX: number, clientY: number): boolean => {
    const el = svgRef.current;
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  }, []);

  const getLocalPoint = useCallback((clientX: number, clientY: number): Point => {
    const el = svgRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, clientY - rect.top)),
    };
  }, []);

  const toViewBoxPoints = useCallback((pts: Point[]): Point[] => {
    const el = svgRef.current;
    const size = el?.getBoundingClientRect().width || 320;
    const scale = CANVAS_VIEWBOX / size;
    return pts.map((p) => ({ x: p.x * scale, y: p.y * scale }));
  }, []);

  const beginStrokeAt = useCallback(
    (clientX: number, clientY: number) => {
      if (isFinished || replayingAll) return;
      const pt = getLocalPoint(clientX, clientY);
      isDrawingRef.current = true;
      rawPointsRef.current = [pt];
      setCurrentPoints([pt]);
      setFeedbackMsg(null);
      setFailedStrokePath(null);
    },
    [getLocalPoint, isFinished, replayingAll]
  );

  const appendPointAt = useCallback(
    (clientX: number, clientY: number) => {
      if (!isDrawingRef.current) return;
      const pt = getLocalPoint(clientX, clientY);
      const last = rawPointsRef.current[rawPointsRef.current.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.2) {
        rawPointsRef.current.push(pt);
        setCurrentPoints([...rawPointsRef.current]);
      }
    },
    [getLocalPoint]
  );

  const finishStroke = useCallback(() => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    const raw = rawPointsRef.current;
    setCurrentPoints([]);
    rawPointsRef.current = [];

    if (raw.length < 2 || activeStrokeIdx >= totalStrokes) return;

    const el = svgRef.current;
    const canvasSize = el?.getBoundingClientRect().width || 320;
    const expectedPath = kanji.strokesSvg[activeStrokeIdx];
    const match = matchStroke(raw, expectedPath, stage, canvasSize);

    if (match.matched) {
      const nextCompleted = [...completedStrokes, expectedPath];
      setCompletedStrokes(nextCompleted);
      setAttemptsOnStroke(0);
      setFeedbackMsg(null);

      if (nextCompleted.length >= totalStrokes) {
        const passedFirstAttempt = totalMistakes === 0 && hintsUsed === 0;
        const rating = passedFirstAttempt
          ? computeWritingRating(totalMistakes, hintsUsed, totalStrokes)
          : 1;
        window.setTimeout(() => {
          onComplete({
            rating,
            mistakes: totalMistakes,
            hintsUsed,
            wasCorrect: passedFirstAttempt,
          });
        }, passedFirstAttempt ? 480 : 850);
      }
    } else {
      const vbPts = toViewBoxPoints(raw);
      setFailedStrokePath(smoothPointsToSvgPath(vbPts));
      window.setTimeout(() => setFailedStrokePath(null), 550);

      const nextAttempts = attemptsOnStroke + 1;
      setAttemptsOnStroke(nextAttempts);
      setTotalMistakes((m) => m + 1);

      // Progressive fallback inside a single review question:
      // blank (3) -> first wrong shows outline (2) -> second wrong shows stroke order (1)
      let fallbackNotice: string | null = null;
      if (progressiveReviewFallback) {
        if (stage === 3) {
          setStage(2);
          fallbackNotice = 'Stroke outline revealed — try again.';
        } else if (stage === 2) {
          setStage(1);
          fallbackNotice = 'Stroke order revealed — follow the guides.';
        }
      }

      if (nextAttempts >= 3) {
        setFeedbackMsg(fallbackNotice ?? 'Stroke revealed — continue with the next stroke.');
        const nextCompleted = [...completedStrokes, expectedPath];
        setCompletedStrokes(nextCompleted);
        setAttemptsOnStroke(0);

        if (nextCompleted.length >= totalStrokes) {
          const rating = computeWritingRating(
            totalMistakes + 1,
            hintsUsed,
            totalStrokes
          );
          window.setTimeout(() => {
            onComplete({
              rating,
              mistakes: totalMistakes + 1,
              hintsUsed,
              wasCorrect: false,
            });
          }, 550);
        }
      } else {
        const reasonLabel =
          fallbackNotice ??
          (match.reason === 'wrong_direction'
            ? 'Check stroke direction (follow start-to-end).'
            : match.reason === 'wrong_position'
              ? 'Check stroke order and grid placement.'
              : match.reason === 'too_short'
                ? 'Stroke too short — draw smoothly.'
                : 'Shape off — try matching the stroke curve.');
        setFeedbackMsg(reasonLabel);
      }
    }
  }, [
    activeStrokeIdx,
    attemptsOnStroke,
    completedStrokes,
    hintsUsed,
    kanji.strokesSvg,
    onComplete,
    progressiveReviewFallback,
    stage,
    toViewBoxPoints,
    totalMistakes,
    totalStrokes,
  ]);

  // Hold-key trackpad drawing (default 'd', configurable in Settings)
  useEffect(() => {
    if (skipDrawing) return;

    const onWindowMouseMove = (e: MouseEvent) => {
      lastCursorClientRef.current = { x: e.clientX, y: e.clientY };
      if (!keyDrawingRef.current) return;
      if (isFinished || replayingAll) return;

      if (!isDrawingRef.current) {
        if (isInsideCanvas(e.clientX, e.clientY)) {
          beginStrokeAt(e.clientX, e.clientY);
        }
      } else {
        appendPointAt(e.clientX, e.clientY);
      }
    };

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key.toLowerCase() !== normalizedHoldKey) return;

      keyDrawingRef.current = true;
      const pos = lastCursorClientRef.current;
      if (pos && isInsideCanvas(pos.x, pos.y) && !isDrawingRef.current) {
        beginStrokeAt(pos.x, pos.y);
      }
    };

    const onWindowKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== normalizedHoldKey) return;
      if (keyDrawingRef.current) {
        keyDrawingRef.current = false;
        finishStroke();
      }
    };

    const onWindowBlur = () => {
      if (keyDrawingRef.current) {
        keyDrawingRef.current = false;
        finishStroke();
      }
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('keyup', onWindowKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('keyup', onWindowKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    appendPointAt,
    beginStrokeAt,
    finishStroke,
    isFinished,
    isInsideCanvas,
    normalizedHoldKey,
    replayingAll,
    skipDrawing,
  ]);

  // Enter key continues when drawing is skipped
  useEffect(() => {
    if (!skipDrawing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (active && active.tagName === 'BUTTON') return;
      e.preventDefault();
      onComplete({ rating: 3, mistakes: 0, hintsUsed: 0, wasCorrect: true });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skipDrawing, onComplete]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isFinished || replayingAll) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    beginStrokeAt(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    lastCursorClientRef.current = { x: e.clientX, y: e.clientY };
    if (!isDrawingRef.current) return;
    e.preventDefault();
    appendPointAt(e.clientX, e.clientY);
  };

  const handleHint = () => {
    if (isFinished) return;
    setHintsUsed((h) => h + 1);
    setAnimatingStrokeIdx(activeStrokeIdx);
    window.setTimeout(() => setAnimatingStrokeIdx(null), 900);
  };

  const handleReplayAll = () => {
    if (replayingAll || totalStrokes === 0) return;
    setReplayingAll(true);
    let idx = 0;
    const step = () => {
      if (idx >= totalStrokes) {
        setAnimatingStrokeIdx(null);
        setReplayingAll(false);
        return;
      }
      setAnimatingStrokeIdx(idx);
      idx += 1;
      window.setTimeout(step, 520);
    };
    step();
  };

  const handleUndo = () => {
    if (completedStrokes.length === 0) return;
    setCompletedStrokes((prev) => prev.slice(0, -1));
    setAttemptsOnStroke(0);
    setFeedbackMsg(null);
  };

  const handleClear = () => {
    setCompletedStrokes([]);
    setAttemptsOnStroke(0);
    setFeedbackMsg(null);
  };

  const liveUserPath = useMemo(
    () => smoothPointsToSvgPath(toViewBoxPoints(currentPoints)),
    [currentPoints, toViewBoxPoints]
  );

  if (skipDrawing) {
    return (
      <div className="flex flex-col items-center justify-center rounded-[var(--radius)] bg-[var(--surface)] p-8 text-center">
        <p className="font-kanji text-[88px] leading-none text-[var(--text)] sm:text-[120px]">
          {kanji.character}
        </p>
        <p className="mt-5 text-[20px] font-normal text-[var(--text)]">
          {kanji.meanings.join(', ')}
        </p>
        <p className="mt-1 text-[16px] text-[var(--text-muted)]">
          {[...kanji.kunyomi, ...kanji.onyomi].join(' / ')} · Drawing skipped
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {onToggleSkipDrawing && (
            <button
              type="button"
              onClick={onToggleSkipDrawing}
              className="rounded-[var(--radius)] bg-[var(--surface-2)] px-4 py-2 text-[14px] font-medium text-[var(--text)] transition-opacity hover:opacity-90"
            >
              Enable drawing canvas
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onComplete({ rating: 3, mistakes: 0, hintsUsed: 0, wasCorrect: true })
            }
            className="flex items-center gap-2 rounded-[var(--radius)] bg-[var(--text)] px-5 py-2 text-[14px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            <SkipForward className="h-4 w-4" />
            <span>Continue</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      {/* Stage indicator (locked in Learn and progressive Review sessions) */}
      {lockStage || progressiveReviewFallback ? (
        <div className="mb-5 border-b border-[var(--line)] pb-2.5 text-[14px] italic text-[var(--text-muted)]">
          {stage === 1
            ? 'Outline & stroke order'
            : stage === 2
              ? 'Outline only — no stroke order'
              : 'Blank canvas — draw from memory'}
        </div>
      ) : (
        <div className="mb-5 flex items-center gap-4 border-b border-[var(--line)]">
          {([
            { id: 1, label: 'Guided' },
            { id: 2, label: 'Assisted' },
            { id: 3, label: 'Recall' },
          ] as const).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStage(s.id)}
              className={`pb-2.5 text-[14px] font-medium whitespace-nowrap shrink-0 transition-colors duration-[var(--duration-feedback)] ${
                stage === s.id
                  ? 'border-b-2 border-[var(--accent)] -mb-px text-[var(--text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {/* Prompt Header */}
      <div className="mb-5 text-center">
        <h2 className="text-[34px] font-normal text-[var(--text)]">
          {kanji.meanings.slice(0, 2).join(', ')}
        </h2>
        <p className="mt-1 text-[17px] italic text-[var(--text-muted)]">
          {[...kanji.kunyomi.slice(0, 2), ...kanji.onyomi.slice(0, 2)].join(' / ')}
          <span className="ml-2 text-[14px] tabular-nums">
            · {Math.min(activeStrokeIdx + 1, totalStrokes)} / {totalStrokes}
          </span>
        </p>
      </div>

      {/* Centered 4-Quadrant Canvas Box */}
      <div className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
        <div className="relative h-[290px] w-[290px] sm:h-[330px] sm:w-[330px]">
          <svg
            ref={svgRef}
            viewBox="0 0 109 109"
            style={{ touchAction: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className="h-full w-full cursor-crosshair select-none rounded-[var(--radius)] bg-[var(--bg)]"
          >
            {/* 4-Quadrant Kanji Practice Grid */}
            <line
              x1="54.5"
              y1="0"
              x2="54.5"
              y2="109"
              stroke="var(--line)"
              strokeWidth="0.6"
              strokeDasharray="2.5 2.5"
            />
            <line
              x1="0"
              y1="54.5"
              x2="109"
              y2="54.5"
              stroke="var(--line)"
              strokeWidth="0.6"
              strokeDasharray="2.5 2.5"
            />
            <line
              x1="0"
              y1="0"
              x2="109"
              y2="109"
              stroke="var(--line)"
              strokeOpacity="0.45"
              strokeWidth="0.4"
            />
            <line
              x1="109"
              y1="0"
              x2="0"
              y2="109"
              stroke="var(--line)"
              strokeOpacity="0.45"
              strokeWidth="0.4"
            />

            {/* Guide Outline (Stage 1 & Stage 2 only) */}
            {stage !== 3 &&
              kanji.strokesSvg.map((d, idx) => (
                <path
                  key={`guide-${idx}`}
                  d={d}
                  fill="none"
                  stroke="var(--text)"
                  strokeOpacity={guideOpacity}
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

            {/* Animated Hint / Replay Stroke */}
            {animatingStrokeIdx !== null && kanji.strokesSvg[animatingStrokeIdx] && (
              <path
                d={kanji.strokesSvg[animatingStrokeIdx]}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="220"
                className="animate-stroke-draw"
              />
            )}

            {/* Completed Validated Strokes */}
            {completedStrokes.map((d, idx) => (
              <path
                key={`done-${idx}`}
                d={d}
                fill="none"
                stroke="var(--text)"
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Failed Stroke (Shake & Fade) */}
            {failedStrokePath && (
              <path
                d={failedStrokePath}
                fill="none"
                stroke="var(--error)"
                strokeWidth="4.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-stroke-shake"
              />
            )}

            {/* Live Active Ink Stroke (pink while drawing, turns white once validated) */}
            {liveUserPath && (
              <path
                d={liveUserPath}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Start Badge & Distinct End Target Indicator (Stage 1 only) */}
            {stage === 1 && activeEndpoints && (
              <g pointerEvents="none">
                <circle
                  cx={activeEndpoints.end.x}
                  cy={activeEndpoints.end.y}
                  r="3.2"
                  fill="var(--bg)"
                  stroke="var(--accent)"
                  strokeWidth="1.4"
                />
                <circle
                  cx={activeEndpoints.end.x}
                  cy={activeEndpoints.end.y}
                  r="1.15"
                  fill="var(--text)"
                />
                <circle
                  cx={activeEndpoints.start.x}
                  cy={activeEndpoints.start.y}
                  r="4.2"
                  fill="var(--accent)"
                />
                <text
                  x={activeEndpoints.start.x}
                  y={activeEndpoints.start.y + 1.5}
                  textAnchor="middle"
                  fontSize="4.4"
                  fontWeight="500"
                  fill="var(--bg)"
                >
                  {activeStrokeIdx + 1}
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Feedback Line */}
        <div className="mt-3 min-h-[20px] text-center text-[12px]">
          {isFinished ? (
            totalMistakes === 0 && hintsUsed === 0 ? (
              <span className="font-medium text-[var(--accent)]">
                Complete · first-try pass
              </span>
            ) : (
              <span className="font-medium text-[var(--error)]">
                {totalMistakes} mistake{totalMistakes === 1 ? '' : 's'} — will revisit before advancing
              </span>
            )
          ) : feedbackMsg ? (
            <span className="text-[var(--error)]">{feedbackMsg}</span>
          ) : (
            <span className="text-[var(--text-muted)] tabular-nums">
              Stroke {activeStrokeIdx + 1} · Hold {normalizedHoldKey.toUpperCase()} on trackpad or drag
            </span>
          )}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleHint}
          className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
        >
          <Lightbulb className="h-3.5 w-3.5" />
          <span>Hint</span>
        </button>

        <button
          type="button"
          onClick={handleReplayAll}
          className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Replay</span>
        </button>

        <button
          type="button"
          onClick={handleUndo}
          disabled={completedStrokes.length === 0}
          className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>Undo</span>
        </button>

        <button
          type="button"
          onClick={handleClear}
          className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
        >
          <Eraser className="h-3.5 w-3.5" />
          <span>Clear</span>
        </button>

        {stage !== 3 && onGuideOpacityChange && (
          <label className="flex items-center gap-2 rounded-[var(--radius)] bg-[var(--surface)] px-3 py-2 text-[14px] text-[var(--text-muted)]">
            <Eye className="h-3.5 w-3.5" />
            <span>Guide</span>
            <input
              type="range"
              min="0.08"
              max="0.55"
              step="0.05"
              value={guideOpacity}
              onChange={(e) => onGuideOpacityChange(parseFloat(e.target.value))}
              className="w-16 accent-[var(--accent)]"
            />
          </label>
        )}

        {onToggleSkipDrawing && (
          <button
            type="button"
            onClick={onToggleSkipDrawing}
            className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[14px] text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Skip</span>
          </button>
        )}
      </div>
    </div>
  );
};
