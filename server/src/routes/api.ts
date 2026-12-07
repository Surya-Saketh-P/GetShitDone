import { Router } from 'express';
import webpush from 'web-push';
import { z } from 'zod';
import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from '../../config/scoring.js';
import { getActiveAiMode, runAiCoach } from '../ai/coach.js';
import { CoachContextSchema } from '../ai/contract.js';
import {
  deleteAllUserDataInMysql,
  isDbConnected,
  persistDaySyncToMysql,
  savePushSubscription,
} from '../db/mysql.js';
import {
  computeDayScore,
  evaluateMilestones,
  evaluateStreakDay,
  generateTomorrowPicks,
  getSimilarDifficultyAlternative,
  getToneBand,
  INITIAL_STREAK_STATE,
  recomputeHistoricalDays,
} from '../scoring/index.js';
import type {
  DayScoreInput,
  MilestoneRecord,
  StreakState,
  TaskCategory,
} from '../scoring/types.js';

// Configure VAPID keys once for Web Push (PRD §16)
const vapidKeys =
  process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
    ? {
        publicKey: process.env.VAPID_PUBLIC_KEY,
        privateKey: process.env.VAPID_PRIVATE_KEY,
      }
    : webpush.generateVAPIDKeys();

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:local@1percentbetter.app',
  vapidKeys.publicKey,
  vapidKeys.privateKey,
);

const inMemorySubscriptions = new Map<string, webpush.PushSubscription>();

// Simple per-user rate limiter for AI endpoints (PRD §12.3)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

const CategorySchema = z.enum(['Body', 'Mind', 'Discipline', 'Work', 'Health', 'Relationships']);

const PlannedTaskSchema = z.object({
  id: z.string(),
  templateId: z.string().nullable().optional(),
  title: z.string().min(1),
  category: CategorySchema,
  why: z.string().optional(),
  targetValue: z.number().optional(),
  unit: z.string().optional(),
  difficulty: z.number().int().min(1).max(5),
  isHeadline: z.boolean(),
  status: z.enum(['planned', 'done', 'partial', 'skipped']),
  deletedAt: z.string().nullable().optional(),
});

const CompletionSchema = z.object({
  id: z.string(),
  taskId: z.string().nullable().optional(),
  title: z.string().min(1),
  category: CategorySchema,
  durationMin: z.number().min(0),
  difficulty: z.number().int().min(1).max(5),
  effortFactor: z.number().min(0.5).max(1.2),
  qualityFactor: z.number().min(0.5).max(1.0),
  isHeadline: z.boolean(),
  source: z.enum(['manual', 'ai']),
  aiReasoning: z.string().optional(),
  note: z.string().optional(),
  timestamp: z.string().optional(),
  deletedAt: z.string().nullable().optional(),
});

const LeakSchema = z.object({
  id: z.string(),
  type: z.string().min(1),
  minutes: z.number().min(0),
  note: z.string().optional(),
  timestamp: z.string().optional(),
  deletedAt: z.string().nullable().optional(),
});

const OverrideSchema = z.object({
  id: z.string(),
  oldScore: z.number().min(0).max(100),
  newScore: z.number().min(0).max(100),
  reason: z.string().min(1),
  timestamp: z.string(),
});

const CalculateScoreRequestSchema = z.object({
  date: z.string(),
  plannedItems: z.array(PlannedTaskSchema),
  completions: z.array(CompletionSchema),
  leaks: z.array(LeakSchema),
  yesterdayMaxDifficulty: z.number().min(0).max(5).default(1),
  currentStreak: z.number().int().min(0).default(0),
  qualifyingDaysLast7: z.number().int().min(0).max(7).default(0),
  previousCompoundingIndex: z.number().positive().default(1.0),
  toneIntensity: z.number().min(0).max(100).default(50),
  hardMode: z.boolean().default(false),
  overrides: z.array(OverrideSchema).default([]),
});

