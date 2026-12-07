import { useState } from 'react';
import {
  DAY_ONE_DEFAULT_SEEDS,
  DEFAULT_USER_ID,
  initializeDayOnePlan,
  OPTIONAL_FOURTH_SEED,
  type SeedTaskChoice,
} from '../db/dexie';
import { ALL_CATEGORIES, type TaskCategory, type UserProfile } from '../types/domain';
import { getEffectiveDate } from '../utils/date';

interface OnboardingFlowProps {
  onComplete: (todayDate: string) => Promise<void>;
}

const SWAP_ALT_TWO: SeedTaskChoice = {
  title: '10 deep breaths before touching phone',
  category: 'Discipline',
  difficulty: 1,
  targetValue: 1,
  unit: 'session',
  why: 'Reset attention right on waking.',
  isHeadline: false,
};

export function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [name, setName] = useState('Builder');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [dayBoundary, setDayBoundary] = useState(4);
  const [focusAreas, setFocusAreas] = useState<TaskCategory[]>(['Discipline', 'Body', 'Mind']);
  const [toneIntensity, setToneIntensity] = useState(50);
  const [seeds, setSeeds] = useState<SeedTaskChoice[]>(DAY_ONE_DEFAULT_SEEDS);
  const [includeFourth, setIncludeFourth] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function toggleFocus(cat: TaskCategory) {
    setFocusAreas((prev) =>
      prev.includes(cat)
        ? prev.length > 1
          ? prev.filter((c) => c !== cat)
          : prev
        : [...prev, cat],
    );
  }

  function swapOptionalSeed(idx: number) {
    if (idx === 0) return; // PRD §7 F1: Day-1 headline is always "Make your bed"
    setSeeds((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        return item.title === SWAP_ALT_TWO.title ? DAY_ONE_DEFAULT_SEEDS[idx] : SWAP_ALT_TWO;
      }),
    );
  }

  async function finishOnboarding() {
    setSubmitting(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const user: UserProfile = {
        id: DEFAULT_USER_ID,
        name: name.trim() || 'Builder',
        timezone: tz,
        wakeTime,
        dayBoundary,
        focusAreas,
        toneIntensity,
        hardMode: false,
        onboardedAt: new Date().toISOString(),
        reminderSettings: {
          enabled: true,
          morningTime: wakeTime,
          eveningTime: '21:30',
          middayNudge: true,
          streakAtRiskAlert: true,
          quietStart: '22:30',
          quietEnd: '06:30',
        },
      };

      const todayDate = getEffectiveDate(dayBoundary);
      const chosenTasks = includeFourth ? [...seeds, OPTIONAL_FOURTH_SEED] : seeds;
      await initializeDayOnePlan(user, todayDate, chosenTasks);
      await onComplete(todayDate);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="app-shell" style={{ paddingBottom: 24 }}>
      <div className="top-header">
        <div className="brand-mark">
          <span className="brand-badge">1%</span>
          <span>1% Better</span>
        </div>
        {step < 2 ? (
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => setStep(2)}
            data-testid="skip-intro-btn"
          >
            Skip intro
          </button>
        ) : null}
      </div>

      {step === 0 ? (
        <div className="card highlight">
          <p className="section-title">Step 1 of 3 · Philosophy</p>
          <h1 style={{ fontSize: '1.5rem', margin: '8px 0' }}>
            1.01<sup>365</sup> = <span style={{ color: 'var(--accent)' }}>37.8×</span>
          </h1>
          <p className="muted" style={{ lineHeight: 1.5 }}>
            A todo app with a conscience. One small daily 1% Challenge, zero-friction AI logging,
            and an honest Potential % + Discipline score.
          </p>
          <div className="card" style={{ marginTop: 12 }}>
            <div style={{ marginBottom: 8 }}>
              <strong>Atomic Habits:</strong> Start absurdly small. Day 1 is making your bed.
            </div>
            <div>
              <strong>Can’t Hurt Me:</strong> Brutal self-honesty. Leaks count against your score.
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn primary grow"
              onClick={() => setStep(1)}
              data-testid="onboarding-next-1"
            >
              Calibrate System →
            </button>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="card">
          <p className="section-title">Step 2 of 3 · Calibration</p>
          <h2 style={{ fontSize: '1.2rem', margin: '6px 0 12px' }}>Tune your daily mirror</h2>

          <div className="field">
            <label className="field-label" htmlFor="onb-name">
              Your name
            </label>
            <input
              id="onb-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label className="field-label" htmlFor="onb-wake">
                Wake time
              </label>
              <input
                id="onb-wake"
                type="time"
                className="input"
                value={wakeTime}
                onChange={(e) => setWakeTime(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="onb-boundary">
                Day resets at
              </label>
              <select
                id="onb-boundary"
                className="select"
                value={dayBoundary}
                onChange={(e) => setDayBoundary(Number(e.target.value))}
              >
                <option value={3}>3:00 AM</option>
                <option value={4}>4:00 AM (default)</option>
                <option value={5}>5:00 AM</option>
                <option value={0}>Midnight (0:00)</option>
              </select>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Focus areas</span>
            <div className="chip-row">
              {ALL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`chip ${focusAreas.includes(cat) ? 'selected' : ''}`}
                  onClick={() => toggleFocus(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="onb-tone">
              Coach Tone:{' '}
              {toneIntensity <= 33
                ? 'Clear (Calm)'
                : toneIntensity >= 67
                  ? 'Goggins (Hard)'
                  : 'Balanced (Middle)'}
            </label>
            <input
              id="onb-tone"
              type="range"
              min={0}
              max={100}
              value={toneIntensity}
              onChange={(e) => setToneIntensity(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--accent)' }}
            />
          </div>

          <div className="btn-row" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => setStep(0)}>
              Back
            </button>
            <button
              type="button"
              className="btn primary grow"
              onClick={() => setStep(2)}
              data-testid="onboarding-next-2"
            >
              See Day 1 Plan →
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="card highlight">
          <p className="section-title">Step 3 of 3 · Day 1 Seed Plan</p>
          <h2 style={{ fontSize: '1.2rem', margin: '6px 0 6px' }}>Start small. Win Day 1.</h2>
          <p className="small muted" style={{ margin: '0 0 12px' }}>
            Day 1’s headline 1% Challenge is always <strong>Make your bed</strong> (1.5× score
            multiplier). Works offline immediately.
          </p>

          {seeds.map((task, idx) => (
            <div key={task.title + idx} className="task-row">
              <div className="task-main">
                <div className="task-title">
                  {task.isHeadline ? '★ ' : ''}
                  {task.title}
                </div>
                <div className="task-sub">
                  <span className={`tag ${task.isHeadline ? 'accent' : ''}`}>
                    {task.isHeadline ? '1% Challenge · 1.5×' : task.category}
                  </span>
                  <span>Diff {task.difficulty}</span>
                </div>
              </div>
              {idx > 0 ? (
                <button type="button" className="btn sm" onClick={() => swapOptionalSeed(idx)}>
                  Swap
                </button>
              ) : null}
            </div>
          ))}

          <div style={{ marginTop: 10 }}>
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={includeFourth}
                onChange={(e) => setIncludeFourth(e.target.checked)}
              />
              Add optional night note: “{OPTIONAL_FOURTH_SEED.title}”
            </label>
          </div>

          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn primary grow"
              disabled={submitting}
              onClick={finishOnboarding}
              data-testid="commit-day-one-btn"
            >
              {submitting ? 'Starting Day 1...' : 'Commit Day 1 Plan →'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
