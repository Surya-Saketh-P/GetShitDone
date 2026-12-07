import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BarChart3, Calendar, Flame, Home, MessageSquare, Settings, WifiOff } from 'lucide-react';
import { CoachChatScreen } from './components/CoachChatScreen';
import { DayReviewScreen } from './components/DayReviewScreen';
import { HistoryScreen } from './components/HistoryScreen';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ScoreBreakdownModal } from './components/ScoreBreakdownModal';
import { SettingsScreen } from './components/SettingsScreen';
import { TodayScreen } from './components/TodayScreen';
import { db, DEFAULT_USER_ID, ensureDayPlanExists } from './db/dexie';
import {
  flushSyncQueue,
  recomputeAllScoresFromBackend,
  sendCoachMessage,
  syncDayToServer,
} from './services/api';
import type {
  ChatMessage,
  CompletionEntry,
  DayScoreRecord,
  ExtractedLeakDraft,
  ExtractedTaskDraft,
  LeakEntry,
  MilestoneRecord,
  PlanItem,
  ScoreOverrideRecord,
  StreakState,
  TaskCategory,
  TomorrowSuggestion,
  UserProfile,
} from './types/domain';
import { createId, getEffectiveDate } from './utils/date';

const ProgressScreen = lazy(() =>
  import('./components/ProgressScreen').then((m) => ({ default: m.ProgressScreen })),
);

type TabId = 'today' | 'coach' | 'review' | 'progress' | 'history' | 'settings';