const SyncDayRequestSchema = z.object({
  user: z.object({
    id: z.string().min(1),
    name: z.string().default('Builder'),
    timezone: z.string().default('UTC'),
    wakeTime: z.string().default('07:00'),
    dayBoundary: z.number().int().min(0).max(12).default(4),
    focusAreas: z.array(CategorySchema).default(['Discipline', 'Body', 'Mind']),
    toneIntensity: z.number().min(0).max(100).default(50),
    reminderSettings: z.record(z.unknown()).default({}),
    hardMode: z.boolean().default(false),
  }),
  dayPlanId: z.string(),
  headlineChallengeId: z.string().nullable(),
  plannedItems: z.array(PlannedTaskSchema),
  completions: z.array(CompletionSchema),
  leaks: z.array(LeakSchema),
  overrides: z.array(OverrideSchema).default([]),
  templates: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        category: CategorySchema,
        baseDifficulty: z.number().int().min(1).max(5),
        unit: z.string(),
        currentTarget: z.number(),
        isGraduatedHabit: z.boolean(),
        consecutiveCompletions: z.number().int().min(0),
        consecutiveMisses: z.number().int().min(0),
        why: z.string().optional(),
      }),
    )
    .default([]),
  chatMessages: z
    .array(
      z.object({
        id: z.string(),
        date: z.string(),
        role: z.enum(['user', 'assistant']),
        content: z.string(),
        parsedJson: z.unknown().optional(),
        createdAt: z.string(),
      }),
    )
    .optional(),
  yesterdayMaxDifficulty: z.number().min(0).max(5).default(1),
  qualifyingDaysLast7: z.number().int().min(0).max(7).default(0),
  totalQualifyingDaysBeforeToday: z.number().int().min(0).default(0),
  previousCompoundingIndex: z.number().positive().default(1.0),
  streakStateBeforeToday: z
    .object({
      currentCount: z.number().int().min(0),
      displayCount: z.number().int().min(0),
      longestCount: z.number().int().min(0),
      lastQualifiedDay: z.string().nullable(),
      missedDaysInRow: z.number().int().min(0),
      freezeTokens: z.number().int().min(0),
      lastFreezeAwardStreak: z.number().int().min(0),
    })
    .default(INITIAL_STREAK_STATE),
  existingMilestones: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        dayCount: z.number().int().min(1),
        achievedOn: z.string(),
        label: z.string(),
        description: z.string(),
      }),
    )
    .default([]),
});

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    dbConnected: isDbConnected(),
    aiMode: getActiveAiMode(),
    vapidPublicKey: vapidKeys.publicKey,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get('/config/scoring', (_req, res) => {
  res.json(DEFAULT_SCORING_CONFIG);
});

apiRouter.post('/scoring/calculate', (req, res) => {
  const parsed = CalculateScoreRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scoring input', issues: parsed.error.issues });
    return;
  }
  const activePlanned = parsed.data.plannedItems.filter((item) => !item.deletedAt);
  const activeCompletions = parsed.data.completions.filter((c) => !c.deletedAt);
  const activeLeaks = parsed.data.leaks.filter((l) => !l.deletedAt);

  const scoreInput: DayScoreInput = {
    ...parsed.data,
    plannedItems: activePlanned,
    completions: activeCompletions,
    leaks: activeLeaks,
  };

  try {
    const result = computeDayScore(scoreInput, DEFAULT_SCORING_CONFIG);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Scoring failed' });
  }
});

apiRouter.post('/scoring/recompute', (req, res) => {
  const daysSchema = z.object({
    days: z.array(CalculateScoreRequestSchema.omit({ previousCompoundingIndex: true })),
    configOverrides: z
      .object({
        headlineChallengeMultiplier: z.number().min(1).max(3).optional(),
        baselineAllowanceRatio: z.number().min(0).max(1).optional(),
        leakPenaltyMinutesPerPoint: z.number().min(1).max(30).optional(),
      })
      .optional(),
  });

  const parsed = daysSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recompute payload', issues: parsed.error.issues });
    return;
  }

  const customConfig: ScoringConfig = {
    ...DEFAULT_SCORING_CONFIG,
    ...parsed.data.configOverrides,
  };

  const results = recomputeHistoricalDays(
    parsed.data.days.map((d) => ({
      ...d,
      plannedItems: d.plannedItems.filter((item) => !item.deletedAt),
      completions: d.completions.filter((c) => !c.deletedAt),
      leaks: d.leaks.filter((l) => !l.deletedAt),
    })),
    customConfig,
  );
  res.json({ results, config: customConfig });
});

