import { DEFAULT_SCORING_CONFIG, type ScoringConfig, type ToneBand } from '../../config/scoring.js';
import type {
  CompletionInput,
  DayScoreInput,
  DayScoreResult,
  DisciplineBreakdown,
  LeakInput,
  OverrideRecord,
  PlannedTaskInput,
  TaskCategory,
  TaskPointsDetail,
} from './types.js';

export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function getToneBand(toneIntensity: number): ToneBand {
  if (toneIntensity <= 33) return 'clear';
  if (toneIntensity >= 67) return 'goggins';
  return 'balanced';
}

export function validateScoringFactors(
  difficulty: number,
  effortFactor: number,
  qualityFactor: number,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): void {
  const { bounds } = config;
  if (
    !Number.isInteger(difficulty) ||
    difficulty < bounds.difficultyMin ||
    difficulty > bounds.difficultyMax
  ) {
    throw new Error(
      `Invalid difficulty ${difficulty}: must be an integer in [${bounds.difficultyMin}, ${bounds.difficultyMax}]`,
    );
  }
  if (effortFactor < bounds.effortMin || effortFactor > bounds.effortMax) {
    throw new Error(
      `Invalid effortFactor ${effortFactor}: must be in [${bounds.effortMin}, ${bounds.effortMax}]`,
    );
  }
  if (qualityFactor < bounds.qualityMin || qualityFactor > bounds.qualityMax) {
    throw new Error(
      `Invalid qualityFactor ${qualityFactor}: must be in [${bounds.qualityMin}, ${bounds.qualityMax}]`,
    );
  }
}

export function computeSingleTaskPoints(
  difficulty: number,
  effortFactor: number,
  qualityFactor: number,
  isHeadline: boolean,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): { rawPoints: number; multiplier: number } {
  validateScoringFactors(difficulty, effortFactor, qualityFactor, config);
  const multiplier = isHeadline ? config.headlineChallengeMultiplier : 1;
  const rawPoints = roundTo(difficulty * effortFactor * qualityFactor * multiplier, 4);
  return { rawPoints, multiplier };
}

export function computePlanPoints(
  plannedItems: PlannedTaskInput[],
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): number {
  let total = 0;
  for (const item of plannedItems) {
    const multiplier = item.isHeadline ? config.headlineChallengeMultiplier : 1;
    // Committed plan targets assume baseline 1.0 effort and 1.0 quality
    total += item.difficulty * 1.0 * 1.0 * multiplier;
  }
  return roundTo(total, 2);
}

export function computeLeakPenalty(
  leaks: LeakInput[],
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
  hardMode = false,
): { leakMinutes: number; leakPenalty: number } {
  let leakMinutes = 0;
  for (const leak of leaks) {
    if (leak.minutes > 0) {
      leakMinutes += leak.minutes;
    }
  }
  const minutesPerPoint = hardMode
    ? config.hardModeLeakMinutesPerPoint
    : config.leakPenaltyMinutesPerPoint;
  const maxPenalty = hardMode ? config.hardModeLeakMaxPerDay : config.leakPenaltyMaxPerDay;
  const rawPenalty = leakMinutes / minutesPerPoint;
  const leakPenalty = roundTo(Math.min(rawPenalty, maxPenalty), 2);
  return { leakMinutes: roundTo(leakMinutes, 2), leakPenalty };
}

export function computeCompoundingMultiplier(
  potentialPct: number,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): number {
  const clampedPct = clamp(potentialPct, 0, 100);
  return roundTo(1 + config.compoundingDailyStep * (clampedPct / 100), 6);
}

export function computeCompoundingIndex(
  dailyPotentialPcts: number[],
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): number {
  let index = 1.0;
  for (const pct of dailyPotentialPcts) {
    index *= computeCompoundingMultiplier(pct, config);
  }
  return roundTo(index, 4);
}

export function getVerdictForDiscipline(
  disciplineScore: number,
  toneIntensity = 50,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): string {
  const band = getToneBand(toneIntensity);
  const rounded = Math.round(clamp(disciplineScore, 0, 100));
  const match =
    config.verdictBands.find((rule) => rounded >= rule.minScore && rounded <= rule.maxScore) ??
    config.verdictBands[0];
  return match[band];
}

