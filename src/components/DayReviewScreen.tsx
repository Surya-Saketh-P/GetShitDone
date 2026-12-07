import { useEffect, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { fetchTomorrowSuggestions, swapTomorrowPick } from '../services/api';
import type {
  CompletionEntry,
  DayScoreRecord,
  LeakEntry,
  PlanItem,
  TomorrowSuggestion,
} from '../types/domain';
import { addDaysToDateString } from '../utils/date';

interface DayReviewScreenProps {
  todayDate: string;
  score: DayScoreRecord | null;
  plannedItems: PlanItem[];
  completions: CompletionEntry[];
  leaks: LeakEntry[];
  onInspectScore: () => void;
  onLockTomorrowPlan: (
    tomorrowDate: string,
    chosenItems: TomorrowSuggestion[],
    headlineId: string,
  ) => Promise<void>;
  onAskCoachReflection: (reflection: string) => Promise<void>;
}

export function DayReviewScreen({
  todayDate,
  score,
  plannedItems,
  completions,
  leaks,
  onInspectScore,
  onLockTomorrowPlan,
  onAskCoachReflection,
}: DayReviewScreenProps) {
  const tomorrowDate = addDaysToDateString(todayDate, 1);
  const [suggestions, setSuggestions] = useState<TomorrowSuggestion[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [headlineId, setHeadlineId] = useState<string>('');
  const [loadingPicks, setLoadingPicks] = useState(true);
  const [reflection, setReflection] = useState('');
  const [locking, setLocking] = useState(false);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingPicks(true);
    fetchTomorrowSuggestions(todayDate, plannedItems).then((list) => {
      if (!active) return;
      setSuggestions(list);
      const defaults = new Set<string>();
      let defaultHeadline = '';
      for (const s of list) {
        if (!s.isCarryover) {
          if (defaults.size < 3 || s.isEasyWin) defaults.add(s.id);
        }
        if (s.recommendedHeadline) defaultHeadline = s.id;
      }
      if (!defaultHeadline && list[0]) defaultHeadline = list[0].id;
      if (defaultHeadline) defaults.add(defaultHeadline);
      setSelectedIds(defaults);
      setHeadlineId(defaultHeadline);
      setLoadingPicks(false);
    });
    return () => {
      active = false;
    };
  }, [todayDate, plannedItems]);

  function togglePick(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        if (headlineId === id) {
          const firstRemaining = [...next][0] ?? '';
          setHeadlineId(firstRemaining);
        }
      } else {
        next.add(id);
        if (!headlineId) setHeadlineId(id);
      }
      return next;
    });
  }

  async function handleSwap(item: TomorrowSuggestion) {
    const exclude = suggestions.map((s) => s.title);
    const alt = await swapTomorrowPick(item.title, item.difficulty, item.category, exclude);
    if (!alt) return;
    setSuggestions((prev) => prev.map((s) => (s.id === item.id ? alt : s)));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
        next.add(alt.id);
      }
      return next;
    });
    if (headlineId === item.id) {
      setHeadlineId(alt.id);
    }
  }

  async function handleLockPlan() {
    const chosen = suggestions.filter((s) => selectedIds.has(s.id));
    if (chosen.length === 0) return;
    setLocking(true);
    try {
      const chosenHeadline = chosen.some((c) => c.id === headlineId) ? headlineId : chosen[0].id;
      await onLockTomorrowPlan(tomorrowDate, chosen, chosenHeadline);
      setLockedMessage(`Tomorrow’s plan (${tomorrowDate}) locked with ${chosen.length} tasks.`);
    } finally {
      setLocking(false);
    }
  }

  async function handleSendReflection(e: React.FormEvent) {
    e.preventDefault();
    if (!reflection.trim()) return;
    await onAskCoachReflection(reflection.trim());
    setReflection('');
  }

  const carryovers = suggestions.filter((s) => s.isCarryover);
  const progressionChoices = suggestions.filter((s) => !s.isCarryover);
  const topLeak = [...leaks].sort((a, b) => b.minutes - a.minutes)[0];

  return (
    <div>
      <div className="section-header">
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Day Review · {todayDate}</h2>
        {score ? (
          <button type="button" className="btn sm" onClick={onInspectScore}>
            Breakdown / Override
          </button>
        ) : null}
      </div>

      {/* Review Summary */}
      <div className="card highlight">
        <div className="grid-2">
          <div>
            <div className="small muted">Potential %</div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--accent)' }}>
              {score?.potentialPct ?? 0}%
            </div>
          </div>
          <div>
            <div className="small muted">Discipline</div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800 }}>
              {score?.disciplineScore ?? 0}/100
            </div>
          </div>
        </div>
        <p style={{ margin: '8px 0 4px', fontWeight: 600 }}>
          {score?.verdict ?? 'Log at least one task to generate today’s verdict.'}
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          {score?.rationale}
        </p>
        {score?.overrideFlag ? (
          <div style={{ marginTop: 8 }}>
            <span className="tag accent">{score.overrideFlag}</span>
          </div>
        ) : null}
      </div>

      {/* Wins & Named Leaks */}
      <div className="card">
        <p className="section-title" style={{ marginBottom: 6 }}>
          Wins ({completions.length}) & Leaks ({leaks.length})
        </p>
        {completions.length > 0 ? (
          <p className="small" style={{ margin: '0 0 8px' }}>
            <strong>Wins:</strong>{' '}
            {completions.map((c) => `${c.title} (${c.points} pts)`).join(' · ')}
          </p>
        ) : (
          <p className="small muted" style={{ margin: '0 0 8px' }}>
            No wins recorded today.
          </p>
        )}
        {topLeak ? (
          <p className="small" style={{ margin: 0, color: 'var(--warning)' }}>
            <strong>Primary leak:</strong> The {topLeak.minutes} min of {topLeak.type} cost −
            {score?.leakPenalty ?? Math.min(20, Math.round(topLeak.minutes / 6))} Potential %.
          </p>
        ) : (
          <p className="small" style={{ margin: 0, color: 'var(--success)' }}>
            Clean focus day — zero leaks reported.
          </p>
        )}
      </div>

      {/* Optional "How did today go?" reflection */}
      <form onSubmit={handleSendReflection} className="card">
        <label className="field-label" htmlFor="review-reflection">
          Optional: How did today go?
        </label>
        <div className="btn-row">
          <input
            id="review-reflection"
            className="input"
            style={{ flex: 1 }}
            placeholder="Send a reflection to your coach..."
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
          />
          <button type="submit" className="btn sm primary" disabled={!reflection.trim()}>
            Send
          </button>
        </div>
      </form>

      {/* Pick Tomorrow */}
      <div className="card" data-testid="pick-tomorrow-card">
        <div className="section-header">
          <p className="section-title">Pick Tomorrow ({tomorrowDate})</p>
          <span className="tag accent">Star 1 headline ★</span>
        </div>
        <p className="small muted" style={{ margin: '0 0 10px' }}>
          Commit to the items you choose. Missed tasks never auto-roll over — decide per item.
        </p>

        {loadingPicks ? (
          <p className="small muted">Generating 1% progression choices...</p>
        ) : (
          <>
            {carryovers.length > 0 ? (
              <div style={{ marginBottom: 12 }}>
                <p className="small" style={{ fontWeight: 700, margin: '0 0 6px' }}>
                  Carry over missed items?
                </p>
                {carryovers.map((item) => (
                  <TomorrowChoiceRow
                    key={item.id}
                    item={item}
                    selected={selectedIds.has(item.id)}
                    isHeadline={headlineId === item.id}
                    onToggle={() => togglePick(item.id)}
                    onStar={() => {
                      setSelectedIds((prev) => new Set(prev).add(item.id));
                      setHeadlineId(item.id);
                    }}
                    onSwap={() => handleSwap(item)}
                  />
                ))}
              </div>
            ) : null}

            {progressionChoices.map((item) => (
              <TomorrowChoiceRow
                key={item.id}
                item={item}
                selected={selectedIds.has(item.id)}
                isHeadline={headlineId === item.id}
                onToggle={() => togglePick(item.id)}
                onStar={() => {
                  setSelectedIds((prev) => new Set(prev).add(item.id));
                  setHeadlineId(item.id);
                }}
                onSwap={() => handleSwap(item)}
              />
            ))}

            {lockedMessage ? (
              <p className="small" style={{ color: 'var(--success)', marginTop: 10 }}>
                {lockedMessage}
              </p>
            ) : null}

            <button
              type="button"
              className="btn primary"
              style={{ width: '100%', marginTop: 12 }}
              disabled={selectedIds.size === 0 || locking}
              onClick={handleLockPlan}
              data-testid="lock-tomorrow-btn"
            >
              {locking ? 'Locking Plan...' : `Lock Tomorrow’s Plan (${selectedIds.size} tasks)`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function TomorrowChoiceRow({
  item,
  selected,
  isHeadline,
  onToggle,
  onStar,
  onSwap,
}: {
  item: TomorrowSuggestion;
  selected: boolean;
  isHeadline: boolean;
  onToggle: () => void;
  onStar: () => void;
  onSwap: () => void;
}) {
  return (
    <div className="task-row">
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggle}
        aria-label={`Commit ${item.title}`}
        style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--accent)' }}
      />
      <div className="task-main">
        <div className="task-title">{item.title}</div>
        <div className="task-sub">
          <span className="tag">{item.category}</span>
          <span>D:{item.difficulty}</span>
          <span>{item.changeSummary}</span>
          {item.isEasyWin ? <span className="tag success">Easy win</span> : null}
          {item.isGraduatedHabit ? <span className="tag">Baseline habit</span> : null}
        </div>
      </div>
      <div className="btn-row">
        <button
          type="button"
          className="icon-btn"
          style={{
            width: 32,
            height: 32,
            borderColor: isHeadline ? 'var(--accent)' : undefined,
            color: isHeadline ? 'var(--accent)' : undefined,
          }}
          onClick={onStar}
          aria-label={`Set ${item.title} as tomorrow's 1% Challenge`}
          title="Star as 1% Challenge"
        >
          <Star size={14} fill={isHeadline ? '#ff6a00' : 'none'} />
        </button>
        {!item.isCarryover ? (
          <button
            type="button"
            className="icon-btn"
            style={{ width: 32, height: 32 }}
            onClick={onSwap}
            aria-label={`Swap ${item.title}`}
            title="Swap for similar difficulty"
          >
            <RefreshCw size={13} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
