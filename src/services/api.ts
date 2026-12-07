import { db, DEFAULT_USER_ID } from '../db/dexie';
import type {
  CoachParsedPayload,
  DayScoreRecord,
  MilestoneRecord,
  PlanItem,
  StreakState,
  TaskCategory,
  TomorrowSuggestion,
  WeeklyInsights,
} from '../types/domain';
import { addDaysToDateString } from '../utils/date';

const API_BASE = '/api';

export interface HealthStatus {
  ok: boolean;
  dbConnected: boolean;
  aiMode: string;
  vapidPublicKey: string;
}

export async function fetchHealth(): Promise<HealthStatus | null> {
  try {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) return null;
    return (await res.json()) as HealthStatus;
  } catch {
    return null;
  }
}

export interface SyncDayResult {
  synced: boolean;
  offline: boolean;
  dayScore?: DayScoreRecord;
  streak?: StreakState;
  newMilestones?: MilestoneRecord[];
  mysqlPersisted?: boolean;
}

/**
 * Sends local Dexie state for `date` to the deterministic backend scoring engine.
 * Never performs score arithmetic client-side. Queues when offline for automatic replay.
 */
export async function syncDayToServer(date: string): Promise<SyncDayResult> {
  const user = await db.users.get(DEFAULT_USER_ID);
  if (!user) return { synced: false, offline: false };

  const dayPlanId = `plan-${user.id}-${date}`;
  const dayPlan = await db.dayPlans.get(dayPlanId);
  const allPlanItems = await db.planItems.where('date').equals(date).toArray();
  const allCompletions = await db.completions.where('date').equals(date).toArray();
  const allLeaks = await db.leaks.where('date').equals(date).toArray();
  const overrides = await db.scoreOverrides.where('date').equals(date).toArray();
  const templates = await db.taskTemplates.filter((t) => !t.deletedAt).toArray();
  const chatMessages = await db.chatMessages.where('date').equals(date).toArray();

  const allScores = await db.dayScores.toArray();
  const priorScores = allScores
    .filter((s) => s.date < date)
    .sort((a, b) => a.date.localeCompare(b.date));

  const latestPriorScore = priorScores[priorScores.length - 1];
  const previousCompoundingIndex = latestPriorScore?.compoundingIndex ?? 1.0;

  // Compute yesterday's max difficulty & 7-day qualifying count from historical records
  const yesterdayStr = addDaysToDateString(date, -1);
  const yesterdayCompletions = await db.completions
    .where('date')
    .equals(yesterdayStr)
    .filter((c) => !c.deletedAt)
    .toArray();
  const yesterdayMaxDifficulty = yesterdayCompletions.reduce(
    (max, item) => Math.max(max, item.difficulty),
    1,
  );

  const sevenDaysAgo = addDaysToDateString(date, -7);
  const qualifyingDaysLast7 = priorScores.filter(
    (s) => s.date >= sevenDaysAgo && s.qualifiesForStreak,
  ).length;
  const totalQualifyingDaysBeforeToday = priorScores.filter((s) => s.qualifiesForStreak).length;

  const streakStateBeforeToday: StreakState = (await db.streaks.get(user.id)) ?? {
    userId: user.id,
    currentCount: 0,
    displayCount: 0,
    longestCount: 0,
    lastQualifiedDay: null,
    missedDaysInRow: 0,
    freezeTokens: 0,
    lastFreezeAwardStreak: 0,
  };

  const existingMilestones = await db.milestones.where('userId').equals(user.id).toArray();

  const payload = {
    user: {
      id: user.id,
      name: user.name,
      timezone: user.timezone,
      wakeTime: user.wakeTime,
      dayBoundary: user.dayBoundary,
      focusAreas: user.focusAreas,
      toneIntensity: user.toneIntensity,
      reminderSettings: user.reminderSettings,
      hardMode: user.hardMode,
    },
    dayPlanId,
    headlineChallengeId: dayPlan?.headlineChallengeId ?? null,
    plannedItems: allPlanItems.map((item) => ({
      id: item.id,
      templateId: item.templateId ?? null,
      title: item.title,
      category: item.category,
      why: item.why,
      targetValue: item.targetValue,
      unit: item.unit,
      difficulty: item.difficulty,
      isHeadline: item.isHeadline,
      status: item.status,
      deletedAt: item.deletedAt ?? null,
    })),
    completions: allCompletions.map((c) => ({
      id: c.id,
      taskId: c.taskId ?? null,
      title: c.title,
      category: c.category,
      durationMin: c.durationMin,
      difficulty: c.difficulty,
      effortFactor: c.effortFactor,
      qualityFactor: c.qualityFactor,
      isHeadline: c.isHeadline,
      source: c.source,
      aiReasoning: c.aiReasoning,
      note: c.note,
      timestamp: c.timestamp,
      deletedAt: c.deletedAt ?? null,
    })),
    leaks: allLeaks.map((l) => ({
      id: l.id,
      type: l.type,
      minutes: l.minutes,
      note: l.note,
      timestamp: l.timestamp,
      deletedAt: l.deletedAt ?? null,
    })),
    overrides: overrides.map((ov) => ({
      id: ov.id,
      oldScore: ov.oldScore,
      newScore: ov.newScore,
      reason: ov.reason,
      timestamp: ov.timestamp,
    })),
    templates: templates.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      baseDifficulty: t.baseDifficulty,
      unit: t.unit,
      currentTarget: t.currentTarget,
      isGraduatedHabit: t.isGraduatedHabit,
      consecutiveCompletions: t.consecutiveCompletions,
      consecutiveMisses: t.consecutiveMisses,
      why: t.why,
    })),
    chatMessages: chatMessages.map((m) => ({
      id: m.id,
      date: m.date,
      role: m.role,
      content: m.content,
      parsedJson: m.parsedJson ?? null,
      createdAt: m.createdAt,
    })),
    yesterdayMaxDifficulty,
    qualifyingDaysLast7,
    totalQualifyingDaysBeforeToday,
    previousCompoundingIndex,
    streakStateBeforeToday,
    existingMilestones,
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await enqueueSync(date);
    return { synced: false, offline: true };
  }

  try {
    const response = await fetch(`${API_BASE}/days/${encodeURIComponent(date)}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      await enqueueSync(date);
      return { synced: false, offline: false };
    }

    const data = (await response.json()) as {
      dayScore: Omit<DayScoreRecord, 'id' | 'userId' | 'computedAt'>;
      streak: Omit<StreakState, 'userId'>;
      newMilestones: Array<Omit<MilestoneRecord, 'userId'>>;
      allMilestones: Array<Omit<MilestoneRecord, 'userId'>>;
      mysqlPersisted: boolean;
    };

    const scoreRecord: DayScoreRecord = {
      ...data.dayScore,
      id: `score-${user.id}-${date}`,
      userId: user.id,
      pendingSync: false,
      computedAt: new Date().toISOString(),
    };

    const streakRecord: StreakState = {
      ...data.streak,
      userId: user.id,
    };

    await db.transaction(
      'rw',
      [db.dayScores, db.completions, db.dayPlans, db.streaks, db.milestones, db.syncQueue],
      async () => {
        await db.dayScores.put(scoreRecord);
        await db.streaks.put(streakRecord);

        // Update individual completion point totals returned by backend
        for (const detail of data.dayScore.taskDetails) {
          await db.completions.update(detail.id, { points: detail.effectivePoints });
        }

        if (dayPlan) {
          await db.dayPlans.update(dayPlan.id, {
            committedPoints: data.dayScore.planPoints,
            baselineAllowance: Math.round(data.dayScore.planPoints * 0.2 * 100) / 100,
          });
        }

        for (const ms of data.allMilestones) {
          await db.milestones.put({ ...ms, userId: user.id });
        }

        await db.syncQueue.where('date').equals(date).delete();
      },
    );

    return {
      synced: true,
      offline: false,
      dayScore: scoreRecord,
      streak: streakRecord,
      newMilestones: data.newMilestones.map((ms) => ({ ...ms, userId: user.id })),
      mysqlPersisted: data.mysqlPersisted,
    };
  } catch {
    await enqueueSync(date);
    return { synced: false, offline: true };
  }
}

async function enqueueSync(date: string): Promise<void> {
  await db.syncQueue.put({
    id: `sync-${date}`,
    date,
    queuedAt: new Date().toISOString(),
    attempts: 1,
  });
  const existingScore = await db.dayScores.get(`score-${DEFAULT_USER_ID}-${date}`);
  if (existingScore) {
    await db.dayScores.update(existingScore.id, { pendingSync: true });
  }
}

export async function flushSyncQueue(): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  const queued = await db.syncQueue.toArray();
  let count = 0;
  for (const item of queued.sort((a, b) => a.date.localeCompare(b.date))) {
    const res = await syncDayToServer(item.date);
    if (res.synced) count += 1;
  }
  return count;
}

export async function sendCoachMessage(params: {
  message: string;
  date: string;
}): Promise<{ parsed: CoachParsedPayload; source: string } | { offline: true }> {
  const user = await db.users.get(DEFAULT_USER_ID);
  if (!user) throw new Error('User not initialized');

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { offline: true };
  }

  const plannedTasks = await db.planItems
    .where('date')
    .equals(params.date)
    .filter((item) => !item.deletedAt)
    .toArray();
  const doneCount = await db.completions
    .where('date')
    .equals(params.date)
    .filter((c) => !c.deletedAt)
    .count();
  const streak = await db.streaks.get(user.id);
  const todayScore = await db.dayScores.get(`score-${user.id}-${params.date}`);

  const headline = plannedTasks.find((t) => t.isHeadline) ?? null;

  try {
    const res = await fetch(`${API_BASE}/coach/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: params.message,
        todayHeadline: headline
          ? { id: headline.id, title: headline.title, status: headline.status }
          : null,
        plannedTasks: plannedTasks.map((t) => ({
          id: t.id,
          title: t.title,
          category: t.category,
          difficulty: t.difficulty,
          status: t.status,
          isHeadline: t.isHeadline,
        })),
        doneCount,
        currentStreak: streak?.displayCount ?? 0,
        todayPotentialPct: todayScore?.potentialPct,
        todayDisciplineScore: todayScore?.disciplineScore,
        focusAreas: user.focusAreas,
        toneIntensity: user.toneIntensity,
        dayBoundary: user.dayBoundary,
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Coach API HTTP ${res.status}`);
    }

    return (await res.json()) as { parsed: CoachParsedPayload; source: string };
  } catch (err) {
    if (err instanceof TypeError) {
      return { offline: true };
    }
    throw err;
  }
}

export async function fetchTomorrowSuggestions(
  todayDate: string,
  plannedItems: PlanItem[],
): Promise<TomorrowSuggestion[]> {
  const user = await db.users.get(DEFAULT_USER_ID);
  const templates = await db.taskTemplates.filter((t) => !t.deletedAt).toArray();
  const todayScore = await db.dayScores.get(`score-${DEFAULT_USER_ID}-${todayDate}`);
  const headline = plannedItems.find((p) => p.isHeadline);

  try {
    const res = await fetch(`${API_BASE}/progression/tomorrow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templates: templates.map((t) => ({
          id: t.id,
          title: t.title,
          category: t.category,
          baseDifficulty: t.baseDifficulty,
          unit: t.unit,
          currentTarget: t.currentTarget,
          isGraduatedHabit: t.isGraduatedHabit,
          consecutiveCompletions: t.consecutiveCompletions,
          consecutiveMisses: t.consecutiveMisses,
          why: t.why,
        })),
        todayPlannedItems: plannedItems.filter((p) => !p.deletedAt),
        focusAreas: user?.focusAreas ?? ['Discipline', 'Body', 'Mind'],
        lastDayQualified: todayScore?.qualifiesForStreak ?? false,
        yesterdayHeadlineDifficulty: headline?.difficulty ?? 1,
      }),
    });
    if (!res.ok) throw new Error('Failed to load suggestions');
    const data = (await res.json()) as { suggestions: TomorrowSuggestion[] };
    return data.suggestions;
  } catch {
    // Graceful offline fallback using unfinished carry-overs + safe difficulty-1 staples
    const carryovers: TomorrowSuggestion[] = plannedItems
      .filter((p) => !p.deletedAt && (p.status === 'planned' || p.status === 'skipped'))
      .map((p) => ({
        id: `carry-${p.id}`,
        title: p.title,
        category: p.category,
        difficulty: p.difficulty,
        targetValue: p.targetValue,
        unit: p.unit,
        changeSummary: 'Missed today — carry over?',
        isEasyWin: p.difficulty === 1,
        isCarryover: true,
        isGraduatedHabit: false,
        isHarderThanBaseline: false,
        recommendedHeadline: false,
      }));

    const offlineDefaults: TomorrowSuggestion[] = [
      {
        id: 'off-1',
        title: 'No phone for the first 30 min awake',
        category: 'Discipline',
        difficulty: 2,
        targetValue: 30,
        unit: 'min',
        changeSummary: 'Next 1% focus step',
        isEasyWin: false,
        isCarryover: false,
        isGraduatedHabit: false,
        isHarderThanBaseline: true,
        recommendedHeadline: true,
      },
      {
        id: 'off-2',
        title: '15-min brisk walk outdoors',
        category: 'Body',
        difficulty: 2,
        targetValue: 15,
        unit: 'min',
        changeSummary: 'Steady Body win',
        isEasyWin: false,
        isCarryover: false,
        isGraduatedHabit: false,
        isHarderThanBaseline: false,
        recommendedHeadline: false,
      },
      {
        id: 'off-3',
        title: 'Drink a glass of water within 10 min of waking',
        category: 'Health',
        difficulty: 1,
        targetValue: 1,
        unit: 'glass',
        changeSummary: 'Easy win to protect your streak',
        isEasyWin: true,
        isCarryover: false,
        isGraduatedHabit: false,
        isHarderThanBaseline: false,
        recommendedHeadline: false,
      },
    ];

    return [...carryovers, ...offlineDefaults].slice(0, 6);
  }
}

