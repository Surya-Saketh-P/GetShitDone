import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../index.js';

describe('PRD M1-M4 Express API Integration', () => {
  let server: Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /api/health and /api/config/scoring return valid config & status', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { ok: boolean; aiMode: string };
    expect(health.ok).toBe(true);

    const cfgRes = await fetch(`${baseUrl}/api/config/scoring`);
    expect(cfgRes.status).toBe(200);
    const cfg = (await cfgRes.json()) as {
      headlineChallengeMultiplier: number;
      baselineAllowanceRatio: number;
    };
    expect(cfg.headlineChallengeMultiplier).toBe(1.5);
    expect(cfg.baselineAllowanceRatio).toBe(0.2);
  });

  it('POST /api/coach/chat + POST /api/days/:date/sync executes full M1 scoring loop', async () => {
    const coachRes = await fetch(`${baseUrl}/api/coach/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Made my bed, gym 45 min, but doom-scrolled an hour and ate clean',
        plannedTasks: [
          {
            id: 'p1',
            title: 'Make your bed',
            category: 'Discipline',
            difficulty: 1,
            status: 'planned',
            isHeadline: true,
          },
          {
            id: 'p2',
            title: 'Gym 30 min',
            category: 'Body',
            difficulty: 3,
            status: 'planned',
            isHeadline: false,
          },
        ],
        doneCount: 0,
        currentStreak: 0,
        focusAreas: ['Discipline', 'Body', 'Mind'],
        toneIntensity: 50,
        dayBoundary: 4,
      }),
    });

    expect(coachRes.status).toBe(200);
    const coachJson = (await coachRes.json()) as {
      parsed: {
        tasks: Array<{ title: string; planned_task_id: string | null }>;
        leaks: Array<{ type: string; minutes: number }>;
      };
    };
    expect(coachJson.parsed.tasks.length).toBeGreaterThanOrEqual(2);
    expect(coachJson.parsed.leaks).toEqual([{ type: 'scrolling', minutes: 60 }]);

    const syncRes = await fetch(`${baseUrl}/api/days/2026-12-07/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: {
          id: 'local-user',
          name: 'Builder',
          timezone: 'UTC',
          wakeTime: '07:00',
          dayBoundary: 4,
          focusAreas: ['Discipline', 'Body', 'Mind'],
          toneIntensity: 50,
          reminderSettings: {},
          hardMode: false,
        },
        dayPlanId: 'plan-local-user-2026-12-07',
        headlineChallengeId: 'p1',
        plannedItems: [
          {
            id: 'p1',
            title: 'Make your bed',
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
            title: 'Make your bed',
            category: 'Discipline',
            durationMin: 3,
            difficulty: 1,
            effortFactor: 1.0,
            qualityFactor: 1.0,
            isHeadline: true,
            source: 'ai',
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
          },
          {
            id: 'c3',
            taskId: 'p3',
            title: 'Read 20 pages',
            category: 'Mind',
            durationMin: 20,
            difficulty: 2,
            effortFactor: 1.0,
            qualityFactor: 1.0,
            isHeadline: false,
            source: 'manual',
          },
        ],
        leaks: [{ id: 'l1', type: 'scrolling', minutes: 60 }],
        yesterdayMaxDifficulty: 3,
        qualifyingDaysLast7: 5,
        previousCompoundingIndex: 1.0,
      }),
    });

    expect(syncRes.status).toBe(200);
    const syncJson = (await syncRes.json()) as {
      dayScore: { potentialPct: number; leakPenalty: number; compoundingIndex: number };
      streak: { currentCount: number };
    };
    expect(syncJson.dayScore.potentialPct).toBe(77);
    expect(syncJson.dayScore.leakPenalty).toBe(10);
    expect(syncJson.dayScore.compoundingIndex).toBeCloseTo(1.0077, 4);
    expect(syncJson.streak.currentCount).toBe(1);
  });

  it('POST /api/progression/tomorrow & /swap and /api/coach/weekly-insights work cleanly', async () => {
    const tomRes = await fetch(`${baseUrl}/api/progression/tomorrow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templates: [],
        todayPlannedItems: [],
        focusAreas: ['Discipline', 'Body'],
        lastDayQualified: true,
        yesterdayHeadlineDifficulty: 1,
      }),
    });
    expect(tomRes.status).toBe(200);
    const tomJson = (await tomRes.json()) as { suggestions: Array<{ title: string }> };
    expect(tomJson.suggestions.length).toBeGreaterThanOrEqual(3);

    const swapRes = await fetch(`${baseUrl}/api/progression/swap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentTitle: 'Make your bed',
        difficulty: 2,
        category: 'Discipline',
        excludeTitles: [],
      }),
    });
    expect(swapRes.status).toBe(200);

    const weekRes = await fetch(`${baseUrl}/api/coach/weekly-insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scores: [{ date: '2026-12-07', potentialPct: 77, disciplineScore: 78, headlineDone: true }],
        completions: [{ category: 'Body', points: 3.3, title: 'Gym 45 min' }],
        leaks: [{ type: 'scrolling', minutes: 60 }],
        toneIntensity: 50,
      }),
    });
    expect(weekRes.status).toBe(200);
  });
});