apiRouter.post('/days/:date/sync', async (req, res) => {
  const date = req.params.date;
  const parsed = SyncDayRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid day sync payload', issues: parsed.error.issues });
    return;
  }

  const payload = parsed.data;
  const activePlanned = payload.plannedItems.filter((item) => !item.deletedAt);
  const activeCompletions = payload.completions.filter((c) => !c.deletedAt);
  const activeLeaks = payload.leaks.filter((l) => !l.deletedAt);

  // Compute today's deterministic score
  const scoreInput: DayScoreInput = {
    date,
    plannedItems: activePlanned,
    completions: activeCompletions,
    leaks: activeLeaks,
    yesterdayMaxDifficulty: payload.yesterdayMaxDifficulty,
    currentStreak: payload.streakStateBeforeToday.displayCount,
    qualifyingDaysLast7: payload.qualifyingDaysLast7,
    previousCompoundingIndex: payload.previousCompoundingIndex,
    toneIntensity: payload.user.toneIntensity,
    hardMode: payload.user.hardMode,
    overrides: payload.overrides,
  };

  const dayScore = computeDayScore(scoreInput, DEFAULT_SCORING_CONFIG);

  // Evaluate streak state deterministically (recomputing from before-today snapshot)
  let nextStreak: StreakState = payload.streakStateBeforeToday;
  let streakUpdate = null;
  if (payload.streakStateBeforeToday.lastQualifiedDay !== date) {
    streakUpdate = evaluateStreakDay(
      payload.streakStateBeforeToday,
      date,
      dayScore.qualifiesForStreak,
      DEFAULT_SCORING_CONFIG,
    );
    nextStreak = streakUpdate.nextState;
  }

  const totalQualifying =
    payload.totalQualifyingDaysBeforeToday + (dayScore.qualifiesForStreak ? 1 : 0);
  const newMilestones: MilestoneRecord[] = evaluateMilestones(
    nextStreak.currentCount,
    totalQualifying,
    payload.existingMilestones,
    date,
    DEFAULT_SCORING_CONFIG,
  );
  const allMilestones = [...payload.existingMilestones, ...newMilestones];

  const completionPointsById = new Map(
    dayScore.taskDetails.map((detail) => [detail.id, detail.effectivePoints]),
  );

  let mysqlPersisted = false;
  try {
    mysqlPersisted = await persistDaySyncToMysql({
      user: payload.user,
      date,
      dayPlanId: payload.dayPlanId,
      headlineChallengeId: payload.headlineChallengeId,
      plannedItems: payload.plannedItems,
      completions: payload.completions.map((c) => ({
        ...c,
        points: completionPointsById.get(c.id) ?? 0,
        timestamp: c.timestamp ?? new Date().toISOString(),
      })),
      leaks: payload.leaks.map((l) => ({
        ...l,
        timestamp: l.timestamp ?? new Date().toISOString(),
      })),
      overrides: payload.overrides,
      templates: payload.templates,
      chatMessages: payload.chatMessages,
      dayScore,
      streak: nextStreak,
      milestones: allMilestones,
    });
  } catch (err) {
    console.warn('[sync] MySQL persist warning:', err);
  }

  res.json({
    dayScore,
    streak: nextStreak,
    streakUpdate,
    newMilestones,
    allMilestones,
    mysqlPersisted,
  });
});

