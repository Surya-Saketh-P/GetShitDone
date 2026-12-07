import type { DayScoreRecord } from '../types/domain';

interface PotentialRingProps {
  score: DayScoreRecord | null;
  onInspect: () => void;
}

export function PotentialRing({ score, onInspect }: PotentialRingProps) {
  const pct = score?.potentialPct ?? 0;
  const discipline = score?.disciplineScore ?? 0;
  const verdict = score?.verdict ?? 'Complete today’s 1% Challenge to start scoring.';
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(100, Math.max(0, pct)) / 100);

  return (
    <div
      className="card ring-card"
      role="button"
      tabIndex={0}
      onClick={onInspect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onInspect();
      }}
      aria-label="Inspect daily score breakdown"
    >
      <div className="ring-wrap">
        <svg width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">
          <circle cx="56" cy="56" r={radius} fill="none" stroke="#232633" strokeWidth="10" />
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke="#ff6a00"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 56 56)"
            style={{ transition: 'stroke-dashoffset 0.35s ease' }}
          />
        </svg>
        <div className="ring-center">
          <span className="ring-value" data-testid="potential-pct">
            {pct}%
          </span>
          <span className="ring-label">Potential</span>
        </div>
      </div>

      <div className="ring-meta">
        <p className="discipline-line" data-testid="discipline-score">
          Discipline: {discipline}/100
        </p>
        <p className="verdict-line">{verdict}</p>
        <div className="task-sub">
          <span className="tag accent">Tap for math breakdown</span>
          {score?.bonusPoints ? (
            <span className="tag success">+{score.bonusPoints} bonus pts</span>
          ) : null}
          {score?.overrideFlag ? <span className="tag">{score.overrideFlag}</span> : null}
          {score?.pendingSync ? <span className="tag">Pending sync</span> : null}
        </div>
      </div>
    </div>
  );
}
