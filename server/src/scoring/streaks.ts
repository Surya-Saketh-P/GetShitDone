import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from '../../config/scoring.js';
import type { MilestoneRecord, StreakState, StreakUpdateResult } from './types.js';

export const INITIAL_STREAK_STATE: StreakState = {
  currentCount: 0,
  displayCount: 0,
  longestCount: 0,
  lastQualifiedDay: null,
  missedDaysInRow: 0,
  freezeTokens: 0,
  lastFreezeAwardStreak: 0,
};

export function isQualifyingDay(
  potentialPct: number,
  headlineDone: boolean,
  hardMode = false,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): boolean {
  if (hardMode) {
    return headlineDone && potentialPct >= config.hardModeQualifyingMinPotentialPct;
  }
  return headlineDone || potentialPct >= config.qualifyingMinPotentialPct;
}

/**
 * Updates streak state for a day using Momentum & Freeze Token rules (PRD §8 F6):
 * - Qualifying day increments streak and grants 1 freeze token every 7-day milestone (max 2).
 * - First missed day auto-uses a freeze token if available; otherwise halves streak display
 *   (momentum, not perfection) so the next qualifying day resumes from the halved streak.
 * - Second consecutive unprotected missed day resets streak to 0.
 */
export function evaluateStreakDay(
  prev: StreakState,
  date: string,
  qualified: boolean,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): StreakUpdateResult {
  if (qualified) {
    // Resume from halved displayCount if recovering from a single unprotected miss
    const baseStreak = prev.missedDaysInRow === 1 ? prev.displayCount : prev.currentCount;
    const nextCurrent = baseStreak + 1;
    const nextLongest = Math.max(prev.longestCount, nextCurrent);

    let freezeTokens = prev.freezeTokens;
    let lastFreezeAwardStreak = prev.lastFreezeAwardStreak;
    let freezeAwarded = false;

    if (
      nextCurrent > 0 &&
      nextCurrent % config.freezeTokenStreakInterval === 0 &&
      nextCurrent > prev.lastFreezeAwardStreak &&
      freezeTokens < config.freezeTokenMax
    ) {
      freezeTokens = Math.min(config.freezeTokenMax, freezeTokens + 1);
      lastFreezeAwardStreak = nextCurrent;
      freezeAwarded = true;
    }

    return {
      nextState: {
        currentCount: nextCurrent,
        displayCount: nextCurrent,
        longestCount: nextLongest,
        lastQualifiedDay: date,
        missedDaysInRow: 0,
        freezeTokens,
        lastFreezeAwardStreak,
      },
      qualified: true,
      freezeUsed: false,
      freezeAwarded,
      halvedByMomentum: false,
      resetOccurred: false,
    };
  }

  // Day was missed
  if (prev.currentCount === 0 && prev.displayCount === 0) {
    return {
      nextState: { ...prev, missedDaysInRow: prev.missedDaysInRow + 1 },
      qualified: false,
      freezeUsed: false,
      freezeAwarded: false,
      halvedByMomentum: false,
      resetOccurred: false,
    };
  }

  // Freeze token auto-protects a missed day
  if (prev.freezeTokens > 0) {
    return {
      nextState: {
        ...prev,
        freezeTokens: prev.freezeTokens - 1,
        missedDaysInRow: 0,
      },
      qualified: false,
      freezeUsed: true,
      freezeAwarded: false,
      halvedByMomentum: false,
      resetOccurred: false,
    };
  }

  const nextMissed = prev.missedDaysInRow + 1;
  if (nextMissed === 1) {
    const halved = Math.max(1, Math.floor(prev.currentCount / 2));
    return {
      nextState: {
        ...prev,
        displayCount: halved,
        missedDaysInRow: 1,
      },
      qualified: false,
      freezeUsed: false,
      freezeAwarded: false,
      halvedByMomentum: true,
      resetOccurred: false,
    };
  }

  // Second consecutive unprotected miss resets streak
  return {
    nextState: {
      ...prev,
      currentCount: 0,
      displayCount: 0,
      missedDaysInRow: nextMissed,
      lastFreezeAwardStreak: 0,
    },
    qualified: false,
    freezeUsed: false,
    freezeAwarded: false,
    halvedByMomentum: false,
    resetOccurred: true,
  };
}

const MILESTONE_LABELS: Record<number, { label: string; description: string }> = {
  7: {
    label: 'Day 7 · First Week',
    description: 'Seven qualifying days. Friction is fading and the system is taking root.',
  },
  30: {
    label: 'Day 30 · Compounding Proof',
    description: 'Thirty days of showing up. Small daily edges are now visible momentum.',
  },
  66: {
    label: 'Day 66 · Automaticity Marker',
    description: 'Research benchmark for habit formation. Discipline is becoming identity.',
  },
  100: {
    label: 'Day 100 · ~2.7× Trajectory',
    description: 'One hundred days stacked. You kept the promise when novelty wore off.',
  },
  365: {
    label: 'Day 365 · 37.8× Year',
    description: 'One full year of 1% steps. Proof that systems outlast willpower.',
  },
};

export function evaluateMilestones(
  streakCount: number,
  totalQualifyingDays: number,
  existingMilestones: MilestoneRecord[],
  date: string,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): MilestoneRecord[] {
  const existingTypes = new Set(existingMilestones.map((m) => m.type));
  const newlyEarned: MilestoneRecord[] = [];
  const marker = Math.max(streakCount, totalQualifyingDays);

  for (const dayTarget of config.milestoneDays) {
    const type = `day_${dayTarget}`;
    if (marker >= dayTarget && !existingTypes.has(type)) {
      const meta = MILESTONE_LABELS[dayTarget] ?? {
        label: `Day ${dayTarget} Milestone`,
        description: `${dayTarget} qualifying days of consistent 1% execution.`,
      };
      newlyEarned.push({
        id: `milestone-${type}`,
        type,
        dayCount: dayTarget,
        achievedOn: date,
        label: meta.label,
        description: meta.description,
      });
    }
  }

  return newlyEarned;
}
