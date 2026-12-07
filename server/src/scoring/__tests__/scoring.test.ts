import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from '../../../config/scoring.js';
import {
  computeCompoundingIndex,
  computeCompoundingMultiplier,
  computeDayScore,
  computePlanPoints,
  computeSingleTaskPoints,
  evaluateMilestones,
  evaluateStreakDay,
  generateTomorrowPicks,
  getSimilarDifficultyAlternative,
  INITIAL_STREAK_STATE,
  recomputeHistoricalDays,
  updateHabitGraduation,
} from '../index.js';
import type { DayScoreInput, ProgressionTemplate } from '../types.js';

function makeWorkedExampleInput(): DayScoreInput {
  return {
    date: '2026-12-07',
    plannedItems: [
      {
        id: 'p1',
        title: 'Make bed',
        category: 'Discipline',
        difficulty: 1,
        isHeadline: true,
        status: 'done',
      },
      {
        id: 'p2',
        title: 'Gym 30 min',
        category: 'Body',
        difficulty: 3,
        isHeadline: false,
        status: 'done',
      },
      {
        id: 'p3',
        title: 'Read 20 pages',
        category: 'Mind',
        difficulty: 2,
        isHeadline: false,
        status: 'done',
      },
    ],
    completions: [
      {
        id: 'c1',
        taskId: 'p1',
        title: 'Make bed',
        category: 'Discipline',
        durationMin: 3,
        difficulty: 1,
        effortFactor: 1.0,
        qualityFactor: 1.0,
        isHeadline: true,
        source: 'manual',
      },
      {
        id: 'c2',
        taskId: 'p2',
        title: 'Gym 45 min',
        category: 'Body',
        durationMin: 45,
        difficulty: 3,
        effortFactor: 1.1,
        qualityFactor: 1.0,
        isHeadline: false,
        source: 'ai',
        aiReasoning: 'Over-delivered: 45 min vs 30 min target.',
      },
      {
        id: 'c3',
        taskId: 'p3',
        title: 'Read 20 pages',
        category: 'Mind',
        durationMin: 25,
        difficulty: 2,
        effortFactor: 1.0,
        qualityFactor: 1.0,
        isHeadline: false,
        source: 'manual',
      },
    ],
    leaks: [{ id: 'l1', type: 'scrolling', minutes: 60 }],
    yesterdayMaxDifficulty: 3,
    currentStreak: 5,
    qualifyingDaysLast7: 5,
    previousCompoundingIndex: 1.0,
  };
}

