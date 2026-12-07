import { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type {
  CompletionEntry,
  DayScoreRecord,
  LeakEntry,
  PlanItem,
  ScoreOverrideRecord,
} from '../types/domain';
import { formatFriendlyDate } from '../utils/date';

interface HistoryScreenProps {
  scores: DayScoreRecord[];
  planItems: PlanItem[];
  completions: CompletionEntry[];
  leaks: LeakEntry[];
  overrides: ScoreOverrideRecord[];
  onRecomputeAll: () => Promise<void>;
}

export function HistoryScreen({
  scores,
  planItems,
  completions,
  leaks,
  overrides,
  onRecomputeAll,
}: HistoryScreenProps) {
  const [query, setQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);

  const sortedScores = useMemo(
    () => [...scores].sort((a, b) => b.date.localeCompare(a.date)),
    [scores],
  );

  const filteredDates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedScores;
    return sortedScores.filter((s) => {
      if (
        s.date.includes(q) ||
        s.verdict.toLowerCase().includes(q) ||
        s.rationale.toLowerCase().includes(q)
      ) {
        return true;
      }
      const dayComps = completions.filter((c) => c.date === s.date);
      const dayLeaks = leaks.filter((l) => l.date === s.date);
      return (
        dayComps.some((c) => c.title.toLowerCase().includes(q)) ||
        dayLeaks.some((l) => l.type.toLowerCase().includes(q))
      );
    });
  }, [sortedScores, query, completions, leaks]);

  const activeDate = selectedDate ?? filteredDates[0]?.date ?? null;
  const activeScore = sortedScores.find((s) => s.date === activeDate) ?? null;
  const activeHeadline = planItems.find((p) => p.date === activeDate && p.isHeadline) ?? null;
  const activeComps = completions.filter((c) => c.date === activeDate);
  const activeLeaks = leaks.filter((l) => l.date === activeDate);
  const activeOverrides = overrides.filter((o) => o.date === activeDate);

  async function handleRecompute() {
    setRecomputing(true);
    try {
      await onRecomputeAll();
    } finally {
      setRecomputing(false);
    }
  }

  return (
    <div>
      <div className="section-header">
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>History</h2>
        <button type="button" className="btn sm" onClick={handleRecompute} disabled={recomputing}>
          <RefreshCw size={13} /> {recomputing ? 'Recomputing...' : 'Recompute Scores'}
        </button>
      </div>

      <div className="field" style={{ position: 'relative' }}>
        <input
          className="input"
          placeholder="Search date, task, leak, or verdict..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ paddingLeft: 36 }}
        />
        <Search
          size={16}
          color="#9ca3af"
          style={{ position: 'absolute', left: 12, top: 12, pointerEvents: 'none' }}
        />
      </div>

      {filteredDates.length === 0 ? (
        <div className="card">
          <p className="small muted" style={{ margin: 0 }}>
            No matching historical days yet.
          </p>
        </div>
      ) : (
        <>
          <div className="card">
            <p className="section-title" style={{ marginBottom: 6 }}>
              Days ({filteredDates.length})
            </p>
            {filteredDates.map((s) => (
              <div
                key={s.date}
                className="task-row"
                style={{
                  cursor: 'pointer',
                  background: activeDate === s.date ? 'var(--accent-soft)' : undefined,
                  padding: '8px 6px',
                  borderRadius: 8,
                }}
                onClick={() => setSelectedDate(s.date)}
              >
                <div className="task-main">
                  <div className="task-title">{formatFriendlyDate(s.date)}</div>
                  <div className="task-sub">
                    <span>{s.date}</span>
                    <span>Discipline {s.disciplineScore}</span>
                    {s.overrideFlag ? <span className="tag accent">{s.overrideFlag}</span> : null}
                  </div>
                </div>
                <strong style={{ color: 'var(--accent)' }}>{s.potentialPct}%</strong>
              </div>
            ))}
          </div>

          {activeScore ? (
            <div className="card highlight">
              <p className="section-title" style={{ marginBottom: 6 }}>
                Detail · {activeScore.date}
              </p>
              {activeHeadline ? (
                <p className="small" style={{ margin: '0 0 6px' }}>
                  <strong>1% Challenge:</strong> {activeHeadline.title} ({activeHeadline.status})
                </p>
              ) : null}
              <p className="small" style={{ margin: '0 0 6px' }}>
                <strong>Verdict:</strong> {activeScore.verdict}
              </p>
              <p className="small muted" style={{ margin: '0 0 8px' }}>
                <strong>Rationale:</strong> {activeScore.rationale}
              </p>

              <p className="small" style={{ fontWeight: 700, margin: '8px 0 4px' }}>
                Logs ({activeComps.length})
              </p>
              {activeComps.map((c) => (
                <div key={c.id} className="small muted">
                  • {c.title} [{c.category}] — {c.points} pts{' '}
                  {c.aiReasoning ? `(${c.aiReasoning})` : ''}
                </div>
              ))}

              {activeLeaks.length > 0 ? (
                <div style={{ marginTop: 8 }}>
                  <p className="small" style={{ fontWeight: 700, margin: '0 0 4px' }}>
                    Leaks ({activeLeaks.length})
                  </p>
                  {activeLeaks.map((l) => (
                    <div key={l.id} className="small" style={{ color: 'var(--warning)' }}>
                      • {l.type}: {l.minutes} min
                    </div>
                  ))}
                </div>
              ) : null}

              {activeOverrides.length > 0 ? (
                <div style={{ marginTop: 8 }}>
                  <p className="small" style={{ fontWeight: 700, margin: '0 0 4px' }}>
                    Overrides
                  </p>
                  {activeOverrides.map((ov) => (
                    <div key={ov.id} className="small muted">
                      • {ov.oldScore}% → {ov.newScore}%: {ov.reason}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