export function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [todayDate, setTodayDate] = useState(() => getEffectiveDate(4));
  const [tab, setTab] = useState<TabId>('today');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const [allPlanItems, setAllPlanItems] = useState<PlanItem[]>([]);
  const [allCompletions, setAllCompletions] = useState<CompletionEntry[]>([]);
  const [allLeaks, setAllLeaks] = useState<LeakEntry[]>([]);
  const [allScores, setAllScores] = useState<DayScoreRecord[]>([]);
  const [allOverrides, setAllOverrides] = useState<ScoreOverrideRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [streak, setStreak] = useState<StreakState | null>(null);
  const [milestones, setMilestones] = useState<MilestoneRecord[]>([]);

  const [inspectingScore, setInspectingScore] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => Promise<void> } | null>(null);

  const loadLocalState = useCallback(async () => {
    const loadedUser = (await db.users.get(DEFAULT_USER_ID)) ?? null;
    setUser(loadedUser);

    const activeDate = getEffectiveDate(loadedUser?.dayBoundary ?? 4);
    setTodayDate(activeDate);

    if (loadedUser) {
      await ensureDayPlanExists(loadedUser.id, activeDate);
    }

    const [items, comps, leaks, scores, overrides, msgs, streakRec, milestoneRecs] =
      await Promise.all([
        db.planItems.toArray(),
        db.completions.toArray(),
        db.leaks.toArray(),
        db.dayScores.toArray(),
        db.scoreOverrides.toArray(),
        db.chatMessages.where('date').equals(activeDate).sortBy('createdAt'),
        db.streaks.get(DEFAULT_USER_ID),
        db.milestones.where('userId').equals(DEFAULT_USER_ID).toArray(),
      ]);

    setAllPlanItems(items);
    setAllCompletions(comps);
    setAllLeaks(leaks);
    setAllScores(scores);
    setAllOverrides(overrides);
    setChatMessages(msgs);
    setStreak(streakRec ?? null);
    setMilestones(milestoneRecs);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadLocalState();
  }, [loadLocalState]);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const flushed = await flushSyncQueue();
      if (flushed > 0) {
        await loadLocalState();
        setToast({ text: `Back online — synced ${flushed} queued day(s).` });
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadLocalState]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function syncAndRefresh(date: string) {
    const res = await syncDayToServer(date);
    await loadLocalState();
    if (res.newMilestones && res.newMilestones.length > 0) {
      setToast({
        text: `Milestone unlocked: ${res.newMilestones[0].label}!`,
      });
    }
  }

  async function handleOnboardingComplete(initialDate: string) {
    await loadLocalState();
    await syncAndRefresh(initialDate);
    setTab('today');
  }

  async function handleTogglePlanItem(item: PlanItem, mode: 'done' | 'partial' | 'undo') {
    if (!user) return;
    const nowIso = new Date().toISOString();

    if (mode === 'undo') {
      await db.planItems.update(item.id, { status: 'planned' });
      const linkedComps = await db.completions
        .where('taskId')
        .equals(item.id)
        .filter((c) => !c.deletedAt && c.date === todayDate)
        .toArray();
      for (const comp of linkedComps) {
        await db.completions.update(comp.id, { deletedAt: nowIso });
      }
      if (item.templateId) {
        const tpl = await db.taskTemplates.get(item.templateId);
        if (tpl && tpl.consecutiveCompletions > 0) {
          await db.taskTemplates.update(tpl.id, {
            consecutiveCompletions: tpl.consecutiveCompletions - 1,
          });
        }
      }
      await syncAndRefresh(todayDate);
      return;
    }

    const nextStatus = mode === 'partial' ? 'partial' : 'done';
    const effortFactor = mode === 'partial' ? 0.7 : 1.0;
    const qualityFactor = mode === 'partial' ? 0.6 : 1.0;

    await db.planItems.update(item.id, { status: nextStatus });

    const existing = await db.completions
      .where('taskId')
      .equals(item.id)
      .filter((c) => !c.deletedAt && c.date === todayDate)
      .first();

    if (existing) {
      await db.completions.update(existing.id, {
        effortFactor,
        qualityFactor,
        timestamp: nowIso,
      });
    } else {
      await db.completions.put({
        id: createId('comp'),
        userId: user.id,
        date: todayDate,
        taskId: item.id,
        title: item.title,
        category: item.category,
        durationMin: item.unit === 'min' ? item.targetValue : 10,
        difficulty: item.difficulty,
        effortFactor,
        qualityFactor,
        points: 0,
        isHeadline: item.isHeadline,
        source: 'manual',
        aiReasoning:
          mode === 'partial'
            ? 'Marked half-done manually (effort 0.7, quality 0.6).'
            : 'Completed committed task.',
        timestamp: nowIso,
        deletedAt: null,
      });
    }

    if (item.templateId && mode === 'done') {
      const tpl = await db.taskTemplates.get(item.templateId);
      if (tpl) {
        const nextCount = tpl.consecutiveCompletions + 1;
        await db.taskTemplates.update(tpl.id, {
          consecutiveCompletions: nextCount,
          consecutiveMisses: 0,
          isGraduatedHabit: tpl.isGraduatedHabit || nextCount >= 14,
        });
      }
    }

    await syncAndRefresh(todayDate);
  }

  async function handleAddPlannedTask(task: {
    title: string;
    category: TaskCategory;
    difficulty: number;
    why?: string;
    isHeadline?: boolean;
  }) {
    if (!user) return;
    const plan = await ensureDayPlanExists(user.id, todayDate);
    const templateId = createId('tpl');
    const itemId = createId('item');

    await db.taskTemplates.put({
      id: templateId,
      userId: user.id,
      title: task.title,
      category: task.category,
      baseDifficulty: task.difficulty,
      unit: 'done',
      currentTarget: 1,
      isGraduatedHabit: false,
      consecutiveCompletions: 0,
      consecutiveMisses: 0,
      why: task.why,
      deletedAt: null,
    });

    await db.planItems.put({
      id: itemId,
      dayPlanId: plan.id,
      date: todayDate,
      templateId,
      title: task.title,
      category: task.category,
      why: task.why,
      targetValue: 1,
      unit: 'done',
      difficulty: task.difficulty,
      isHeadline: Boolean(task.isHeadline),
      status: 'planned',
      deletedAt: null,
    });

    await syncAndRefresh(todayDate);
  }

  async function handleAddUnplannedCompletion(entry: {
    title: string;
    category: TaskCategory;
    durationMin: number;
    difficulty: number;
    effortFactor: number;
    qualityFactor: number;
    note?: string;
  }) {
    if (!user) return;
    await db.completions.put({
      id: createId('comp'),
      userId: user.id,
      date: todayDate,
      taskId: null,
      title: entry.title,
      category: entry.category,
      durationMin: entry.durationMin,
      difficulty: entry.difficulty,
      effortFactor: entry.effortFactor,
      qualityFactor: entry.qualityFactor,
      points: 0,
      isHeadline: false,
      source: 'manual',
      note: entry.note,
      timestamp: new Date().toISOString(),
      deletedAt: null,
    });
    await syncAndRefresh(todayDate);
  }

  async function handleAddLeak(leak: { type: string; minutes: number; note?: string }) {
    if (!user) return;
    await db.leaks.put({
      id: createId('leak'),
      userId: user.id,
      date: todayDate,
      type: leak.type,
      minutes: leak.minutes,
      note: leak.note,
      timestamp: new Date().toISOString(),
      deletedAt: null,
    });
    await syncAndRefresh(todayDate);
  }

  async function handleSoftDeleteCompletion(completion: CompletionEntry) {
    const deletedAt = new Date().toISOString();
    await db.completions.update(completion.id, { deletedAt });
    if (completion.taskId) {
      await db.planItems.update(completion.taskId, { status: 'planned' });
    }
    await syncAndRefresh(todayDate);
    setToast({
      text: `Soft-deleted "${completion.title}".`,
      undo: async () => {
        await handleRestoreCompletion(completion);
      },
    });
  }

  async function handleRestoreCompletion(completion: CompletionEntry) {
    await db.completions.update(completion.id, { deletedAt: null });
    if (completion.taskId) {
      await db.planItems.update(completion.taskId, { status: 'done' });
    }
    await syncAndRefresh(todayDate);
  }

  async function handleSoftDeletePlanItem(item: PlanItem) {
    await db.planItems.update(item.id, { deletedAt: new Date().toISOString() });
    await syncAndRefresh(todayDate);
    setToast({
      text: `Removed "${item.title}" (recoverable).`,
      undo: async () => {
        await db.planItems.update(item.id, { deletedAt: null });
        await syncAndRefresh(todayDate);
      },
    });
  }

  async function handleEditCompletion(
    completion: CompletionEntry,
    updates: Partial<
      Pick<CompletionEntry, 'title' | 'durationMin' | 'note' | 'effortFactor' | 'qualityFactor'>
    >,
  ) {
    await db.completions.update(completion.id, updates);
    await syncAndRefresh(todayDate);
  }

  async function handleSendCoachMessage(text: string) {
    if (!user) return;
    const userMsg: ChatMessage = {
      id: createId('msg'),
      userId: user.id,
      date: todayDate,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    await db.chatMessages.put(userMsg);
    await loadLocalState();

    const response = await sendCoachMessage({ message: text, date: todayDate });
    if ('offline' in response) {
      const offlineMsg: ChatMessage = {
        id: createId('msg'),
        userId: user.id,
        date: todayDate,
        role: 'assistant',
        content: 'You are currently offline. Log manually on Today or retry when online.',
        createdAt: new Date().toISOString(),
      };
      await db.chatMessages.put(offlineMsg);
      await loadLocalState();
      return;
    }

    const { parsed, source } = response;
    const hasEntries = parsed.tasks.length > 0 || parsed.leaks.length > 0;
    const assistantMsg: ChatMessage = {
      id: createId('msg'),
      userId: user.id,
      date: todayDate,
      role: 'assistant',
      content: parsed.reply,
      parsedJson: parsed,
      cardStatus: hasEntries ? 'pending' : null,
      source,
      createdAt: new Date().toISOString(),
    };
    await db.chatMessages.put(assistantMsg);
    await loadLocalState();
  }

  async function handleConfirmCoachCard(
    messageId: string,
    tasks: ExtractedTaskDraft[],
    leaks: ExtractedLeakDraft[],
    edited: boolean,
  ) {
    if (!user) return;
    const nowIso = new Date().toISOString();

    for (const t of tasks) {
      let isHeadline = false;
      if (t.planned_task_id) {
        const planned = await db.planItems.get(t.planned_task_id);
        if (planned) {
          isHeadline = planned.isHeadline;
          await db.planItems.update(planned.id, { status: 'done' });
        }
      }
      await db.completions.put({
        id: createId('comp'),
        userId: user.id,
        date: todayDate,
        taskId: t.planned_task_id,
        title: t.title,
        category: t.category,
        durationMin: t.duration_min,
        difficulty: t.difficulty,
        effortFactor: t.effort_factor,
        qualityFactor: t.quality_factor,
        points: 0,
        isHeadline,
        source: 'ai',
        aiReasoning: t.reasoning,
        timestamp: nowIso,
        deletedAt: null,
      });
    }

    for (const l of leaks) {
      if (l.minutes > 0) {
        await db.leaks.put({
          id: createId('leak'),
          userId: user.id,
          date: todayDate,
          type: l.type,
          minutes: l.minutes,
          timestamp: nowIso,
          deletedAt: null,
        });
      }
    }

    await db.chatMessages.update(messageId, {
      cardStatus: edited ? 'edited' : 'accepted',
    });

    await syncAndRefresh(todayDate);
    setToast({ text: `Saved ${tasks.length} task(s) & ${leaks.length} leak(s). Score updated.` });
  }

  async function handleRejectCoachCard(messageId: string) {
    await db.chatMessages.update(messageId, { cardStatus: 'rejected' });
    await loadLocalState();
  }

  async function handleSubmitOverride(newScore: number, reason: string) {
    if (!user) return;
    const currentScore = todayScore?.potentialPct ?? 0;
    const dayId = `score-${user.id}-${todayDate}`;
    await db.scoreOverrides.put({
      id: createId('ov'),
      dayId,
      userId: user.id,
      date: todayDate,
      oldScore: currentScore,
      newScore,
      reason,
      timestamp: new Date().toISOString(),
    });
    await syncAndRefresh(todayDate);
    setToast({ text: `Score adjusted to ${newScore}% with audit reason.` });
  }

  async function handleLockTomorrowPlan(
    tomorrowDate: string,
    chosenItems: TomorrowSuggestion[],
    headlineId: string,
  ) {
    if (!user) return;
    const plan = await ensureDayPlanExists(user.id, tomorrowDate);
    let savedHeadlineId: string | null = null;

    // Clear non-deleted existing tomorrow items gracefully by soft-deleting old draft items
    const existingTomorrow = await db.planItems.where('date').equals(tomorrowDate).toArray();
    for (const old of existingTomorrow) {
      if (!old.deletedAt) {
        await db.planItems.update(old.id, { deletedAt: new Date().toISOString() });
      }
    }

    for (const choice of chosenItems) {
      const isHeadline = choice.id === headlineId;
      let templateId = choice.templateId ?? null;

      if (!templateId) {
        templateId = createId('tpl');
        await db.taskTemplates.put({
          id: templateId,
          userId: user.id,
          title: choice.title,
          category: choice.category,
          baseDifficulty: choice.difficulty,
          unit: choice.unit,
          currentTarget: choice.targetValue,
          isGraduatedHabit: choice.isGraduatedHabit,
          consecutiveCompletions: 0,
          consecutiveMisses: 0,
          deletedAt: null,
        });
      } else {
        await db.taskTemplates.update(templateId, {
          currentTarget: choice.targetValue,
          lastProgressedAt: new Date().toISOString(),
        });
      }

      const itemId = createId('item');
      if (isHeadline) savedHeadlineId = itemId;

      await db.planItems.put({
        id: itemId,
        dayPlanId: plan.id,
        date: tomorrowDate,
        templateId,
        title: choice.title,
        category: choice.category,
        why: choice.changeSummary,
        targetValue: choice.targetValue,
        unit: choice.unit,
        difficulty: choice.difficulty,
        isHeadline,
        status: 'planned',
        deletedAt: null,
      });
    }

    await db.dayPlans.update(plan.id, { headlineChallengeId: savedHeadlineId });
    await syncAndRefresh(tomorrowDate);
    setToast({ text: `Tomorrow (${tomorrowDate}) locked!` });
  }

  async function handleUpdateUser(updated: UserProfile) {
    await db.users.put(updated);
    const activeDate = getEffectiveDate(updated.dayBoundary);
    await syncAndRefresh(activeDate);
  }

  async function handleRecomputeAll() {
    const count = await recomputeAllScoresFromBackend();
    await loadLocalState();
    setToast({ text: `Recomputed ${count} historical day(s).` });
  }

  if (loading) {
    return (
      <div className="app-shell">
        <p className="muted">Loading 1% Better...</p>
      </div>
    );
  }

  if (!user) {
    return <OnboardingFlow onComplete={handleOnboardingComplete} />;
  }

  const todayPlanItems = allPlanItems.filter((i) => i.date === todayDate && !i.deletedAt);
  const todayCompletions = allCompletions.filter((c) => c.date === todayDate && !c.deletedAt);
  const todayDeletedCompletions = allCompletions.filter(
    (c) => c.date === todayDate && Boolean(c.deletedAt),
  );
  const todayLeaks = allLeaks.filter((l) => l.date === todayDate && !l.deletedAt);
  const todayScore = allScores.find((s) => s.date === todayDate) ?? null;
  const todayOverrides = allOverrides.filter((o) => o.date === todayDate);
  const compoundingIndex = todayScore?.compoundingIndex ?? 1.0;
  const betterPct = Math.round((compoundingIndex - 1) * 1000) / 10;

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand-mark">
          <span className="brand-badge">1%</span>
          <span>1% Better</span>
        </div>

        <div className="header-pills">
          {!isOnline ? (
            <span className="pill offline" data-testid="offline-badge">
              <WifiOff size={12} /> Offline
            </span>
          ) : null}
          <span className="pill" title="Current streak">
            <Flame size={13} color="#ff6a00" /> {streak?.displayCount ?? 0}d
          </span>
          <span className="pill accent" title="Compounding index">
            +{betterPct}% ({compoundingIndex.toFixed(2)}×)
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTab('settings')}
            aria-label="Settings"
            data-testid="settings-btn"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {tab === 'today' ? (
          <TodayScreen
            date={todayDate}
            planItems={todayPlanItems}
            completions={todayCompletions}
            leaks={todayLeaks}
            deletedCompletions={todayDeletedCompletions}
            score={todayScore}
            onInspectScore={() => setInspectingScore(true)}
            onTogglePlanItem={handleTogglePlanItem}
            onAddPlannedTask={handleAddPlannedTask}
            onAddUnplannedCompletion={handleAddUnplannedCompletion}
            onAddLeak={handleAddLeak}
            onSoftDeleteCompletion={handleSoftDeleteCompletion}
            onRestoreCompletion={handleRestoreCompletion}
            onSoftDeletePlanItem={handleSoftDeletePlanItem}
            onEditCompletion={handleEditCompletion}
            onNavigateCoach={() => setTab('coach')}
            onNavigateReview={() => setTab('review')}
          />
        ) : null}

        {tab === 'coach' ? (
          <CoachChatScreen
            messages={chatMessages}
            isOnline={isOnline}
            onSendMessage={handleSendCoachMessage}
            onConfirmCard={handleConfirmCoachCard}
            onRejectCard={handleRejectCoachCard}
            onOpenReview={() => setTab('review')}
          />
        ) : null}

        {tab === 'review' ? (
          <DayReviewScreen
            todayDate={todayDate}
            score={todayScore}
            plannedItems={todayPlanItems}
            completions={todayCompletions}
            leaks={todayLeaks}
            onInspectScore={() => setInspectingScore(true)}
            onLockTomorrowPlan={handleLockTomorrowPlan}
            onAskCoachReflection={async (reflection) => {
              setTab('coach');
              await handleSendCoachMessage(reflection);
            }}
          />
        ) : null}

        {tab === 'progress' ? (
          <Suspense fallback={<div className="card muted">Loading charts...</div>}>
            <ProgressScreen
              todayDate={todayDate}
              scores={allScores}
              completions={allCompletions.filter((c) => !c.deletedAt)}
              streak={streak}
              milestones={milestones}
            />
          </Suspense>
        ) : null}

        {tab === 'history' ? (
          <HistoryScreen
            scores={allScores}
            planItems={allPlanItems.filter((p) => !p.deletedAt)}
            completions={allCompletions.filter((c) => !c.deletedAt)}
            leaks={allLeaks.filter((l) => !l.deletedAt)}
            overrides={allOverrides}
            onRecomputeAll={handleRecomputeAll}
          />
        ) : null}

        {tab === 'settings' ? (
          <SettingsScreen user={user} onUpdateUser={handleUpdateUser} onResetApp={loadLocalState} />
        ) : null}
      </main>

      {inspectingScore && todayScore ? (
        <ScoreBreakdownModal
          score={todayScore}
          overrides={todayOverrides}
          onClose={() => setInspectingScore(false)}
          onSubmitOverride={handleSubmitOverride}
        />
      ) : null}

      {toast ? (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo ? (
            <button
              type="button"
              className="btn sm primary"
              onClick={async () => {
                await toast.undo?.();
                setToast(null);
              }}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}

      <nav className="bottom-nav" aria-label="Primary navigation">
        <button
          type="button"
          className={`nav-item ${tab === 'today' || tab === 'review' ? 'active' : ''}`}
          onClick={() => setTab('today')}
          data-testid="nav-today"
        >
          <Home size={19} />
          <span>Today</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === 'coach' ? 'active' : ''}`}
          onClick={() => setTab('coach')}
          data-testid="nav-coach"
        >
          <MessageSquare size={19} />
          <span>Coach</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === 'progress' ? 'active' : ''}`}
          onClick={() => setTab('progress')}
          data-testid="nav-progress"
        >
          <BarChart3 size={19} />
          <span>Progress</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
          data-testid="nav-history"
        >
          <Calendar size={19} />
          <span>History</span>
        </button>
      </nav>
    </div>
  );
}
