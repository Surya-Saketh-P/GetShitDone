export type TaskCategory = 'Body' | 'Mind' | 'Discipline' | 'Work' | 'Health' | 'Relationships';

export const ALL_CATEGORIES: TaskCategory[] = [
  'Discipline',
  'Body',
  'Mind',
  'Health',
  'Work',
  'Relationships',
];

export type PlanItemStatus = 'planned' | 'done' | 'partial' | 'skipped';

export interface ReminderSettings {
  enabled: boolean;
  morningTime: string;
  eveningTime: string;
  middayNudge: boolean;
  streakAtRiskAlert: boolean;
  quietStart: string;
  quietEnd: string;
}

export interface UserProfile {
  id: string;
  name: string;
  timezone: string;
  wakeTime: string;
  dayBoundary: number; // 0-12, default 4 (4:00 AM)
  focusAreas: TaskCategory[];
  toneIntensity: number; // 0 (Clear) .. 100 (Goggins), default 50
  reminderSettings: ReminderSettings;
  hardMode: boolean;
  onboardedAt: string;
}

export interface TaskTemplate {
  id: string;
  userId: string;
  title: string;
  category: TaskCategory;
  baseDifficulty: number;
  unit: string;
  currentTarget: number;
  isGraduatedHabit: boolean;
  consecutiveCompletions: number;
  consecutiveMisses: number;
  lastProgressedAt?: string | null;
  why?: string;
  deletedAt?: string | null;
}

export interface DayPlan {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  headlineChallengeId: string | null;
  committedPoints: number;
  baselineAllowance: number;
}

export interface PlanItem {
  id: string;
  dayPlanId: string;
  date: string;
  templateId?: string | null;
  title: string;
  category: TaskCategory;
  why?: string;
  targetValue: number;
  unit: string;
  difficulty: number;
  isHeadline: boolean;
  status: PlanItemStatus;
  deletedAt?: string | null;
}

export interface CompletionEntry {
  id: string;
  userId: string;
  date: string;
  taskId?: string | null;
  title: string;
  category: TaskCategory;
  durationMin: number;
  difficulty: number;
  effortFactor: number;
  qualityFactor: number;
  points: number;
  isHeadline: boolean;
  source: 'manual' | 'ai';
  aiReasoning?: string;
  note?: string;
  timestamp: string;
  deletedAt?: string | null;
}

export interface LeakEntry {
  id: string;
  userId: string;
  date: string;
  type: string;
  minutes: number;
  note?: string;
  timestamp: string;
  deletedAt?: string | null;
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

export interface DayScoreRecord {
  id: string;
  userId: string;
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
  pendingSync?: boolean;
  computedAt: string;
}

export interface ScoreOverrideRecord {
  id: string;
  dayId: string;
  userId: string;
  date: string;
  oldScore: number;
  newScore: number;
  reason: string;
  timestamp: string;
}

export interface ExtractedTaskDraft {
  title: string;
  category: TaskCategory;
  duration_min: number;
  planned_task_id: string | null;
  difficulty: number;
  effort_factor: number;
  quality_factor: number;
  reasoning: string;
}

export interface ExtractedLeakDraft {
  type: string;
  minutes: number;
}

export interface CoachParsedPayload {
  tasks: ExtractedTaskDraft[];
  leaks: ExtractedLeakDraft[];
  clarifying_question: string | null;
  reply: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  date: string;
  role: 'user' | 'assistant';
  content: string;
  parsedJson?: CoachParsedPayload | null;
  cardStatus?: 'pending' | 'accepted' | 'edited' | 'rejected' | null;
  source?: string;
  createdAt: string;
}

export interface StreakState {
  userId: string;
  currentCount: number;
  displayCount: number;
  longestCount: number;
  lastQualifiedDay: string | null;
  missedDaysInRow: number;
  freezeTokens: number;
  lastFreezeAwardStreak: number;
}

export interface MilestoneRecord {
  id: string;
  userId: string;
  type: string;
  dayCount: number;
  achievedOn: string;
  label: string;
  description: string;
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

export interface WeeklyInsights {
  avgPotential: number;
  avgDiscipline: number;
  challengeRate: number;
  topCategory: TaskCategory;
  topLeak: { type: string; minutes: number } | null;
  focusNextWeek: string;
  summary: string;
}

export interface SyncQueueItem {
  id: string;
  date: string;
  queuedAt: string;
  attempts: number;
}
