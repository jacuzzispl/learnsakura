import React, { useMemo } from 'react';
import { ArrowLeft, Flame } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SkillFacet, SkillRecord } from '../lib/fsrsEngine.ts';
import {
  getKanjiMasteryStatus,
  type KanjiItem,
  type ReviewLogItem,
  type UserSettingsData,
  type WordItem,
} from '../types/kanji.ts';

interface StatisticsViewProps {
  kanjiList: KanjiItem[];
  wordsList: WordItem[];
  skills: SkillRecord[];
  reviewLogs: ReviewLogItem[];
  settings: UserSettingsData;
  onBack: () => void;
}

const FACET_LABELS: { facet: SkillFacet; label: string }[] = [
  { facet: 'meaning', label: 'Meaning' },
  { facet: 'reading', label: 'Reading' },
  { facet: 'recognition', label: 'Recognition' },
  { facet: 'writing', label: 'Writing' },
];

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  kanjiList,
  wordsList,
  skills,
  reviewLogs,
  settings,
  onBack,
}) => {
  const learnedKanjiStats = useMemo(() => {
    const learnedIds = new Set<number>();
    let mastered = 0;
    for (const k of kanjiList) {
      const m = getKanjiMasteryStatus(k.id, skills);
      if (m.learned) learnedIds.add(k.id);
      if (m.status === 'mastered') mastered += 1;
    }
    const unlockedWords = wordsList.filter(
      (w) =>
        w.constituentKanjiIds.length > 0 &&
        w.constituentKanjiIds.every((id) => learnedIds.has(id))
    ).length;

    return {
      learnedCount: learnedIds.size,
      masteredCount: mastered,
      unlockedWords,
    };
  }, [kanjiList, wordsList, skills]);

  const retentionRate = useMemo(() => {
    if (reviewLogs.length === 0) return 100;
    const correct = reviewLogs.filter((l) => l.wasCorrect).length;
    return Math.round((correct / reviewLogs.length) * 100);
  }, [reviewLogs]);

  // 14-day review activity & accuracy series for AreaChart
  const dailySeries = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    for (const log of reviewLogs) {
      const day = log.reviewedAt.slice(0, 10);
      const prev = map.get(day) ?? { total: 0, correct: 0 };
      map.set(day, {
        total: prev.total + 1,
        correct: prev.correct + (log.wasCorrect ? 1 : 0),
      });
    }

    const out: { day: string; label: string; total: number; correct: number }[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const bucket = map.get(iso) ?? { total: 0, correct: 0 };
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      out.push({ day: iso, label, total: bucket.total, correct: bucket.correct });
    }
    return out;
  }, [reviewLogs]);

  // 35-day activity heatmap
  const heatmapDays = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of reviewLogs) {
      const day = log.reviewedAt.slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    const days: { date: string; count: number }[] = [];
    const now = new Date();
    for (let i = 34; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      days.push({ date: iso, count: counts.get(iso) ?? 0 });
    }
    return days;
  }, [reviewLogs]);

  // Skill facet proficiency breakdown for BarChart
  const facetChartData = useMemo(() => {
    return FACET_LABELS.map(({ facet, label }) => {
      const facetSkills = skills.filter(
        (s) => s.itemType === 'kanji' && s.skillFacet === facet && s.status !== 'new'
      );
      const facetLogs = reviewLogs.filter((l) => l.skillFacet === facet);
      const acc =
        facetLogs.length > 0
          ? Math.round((facetLogs.filter((l) => l.wasCorrect).length / facetLogs.length) * 100)
          : facetSkills.length > 0
            ? 100
            : 0;
      const mastered = facetSkills.filter((s) => s.status === 'mastered').length;
      return {
        label,
        active: facetSkills.length,
        mastered,
        accuracy: acc,
        reviews: facetLogs.length,
      };
    });
  }, [skills, reviewLogs]);

  // JLPT N5-N1 progress chart data
  const levelBreakdown = useMemo(() => {
    return (['N5', 'N4', 'N3', 'N2', 'N1'] as const).map((lvl) => {
      const items = kanjiList.filter((k) => k.jlptLevel === lvl);
      let learned = 0;
      let mastered = 0;
      for (const k of items) {
        const m = getKanjiMasteryStatus(k.id, skills);
        if (m.learned) learned += 1;
        if (m.status === 'mastered') mastered += 1;
      }
      const total = items.length;
      const pct = total > 0 ? Math.round((learned / total) * 100) : 0;
      return {
        lvl,
        learned,
        mastered,
        total,
        pct,
      };
    });
  }, [kanjiList, skills]);

  return (
    <div className="mx-auto max-w-[1140px] px-6 pb-20 pt-8 md:px-14">
      {/* Header strip */}
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-6">
        <div>
          <h1 className="text-[34px] font-normal text-[var(--text)]">Statistics</h1>
          <p className="mt-1 text-[14px] italic text-[var(--text-muted)]">
            Retention, skill balance, and JLPT progress across sessions
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 rounded-[var(--radius)] border border-[var(--line-strong)] px-4 py-2 text-[14px] font-normal text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to dashboard</span>
        </button>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-2 gap-6 border-b border-[var(--line)] pb-8 md:grid-cols-4">
        <div>
          <p className="text-[14px] italic text-[var(--text-muted)]">Streak</p>
          <p className="mt-2 flex items-center gap-2 text-[34px] font-normal leading-none text-[var(--text)] tabular-nums">
            <Flame className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <span>{settings.streakCount}d</span>
          </p>
          <p className="mt-2 text-[14px] italic text-[var(--text-muted)] tabular-nums">
            Best {settings.longestStreak}d
          </p>
        </div>

        <div>
          <p className="text-[14px] italic text-[var(--text-muted)]">Retention</p>
          <p className="mt-2 text-[34px] font-normal leading-none text-[var(--text)] tabular-nums">
            {retentionRate}%
          </p>
          <p className="mt-2 text-[14px] italic text-[var(--text-muted)] tabular-nums">
            {reviewLogs.length} total reviews
          </p>
        </div>

        <div>
          <p className="text-[14px] italic text-[var(--text-muted)]">Kanji learnt</p>
          <p className="mt-2 text-[34px] font-normal leading-none text-[var(--accent)] tabular-nums">
            {learnedKanjiStats.learnedCount}
          </p>
          <p className="mt-2 text-[14px] italic text-[var(--text-muted)] tabular-nums">
            {learnedKanjiStats.masteredCount} mastered
          </p>
        </div>

        <div>
          <p className="text-[14px] italic text-[var(--text-muted)]">Vocabulary</p>
          <p className="mt-2 text-[34px] font-normal leading-none text-[var(--text)] tabular-nums">
            {learnedKanjiStats.unlockedWords}
          </p>
          <p className="mt-2 text-[14px] italic text-[var(--text-muted)] tabular-nums">
            words unlocked
          </p>
        </div>
      </div>

      {/* 14-day Reviews & Accuracy Area Chart */}
      <section className="mt-10 rounded-[var(--radius)] bg-[var(--surface)] p-6">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-normal text-[var(--text)]">
              Daily review volume
            </h2>
            <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
              Last 14 days — total reviews vs correct recalls
            </p>
          </div>
          <div className="flex items-center gap-5 text-[14px] italic text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--text)]" />
              Total
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--accent)]" />
              Correct
            </span>
          </div>
        </div>

        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="sakuraTotalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ECE8E1" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#ECE8E1" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="sakuraCorrectGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C98B9B" stopOpacity={0.42} />
                  <stop offset="95%" stopColor="#C98B9B" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#26262A" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                stroke="#8C8982"
                fontSize={12}
                tickLine={false}
                axisLine={{ stroke: '#26262A' }}
              />
              <YAxis
                allowDecimals={false}
                stroke="#8C8982"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#131315',
                  borderColor: '#38383E',
                  borderRadius: '6px',
                  color: '#ECE8E1',
                  fontSize: '14px',
                  fontFamily: 'var(--font-ui)',
                }}
                labelStyle={{ color: '#8C8982', fontStyle: 'italic' }}
              />
              <Area
                type="monotone"
                dataKey="total"
                name="Reviews"
                stroke="#ECE8E1"
                strokeWidth={1.5}
                fillOpacity={1}
                fill="url(#sakuraTotalGrad)"
              />
              <Area
                type="monotone"
                dataKey="correct"
                name="Correct"
                stroke="#C98B9B"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#sakuraCorrectGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Middle 2-Column Charts: Skill Facets Accuracy + JLPT Progress */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-6">
          <h2 className="text-[20px] font-normal text-[var(--text)]">
            Skill facet accuracy
          </h2>
          <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
            Recall accuracy (%) by memory facet
          </p>

          <div className="mt-6 h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={facetChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#26262A" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#8C8982"
                  fontSize={13}
                  tickLine={false}
                  axisLine={{ stroke: '#26262A' }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#8C8982"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                />
                <Tooltip
                  cursor={{ fill: '#1A1A1D' }}
                  contentStyle={{
                    backgroundColor: '#131315',
                    borderColor: '#38383E',
                    borderRadius: '6px',
                    color: '#ECE8E1',
                    fontSize: '14px',
                    fontFamily: 'var(--font-ui)',
                  }}
                />
                <Bar dataKey="accuracy" name="Accuracy (%)" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {facetChartData.map((entry) => (
                    <Cell
                      key={entry.label}
                      fill={entry.label === 'Writing' ? '#C98B9B' : '#ECE8E1'}
                      fillOpacity={entry.reviews === 0 && entry.active === 0 ? 0.25 : 0.88}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-6">
          <h2 className="text-[20px] font-normal text-[var(--text)]">
            JLPT level completion
          </h2>
          <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
            Percentage of kanji learnt in each JLPT band
          </p>

          <div className="mt-6 h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={levelBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 20, left: -8, bottom: 0 }}
              >
                <CartesianGrid stroke="#26262A" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  stroke="#8C8982"
                  fontSize={12}
                  tickLine={false}
                  axisLine={{ stroke: '#26262A' }}
                  unit="%"
                />
                <YAxis
                  type="category"
                  dataKey="lvl"
                  stroke="#ECE8E1"
                  fontSize={13}
                  tickLine={false}
                  axisLine={false}
                  width={42}
                />
                <Tooltip
                  cursor={{ fill: '#1A1A1D' }}
                  contentStyle={{
                    backgroundColor: '#131315',
                    borderColor: '#38383E',
                    borderRadius: '6px',
                    color: '#ECE8E1',
                    fontSize: '14px',
                    fontFamily: 'var(--font-ui)',
                  }}
                />
                <Bar dataKey="pct" name="Learnt (%)" radius={[0, 4, 4, 0]} barSize={18} fill="#C98B9B" />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 flex flex-wrap justify-between gap-3 border-t border-[var(--line)] pt-4 text-[14px] italic text-[var(--text-muted)] tabular-nums">
            {levelBreakdown.map((item) => (
              <span key={item.lvl}>
                <strong className="not-italic font-normal text-[var(--text)]">{item.lvl}</strong>{' '}
                {item.learned}/{item.total}
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* 35-Day Activity Heatmap */}
      <section className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[20px] font-normal text-[var(--text)]">35-day activity</h2>
          <p className="text-[14px] italic text-[var(--text-muted)]">
            Daily study sessions over the past five weeks
          </p>
        </div>

        <div className="mt-5 grid grid-cols-7 gap-2">
          {heatmapDays.map((d) => {
            const opacity =
              d.count === 0
                ? 0.08
                : d.count < 5
                  ? 0.35
                  : d.count < 15
                    ? 0.68
                    : 1;
            return (
              <div
                key={d.date}
                title={`${d.date}: ${d.count} reviews`}
                className="flex h-7 items-center justify-center rounded-[var(--radius)] border border-[var(--line)]/50 text-[12px] tabular-nums"
                style={{
                  backgroundColor: d.count === 0 ? 'var(--bg)' : 'var(--accent)',
                  opacity: d.count === 0 ? 1 : opacity,
                  color: d.count >= 5 ? 'var(--bg)' : 'var(--text-muted)',
                }}
              >
                {d.count > 0 ? d.count : ''}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
