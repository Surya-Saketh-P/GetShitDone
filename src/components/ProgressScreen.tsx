import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Flame, Shield } from 'lucide-react';
import { fetchWeeklyInsights } from '../services/api';
import {
  ALL_CATEGORIES,
  type CompletionEntry,
  type DayScoreRecord,
  type MilestoneRecord,
  type StreakState,
  type WeeklyInsights,
} from '../types/domain';
import { getRecentDateRange } from '../utils/date';

interface ProgressScreenProps {
  todayDate: string;
  scores: DayScoreRecord[];
  completions: CompletionEntry[];
  streak: StreakState | null;
  milestones: MilestoneRecord[];
}

const MILESTONE_TARGETS = [7, 30, 66, 100, 365];

export function ProgressScreen({
  todayDate,
  scores,
  completions,
  streak,
  milestones,
}: ProgressScreenProps) {
  const [insights, setInsights] = useState<WeeklyInsights | null>(null);

  useEffect(() => {
    fetchWeeklyInsights().then(setInsights);
  }, [scores.length]);

  const sortedScores = [...scores].sort((a, b) => a.date.localeCompare(b.date));
  const latestIndex = sortedScores[sortedScores.length - 1]?.compoundingIndex ?? 1.0;
  const betterPct = Math.round((latestIndex - 1) * 1000) / 10;

  // Build Hero Compounding Curve vs Ideal 1%/day line
  const curveData =
    sortedScores.length > 0
      ? sortedScores.map((s, idx) => ({
          day: s.date.slice(5),
          actual: Number(s.compoundingIndex.toFixed(4)),
          ideal: Number((1.01 ** (idx + 1)).toFixed(4)),
          potentialPct: s.potentialPct,
          disciplineScore: s.disciplineScore,
        }))
      : [
          { day: 'Day 1', actual: 1.0, ideal: 1.01, potentialPct: 0, disciplineScore: 0 },
          { day: 'Day 2', actual: 1.0, ideal: 1.0201, potentialPct: 0, disciplineScore: 0 },
        ];

  // GitHub-style 48-day (4x12) heatmap
  const heatmapDates = getRecentDateRange(todayDate, 48);
  const scoreMap = new Map(sortedScores.map((s) => [s.date, s]));

  // Category breakdown
  const categoryTotals = new Map(ALL_CATEGORIES.map((c) => [c, 0]));
  let totalPoints = 0;
  for (const c of completions) {
    categoryTotals.set(c.category, (categoryTotals.get(c.category) ?? 0) + c.points);
    totalPoints += c.points;
  }

  const earnedDayCounts = new Set(milestones.map((m) => m.dayCount));

  return (
    <div>
      <div className="section-header">
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Progress & Compounding</h2>
        <span className="pill accent">+{betterPct}% vs Day 1</span>
      </div>

      {/* Streaks, Momentum, Freeze Tokens */}
      <div className="grid-3" style={{ marginBottom: 12 }}>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Flame size={14} color="#ff6a00" /> Streak
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{streak?.displayCount ?? 0}d</div>
          <div className="small muted">Best {streak?.longestCount ?? 0}d</div>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Shield size={14} color="#22c55e" /> Freezes
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{streak?.freezeTokens ?? 0}/2</div>
          <div className="small muted">+1 / 7d streak</div>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="small muted">Index</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--accent)' }}>
            {latestIndex.toFixed(2)}×
          </div>
          <div className="small muted">
            1.01<sup>365</sup> = 37.8×
          </div>
        </div>
      </div>

      {/* Hero Compounding Curve */}
      <div className="card highlight">
        <div className="section-header">
          <p className="section-title">Compounding Curve vs. Ideal 1%/day</p>
        </div>
        <div style={{ width: '100%', height: 190 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={curveData}>
              <CartesianGrid stroke="#222531" strokeDasharray="3 3" />
              <XAxis dataKey="day" stroke="#9ca3af" fontSize={11} />
              <YAxis stroke="#9ca3af" fontSize={11} domain={['auto', 'auto']} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#121318',
                  borderColor: '#252834',
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="actual"
                name="Your Index"
                stroke="#ff6a00"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
              <Line
                type="monotone"
                dataKey="ideal"
                name="Ideal 1%/day"
                stroke="#6b7280"
                strokeDasharray="4 4"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          Motivational consistency visualization: Π(1 + 0.01 × Potential%/100).
        </p>
      </div>

      {/* Potential % & Discipline Trends */}
      <div className="card">
        <p className="section-title" style={{ marginBottom: 8 }}>
          Daily Potential % & Discipline Trend
        </p>
        <div style={{ width: '100%', height: 170 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={curveData}>
              <CartesianGrid stroke="#222531" strokeDasharray="3 3" />
              <XAxis dataKey="day" stroke="#9ca3af" fontSize={11} />
              <YAxis stroke="#9ca3af" fontSize={11} domain={[0, 100]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#121318',
                  borderColor: '#252834',
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="potentialPct"
                name="Potential %"
                stroke="#ff6a00"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="disciplineScore"
                name="Discipline"
                stroke="#22c55e"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Calendar Heatmap */}
      <div className="card">
        <div className="section-header">
          <p className="section-title">Score Heatmap (Last 48 Days)</p>
          <span className="small muted">Dark → #ff6a00</span>
        </div>
        <div className="heatmap-grid">
          {heatmapDates.map((d) => {
            const s = scoreMap.get(d);
            const pct = s?.potentialPct ?? -1;
            let bg = '#181a22';
            if (pct >= 80) bg = '#ff6a00';
            else if (pct >= 50) bg = 'rgba(255, 106, 0, 0.65)';
            else if (pct >= 20) bg = 'rgba(255, 106, 0, 0.35)';
            else if (pct >= 0) bg = 'rgba(255, 106, 0, 0.16)';
            return (
              <div
                key={d}
                className="heatmap-cell"
                style={{ background: bg }}
                title={`${d}: ${pct >= 0 ? `${pct}%` : 'No data'}`}
              />
            );
          })}
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="card">
        <p className="section-title" style={{ marginBottom: 8 }}>
          Category Breakdown
        </p>
        {ALL_CATEGORIES.map((cat) => {
          const pts = Math.round((categoryTotals.get(cat) ?? 0) * 100) / 100;
          const share = totalPoints > 0 ? Math.round((pts / totalPoints) * 100) : 0;
          return (
            <div key={cat} style={{ marginBottom: 8 }}>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}
              >
                <span>{cat}</span>
                <span className="muted">
                  {pts} pts ({share}%)
                </span>
              </div>
              <div className="progress-bar-track">
                <div className="progress-bar-fill" style={{ width: `${share}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Milestones */}
      <div className="card">
        <div className="section-header">
          <p className="section-title">Growth Milestones</p>
          <Award size={15} color="#ff6a00" />
        </div>
        <div className="chip-row">
          {MILESTONE_TARGETS.map((dayTarget) => {
            const unlocked = earnedDayCounts.has(dayTarget);
            return (
              <span key={dayTarget} className={`tag ${unlocked ? 'accent' : ''}`}>
                {unlocked ? '✓ ' : ''}Day {dayTarget}
                {dayTarget === 66 ? ' (Habit)' : ''}
              </span>
            );
          })}
        </div>
      </div>

      {/* Weekly AI Insights (M3 F11) */}
      {insights ? (
        <div className="card">
          <p className="section-title" style={{ marginBottom: 6 }}>
            Weekly After-Action Insight
          </p>
          <p className="small" style={{ margin: '0 0 6px' }}>
            {insights.summary}
          </p>
          <p className="small" style={{ margin: 0, color: 'var(--accent)' }}>
            Next week focus: {insights.focusNextWeek}
          </p>
        </div>
      ) : null}
    </div>
  );
}
