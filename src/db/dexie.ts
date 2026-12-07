import Dexie, { type Table } from 'dexie';
import type {
  ChatMessage,
  CompletionEntry,
  DayPlan,
  DayScoreRecord,
  LeakEntry,
  MilestoneRecord,
  PlanItem,
  ScoreOverrideRecord,
  StreakState,
  SyncQueueItem,
  TaskCategory,
  TaskTemplate,
  UserProfile,
} from '../types/domain';
import { createId } from '../utils/date';

export const DEFAULT_USER_ID = 'local-user';

export class OnePercentBetterDB extends Dexie {
  users!: Table<UserProfile, string>;
  taskTemplates!: Table<TaskTemplate, string>;
  dayPlans!: Table<DayPlan, string>;
  planItems!: Table<PlanItem, string>;
  completions!: Table<CompletionEntry, string>;
  leaks!: Table<LeakEntry, string>;
  dayScores!: Table<DayScoreRecord, string>;
  scoreOverrides!: Table<ScoreOverrideRecord, string>;
  chatMessages!: Table<ChatMessage, string>;
  streaks!: Table<StreakState, string>;
  milestones!: Table<MilestoneRecord, string>;
  syncQueue!: Table<SyncQueueItem, string>;

  constructor() {
    super('one-percent-better-db');
    this.version(1).stores({
      users: 'id',
      taskTemplates: 'id, userId, category, deletedAt',
      dayPlans: 'id, userId, date',
      planItems: 'id, dayPlanId, date, templateId, status, deletedAt',
      completions: 'id, userId, date, taskId, category, deletedAt',
      leaks: 'id, userId, date, deletedAt',
      dayScores: 'id, userId, date',
      scoreOverrides: 'id, dayId, date',
      chatMessages: 'id, userId, date, createdAt',
      streaks: 'userId',
      milestones: 'id, userId, type',
      syncQueue: 'id, date, queuedAt',
    });
  }
}

export const db = new OnePercentBetterDB();

export interface SeedTaskChoice {
  title: string;
  category: TaskCategory;
  difficulty: number;
  targetValue: number;
  unit: string;
  why: string;
  isHeadline: boolean;
}

export const DAY_ONE_DEFAULT_SEEDS: SeedTaskChoice[] = [
  {
    title: 'Make your bed',
    category: 'Discipline',
    difficulty: 1,
    targetValue: 1,
    unit: 'done',
    why: 'Day 1 starts absurdly small: one fast win sets your morning standard.',
    isHeadline: true,
  },
  {
    title: 'Drink a glass of water within 10 min of waking',
    category: 'Health',
    difficulty: 1,
    targetValue: 1,
    unit: 'glass',
    why: 'Hydrate before screens.',
    isHeadline: false,
  },
  {
    title: '5-min walk or stretch',
    category: 'Body',
    difficulty: 1,
    targetValue: 5,
    unit: 'min',
    why: 'Get blood moving with near-zero friction.',
    isHeadline: false,
  },
];

export const OPTIONAL_FOURTH_SEED: SeedTaskChoice = {
  title: 'Write 1 sentence on what you want from tomorrow',
  category: 'Mind',
  difficulty: 1,
  targetValue: 1,
  unit: 'sentence',
  why: 'Close Day 1 with intention.',
  isHeadline: false,
};

export async function initializeDayOnePlan(
  user: UserProfile,
  todayDate: string,
  selectedTasks: SeedTaskChoice[],
): Promise<void> {
  // PRD §7 F1 constraint: Day-1 headline is always "Make your bed"
  const normalizedTasks = selectedTasks.map((t, index) => ({
    ...t,
    isHeadline: t.title.toLowerCase() === 'make your bed' || index === 0,
  }));

  await db.transaction(
    'rw',
    [db.users, db.taskTemplates, db.dayPlans, db.planItems, db.streaks],
    async () => {
      await db.users.put(user);

      const planId = `plan-${user.id}-${todayDate}`;
      let headlineId: string | null = null;

      for (const task of normalizedTasks) {
        const templateId = createId('tpl');
        const itemId = createId('item');
        if (task.isHeadline) {
          headlineId = itemId;
        }

        await db.taskTemplates.put({
          id: templateId,
          userId: user.id,
          title: task.title,
          category: task.category,
          baseDifficulty: task.difficulty,
          unit: task.unit,
          currentTarget: task.targetValue,
          isGraduatedHabit: false,
          consecutiveCompletions: 0,
          consecutiveMisses: 0,
          why: task.why,
          deletedAt: null,
        });

        await db.planItems.put({
          id: itemId,
          dayPlanId: planId,
          date: todayDate,
          templateId,
          title: task.title,
          category: task.category,
          why: task.why,
          targetValue: task.targetValue,
          unit: task.unit,
          difficulty: task.difficulty,
          isHeadline: task.isHeadline,
          status: 'planned',
          deletedAt: null,
        });
      }

      await db.dayPlans.put({
        id: planId,
        userId: user.id,
        date: todayDate,
        headlineChallengeId: headlineId,
        committedPoints: 0,
        baselineAllowance: 0,
      });

      const existingStreak = await db.streaks.get(user.id);
      if (!existingStreak) {
        await db.streaks.put({
          userId: user.id,
          currentCount: 0,
          displayCount: 0,
          longestCount: 0,
          lastQualifiedDay: null,
          missedDaysInRow: 0,
          freezeTokens: 0,
          lastFreezeAwardStreak: 0,
        });
      }
    },
  );
}

export async function ensureDayPlanExists(userId: string, date: string): Promise<DayPlan> {
  const id = `plan-${userId}-${date}`;
  const existing = await db.dayPlans.get(id);
  if (existing) return existing;

  const created: DayPlan = {
    id,
    userId,
    date,
    headlineChallengeId: null,
    committedPoints: 0,
    baselineAllowance: 0,
  };
  await db.dayPlans.put(created);
  return created;
}

export async function deleteAllLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.users,
      db.taskTemplates,
      db.dayPlans,
      db.planItems,
      db.completions,
      db.leaks,
      db.dayScores,
      db.scoreOverrides,
      db.chatMessages,
      db.streaks,
      db.milestones,
      db.syncQueue,
    ],
    async () => {
      await Promise.all([
        db.users.clear(),
        db.taskTemplates.clear(),
        db.dayPlans.clear(),
        db.planItems.clear(),
        db.completions.clear(),
        db.leaks.clear(),
        db.dayScores.clear(),
        db.scoreOverrides.clear(),
        db.chatMessages.clear(),
        db.streaks.clear(),
        db.milestones.clear(),
        db.syncQueue.clear(),
      ]);
    },
  );
}