function applyCategorySoftCaps(
  completions: CompletionInput[],
  config: ScoringConfig,
): { details: TaskPointsDetail[]; pointsEarned: number } {
  const unplannedTotals = new Map<TaskCategory, number>();
  const details: TaskPointsDetail[] = [];
  let pointsEarned = 0;

  for (const completion of completions) {
    const { rawPoints, multiplier } = computeSingleTaskPoints(
      completion.difficulty,
      completion.effortFactor,
      completion.qualityFactor,
      completion.isHeadline,
      config,
    );

    let effectivePoints = rawPoints;
    let softCapped = false;

    // Planned items always receive full credit; unplanned items respect per-category soft caps
    if (!completion.taskId && !completion.isHeadline) {
      const prior = unplannedTotals.get(completion.category) ?? 0;
      const cap = config.categorySoftCapPoints;
      if (prior >= cap) {
        effectivePoints = rawPoints * config.categoryOverflowMultiplier;
        softCapped = true;
      } else if (prior + rawPoints > cap) {
        const withinCap = cap - prior;
        const overflow = rawPoints - withinCap;
        effectivePoints = withinCap + overflow * config.categoryOverflowMultiplier;
        softCapped = true;
      }
      unplannedTotals.set(completion.category, prior + rawPoints);
    }

    effectivePoints = roundTo(effectivePoints, 2);
    pointsEarned += effectivePoints;
    details.push({
      id: completion.id,
      title: completion.title,
      category: completion.category,
      difficulty: completion.difficulty,
      effortFactor: completion.effortFactor,
      qualityFactor: completion.qualityFactor,
      isHeadline: completion.isHeadline,
      multiplier,
      rawPoints: roundTo(rawPoints, 2),
      effectivePoints,
      softCapped,
    });
  }

  return { details, pointsEarned: roundTo(pointsEarned, 2) };
}

function computeDisciplineBreakdown(
  input: DayScoreInput,
  leakMinutes: number,
  headlineDone: boolean,
  config: ScoringConfig,
): { score: number; breakdown: DisciplineBreakdown } {
  const weights = config.disciplineWeights;

  // 1. Commitments kept (difficulty-weighted share of planned items fully completed)
  let plannedWeight = 0;
  let completedWeight = 0;
  for (const item of input.plannedItems) {
    const itemWeight = item.difficulty * (item.isHeadline ? config.headlineChallengeMultiplier : 1);
    plannedWeight += itemWeight;
    if (item.status === 'done') {
      completedWeight += itemWeight;
    }
  }
  const commitmentsRatio = plannedWeight > 0 ? completedWeight / plannedWeight : 0;
  const commitmentsKept = roundTo(weights.commitmentsKept * clamp(commitmentsRatio, 0, 1), 2);

  // 2. Leak control (1 - normalized leaks)
  const leakRatio = clamp(leakMinutes / config.disciplineLeakMaxMinutes, 0, 1);
  const leakControl = roundTo(weights.leakControl * (1 - leakRatio), 2);

  // 3. Consistency (streak & qualifying days in the last 7)
  const qualifyingRatio = clamp(input.qualifyingDaysLast7 / 7, 0, 1);
  const streakRatio = clamp(input.currentStreak / 7, 0, 1);
  const consistency = roundTo(weights.consistency * (0.5 * qualifyingRatio + 0.5 * streakRatio), 2);

  // 4. Difficulty-seeking (attempted harder than yesterday's hardest or over-delivered)
  let todayMaxDiff = 0;
  let overDelivered = false;
  for (const c of input.completions) {
    if (c.difficulty > todayMaxDiff) todayMaxDiff = c.difficulty;
    if (c.effortFactor > 1.0) overDelivered = true;
  }
  for (const item of input.plannedItems) {
    if ((item.status === 'done' || item.status === 'partial') && item.difficulty > todayMaxDiff) {
      todayMaxDiff = item.difficulty;
    }
  }
  let diffRatio = 0;
  if (input.completions.length > 0) {
    if (todayMaxDiff > input.yesterdayMaxDifficulty || overDelivered) {
      diffRatio = 1.0;
    } else if (todayMaxDiff >= input.yesterdayMaxDifficulty && todayMaxDiff > 0) {
      diffRatio = 0.5;
    }
  }
  const difficultySeeking = roundTo(weights.difficultySeeking * diffRatio, 2);

  // 5. Headline challenge completed
  const headlineChallenge = headlineDone ? weights.headlineChallenge : 0;

  const rawScore =
    commitmentsKept + leakControl + consistency + difficultySeeking + headlineChallenge;
  const score = Math.round(clamp(rawScore, 0, 100));

  return {
    score,
    breakdown: {
      commitmentsKept,
      commitmentsKeptMax: weights.commitmentsKept,
      leakControl,
      leakControlMax: weights.leakControl,
      consistency,
      consistencyMax: weights.consistency,
      difficultySeeking,
      difficultySeekingMax: weights.difficultySeeking,
      headlineChallenge,
      headlineChallengeMax: weights.headlineChallenge,
    },
  };
}

function buildRationale(
  pointsEarned: number,
  potentialPoints: number,
  bonusPoints: number,
  leakMinutes: number,
  leakPenalty: number,
  headlineDone: boolean,
  leaks: LeakInput[],
  toneIntensity: number,
): string {
  const band = getToneBand(toneIntensity);
  const topLeak = [...leaks].sort((a, b) => b.minutes - a.minutes)[0];
  const leakPart =
    leakMinutes > 0 && topLeak
      ? `Leak: ${topLeak.minutes}m ${topLeak.type} (−${leakPenalty} pts).`
      : 'Zero leaks logged.';
  const bonusPart = bonusPoints > 0 ? ` +${bonusPoints} bonus pts above cap.` : '';
  const challengePart = headlineDone ? '1% Challenge complete (1.5×).' : '1% Challenge open.';

  if (band === 'goggins') {
    return `${pointsEarned}/${potentialPoints} potential pts earned. ${challengePart} ${leakPart}${bonusPart}`;
  }
  if (band === 'clear') {
    return `Earned ${pointsEarned} of ${potentialPoints} potential pts. ${challengePart} ${leakPart}${bonusPart}`;
  }
  return `${pointsEarned} / ${potentialPoints} potential pts · ${challengePart} ${leakPart}${bonusPart}`;
}

