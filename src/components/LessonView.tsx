import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  PenTool,
  Play,
  Save,
  Volume2,
} from 'lucide-react';
import type { SkillRecord } from '../lib/fsrsEngine.ts';
import {
  getKanjiMasteryStatus,
  type KanjiItem,
  type SentenceItem,
  type WordItem,
} from '../types/kanji.ts';

interface LessonViewProps {
  kanji: KanjiItem;
  allKanji: KanjiItem[];
  words: WordItem[];
  sentences: SentenceItem[];
  skills: SkillRecord[];
  showFurigana: boolean;
  audioEnabled: boolean;
  lessonQueue?: KanjiItem[];
  lessonIndex?: number;
  onToggleFurigana: () => void;
  onBack: () => void;
  onMarkLearned: (kanjiId: number) => void;
  onNextInQueue?: () => void;
  onPracticeWriting: (kanji: KanjiItem) => void;
  onSaveMnemonic: (kanjiId: number, note: string) => void;
}

export function speakJapanese(text: string, audioEnabled = true) {
  if (!audioEnabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'ja-JP';
  utter.rate = 0.85;
  window.speechSynthesis.speak(utter);
}

export const LessonView: React.FC<LessonViewProps> = ({
  kanji,
  allKanji,
  words,
  sentences,
  skills,
  showFurigana,
  audioEnabled,
  lessonQueue,
  lessonIndex = 0,
  onToggleFurigana,
  onBack,
  onMarkLearned,
  onNextInQueue,
  onPracticeWriting,
  onSaveMnemonic,
}) => {
  const existingNote = useMemo(() => {
    const found = skills.find(
      (s) =>
        s.itemType === 'kanji' &&
        s.itemId === kanji.id &&
        s.skillFacet === 'meaning'
    );
    return found?.mnemonicNote ?? '';
  }, [skills, kanji.id]);

  const [note, setNote] = useState(existingNote);
  const [noteSaved, setNoteSaved] = useState(false);
  const [playingStroke, setPlayingStroke] = useState<number | null>(null);
  const [showStrokeModal, setShowStrokeModal] = useState(false);

  useEffect(() => {
    setNote(existingNote);
    setNoteSaved(false);
    setPlayingStroke(null);
    setShowStrokeModal(false);
  }, [kanji.id, existingNote]);

  const mastery = useMemo(
    () => getKanjiMasteryStatus(kanji.id, skills),
    [kanji.id, skills]
  );

  const inSequence = Boolean(lessonQueue && lessonQueue.length > 0 && onNextInQueue);
  const isLastInQueue = inSequence && lessonIndex >= (lessonQueue?.length ?? 1) - 1;

  const handleLearnAndAdvance = useCallback(() => {
    if (!mastery.learned) {
      onMarkLearned(kanji.id);
    }
    if (inSequence && onNextInQueue) {
      onNextInQueue();
    }
  }, [mastery.learned, onMarkLearned, kanji.id, inSequence, onNextInQueue]);

  // Press Enter to advance to the next kanji / complete lesson
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'TEXTAREA' ||
          active.tagName === 'INPUT' ||
          active.tagName === 'SELECT' ||
          active.tagName === 'BUTTON' ||
          active.tagName === 'A')
      ) {
        return;
      }
      e.preventDefault();
      handleLearnAndAdvance();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleLearnAndAdvance]);

  const learnedKanjiIds = useMemo(() => {
    const set = new Set<number>();
    for (const k of allKanji) {
      if (getKanjiMasteryStatus(k.id, skills).learned) {
        set.add(k.id);
      }
    }
    return set;
  }, [allKanji, skills]);

  const linkedWords = useMemo(() => {
    return words
      .filter((w) => w.constituentKanjiIds.includes(kanji.id))
      .map((w) => {
        const unlocked = w.constituentKanjiIds.every(
          (id) => id === kanji.id || learnedKanjiIds.has(id)
        );
        return { word: w, unlocked };
      });
  }, [words, kanji.id, learnedKanjiIds]);

  const linkedSentences = useMemo(
    () => sentences.filter((s) => s.targetKanjiId === kanji.id),
    [sentences, kanji.id]
  );

  const handleReplayStrokes = () => {
    setShowStrokeModal(true);
    let idx = 0;
    const total = kanji.strokesSvg.length;
    const next = () => {
      if (idx >= total) {
        setPlayingStroke(null);
        return;
      }
      setPlayingStroke(idx);
      idx += 1;
      window.setTimeout(next, 520);
    };
    next();
  };

  const handleSaveNote = () => {
    onSaveMnemonic(kanji.id, note);
    setNoteSaved(true);
    window.setTimeout(() => setNoteSaved(false), 1800);
  };

  const primaryAudioText =
    kanji.kunyomi[0] || kanji.onyomi[0] || kanji.character;

  return (
    <div className="mx-auto max-w-[960px] px-4 pb-16 pt-6 md:px-8">
      {/* Top Action Strip */}
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 rounded-[var(--radius)] bg-[var(--surface)] px-4 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Dashboard</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5 text-[14px] italic text-[var(--text-muted)]">
          {inSequence && lessonQueue && (
            <>
              <span className="not-italic text-[var(--accent)] tabular-nums">
                {lessonIndex + 1} / {lessonQueue.length}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{kanji.jlptLevel}</span>
          <span aria-hidden="true">·</span>
          <span>{kanji.theme}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{kanji.strokeCount} strokes</span>
          <span aria-hidden="true">·</span>
          <a
            href={`/kanji/${encodeURIComponent(kanji.character)}`}
            className="underline-offset-4 hover:text-[var(--text)] hover:underline"
          >
            Kanji reference
          </a>
        </div>
      </div>

      {/* Hero Kanji & Meaning */}
      <div className="flex flex-col items-center text-center">
        <div className="font-kanji text-[88px] font-normal leading-none text-[var(--text)]">
          {kanji.character}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-[17px] italic text-[var(--text-muted)]">
          <span>
            {[...kanji.kunyomi, ...kanji.onyomi].join(' / ') || '—'}
          </span>
          {audioEnabled && (
            <button
              type="button"
              onClick={() => speakJapanese(primaryAudioText, audioEnabled)}
              aria-label="Play audio"
              className="rounded-[var(--radius)] border border-[var(--line)] p-2 text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleReplayStrokes}
            className="flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--line)] px-3.5 py-2 text-[14px] not-italic font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Strokes</span>
          </button>
        </div>

        <div className="mt-8 w-full max-w-xl border-y border-[var(--line)] px-8 py-6">
          <p className="text-[34px] font-normal text-[var(--text)]">
            {kanji.meanings.join(', ')}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {inSequence ? (
            <button
              type="button"
              onClick={handleLearnAndAdvance}
              className="flex items-center gap-2 rounded-[var(--radius)] border border-[var(--accent)] px-5 py-2.5 text-[14px] font-medium text-[var(--accent)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
            >
              <span>
                {isLastInQueue
                  ? mastery.learned
                    ? 'Finish lesson'
                    : 'Mark as learnt & finish'
                  : mastery.learned
                    ? 'Next kanji'
                    : 'Mark as learnt & next'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onMarkLearned(kanji.id)}
              className={`flex items-center gap-2 rounded-[var(--radius)] border px-5 py-2.5 text-[14px] font-medium transition-colors duration-[var(--duration-feedback)] ${
                mastery.learned
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-[var(--line-strong)] text-[var(--text)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <Check className="h-4 w-4" />
              <span>{mastery.learned ? 'Learnt' : 'Mark as learnt'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onPracticeWriting(kanji)}
            className="flex items-center gap-2 rounded-[var(--radius)] border border-[var(--line-strong)] px-5 py-2.5 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
          >
            <PenTool className="h-4 w-4" />
            <span>Write</span>
          </button>
        </div>

        {inSequence && (
          <p className="mt-3 text-[12px] italic text-[var(--text-muted)]">
            Press Enter to continue
          </p>
        )}
      </div>

      {/* Inline Stroke Order Playback Drawer */}
      {showStrokeModal && (
        <div className="mx-auto mt-8 max-w-md rounded-[var(--radius)] bg-[var(--surface)] p-5 text-center">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[14px] font-medium text-[var(--text)] tabular-nums">
              Stroke order ({kanji.strokesSvg.length})
            </span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleReplayStrokes}
                className="text-[14px] font-medium text-[var(--text)] underline-offset-4 hover:underline"
              >
                Replay
              </button>
              <button
                type="button"
                onClick={() => setShowStrokeModal(false)}
                className="text-[14px] text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                Close
              </button>
            </div>
          </div>
          <svg
            viewBox="0 0 109 109"
            className="mx-auto h-44 w-44 rounded-[var(--radius)] bg-[var(--bg)]"
          >
            <line
              x1="54.5"
              y1="0"
              x2="54.5"
              y2="109"
              stroke="var(--line)"
              strokeWidth="0.6"
            />
            <line
              x1="0"
              y1="54.5"
              x2="109"
              y2="54.5"
              stroke="var(--line)"
              strokeWidth="0.6"
            />
            {kanji.strokesSvg.map((d, idx) => (
              <path
                key={idx}
                d={d}
                fill="none"
                stroke={
                  playingStroke === idx
                    ? 'var(--accent)'
                    : playingStroke === null || idx < playingStroke
                      ? 'var(--text)'
                      : 'var(--line)'
                }
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </svg>
        </div>
      )}

      {/* Personal Mnemonic Note + Contextual Vocabulary */}
      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="rounded-[var(--radius)] bg-[var(--surface)] p-6 md:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-medium text-[var(--text)]">Notes</h3>
            {noteSaved && (
              <span className="text-[12px] text-[var(--accent)]">Saved</span>
            )}
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            placeholder="Write a mnemonic note"
            aria-label="Mnemonic note"
            className="mt-3 w-full resize-none rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] p-3 text-[14px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={handleSaveNote}
            className="mt-3 flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface-2)] px-4 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:opacity-90"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>

        <div className="rounded-[var(--radius)] bg-[var(--surface)] p-6 md:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-[16px] font-medium text-[var(--text)]">
              Vocabulary
            </h3>
            <button
              type="button"
              onClick={onToggleFurigana}
              className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:text-[var(--text)]"
            >
              {showFurigana ? (
                <Eye className="h-3.5 w-3.5 text-[var(--text)]" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              )}
              <span>{showFurigana ? 'Furigana on' : 'Furigana off'}</span>
            </button>
          </div>

          <div className="mt-4 space-y-2.5">
            {linkedWords.length === 0 ? (
              <p className="text-[14px] text-[var(--text-muted)]">
                No linked words.
              </p>
            ) : (
              linkedWords.map(({ word, unlocked }) => (
                <div
                  key={word.id}
                  className={`flex items-center justify-between gap-4 rounded-[var(--radius)] bg-[var(--bg)] px-4 py-3 ${
                    unlocked ? '' : 'opacity-55'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-kanji text-[20px] text-[var(--text)]">
                        {showFurigana ? (
                          <ruby>
                            {word.expression}
                            <rt className="text-[12px] text-[var(--text-muted)]">
                              {word.reading}
                            </rt>
                          </ruby>
                        ) : (
                          word.expression
                        )}
                      </span>
                      {audioEnabled && (
                        <button
                          type="button"
                          onClick={() => speakJapanese(word.expression, audioEnabled)}
                          className="text-[var(--text-muted)] hover:text-[var(--text)]"
                          aria-label={`Play ${word.expression}`}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[14px] text-[var(--text-muted)]">
                      {word.meanings.join(', ')}
                    </p>
                  </div>

                  <span
                    className={`text-[12px] whitespace-nowrap shrink-0 ${
                      unlocked ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {unlocked ? 'Unlocked' : 'Locked'}
                  </span>
                </div>
              ))
            )}
          </div>

          {linkedSentences.length > 0 && (
            <div className="mt-6 border-t border-[var(--line)] pt-5">
              <p className="text-[14px] font-medium text-[var(--text-muted)]">
                Examples
              </p>
              <div className="mt-3 space-y-2.5">
                {linkedSentences.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-[var(--radius)] bg-[var(--bg)] px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-kanji text-[16px] text-[var(--text)]">
                        {s.japanese}
                      </p>
                      {audioEnabled && (
                        <button
                          type="button"
                          onClick={() => speakJapanese(s.japanese, audioEnabled)}
                          className="text-[var(--text-muted)] hover:text-[var(--text)]"
                          aria-label="Play sentence audio"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {showFurigana && (
                      <p className="mt-0.5 text-[16px] text-[var(--text-muted)]">
                        {s.reading}
                      </p>
                    )}
                    <p className="mt-1 text-[14px] text-[var(--text)]">
                      {s.english}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
