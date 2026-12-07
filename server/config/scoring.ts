export type ToneBand = 'clear' | 'balanced' | 'goggins';

export interface DisciplineWeights {
  commitmentsKept: number;
  leakControl: number;
  consistency: number;
  difficultySeeking: number;
  headlineChallenge: number;
}

export interface ScoringBounds {
  difficultyMin: number;
  difficultyMax: number;
  effortMin: number;
  effortMax: number;
  qualityMin: number;
  qualityMax: number;
}

export interface VerdictRule {
  minScore: number;
  maxScore: number;
  clear: string;
  balanced: string;
  goggins: string;
}

export interface ScoringConfig {
  dayBoundaryHour: number;
  baselineAllowanceRatio: number;
  headlineChallengeMultiplier: number;
  leakPenaltyMinutesPerPoint: number;
  leakPenaltyMaxPerDay: number;
  disciplineLeakMaxMinutes: number;
  qualifyingMinPotentialPct: number;
  freezeTokenStreakInterval: number;
  freezeTokenMax: number;
  habitGraduationDays: number;
  maxHarderItemsPerDay: number;
  defaultToneIntensity: number;
  compoundingDailyStep: number;
  minPlanPointsFloor: number;
  categorySoftCapPoints: number;
  categoryOverflowMultiplier: number;
  hardModeIdealDayPlanPoints: number;
  hardModeLeakMinutesPerPoint: number;
  hardModeLeakMaxPerDay: number;
  hardModeQualifyingMinPotentialPct: number;
  milestoneDays: number[];
  bounds: ScoringBounds;
  disciplineWeights: DisciplineWeights;
  verdictBands: VerdictRule[];
}

/**
 * Single source of truth for all scoring weights, limits, and rules (PRD §9, §11).
 * Never hard-code scoring weights inside logic functions.
 */
export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  dayBoundaryHour: 4, // 4:00 AM local
  baselineAllowanceRatio: 0.2, // +20% of committed points
  headlineChallengeMultiplier: 1.5, // 1.5x for today's 1% Challenge
  leakPenaltyMinutesPerPoint: 6, // 1 point per 6 min
  leakPenaltyMaxPerDay: 20, // capped at 20 points/day
  disciplineLeakMaxMinutes: 180, // 180 min leak -> 0/20 leak control
  qualifyingMinPotentialPct: 50, // Challenge done OR Potential % >= 50
  freezeTokenStreakInterval: 7, // +1 per 7-day streak
  freezeTokenMax: 2, // max 2 freeze tokens held
  habitGraduationDays: 14, // 14 consecutive days to graduate into baseline habit
  maxHarderItemsPerDay: 3, // max 3 harder items per day
  defaultToneIntensity: 50, // Middle of Clear (0) <-> Goggins (100)
  compoundingDailyStep: 0.01, // 1.01x on a 100% day
  minPlanPointsFloor: 3.5, // Anti-gaming floor so 1 tiny task cannot score high alone
  categorySoftCapPoints: 8.0, // Unplanned extra points per category above 8.0 diminish
  categoryOverflowMultiplier: 0.5,
  hardModeIdealDayPlanPoints: 8.0, // Stricter ideal day target in Hard mode
  hardModeLeakMinutesPerPoint: 4, // Stricter leak penalty in Hard mode
  hardModeLeakMaxPerDay: 30,
  hardModeQualifyingMinPotentialPct: 60,
  milestoneDays: [7, 30, 66, 100, 365],
  bounds: {
    difficultyMin: 1,
    difficultyMax: 5,
    effortMin: 0.5,
    effortMax: 1.2,
    qualityMin: 0.5,
    qualityMax: 1.0,
  },
  disciplineWeights: {
    commitmentsKept: 45,
    leakControl: 20,
    consistency: 15,
    difficultySeeking: 10,
    headlineChallenge: 10,
  },
  verdictBands: [
    {
      minScore: 0,
      maxScore: 39,
      clear: 'Day lost. Reset tonight and lower the friction.',
      balanced: 'Day lost. Reset tonight.',
      goggins: 'You quit on the plan today. Own it, reset tonight, do not repeat it.',
    },
    {
      minScore: 40,
      maxScore: 69,
      clear: 'Solid effort with room to tighten your system.',
      balanced: 'Decent, not your best.',
      goggins: 'Half-measures do not compound. You left potential on the table.',
    },
    {
      minScore: 70,
      maxScore: 89,
      clear: 'Strong execution. Keep the system steady tomorrow.',
      balanced: 'Strong day.',
      goggins: 'Good work. Stay hungry — do not get comfortable.',
    },
    {
      minScore: 90,
      maxScore: 100,
      clear: 'Elite consistency. Your system carried you today.',
      balanced: 'Elite day. Do it again.',
      goggins: 'Uncommon discipline. Lock it in and stack another tomorrow.',
    },
  ],
};
