import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Lock, X } from 'lucide-react';
import { type JlptLevel, type KanjiTheme } from '../db/seedData.ts';
import type { SkillRecord } from '../lib/fsrsEngine.ts';
import {
  getKanjiMasteryStatus,
  type EntitlementData,
  type KanjiItem,
  type UserProfile,
} from '../types/kanji.ts';
import { ProgressTree } from './ProgressTree.tsx';
import {
  buildProgressTreeNodes,
  type TreeNodeComputed,
} from '../lib/progressTreeConfig.ts';

interface DashboardViewProps {
  user: UserProfile | null;
  entitlement: EntitlementData;
  kanjiList: KanjiItem[];
  skills: SkillRecord[];
  dueCount: number;
  initialLevel: JlptLevel;
  initialTheme: KanjiTheme | 'ALL';
  onStartSrsReview: () => void;
  onStartCustomReview: (selectedKanjiIds: number[]) => void;
  onStartThemeLearn: (
    level: JlptLevel,
    theme: KanjiTheme,
    nodeKanjiIds?: number[],
    nodeLabel?: string
  ) => void;
  onSelectKanji: (kanji: KanjiItem) => void;
  onOpenUpgrade: () => void;
}

const JLPT_LEVELS: JlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  entitlement,
  kanjiList,
  skills,
  dueCount,
  initialLevel,
  initialTheme,
  onStartSrsReview,
  onStartCustomReview,
  onStartThemeLearn,
  onSelectKanji,
  onOpenUpgrade,
}) => {
  const [selectedLevel, setSelectedLevel] = useState<JlptLevel>(initialLevel);
  const [activeTheme, setActiveTheme] = useState<KanjiTheme | null>(
    initialTheme === 'ALL' ? null : initialTheme
  );
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [treeMountKey, setTreeMountKey] = useState(0);

  // Custom Session Picker Modal state
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [selectedCustomIds, setSelectedCustomIds] = useState<Set<number>>(
    () => new Set()
  );

  const isPaid =
    entitlement.tier === 'active_monthly' || entitlement.tier === 'lifetime';

  const learnedStats = useMemo(() => {
    const learnedIds = new Set<number>();
    const learnedKanji: KanjiItem[] = [];
    for (const k of kanjiList) {
      if (k.locked) continue;
      if (getKanjiMasteryStatus(k.id, skills).learned) {
        learnedIds.add(k.id);
        learnedKanji.push(k);
      }
    }
    return {
      learnedCount: learnedIds.size,
      totalCount: kanjiList.filter((k) => !k.locked).length,
      learnedIds,
      learnedKanji,
    };
  }, [kanjiList, skills]);

  const isLevelTabLocked = (lvl: JlptLevel): boolean =>
    !isPaid && lvl !== 'N5';

  const levelSummary = useMemo(() => {
    const items = kanjiList.filter((k) => k.jlptLevel === selectedLevel);
    const learned = items.filter((k) => learnedStats.learnedIds.has(k.id)).length;
    const total = items.length;
    const pct = total > 0 ? Math.round((learned / total) * 100) : 0;
    return { learned, total, pct };
  }, [kanjiList, selectedLevel, learnedStats.learnedIds]);

  const levelNodes = useMemo(
    () => buildProgressTreeNodes(selectedLevel, kanjiList, skills, false),
    [selectedLevel, kanjiList, skills]
  );

  const activeNode: TreeNodeComputed | null = useMemo(() => {
    if (activeNodeId) {
      return levelNodes.find((n) => n.id === activeNodeId) ?? null;
    }
    if (activeTheme) {
      return levelNodes.find((n) => n.theme === activeTheme) ?? null;
    }
    return null;
  }, [activeNodeId, activeTheme, levelNodes]);

  const themeKanji = useMemo(() => {
    if (!activeTheme) return [];
    if (activeNode && activeNode.kanjiIds.length > 0) {
      const idSet = new Set(activeNode.kanjiIds);
      return kanjiList.filter((k) => idSet.has(k.id));
    }
    return kanjiList.filter(
      (k) => k.jlptLevel === selectedLevel && k.theme === activeTheme
    );
  }, [kanjiList, selectedLevel, activeTheme, activeNode]);

  const openCustomSessionPicker = () => {
    setSelectedCustomIds(new Set(learnedStats.learnedKanji.map((k) => k.id)));
    setShowCustomPicker(true);
  };

  const toggleCustomKanji = (id: number) => {
    setSelectedCustomIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleLaunchCustom = () => {
    if (selectedCustomIds.size === 0) return;
    setShowCustomPicker(false);
    onStartCustomReview(Array.from(selectedCustomIds));
  };

  return (
    <div className="mx-auto max-w-[1380px] px-6 pb-20 pt-10 md:px-14">
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-[330px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)] xl:gap-14">
        {/* Left column: Due count summary, study actions, and level progress */}
        <section aria-label="Study queue" className="lg:pt-6">
          <p className="text-[14px] italic text-[var(--text-muted)]">Today</p>

          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-[88px] font-semibold leading-none text-[var(--accent)] tabular-nums">
              {dueCount}
            </span>
            <span className="text-[34px] font-normal text-[var(--text)]">due</span>
          </div>

          <div className="mt-8 flex flex-col gap-3">
            <button
              type="button"
              onClick={onStartSrsReview}
              className="flex w-full items-center justify-between rounded-[var(--radius)] border border-[var(--line-strong)] bg-transparent px-5 py-4 text-[17px] font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
            >
              <span>Review</span>
              <span className="text-[14px] italic text-[var(--text-muted)] tabular-nums">
                {dueCount === 0 ? 'All caught up' : `${dueCount} ready`}
              </span>
            </button>

            <button
              type="button"
              onClick={openCustomSessionPicker}
              className="flex w-full items-center justify-between rounded-[var(--radius)] border border-[var(--line-strong)] bg-transparent px-5 py-4 text-[17px] font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
            >
              <span>Custom study</span>
              <span className="text-[14px] italic text-[var(--text-muted)]">
                choose what to study
              </span>
            </button>
          </div>

          <div className="mt-10">
            <div className="flex items-baseline justify-between text-[14px] italic text-[var(--text-muted)] tabular-nums">
              <span>{selectedLevel} progress</span>
              <span>
                {levelSummary.learned} of {levelSummary.total}
              </span>
            </div>
            <div className="mt-2.5 h-[2px] w-full overflow-hidden rounded-[var(--radius)] bg-[var(--line)]">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-[var(--duration-feedback)]"
                style={{ width: `${levelSummary.pct}%` }}
              />
            </div>
          </div>
        </section>

        {/* Right column: JLPT level selector + Theme Tree OR selected theme's kanji list */}
        <section aria-label="Curriculum path" className="min-w-0">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-[var(--line)] pb-3">
            <div role="tablist" aria-label="JLPT levels" className="flex items-center gap-6">
              {JLPT_LEVELS.map((lvl) => {
                const isActive = selectedLevel === lvl;
                const tabLocked = isLevelTabLocked(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setSelectedLevel(lvl);
                      setActiveTheme(null);
                      setActiveNodeId(null);
                      setTreeMountKey((k) => k + 1);
                    }}
                    className={`flex items-center gap-1.5 text-[15px] transition-colors duration-[var(--duration-feedback)] ${
                      isActive
                        ? 'text-[var(--text)] underline decoration-[var(--accent)] underline-offset-8'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <span>{lvl}</span>
                    {tabLocked && <Lock className="h-3 w-3 opacity-60" />}
                  </button>
                );
              })}
            </div>

            {activeTheme && (
              <button
                type="button"
                onClick={() => {
                  setActiveTheme(null);
                  setActiveNodeId(null);
                  setTreeMountKey((k) => k + 1);
                }}
                className="flex items-center gap-1.5 text-[14px] text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>All themes</span>
              </button>
            )}
          </div>

          {!activeTheme ? (
            <div>
              {isLevelTabLocked(selectedLevel) ? (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]/70 px-4 py-3">
                  <p className="text-[14px] italic text-[var(--text-muted)]">
                    {selectedLevel} preview — unlock all N4–N1 kanji (£4/mo or £25 once).
                  </p>
                  <button
                    type="button"
                    onClick={onOpenUpgrade}
                    className="rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-4 py-1.5 text-[13px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
                  >
                    Unlock N4–N1
                  </button>
                </div>
              ) : (
                learnedStats.learnedCount === 0 &&
                selectedLevel === 'N5' && (
                  <p className="mb-4 text-[14px] italic text-[var(--accent)]">
                    Begin with the highlighted Nature node at the root of the tree.
                  </p>
                )
              )}
              <ProgressTree
                key={`${selectedLevel}-${treeMountKey}`}
                level={selectedLevel}
                kanjiList={kanjiList}
                skills={skills}
                levelLocked={isLevelTabLocked(selectedLevel)}
                interactive
                animateOnMount
                highlightNodeId={
                  learnedStats.learnedCount === 0 && selectedLevel === 'N5'
                    ? 'n5-nature'
                    : undefined
                }
                selectedTheme="ALL"
                selectedNodeId={activeNodeId}
                onSelectNode={(lvl, node) => {
                  setSelectedLevel(lvl);
                  setActiveTheme(node.theme);
                  setActiveNodeId(node.id);
                }}
                onSelectTheme={(lvl, theme) => {
                  setSelectedLevel(lvl);
                  setActiveTheme(theme);
                }}
              />
            </div>
          ) : (
            <div key={activeNode?.id ?? activeTheme} className="animate-theme-enter">
              <div className="mb-4 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-[22px] font-normal text-[var(--text)]">
                    {activeNode?.label && activeNode.label !== activeTheme
                      ? `${activeTheme} · ${activeNode.label}`
                      : activeTheme}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onStartThemeLearn(
                      selectedLevel,
                      activeTheme,
                      activeNode?.kanjiIds,
                      activeNode?.label
                    )
                  }
                  className="rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-5 py-2 text-[14px] font-medium text-[var(--bg)] transition-opacity duration-[var(--duration-feedback)] hover:opacity-90"
                >
                  Learn
                </button>
              </div>

              {learnedStats.learnedCount === 0 && (
                <p className="mb-4 text-[14px] italic text-[var(--accent)]">
                  Click Learn to start learning your first kanji.
                </p>
              )}

              <div className="divide-y divide-[var(--line)]">
                {themeKanji.map((k, idx) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => onSelectKanji(k)}
                    style={{ animationDelay: `${Math.min(idx * 24, 240)}ms` }}
                    className="animate-row-fade group flex w-full items-center gap-5 py-4 text-left transition-colors hover:bg-[var(--surface-2)]/40"
                  >
                    <span className="font-kanji text-[34px] font-normal leading-none text-[var(--text)]">
                      {k.character}
                    </span>
                    <span className="text-[17px] font-normal text-[var(--text)]">
                      {k.meanings.slice(0, 3).join(', ')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Custom Session Picker Modal */}
      {showCustomPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/85 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--text)]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-[20px] font-normal text-[var(--text)]">
                  Custom study
                </h3>
                <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)] tabular-nums">
                  {selectedCustomIds.size} of {learnedStats.learnedKanji.length} learned kanji selected
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomPicker(false)}
                aria-label="Close"
                className="rounded-[var(--radius)] p-2 text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {learnedStats.learnedKanji.length === 0 ? (
              <div className="my-10 flex flex-col items-center text-center">
                <p className="text-[17px] text-[var(--text-muted)]">
                  Learn at least one kanji from the progression tree before starting custom study.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomPicker(false);
                    if (kanjiList[0]) onSelectKanji(kanjiList[0]);
                  }}
                  className="mt-6 rounded-[var(--radius)] border border-[var(--line-strong)] px-5 py-2.5 text-[14px] font-normal text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
                >
                  Open first N5 kanji
                </button>
              </div>
            ) : (
              <>
                <div className="mt-5 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCustomIds(
                        new Set(learnedStats.learnedKanji.map((k) => k.id))
                      )
                    }
                    className="text-[14px] italic text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text)] hover:underline"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomIds(new Set())}
                    className="text-[14px] italic text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text)] hover:underline"
                  >
                    Clear
                  </button>
                </div>

                <div className="mt-4 grid flex-1 grid-cols-3 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-5">
                  {learnedStats.learnedKanji.map((k) => {
                    const isChecked = selectedCustomIds.has(k.id);
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => toggleCustomKanji(k.id)}
                        className={`relative flex flex-col items-center rounded-[var(--radius)] p-3 text-center transition-colors duration-[var(--duration-feedback)] ${
                          isChecked
                            ? 'border border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--text)]'
                            : 'bg-[var(--bg)] text-[var(--text-muted)] hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        {isChecked && (
                          <Check className="absolute right-2 top-2 h-3.5 w-3.5 text-[var(--accent)]" />
                        )}
                        <span className="font-kanji text-[34px] leading-none text-[var(--text)]">
                          {k.character}
                        </span>
                        <span className="mt-2 w-full truncate text-[14px] italic text-[var(--text-muted)]">
                          {k.meanings[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 flex justify-end gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCustomPicker(false)}
                    className="rounded-[var(--radius)] px-5 py-2.5 text-[14px] font-normal text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={selectedCustomIds.size === 0}
                    onClick={handleLaunchCustom}
                    className="rounded-[var(--radius)] border border-[var(--line-strong)] px-6 py-2.5 text-[14px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] disabled:opacity-40"
                  >
                    Start ({selectedCustomIds.size})
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};