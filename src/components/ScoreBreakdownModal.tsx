import { useState } from 'react';
import { X } from 'lucide-react';
import type { DayScoreRecord, ScoreOverrideRecord } from '../types/domain';

interface ScoreBreakdownModalProps {
  score: DayScoreRecord;
  overrides: ScoreOverrideRecord[];
  onClose: () => void;
  onSubmitOverride: (newScore: number, reason: string) => Promise<void>;
}

export function ScoreBreakdownModal({
  score,
  overrides,
  onClose,
  onSubmitOverride,
}: ScoreBreakdownModalProps) {
  const [showOverrideForm, setShowOverrideForm] = useState(false);
  const [newScore, setNewScore] = useState(String(score.potentialPct));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bd = score.disciplineBreakdown;

  async function handleSaveOverride(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(newScore);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
      setError('Override score must be between 0 and 100.');
      return;
    }
    if (reason.trim().length < 3) {
      setError('A written reason is required for every score override.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmitOverride(Math.round(numeric), reason.trim());
      setShowOverrideForm(false);
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save override');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="section-header">
          <h3 style={{ margin: 0 }}>Score Breakdown · {score.date}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="card" style={{ marginBottom: 10 }}>
          <div className="grid-2">
            <div>
              <div className="small muted">Potential %</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent)' }}>
                {score.potentialPct}%
              </div>
              {score.overrideCount > 0 ? (
                <div className="small muted">Engine computed: {score.computedPotentialPct}%</div>
              ) : null}
            </div>
            <div>
              <div className="small muted">Discipline</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{score.disciplineScore}/100</div>
              <div className="small muted">Compounding: {score.compoundingIndex.toFixed(4)}×</div>
            </div>
          </div>
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            {score.rationale}
          </p>
        </div>

        <div className="card">
          <p className="section-title" style={{ marginBottom: 8 }}>
            Potential % Formula (Backend Deterministic)
          </p>
          <div className="small" style={{ lineHeight: 1.65 }}>
            <div>
              PointsEarned: <strong>{score.pointsEarned}</strong>
            </div>
            <div>
              PlanPoints (committed): <strong>{score.planPoints}</strong>
            </div>
            <div>
              PotentialPoints (incl. 20% baseline / floor): <strong>{score.potentialPoints}</strong>
            </div>
            <div>
              LeakPenalty ({score.leakMinutes} min): <strong>−{score.leakPenalty} pts</strong>
            </div>
            <div>
              Bonus points above cap: <strong>+{score.bonusPoints}</strong>
            </div>
          </div>
        </div>

        <div className="card">
          <p className="section-title" style={{ marginBottom: 8 }}>
            Completed Items ({score.taskDetails.length})
          </p>
          {score.taskDetails.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>
              No completed tasks scored yet today.
            </p>
          ) : (
            score.taskDetails.map((detail) => (
              <div key={detail.id} className="task-row">
                <div className="task-main">
                  <div className="task-title">
                    {detail.title} {detail.isHeadline ? '★ 1.5×' : ''}
                  </div>
                  <div className="task-sub">
                    <span>{detail.category}</span>
                    <span>D:{detail.difficulty}</span>
                    <span>E:{detail.effortFactor}</span>
                    <span>Q:{detail.qualityFactor}</span>
                    {detail.softCapped ? <span className="tag">Soft-capped</span> : null}
                  </div>
                </div>
                <strong style={{ color: 'var(--accent)' }}>{detail.effectivePoints} pts</strong>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <p className="section-title" style={{ marginBottom: 8 }}>
            Discipline Components (0–100)
          </p>
          {[
            ['Commitments kept', bd.commitmentsKept, bd.commitmentsKeptMax],
            ['Leak control', bd.leakControl, bd.leakControlMax],
            ['Consistency (7d + streak)', bd.consistency, bd.consistencyMax],
            ['Difficulty-seeking', bd.difficultySeeking, bd.difficultySeekingMax],
            ['Headline 1% challenge', bd.headlineChallenge, bd.headlineChallengeMax],
          ].map(([label, val, max]) => (
            <div key={String(label)} style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                <span>{label}</span>
                <strong>
                  {val}/{max}
                </strong>
              </div>
              <div className="progress-bar-track">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${Math.min(100, (Number(val) / Number(max)) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {overrides.length > 0 ? (
          <div className="card">
            <p className="section-title" style={{ marginBottom: 6 }}>
              Audit Log ({score.overrideFlag})
            </p>
            {overrides.map((ov) => (
              <div key={ov.id} className="small" style={{ marginBottom: 6 }}>
                <strong>
                  {ov.oldScore}% → {ov.newScore}%
                </strong>{' '}
                · <span className="muted">{ov.reason}</span>
              </div>
            ))}
          </div>
        ) : null}

        {!showOverrideForm ? (
          <button
            type="button"
            className="btn"
            style={{ width: '100%' }}
            onClick={() => setShowOverrideForm(true)}
          >
            Override Score with Reason
          </button>
        ) : (
          <form onSubmit={handleSaveOverride} className="card">
            <p className="section-title" style={{ marginBottom: 8 }}>
              Self-Adjust Score (Audited)
            </p>
            <div className="field">
              <label className="field-label" htmlFor="override-score">
                New Potential % (0–100)
              </label>
              <input
                id="override-score"
                type="number"
                min={0}
                max={100}
                className="input"
                value={newScore}
                onChange={(e) => setNewScore(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="override-reason">
                Written Reason (required)
              </label>
              <input
                id="override-reason"
                type="text"
                className="input"
                placeholder="e.g., Missed logging offline mobility session"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            {error ? (
              <p className="small" style={{ color: 'var(--danger)' }}>
                {error}
              </p>
            ) : null}
            <div className="btn-row">
              <button type="button" className="btn grow" onClick={() => setShowOverrideForm(false)}>
                Cancel
              </button>
              <button type="submit" className="btn primary grow" disabled={saving}>
                {saving ? 'Saving...' : 'Save Override'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