describe('PRD §10 Worked Scoring Example & §15 Scoring Engine Suite', () => {
  it('reproduces the end-to-end worked example from PRD §10 (Potential% = 77)', () => {
    const result = computeDayScore(makeWorkedExampleInput());

    expect(result.planPoints).toBe(6.5);
    expect(result.potentialPoints).toBe(7.8);
    expect(result.pointsEarned).toBe(6.8);
    expect(result.leakPenalty).toBe(10);
    expect(result.potentialPct).toBe(77);
    expect(result.headlineDone).toBe(true);
    expect(result.disciplineScore).toBeGreaterThanOrEqual(70);
  });

  it('1. Determinism: identical inputs produce identical output across 1,000 runs', () => {
    const input = makeWorkedExampleInput();
    const baseline = computeDayScore(input);

    for (let i = 0; i < 1000; i += 1) {
      const current = computeDayScore(input);
      expect(current).toEqual(baseline);
    }
  });

  it('2. Headline multiplier: completing the 1% Challenge contributes 1.5x its base points', () => {
    const base = computeSingleTaskPoints(2, 1.0, 1.0, false);
    const headline = computeSingleTaskPoints(2, 1.0, 1.0, true);

    expect(base.rawPoints).toBe(2.0);
    expect(headline.multiplier).toBe(1.5);
    expect(headline.rawPoints).toBe(3.0);
  });

  it('3. Leak penalty & cap: 60 min leak = -10, 180 min leak = -20 (capped), never below 0 Potential %', () => {
    const input60: DayScoreInput = {
      ...makeWorkedExampleInput(),
      leaks: [{ id: 'l1', type: 'scrolling', minutes: 60 }],
    };
    const input180: DayScoreInput = {
      ...makeWorkedExampleInput(),
      leaks: [{ id: 'l1', type: 'scrolling', minutes: 180 }],
    };
    const inputHugeLeak: DayScoreInput = {
      ...makeWorkedExampleInput(),
      plannedItems: [
        {
          id: 'p1',
          title: 'Read',
          category: 'Mind',
          difficulty: 2,
          isHeadline: false,
          status: 'planned',
        },
        {
          id: 'p2',
          title: 'Walk',
          category: 'Body',
          difficulty: 2,
          isHeadline: false,
          status: 'planned',
        },
      ],
      completions: [],
      leaks: [{ id: 'l1', type: 'scrolling', minutes: 300 }],
    };

    expect(computeDayScore(input60).leakPenalty).toBe(10);
    expect(computeDayScore(input180).leakPenalty).toBe(20);
    expect(computeDayScore(inputHugeLeak).leakPenalty).toBe(20);
    expect(computeDayScore(inputHugeLeak).potentialPct).toBe(0);
  });

  it('4. Clamp: Potential % never exits [0, 100] and Discipline never exits [0, 100]', () => {
    const overachieving: DayScoreInput = {
      ...makeWorkedExampleInput(),
      leaks: [],
      completions: [
        ...makeWorkedExampleInput().completions,
        {
          id: 'extra1',
          title: 'Deep work',
          category: 'Work',
          durationMin: 120,
          difficulty: 5,
          effortFactor: 1.2,
          qualityFactor: 1.0,
          isHeadline: false,
          source: 'ai',
        },
      ],
      currentStreak: 30,
      qualifyingDaysLast7: 7,
    };
    const zeroDay: DayScoreInput = {
      date: '2026-12-07',
      plannedItems: [
        {
          id: 'p1',
          title: 'Make bed',
          category: 'Discipline',
          difficulty: 1,
          isHeadline: true,
          status: 'skipped',
        },
      ],
      completions: [],
      leaks: [{ id: 'l1', type: 'doom-scrolling', minutes: 240 }],
      yesterdayMaxDifficulty: 3,
      currentStreak: 0,
      qualifyingDaysLast7: 0,
      previousCompoundingIndex: 1.0,
    };

    const high = computeDayScore(overachieving);
    const low = computeDayScore(zeroDay);

    expect(high.potentialPct).toBeGreaterThanOrEqual(0);
    expect(high.potentialPct).toBeLessThanOrEqual(100);
    expect(high.disciplineScore).toBeGreaterThanOrEqual(0);
    expect(high.disciplineScore).toBeLessThanOrEqual(100);

    expect(low.potentialPct).toBe(0);
    expect(low.disciplineScore).toBeGreaterThanOrEqual(0);
    expect(low.disciplineScore).toBeLessThanOrEqual(100);
  });

  it('5. Baseline allowance: PotentialPoints = PlanPoints * 1.20; bonus above cap is tracked separately without inflating %', () => {
    const plannedItems = makeWorkedExampleInput().plannedItems;
    const planPoints = computePlanPoints(plannedItems);
    expect(planPoints).toBe(6.5);

    const surplusInput: DayScoreInput = {
      ...makeWorkedExampleInput(),
      leaks: [{ id: 'l1', type: 'scrolling', minutes: 60 }],
      completions: [
        ...makeWorkedExampleInput().completions,
        {
          id: 'extra',
          title: 'Extra deep work',
          category: 'Work',
          durationMin: 90,
          difficulty: 4,
          effortFactor: 1.0,
          qualityFactor: 1.0,
          isHeadline: false,
          source: 'ai',
        },
      ],
    };

    const result = computeDayScore(surplusInput);
    expect(result.potentialPoints).toBe(7.8); // 6.5 * 1.20
    expect(result.pointsEarned).toBe(10.8); // 6.8 + 4.0
    expect(result.bonusPoints).toBe(3.0); // 10.8 - 7.8 tracked separately
    // Capped at 100% raw before -10 leak penalty => 90%, not 100 * 10.8 / 7.8 - 10
    expect(result.potentialPct).toBe(90);
  });

  it('6. Anti-gaming: a 1-tiny-task plan cannot yield a high Potential % by itself', () => {
    const tinyPlan: DayScoreInput = {
      date: '2026-12-07',
      plannedItems: [
        {
          id: 'tiny',
          title: 'Drink water',
          category: 'Health',
          difficulty: 1,
          isHeadline: false,
          status: 'done',
        },
      ],
      completions: [
        {
          id: 'c-tiny',
          taskId: 'tiny',
          title: 'Drink water',
          category: 'Health',
          durationMin: 1,
          difficulty: 1,
          effortFactor: 1.0,
          qualityFactor: 1.0,
          isHeadline: false,
          source: 'manual',
        },
      ],
      leaks: [],
      yesterdayMaxDifficulty: 1,
      currentStreak: 1,
      qualifyingDaysLast7: 1,
      previousCompoundingIndex: 1.0,
    };

    const result = computeDayScore(tinyPlan);
    expect(result.potentialPct).toBeLessThan(40);
    expect(result.qualifiesForStreak).toBe(false);
  });

  it('7. Strong vs. weak day: full plan + no leaks scores strictly higher than half-plan + heavy leaks', () => {
    const strongDay: DayScoreInput = {
      ...makeWorkedExampleInput(),
      leaks: [],
    };
    const weakDay: DayScoreInput = {
      ...makeWorkedExampleInput(),
      plannedItems: [
        { ...makeWorkedExampleInput().plannedItems[0], status: 'done' },
        { ...makeWorkedExampleInput().plannedItems[1], status: 'partial' },
        { ...makeWorkedExampleInput().plannedItems[2], status: 'skipped' },
      ],
      completions: [
        makeWorkedExampleInput().completions[0],
        {
          ...makeWorkedExampleInput().completions[1],
          effortFactor: 0.6,
          qualityFactor: 0.5,
        },
      ],
      leaks: [{ id: 'l-heavy', type: 'procrastination', minutes: 120 }],
    };

    const strong = computeDayScore(strongDay);
    const weak = computeDayScore(weakDay);

    expect(strong.potentialPct).toBeGreaterThan(weak.potentialPct);
    expect(strong.disciplineScore).toBeGreaterThan(weak.disciplineScore);
  });

  it('8. Override audit: writes (old, new, reason) and review flags the override count', () => {
    const overridden = computeDayScore({
      ...makeWorkedExampleInput(),
      overrides: [
        {
          id: 'ov1',
          oldScore: 77,
          newScore: 82,
          reason: 'Forgot to include morning mobility warm-up.',
          timestamp: '2026-12-07T21:00:00Z',
        },
        {
          id: 'ov2',
          oldScore: 82,
          newScore: 80,
          reason: 'Adjusted down for distraction during gym.',
          timestamp: '2026-12-07T21:05:00Z',
        },
      ],
    });

    expect(overridden.computedPotentialPct).toBe(77);
    expect(overridden.potentialPct).toBe(80);
    expect(overridden.overrideCount).toBe(2);
    expect(overridden.overrideFlag).toBe('2 self-adjusted scores');
  });

  it('9. Recompute: changing a config weight and recomputing a historical day yields the new, reproducible score', () => {
    const history = [makeWorkedExampleInput()];
    const original = recomputeHistoricalDays(history, DEFAULT_SCORING_CONFIG)[0];

    const customConfig: ScoringConfig = {
      ...DEFAULT_SCORING_CONFIG,
      headlineChallengeMultiplier: 2.0,
      leakPenaltyMinutesPerPoint: 3, // harsher leak penalty
    };

    const recomputed1 = recomputeHistoricalDays(history, customConfig)[0];
    const recomputed2 = recomputeHistoricalDays(history, customConfig)[0];

    expect(recomputed1).toEqual(recomputed2);
    expect(recomputed1.leakPenalty).toBe(20); // 60 / 3 = 20
    expect(recomputed1.potentialPct).not.toBe(original.potentialPct);
  });

  it('10. Compounding index: 100% multiplies by 1.01, 50% by 1.005, 0% by ~1.000', () => {
    expect(computeCompoundingMultiplier(100)).toBeCloseTo(1.01, 6);
    expect(computeCompoundingMultiplier(50)).toBeCloseTo(1.005, 6);
    expect(computeCompoundingMultiplier(0)).toBeCloseTo(1.0, 6);

    const hundredPerfectDays = Array.from({ length: 100 }, () => 100);
    const index100 = computeCompoundingIndex(hundredPerfectDays);
    expect(index100).toBeCloseTo(2.7048, 2);
  });
});

