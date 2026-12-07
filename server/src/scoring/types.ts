export type TaskCategory = 'Body' | 'Mind' | 'Discipline' | 'Work' | 'Health' | 'Relationships';

export type PlanItemStatus = 'planned' | 'done' | 'partial' | 'skipped';

export interface PlannedTaskInput {
  id: string;
  title: string;
  category: TaskCategory;
  difficulty: number;
  isHeadline: boolean;
  status: PlanItemStatus;
  effortFactor?: number;
  qualityFactor?: number;
}

export interface CompletionInput {
  id: string;
  taskId?: string | null;
  title: string;
  category: TaskCategory;
  durationMin: number;
  difficulty: number;
  effortFactor: number;
  qualityFactor: number;
  isHeadline: boolean;
  source: 'manual' | 'ai';
  aiReasoning?: string;
}

export interface LeakInput {
  id: string;
  type: string;
  minutes: number;
  note?: string;
}

export interface OverrideRecord {
  id: string;
  oldScore: number;
  newScore: number;
  reason: string;
  timestamp: string;
}

export interface DayScoreInput {
  date: string;
  plannedItems: PlannedTaskInput[];
  completions: CompletionInput[];
  leaks: LeakInput[];
  yesterdayMaxDifficulty: number;
  currentStreak: number;
  qualifyingDaysLast7: number;
  previousCompoundingIndex: number;
  toneIntensity?: number;
  hardMode?: boolean;
  overrides?: OverrideRecord[];
}

export interface TaskPointsDetail {
  id: string;
  title: string;
  category: TaskCategory;
  difficulty: number;
  effortFactor: number;
  qualityFactor: number;
  isHeadline: boolean;
  multiplier: number;
  rawPoints: number;
  effectivePoints: number;
  softCapped: boolean;
}

export interface DisciplineBreakdown {
  commitmentsKept: number;
  commitmentsKeptMax: number;
  leakControl: number;
  leakControlMax: number;
  consistency: number;
  consistencyMax: number;
  difficultySeeking: number;
  difficultySeekingMax: number;
  headlineChallenge: number;
  headlineChallengeMax: number;
}

export interface DayScoreResult {
  date: string;
  pointsEarned: number;
  planPoints: number;
  potentialPoints: number;
  bonusPoints: number;
  leakMinutes: number;
  leakPenalty: number;
  potentialPct: number;
  computedPotentialPct: number;
  disciplineScore: number;
  compoundingMultiplier: number;
  compoundingIndex: number;
  headlineDone: boolean;
  qualifiesForStreak: boolean;
  verdict: string;
  rationale: string;
  overrideCount: number;
  overrideFlag: string | null;
  taskDetails: TaskPointsDetail[];
  disciplineBreakdown: DisciplineBreakdown;
  hardMode: boolean;
}

export interface StreakState {
  currentCount: number;
  displayCount: number;
  longestCount: number;
  lastQualifiedDay: string | null;
  missedDaysInRow: number;
  freezeTokens: number;
  lastFreezeAwardStreak: number;
}

export interface StreakUpdateResult {
  nextState: StreakState;
  qualified: boolean;
  freezeUsed: boolean;
  freezeAwarded: boolean;
  halvedByMomentum: boolean;
  resetOccurred: boolean;
}

export interface MilestoneRecord {
  id: string;
  type: string;
  dayCount: number;
  achievedOn: string;
  label: string;
  description: string;
}

export interface ProgressionTemplate {
  id: string;
  title: string;
  category: TaskCategory;
  baseDifficulty: number;
  unit: string;
  currentTarget: number;
  isGraduatedHabit: boolean;
  consecutiveCompletions: number;
  consecutiveMisses: number;
  why?: string;
}

export interface TomorrowSuggestion {
  id: string;
  templateId?: string;
  title: string;
  category: TaskCategory;
  difficulty: number;
  targetValue: number;
  unit: string;
  changeSummary: string;
  isEasyWin: boolean;
  isCarryover: boolean;
  isGraduatedHabit: boolean;
  isHarderThanBaseline: boolean;
  recommendedHeadline: boolean;
}