export async function swapTomorrowPick(
  currentTitle: string,
  difficulty: number,
  category: TaskCategory,
  excludeTitles: string[],
): Promise<TomorrowSuggestion | null> {
  try {
    const res = await fetch(`${API_BASE}/progression/swap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentTitle, difficulty, category, excludeTitles }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      alternative: {
        id: string;
        title: string;
        category: TaskCategory;
        difficulty: number;
        targetValue: number;
        unit: string;
      };
    };
    return {
      id: `swap-${data.alternative.id}-${Date.now()}`,
      title: data.alternative.title,
      category: data.alternative.category,
      difficulty: data.alternative.difficulty,
      targetValue: data.alternative.targetValue,
      unit: data.alternative.unit,
      changeSummary: `Swapped similar-difficulty alternative (D:${data.alternative.difficulty})`,
      isEasyWin: data.alternative.difficulty === 1,
      isCarryover: false,
      isGraduatedHabit: false,
      isHarderThanBaseline: false,
      recommendedHeadline: false,
    };
  } catch {
    return null;
  }
}

export async function fetchWeeklyInsights(): Promise<WeeklyInsights | null> {
  const user = await db.users.get(DEFAULT_USER_ID);
  const scores = (await db.dayScores.toArray())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);
  if (scores.length === 0) return null;

  const minDate = scores[0].date;
  const completions = await db.completions
    .filter((c) => !c.deletedAt && c.date >= minDate)
    .toArray();
  const leaks = await db.leaks.filter((l) => !l.deletedAt && l.date >= minDate).toArray();

  try {
    const res = await fetch(`${API_BASE}/coach/weekly-insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scores: scores.map((s) => ({
          date: s.date,
          potentialPct: s.potentialPct,
          disciplineScore: s.disciplineScore,
          headlineDone: s.headlineDone,
        })),
        completions: completions.map((c) => ({
          category: c.category,
          points: c.points,
          title: c.title,
        })),
        leaks: leaks.map((l) => ({
          type: l.type,
          minutes: l.minutes,
        })),
        toneIntensity: user?.toneIntensity ?? 50,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as WeeklyInsights;
  } catch {
    return null;
  }
}

export async function recomputeAllScoresFromBackend(): Promise<number> {
  const user = await db.users.get(DEFAULT_USER_ID);
  if (!user) return 0;

  const allPlans = await db.dayPlans.toArray();
  const sortedDates = [...new Set(allPlans.map((p) => p.date))].sort();
  if (sortedDates.length === 0) return 0;

  const daysPayload = [];
  for (let i = 0; i < sortedDates.length; i += 1) {
    const date = sortedDates[i];
    const plannedItems = await db.planItems
      .where('date')
      .equals(date)
      .filter((item) => !item.deletedAt)
      .toArray();
    const completions = await db.completions
      .where('date')
      .equals(date)
      .filter((c) => !c.deletedAt)
      .toArray();
    const leaks = await db.leaks
      .where('date')
      .equals(date)
      .filter((l) => !l.deletedAt)
      .toArray();
    const overrides = await db.scoreOverrides.where('date').equals(date).toArray();

    const prevDate = addDaysToDateString(date, -1);
    const prevCompletions = await db.completions
      .where('date')
      .equals(prevDate)
      .filter((c) => !c.deletedAt)
      .toArray();
    const yesterdayMaxDifficulty = prevCompletions.reduce(
      (max, c) => Math.max(max, c.difficulty),
      1,
    );

    daysPayload.push({
      date,
      plannedItems: plannedItems.map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        difficulty: p.difficulty,
        isHeadline: p.isHeadline,
        status: p.status,
      })),
      completions: completions.map((c) => ({
        id: c.id,
        taskId: c.taskId ?? null,
        title: c.title,
        category: c.category,
        durationMin: c.durationMin,
        difficulty: c.difficulty,
        effortFactor: c.effortFactor,
        qualityFactor: c.qualityFactor,
        isHeadline: c.isHeadline,
        source: c.source,
      })),
      leaks: leaks.map((l) => ({
        id: l.id,
        type: l.type,
        minutes: l.minutes,
      })),
      yesterdayMaxDifficulty,
      currentStreak: i + 1,
      qualifyingDaysLast7: Math.min(7, i + 1),
      toneIntensity: user.toneIntensity,
      hardMode: user.hardMode,
      overrides: overrides.map((ov) => ({
        id: ov.id,
        oldScore: ov.oldScore,
        newScore: ov.newScore,
        reason: ov.reason,
        timestamp: ov.timestamp,
      })),
    });
  }

  const res = await fetch(`${API_BASE}/scoring/recompute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ days: daysPayload }),
  });

  if (!res.ok) throw new Error('Recompute failed');
  const data = (await res.json()) as {
    results: Array<Omit<DayScoreRecord, 'id' | 'userId' | 'computedAt'>>;
  };

  for (const score of data.results) {
    await db.dayScores.put({
      ...score,
      id: `score-${user.id}-${score.date}`,
      userId: user.id,
      pendingSync: false,
      computedAt: new Date().toISOString(),
    });
  }
  return data.results.length;
}