describe('Streaks, Momentum, Freeze Tokens, Progression & Hard Mode', () => {
  it('validates factor bounds strictly', () => {
    expect(() => computeSingleTaskPoints(6, 1.0, 1.0, false)).toThrow();
    expect(() => computeSingleTaskPoints(3, 1.5, 1.0, false)).toThrow();
    expect(() => computeSingleTaskPoints(3, 1.0, 0.4, false)).toThrow();
  });

  it('awards freeze tokens every 7 days (max 2) and applies momentum halving on unprotected misses', () => {
    let state = INITIAL_STREAK_STATE;
    for (let d = 1; d <= 7; d += 1) {
      const res = evaluateStreakDay(state, `2026-12-0${d}`, true);
      state = res.nextState;
    }
    expect(state.currentCount).toBe(7);
    expect(state.freezeTokens).toBe(1);

    // First miss auto-consumes the freeze token
    const freezeProtected = evaluateStreakDay(state, '2026-12-08', false);
    expect(freezeProtected.freezeUsed).toBe(true);
    expect(freezeProtected.nextState.currentCount).toBe(7);
    expect(freezeProtected.nextState.freezeTokens).toBe(0);

    // Unprotected miss halves display (momentum, not perfection)
    const firstUnprotectedMiss = evaluateStreakDay(freezeProtected.nextState, '2026-12-09', false);
    expect(firstUnprotectedMiss.halvedByMomentum).toBe(true);
    expect(firstUnprotectedMiss.nextState.displayCount).toBe(3);

    // Second consecutive miss resets streak
    const secondMiss = evaluateStreakDay(firstUnprotectedMiss.nextState, '2026-12-10', false);
    expect(secondMiss.resetOccurred).toBe(true);
    expect(secondMiss.nextState.currentCount).toBe(0);
    expect(secondMiss.nextState.displayCount).toBe(0);
  });

  it('evaluates Day 7 and Day 66 milestones without duplicates', () => {
    const m7 = evaluateMilestones(7, 7, [], '2026-12-14');
    expect(m7.map((m) => m.dayCount)).toEqual([7]);
    const m66 = evaluateMilestones(66, 66, m7, '2027-02-11');
    expect(m66.map((m) => m.dayCount)).toEqual([30, 66]);
  });

  it('enforces §9.5 progression rules: no difficulty jump after missed day, max 3 harder items, easy win, and 14-day graduation', () => {
    let tpl: ProgressionTemplate = {
      id: 't1',
      title: 'Deep focus reading',
      category: 'Mind',
      baseDifficulty: 2,
      unit: 'min',
      currentTarget: 20,
      isGraduatedHabit: false,
      consecutiveCompletions: 13,
      consecutiveMisses: 0,
    };
    tpl = updateHabitGraduation(tpl, true);
    expect(tpl.consecutiveCompletions).toBe(14);
    expect(tpl.isGraduatedHabit).toBe(true);

    const picksAfterMiss = generateTomorrowPicks({
      templates: [tpl],
      todayPlannedItems: [],
      focusAreas: ['Mind', 'Body'],
      lastDayQualified: false,
      yesterdayHeadlineDifficulty: 2,
    });

    expect(picksAfterMiss.some((p) => p.isEasyWin)).toBe(true);
    expect(picksAfterMiss.filter((p) => p.isHarderThanBaseline).length).toBeLessThanOrEqual(3);
    expect(picksAfterMiss.every((p) => p.difficulty <= 2)).toBe(true);

    const swap = getSimilarDifficultyAlternative('Make your bed', 2, 'Discipline');
    expect(swap.title).not.toBe('Make your bed');
    expect(Math.abs(swap.difficulty - 2)).toBeLessThanOrEqual(1);
  });

  it('scores Hard mode strictly lower than standard mode on identical inputs', () => {
    const standard = computeDayScore({ ...makeWorkedExampleInput(), hardMode: false });
    const hard = computeDayScore({ ...makeWorkedExampleInput(), hardMode: true });
    expect(hard.potentialPct).toBeLessThan(standard.potentialPct);
  });
});
