import React, { useMemo, useState } from 'react';
import type { JlptLevel, KanjiTheme } from '../db/seedData.ts';
import type { SkillRecord } from '../lib/fsrsEngine.ts';
import {
  buildProgressTreeNodes,
  LEVEL_VIEWBOX_DIMENSIONS,
  SAMPLE_N5_TREE_PROGRESS,
  type TreeNodeComputed,
} from '../lib/progressTreeConfig.ts';
import type { KanjiItem } from '../types/kanji.ts';

interface ProgressTreeProps {
  level: JlptLevel;
  kanjiList: KanjiItem[];
  skills: SkillRecord[];
  levelLocked?: boolean;
  interactive?: boolean;
  sampleMode?: boolean;
  animateOnMount?: boolean;
  highlightNodeId?: string;
  selectedTheme?: KanjiTheme | 'ALL';
  selectedNodeId?: string | null;
  onSelectTheme?: (level: JlptLevel, theme: KanjiTheme) => void;
  onSelectNode?: (level: JlptLevel, node: TreeNodeComputed) => void;
}

const RING_STROKE = 2.4;

export const ProgressTree: React.FC<ProgressTreeProps> = ({
  level,
  kanjiList,
  skills,
  levelLocked = false,
  interactive = true,
  sampleMode = false,
  animateOnMount = true,
  highlightNodeId,
  selectedTheme = 'ALL',
  selectedNodeId = null,
  onSelectTheme,
  onSelectNode,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const dims = LEVEL_VIEWBOX_DIMENSIONS[level] ?? {
    width: 840,
    height: 540,
    nodeRadius: 32,
  };
  const nodeRadius = dims.nodeRadius;
  const ringRadius = nodeRadius - RING_STROKE / 2;
  const ringCircumference = 2 * Math.PI * ringRadius;

  const nodes = useMemo(
    () =>
      buildProgressTreeNodes(
        level,
        kanjiList,
        skills,
        levelLocked,
        sampleMode ? SAMPLE_N5_TREE_PROGRESS : undefined
      ),
    [level, kanjiList, skills, levelLocked, sampleMode]
  );

  const nodeById = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes]
  );

  // Bottom-up tier index based on unique Y rows sorted descending (bottom-most root row = 0)
  const tierByNodeId = useMemo(() => {
    const distinctYs = Array.from(new Set(nodes.map((n) => n.y))).sort(
      (a, b) => b - a
    );
    const map = new Map<string, number>();
    for (const n of nodes) {
      const idx = distinctYs.indexOf(n.y);
      map.set(n.id, idx >= 0 ? idx : 0);
    }
    return map;
  }, [nodes]);

  const activeTipNode = hoveredId
    ? nodeById.get(hoveredId)
    : focusedId
      ? nodeById.get(focusedId)
      : undefined;

  const handleActivate = (node: TreeNodeComputed) => {
    if (!interactive || !node.unlocked) return;
    if (onSelectNode) {
      onSelectNode(level, node);
    } else if (onSelectTheme) {
      onSelectTheme(level, node.theme);
    }
  };

  const labelFontSize = nodeRadius >= 32 ? 15 : nodeRadius >= 27 ? 14 : 13;
  const countFontSize = nodeRadius >= 32 ? 13 : 12;
  const kanjiFontSize =
    nodeRadius >= 32 ? 20 : nodeRadius >= 27 ? 17 : 15;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${dims.width} ${dims.height}`}
        role={interactive ? 'group' : 'img'}
        aria-label={
          interactive
            ? `${level} kanji progress tree`
            : 'Sample N5 kanji progress tree'
        }
        className={`mx-auto block h-auto w-full select-none overflow-visible ${
          level === 'N1'
            ? 'max-w-[880px]'
            : level === 'N2'
              ? 'max-w-[830px]'
              : 'max-w-[760px]'
        }`}
      >
        {/* Subtle botanical root tendrils anchoring the root trunk node */}
        {nodes
          .filter((n) => n.parents.length === 0)
          .map((root) => {
            const baseY = root.y + nodeRadius;
            const rootColor = root.complete ? 'var(--accent)' : 'var(--line-strong)';
            const tendrils = [
              `M ${root.x - 10} ${baseY - 2} C ${root.x - 24} ${baseY + 22}, ${root.x - 56} ${baseY + 34}, ${root.x - 86} ${baseY + 46}`,
              `M ${root.x} ${baseY} C ${root.x - 3} ${baseY + 24}, ${root.x + 3} ${baseY + 36}, ${root.x} ${baseY + 52}`,
              `M ${root.x + 10} ${baseY - 2} C ${root.x + 24} ${baseY + 22}, ${root.x + 56} ${baseY + 34}, ${root.x + 86} ${baseY + 46}`,
            ];
            return (
              <g
                key={`roots-${root.id}`}
                aria-hidden="true"
                className={animateOnMount ? 'animate-tree-edge' : undefined}
              >
                {tendrils.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    fill="none"
                    stroke={rootColor}
                    strokeOpacity={root.complete ? 0.7 : 0.65}
                    strokeWidth={i === 1 ? 2.2 : 1.5}
                    strokeLinecap="round"
                  />
                ))}
              </g>
            );
          })}

        {/* Organic upward-branching tapered limbs between parent (lower) and child (upper) nodes */}
        {nodes.map((child) =>
          child.parents.map((parentId) => {
            const parent = nodeById.get(parentId);
            if (!parent) return null;

            const vx = child.x - parent.x;
            const vy = child.y - parent.y;
            const dist = Math.hypot(vx, vy) || 1;
            const ux = vx / dist;
            const uy = vy / dist;

            // Blend vertical growth with lateral outward angle so branches radiate organically from parent shoulders
            const exitX = ux * 0.65;
            const exitY = uy * 0.65 - 0.35;
            const exitLen = Math.hypot(exitX, exitY) || 1;
            const ex = exitX / exitLen;
            const ey = exitY / exitLen;

            const entryX = -ux * 0.65;
            const entryY = -uy * 0.65 + 0.35;
            const entryLen = Math.hypot(entryX, entryY) || 1;
            const nx = entryX / entryLen;
            const ny = entryY / entryLen;

            const startX = parent.x + ex * nodeRadius;
            const startY = parent.y + ey * nodeRadius;
            const endX = child.x + nx * nodeRadius;
            const endY = child.y + ny * nodeRadius;

            const span = Math.max(24, Math.hypot(endX - startX, endY - startY));
            const cp1X = startX + ex * span * 0.42;
            const cp1Y = startY + ey * span * 0.42;
            const cp2X = endX + nx * span * 0.42;
            const cp2Y = endY + ny * span * 0.42;
            const pathD = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${cp1X.toFixed(1)} ${cp1Y.toFixed(1)}, ${cp2X.toFixed(1)} ${cp2Y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;

            const isParentCompleted = parent.complete && !levelLocked;
            const parentTier = tierByNodeId.get(parent.id) ?? 0;

            // Taper branch thickness from trunk (tier 0) toward upper twigs
            const baseWidth = Math.max(1.25, 2.8 - parentTier * 0.4);
            const activeWidth = baseWidth + 0.55;

            return (
              <path
                key={`${parent.id}->${child.id}`}
                d={pathD}
                fill="none"
                stroke={isParentCompleted ? 'var(--accent)' : 'var(--line-strong)'}
                strokeWidth={isParentCompleted ? activeWidth : baseWidth}
                strokeLinecap="round"
                strokeDasharray={isParentCompleted ? undefined : '4 5'}
                className={animateOnMount ? 'animate-tree-edge' : undefined}
                style={
                  animateOnMount
                    ? { animationDelay: `${parentTier * 70 + 45}ms` }
                    : undefined
                }
              />
            );
          })
        )}

        {/* Branch & canopy nodes */}
        {nodes.map((node) => {
          const isHoveredOrFocused =
            interactive &&
            node.unlocked &&
            (hoveredId === node.id || focusedId === node.id);
          const isSelected =
            interactive &&
            (selectedNodeId
              ? selectedNodeId === node.id
              : selectedTheme !== 'ALL' && selectedTheme === node.theme);
          const isHighlighted = highlightNodeId === node.id && node.unlocked;
          const dashOffset = ringCircumference * (1 - node.progress);
          const tier = tierByNodeId.get(node.id) ?? 0;

          const labelText = node.unlocked
            ? `${node.label} (${node.theme}), ${node.masteredCount} of ${node.totalCount} kanji learned`
            : `${node.label}, locked`;

          let labelX = node.x + nodeRadius + 12;
          let labelY = node.y - 2;
          let countX = labelX;
          let countY = node.y + countFontSize + 3;
          let textAnchor: 'start' | 'end' | 'middle' = 'start';

          if (node.labelSide === 'left') {
            labelX = node.x - nodeRadius - 12;
            countX = labelX;
            textAnchor = 'end';
          } else if (node.labelSide === 'top') {
            labelX = node.x;
            countX = node.x;
            labelY = node.y - nodeRadius - 22;
            countY = node.y - nodeRadius - 7;
            textAnchor = 'middle';
          }

          return (
            <g
              key={node.id}
              role={interactive ? 'button' : undefined}
              tabIndex={interactive && node.unlocked ? 0 : undefined}
              aria-label={interactive ? labelText : undefined}
              aria-disabled={interactive && !node.unlocked ? 'true' : undefined}
              onClick={() => handleActivate(node)}
              onKeyDown={(e) => {
                if (!interactive || !node.unlocked) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleActivate(node);
                }
              }}
              onMouseEnter={() => {
                if (interactive && node.unlocked) setHoveredId(node.id);
              }}
              onMouseLeave={() => {
                if (interactive) setHoveredId((prev) => (prev === node.id ? null : prev));
              }}
              onFocus={() => {
                if (interactive && node.unlocked) setFocusedId(node.id);
              }}
              onBlur={() => {
                if (interactive) setFocusedId((prev) => (prev === node.id ? null : prev));
              }}
              className={animateOnMount ? 'animate-tree-node' : undefined}
              style={{
                cursor: interactive && node.unlocked ? 'pointer' : 'default',
                outline: 'none',
                ...(animateOnMount ? { animationDelay: `${tier * 70}ms` } : {}),
              }}
            >
              {/* Onboarding guide ring for root node when user hasn't started yet */}
              {isHighlighted && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={nodeRadius + 6}
                  fill="none"
                  stroke="var(--accent)"
                  strokeOpacity="0.6"
                  strokeWidth="1.2"
                  strokeDasharray="3 4"
                />
              )}

              {/* Keyboard focus ring */}
              {focusedId === node.id && node.unlocked && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={nodeRadius + 5}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                />
              )}

              {/* Circular base */}
              <circle
                cx={node.x}
                cy={node.y}
                r={nodeRadius}
                fill={
                  isHoveredOrFocused || isSelected
                    ? 'var(--surface-2)'
                    : 'var(--surface)'
                }
                fillOpacity="0.88"
              />

              {/* Subtle accent tint when 100% mastered */}
              {node.complete && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={nodeRadius - RING_STROKE}
                  fill="var(--accent)"
                  fillOpacity="0.16"
                />
              )}

              {/* Outer track ring */}
              <circle
                cx={node.x}
                cy={node.y}
                r={ringRadius}
                fill="none"
                stroke={
                  isSelected || isHighlighted
                    ? 'var(--line-strong)'
                    : 'var(--line)'
                }
                strokeWidth="1.2"
              />

              {/* Progress arc clockwise from 12 o'clock */}
              {node.progress > 0 && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={ringRadius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${node.x} ${node.y})`}
                />
              )}

              {/* Sample kanji inside node */}
              <text
                x={node.x}
                y={node.y + Math.round(kanjiFontSize * 0.36)}
                textAnchor="middle"
                fill={node.unlocked ? 'var(--text)' : 'var(--text-muted)'}
                style={{
                  fontFamily: 'var(--font-kanji)',
                  fontSize: `${kanjiFontSize}px`,
                  fontWeight: 400,
                }}
              >
                {node.sampleKanji}
              </text>

              {/* Node label */}
              <text
                x={labelX}
                y={labelY}
                textAnchor={textAnchor}
                fill={node.unlocked ? 'var(--text)' : 'var(--text-muted)'}
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontSize: `${labelFontSize}px`,
                  fontWeight: 400,
                }}
              >
                {node.label}
              </text>

              {/* Mastered count below label */}
              <text
                x={countX}
                y={countY}
                textAnchor={textAnchor}
                fill="var(--text-muted)"
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontSize: `${countFontSize}px`,
                  fontStyle: 'italic',
                  fontWeight: 400,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {node.masteredCount} / {node.totalCount}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Bottom Legend */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-6 text-[14px] italic text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
          />
          <span>Completed</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--accent)]"
          />
          <span>In progress</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--line-strong)]"
          />
          <span>Not started</span>
        </span>
      </div>

      {/* Subtle status cue on focus/hover */}
      <div className="mt-2 min-h-[20px] text-center text-[14px] italic text-[var(--text-muted)] tabular-nums">
        {interactive && activeTipNode
          ? activeTipNode.unlocked
            ? `${activeTipNode.theme} · ${activeTipNode.label} — open kanji list`
            : `${activeTipNode.label} — locked`
          : null}
      </div>
    </div>
  );
};