export function applyOverridesToPotentialPct(
  computedPotentialPct: number,
  overrides: OverrideRecord[] = [],
): { finalPotentialPct: number; overrideCount: number; overrideFlag: string | null } {
  if (overrides.length === 0) {
    return { finalPotentialPct: computedPotentialPct, overrideCount: 0, overrideFlag: null };
  }
  const latest = overrides[overrides.length - 1];
  const finalPotentialPct = Math.round(clamp(latest.newScore, 0, 100));
  const count = overrides.length;
  const overrideFlag = `${count} self-adjusted ${count === 1 ? 'score' : 'scores'}`;
  return { finalPotentialPct, overrideCount: count, overrideFlag };
}

/**
 * Pure deterministic scoring calculation for one day (PRD §9, §10, §11).
 * Identical inputs and config always yield identical outputs.
 */
export function computeDayScore(
  input: DayScoreInput,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): DayScoreResult {
  const hardMode = Boolean(input.hardMode);
  const toneIntensity = input.toneIntensity ?? config.defaultToneIntensity;

  const planPoints = computePlanPoints(input.plannedItems, config);
  const floorPlanPoints = hardMode
    ? Math.max(config.minPlanPointsFloor, config.hardModeIdealDayPlanPoints)
    : config.minPlanPointsFloor;
  const effectivePlanPoints = Math.max(planPoints, floorPlanPoints);
  const potentialPoints = roundTo(effectivePlanPoints * (1 + config.baselineAllowanceRatio), 2);

  const { details, pointsEarned } = applyCategorySoftCaps(input.completions, config);
  const { leakMinutes, leakPenalty } = computeLeakPenalty(input.leaks, config, hardMode);

  const bonusPoints = roundTo(Math.max(0, pointsEarned - potentialPoints), 2);
  const cappedEarned = Math.min(pointsEarned, potentialPoints);
  const rawPct = potentialPoints > 0 ? (100 * cappedEarned) / potentialPoints - leakPenalty : 0;
  const computedPotentialPct = Math.round(clamp(rawPct, 0, 100));

  const { finalPotentialPct, overrideCount, overrideFlag } = applyOverridesToPotentialPct(
    computedPotentialPct,
    input.overrides,
  );

  const headlineDone =
    input.plannedItems.some((item) => item.isHeadline && item.status === 'done') ||
    input.completions.some((c) => c.isHeadline);

  const { score: disciplineScore, breakdown: disciplineBreakdown } = computeDisciplineBreakdown(
    input,
    leakMinutes,
    headlineDone,
    config,
  );

  const qualifiesForStreak = hardMode
    ? headlineDone && finalPotentialPct >= config.hardModeQualifyingMinPotentialPct
    : headlineDone || finalPotentialPct >= config.qualifyingMinPotentialPct;

  const compoundingMultiplier = computeCompoundingMultiplier(finalPotentialPct, config);
  const baseIndex = input.previousCompoundingIndex > 0 ? input.previousCompoundingIndex : 1.0;
  const compoundingIndex = roundTo(baseIndex * compoundingMultiplier, 4);

  const verdict = getVerdictForDiscipline(disciplineScore, toneIntensity, config);
  const rationale = buildRationale(
    pointsEarned,
    potentialPoints,
    bonusPoints,
    leakMinutes,
    leakPenalty,
    headlineDone,
    input.leaks,
    toneIntensity,
  );

  return {
    date: input.date,
    pointsEarned,
    planPoints,
    potentialPoints,
    bonusPoints,
    leakMinutes,
    leakPenalty,
    potentialPct: finalPotentialPct,
    computedPotentialPct,
    disciplineScore,
    compoundingMultiplier,
    compoundingIndex,
    headlineDone,
    qualifiesForStreak,
    verdict,
    rationale,
    overrideCount,
    overrideFlag,
    taskDetails: details,
    disciplineBreakdown,
    hardMode,
  };
}

/**
 * Recompute an ordered sequence of historical days under a given ScoringConfig.
 */
export function recomputeHistoricalDays(
  days: Array<Omit<DayScoreInput, 'previousCompoundingIndex'>>,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): DayScoreResult[] {
  let runningIndex = 1.0;
  const results: DayScoreResult[] = [];
  for (const day of days) {
    const res = computeDayScore(
      {
        ...day,
        previousCompoundingIndex: runningIndex,
      },
      config,
    );
    runningIndex = res.compoundingIndex;
    results.push(res);
  }
  return results;
}