apiRouter.post('/coach/chat', async (req, res) => {
  const clientIp = req.ip || 'local-user';
  if (!checkRateLimit(`coach:${clientIp}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded. Try again in a minute.' });
    return;
  }

  const parsedContext = CoachContextSchema.safeParse(req.body);
  if (!parsedContext.success) {
    res.status(400).json({ error: 'Invalid chat context', issues: parsedContext.error.issues });
    return;
  }

  try {
    const result = await runAiCoach(parsedContext.data);
    res.json(result);
  } catch (err) {
    res.status(422).json({ error: err instanceof Error ? err.message : 'AI extraction rejected' });
  }
});

apiRouter.post('/coach/weekly-insights', (req, res) => {
  const WeeklySchema = z.object({
    scores: z.array(
      z.object({
        date: z.string(),
        potentialPct: z.number(),
        disciplineScore: z.number(),
        headlineDone: z.boolean(),
      }),
    ),
    completions: z.array(
      z.object({
        category: CategorySchema,
        points: z.number(),
        title: z.string(),
      }),
    ),
    leaks: z.array(
      z.object({
        type: z.string(),
        minutes: z.number(),
      }),
    ),
    toneIntensity: z.number().min(0).max(100).default(50),
  });

  const parsed = WeeklySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid weekly insights input', issues: parsed.error.issues });
    return;
  }

  const { scores, completions, leaks, toneIntensity } = parsed.data;
  const band = getToneBand(toneIntensity);
  const daysCount = scores.length || 1;
  const avgPotential = Math.round(scores.reduce((acc, s) => acc + s.potentialPct, 0) / daysCount);
  const avgDiscipline = Math.round(
    scores.reduce((acc, s) => acc + s.disciplineScore, 0) / daysCount,
  );
  const challengeRate = Math.round((scores.filter((s) => s.headlineDone).length / daysCount) * 100);

  const categoryTotals = new Map<TaskCategory, number>();
  for (const c of completions) {
    categoryTotals.set(c.category, (categoryTotals.get(c.category) ?? 0) + c.points);
  }
  const topCategory =
    [...categoryTotals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Discipline';

  const leakTotals = new Map<string, number>();
  for (const l of leaks) {
    leakTotals.set(l.type, (leakTotals.get(l.type) ?? 0) + l.minutes);
  }
  const topLeak = [...leakTotals.entries()].sort((a, b) => b[1] - a[1])[0];

  const focusNextWeek = topLeak
    ? `Cut ${topLeak[0]} leaks in half (${Math.round(topLeak[1])}m this week) by adding a morning phone barrier.`
    : `Raise 1% Challenge completion from ${challengeRate}% to 85%+ while keeping ${topCategory} steady.`;

  const summary =
    band === 'goggins'
      ? `7-day truth: ${avgPotential}% avg potential, ${avgDiscipline} discipline. Strongest lane: ${topCategory}.${topLeak ? ` Biggest leak: ${topLeak[0]} (${Math.round(topLeak[1])}m).` : ''} Stop negotiating with comfort.`
      : band === 'clear'
        ? `This week averaged ${avgPotential}% potential and ${avgDiscipline} discipline (${challengeRate}% headline completion). Top domain: ${topCategory}.`
        : `Weekly AAR: ${avgPotential}% avg potential, ${avgDiscipline} discipline, ${challengeRate}% challenge rate. Strongest domain: ${topCategory}.`;

  res.json({
    avgPotential,
    avgDiscipline,
    challengeRate,
    topCategory,
    topLeak: topLeak ? { type: topLeak[0], minutes: Math.round(topLeak[1]) } : null,
    focusNextWeek,
    summary,
  });
});

apiRouter.post('/progression/tomorrow', (req, res) => {
  const TomorrowSchema = z.object({
    templates: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          category: CategorySchema,
          baseDifficulty: z.number().int().min(1).max(5),
          unit: z.string(),
          currentTarget: z.number(),
          isGraduatedHabit: z.boolean(),
          consecutiveCompletions: z.number().int().min(0),
          consecutiveMisses: z.number().int().min(0),
          why: z.string().optional(),
        }),
      )
      .default([]),
    todayPlannedItems: z.array(PlannedTaskSchema).default([]),
    focusAreas: z.array(CategorySchema).default(['Discipline', 'Body', 'Mind']),
    lastDayQualified: z.boolean().default(true),
    yesterdayHeadlineDifficulty: z.number().int().min(1).max(5).default(1),
  });

  const parsed = TomorrowSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid progression request', issues: parsed.error.issues });
    return;
  }

  const suggestions = generateTomorrowPicks(parsed.data, DEFAULT_SCORING_CONFIG);
  res.json({ suggestions });
});

apiRouter.post('/progression/swap', (req, res) => {
  const SwapSchema = z.object({
    currentTitle: z.string().min(1),
    difficulty: z.number().int().min(1).max(5),
    category: CategorySchema.optional(),
    excludeTitles: z.array(z.string()).default([]),
  });
  const parsed = SwapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid swap payload', issues: parsed.error.issues });
    return;
  }
  const alt = getSimilarDifficultyAlternative(
    parsed.data.currentTitle,
    parsed.data.difficulty,
    parsed.data.category,
    parsed.data.excludeTitles,
  );
  res.json({ alternative: alt });
});

apiRouter.post('/notifications/subscribe', async (req, res) => {
  const SubSchema = z.object({
    userId: z.string().default('local-user'),
    subscription: z.object({
      endpoint: z.string().url(),
      keys: z
        .object({
          p256dh: z.string(),
          auth: z.string(),
        })
        .optional(),
    }),
  });
  const parsed = SubSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid push subscription' });
    return;
  }
  inMemorySubscriptions.set(
    parsed.data.userId,
    parsed.data.subscription as unknown as webpush.PushSubscription,
  );
  await savePushSubscription(parsed.data.userId, parsed.data.subscription).catch(() => false);
  res.json({ ok: true, vapidPublicKey: vapidKeys.publicKey });
});

apiRouter.post('/notifications/test', async (req, res) => {
  const userId = typeof req.body?.userId === 'string' ? req.body.userId : 'local-user';
  const sub = inMemorySubscriptions.get(userId);
  if (!sub) {
    res.json({
      ok: true,
      deliveredVia: 'client-notification-fallback',
      payload: {
        title: "Here's your 1% for today.",
        body: 'Small step, big compounding curve.',
      },
    });
    return;
  }
  try {
    await webpush.sendNotification(
      sub,
      JSON.stringify({
        title: "Here's your 1% for today.",
        body: 'Open 1% Better to lock in today’s 1% Challenge.',
      }),
    );
    res.json({ ok: true, deliveredVia: 'web-push' });
  } catch {
    res.json({ ok: true, deliveredVia: 'client-notification-fallback' });
  }
});

apiRouter.delete('/data/:userId', async (req, res) => {
  try {
    const deleted = await deleteAllUserDataInMysql(req.params.userId);
    res.json({ ok: true, mysqlDeleted: deleted });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});
