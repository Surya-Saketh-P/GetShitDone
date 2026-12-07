import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { type Pool } from 'mysql2/promise';
import type {
  CompletionInput,
  DayScoreResult,
  LeakInput,
  MilestoneRecord,
  OverrideRecord,
  PlannedTaskInput,
  ProgressionTemplate,
  StreakState,
} from '../scoring/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool: Pool | null = null;
let dbConnected = false;

export function isDbConnected(): boolean {
  return dbConnected;
}

export async function initDatabase(): Promise<boolean> {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || 'onepercent';
  const password = process.env.MYSQL_PASSWORD || 'onepercent_dev';
  const database = process.env.MYSQL_DATABASE || 'one_percent_better';

  try {
    pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database,
      waitForConnections: true,
      connectionLimit: 5,
      multipleStatements: true,
    });

    await pool.query('SELECT 1');

    const schemaPath = path.join(__dirname, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await pool.query(schemaSql);
    }

    dbConnected = true;
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[db] MySQL unavailable (${message}). Running in local-first API mode.`);
    dbConnected = false;
    return false;
  }
}

export interface SyncUserPayload {
  id: string;
  name: string;
  timezone: string;
  wakeTime: string;
  dayBoundary: number;
  focusAreas: string[];
  toneIntensity: number;
  reminderSettings: Record<string, unknown>;
  hardMode: boolean;
}

export interface SyncChatMessagePayload {
  id: string;
  date: string;
  role: 'user' | 'assistant';
  content: string;
  parsedJson?: unknown;
  createdAt: string;
}

export interface SyncDayPersistenceParams {
  user: SyncUserPayload;
  date: string;
  dayPlanId: string;
  headlineChallengeId: string | null;
  plannedItems: Array<
    PlannedTaskInput & {
      why?: string;
      targetValue?: number;
      unit?: string;
      templateId?: string | null;
      deletedAt?: string | null;
    }
  >;
  completions: Array<
    CompletionInput & {
      points: number;
      note?: string;
      timestamp: string;
      deletedAt?: string | null;
    }
  >;
  leaks: Array<LeakInput & { timestamp: string; deletedAt?: string | null }>;
  overrides: OverrideRecord[];
  templates: ProgressionTemplate[];
  chatMessages?: SyncChatMessagePayload[];
  dayScore: DayScoreResult;
  streak: StreakState;
  milestones: MilestoneRecord[];
}

function toMysqlDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export async function persistDaySyncToMysql(params: SyncDayPersistenceParams): Promise<boolean> {
  if (!pool || !dbConnected) return false;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await conn.query(
      `INSERT INTO users (id, name, timezone, wake_time, day_boundary, focus_areas, tone_intensity, reminder_settings, hard_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         timezone = VALUES(timezone),
         wake_time = VALUES(wake_time),
         day_boundary = VALUES(day_boundary),
         focus_areas = VALUES(focus_areas),
         tone_intensity = VALUES(tone_intensity),
         reminder_settings = VALUES(reminder_settings),
         hard_mode = VALUES(hard_mode)`,
      [
        params.user.id,
        params.user.name,
        params.user.timezone,
        params.user.wakeTime,
        params.user.dayBoundary,
        JSON.stringify(params.user.focusAreas),
        params.user.toneIntensity,
        JSON.stringify(params.user.reminderSettings),
        params.user.hardMode,
      ],
    );

    for (const tpl of params.templates) {
      await conn.query(
        `INSERT INTO task_templates (id, user_id, title, category, base_difficulty, unit, current_target, is_graduated_habit, consecutive_completions, consecutive_misses, why)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           category = VALUES(category),
           base_difficulty = VALUES(base_difficulty),
           unit = VALUES(unit),
           current_target = VALUES(current_target),
           is_graduated_habit = VALUES(is_graduated_habit),
           consecutive_completions = VALUES(consecutive_completions),
           consecutive_misses = VALUES(consecutive_misses),
           why = VALUES(why)`,
        [
          tpl.id,
          params.user.id,
          tpl.title,
          tpl.category,
          tpl.baseDifficulty,
          tpl.unit,
          tpl.currentTarget,
          tpl.isGraduatedHabit,
          tpl.consecutiveCompletions,
          tpl.consecutiveMisses,
          tpl.why ?? null,
        ],
      );
    }

    await conn.query(
      `INSERT INTO day_plans (id, user_id, date, headline_challenge_id, committed_points, baseline_allowance)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         headline_challenge_id = VALUES(headline_challenge_id),
         committed_points = VALUES(committed_points),
         baseline_allowance = VALUES(baseline_allowance)`,
      [
        params.dayPlanId,
        params.user.id,
        params.date,
        params.headlineChallengeId,
        params.dayScore.planPoints,
        Math.round(params.dayScore.planPoints * 0.2 * 100) / 100,
      ],
    );

    for (const item of params.plannedItems) {
      await conn.query(
        `INSERT INTO plan_items (id, day_plan_id, template_id, title, category, why, target_value, unit, difficulty, is_headline, status, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           category = VALUES(category),
           why = VALUES(why),
           target_value = VALUES(target_value),
           unit = VALUES(unit),
           difficulty = VALUES(difficulty),
           is_headline = VALUES(is_headline),
           status = VALUES(status),
           deleted_at = VALUES(deleted_at)`,
        [
          item.id,
          params.dayPlanId,
          item.templateId ?? null,
          item.title,
          item.category,
          item.why ?? null,
          item.targetValue ?? 1,
          item.unit ?? 'done',
          item.difficulty,
          item.isHeadline,
          item.status,
          toMysqlDateTime(item.deletedAt),
        ],
      );
    }

    for (const comp of params.completions) {
      await conn.query(
        `INSERT INTO completions (id, user_id, date, task_id, title, category, duration_min, difficulty, effort_factor, quality_factor, points, is_headline, source, ai_reasoning, note, timestamp, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           category = VALUES(category),
           duration_min = VALUES(duration_min),
           difficulty = VALUES(difficulty),
           effort_factor = VALUES(effort_factor),
           quality_factor = VALUES(quality_factor),
           points = VALUES(points),
           is_headline = VALUES(is_headline),
           ai_reasoning = VALUES(ai_reasoning),
           note = VALUES(note),
           deleted_at = VALUES(deleted_at)`,
        [
          comp.id,
          params.user.id,
          params.date,
          comp.taskId ?? null,
          comp.title,
          comp.category,
          comp.durationMin,
          comp.difficulty,
          comp.effortFactor,
          comp.qualityFactor,
          comp.points,
          comp.isHeadline,
          comp.source,
          comp.aiReasoning ?? null,
          comp.note ?? null,
          toMysqlDateTime(comp.timestamp) ?? toMysqlDateTime(new Date().toISOString()),
          toMysqlDateTime(comp.deletedAt),
        ],
      );
    }

    for (const leak of params.leaks) {
      await conn.query(
        `INSERT INTO leaks (id, user_id, date, type, minutes, note, timestamp, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           type = VALUES(type),
           minutes = VALUES(minutes),
           note = VALUES(note),
           deleted_at = VALUES(deleted_at)`,
        [
          leak.id,
          params.user.id,
          params.date,
          leak.type,
          leak.minutes,
          leak.note ?? null,
          toMysqlDateTime(leak.timestamp) ?? toMysqlDateTime(new Date().toISOString()),
          toMysqlDateTime(leak.deletedAt),
        ],
      );
    }

    const dayScoreId = `score-${params.user.id}-${params.date}`;
    await conn.query(
      `INSERT INTO day_scores (id, user_id, date, points_earned, potential_points, bonus_points, leak_penalty, potential_pct, discipline_score, compounding_index, verdict, rationale, breakdown_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         points_earned = VALUES(points_earned),
         potential_points = VALUES(potential_points),
         bonus_points = VALUES(bonus_points),
         leak_penalty = VALUES(leak_penalty),
         potential_pct = VALUES(potential_pct),
         discipline_score = VALUES(discipline_score),
         compounding_index = VALUES(compounding_index),
         verdict = VALUES(verdict),
         rationale = VALUES(rationale),
         breakdown_json = VALUES(breakdown_json)`,
      [
        dayScoreId,
        params.user.id,
        params.date,
        params.dayScore.pointsEarned,
        params.dayScore.potentialPoints,
        params.dayScore.bonusPoints,
        params.dayScore.leakPenalty,
        params.dayScore.potentialPct,
        params.dayScore.disciplineScore,
        params.dayScore.compoundingIndex,
        params.dayScore.verdict,
        params.dayScore.rationale,
        JSON.stringify({
          taskDetails: params.dayScore.taskDetails,
          disciplineBreakdown: params.dayScore.disciplineBreakdown,
          overrideCount: params.dayScore.overrideCount,
          overrideFlag: params.dayScore.overrideFlag,
        }),
      ],
    );

    for (const ov of params.overrides) {
      await conn.query(
        `INSERT INTO score_overrides (id, day_id, user_id, date, old_score, new_score, reason, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE reason = VALUES(reason)`,
        [
          ov.id,
          dayScoreId,
          params.user.id,
          params.date,
          ov.oldScore,
          ov.newScore,
          ov.reason,
          toMysqlDateTime(ov.timestamp) ?? toMysqlDateTime(new Date().toISOString()),
        ],
      );
    }

    for (const msg of params.chatMessages ?? []) {
      await conn.query(
        `INSERT INTO chat_messages (id, user_id, date, role, content, parsed_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE content = VALUES(content)`,
        [
          msg.id,
          params.user.id,
          msg.date,
          msg.role,
          msg.content,
          msg.parsedJson ? JSON.stringify(msg.parsedJson) : null,
          toMysqlDateTime(msg.createdAt) ?? toMysqlDateTime(new Date().toISOString()),
        ],
      );
    }

    await conn.query(
      `INSERT INTO streaks (user_id, current_count, display_count, longest_count, last_qualified_day, missed_days_in_row, freeze_tokens, last_freeze_award_streak)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         current_count = VALUES(current_count),
         display_count = VALUES(display_count),
         longest_count = VALUES(longest_count),
         last_qualified_day = VALUES(last_qualified_day),
         missed_days_in_row = VALUES(missed_days_in_row),
         freeze_tokens = VALUES(freeze_tokens),
         last_freeze_award_streak = VALUES(last_freeze_award_streak)`,
      [
        params.user.id,
        params.streak.currentCount,
        params.streak.displayCount,
        params.streak.longestCount,
        params.streak.lastQualifiedDay,
        params.streak.missedDaysInRow,
        params.streak.freezeTokens,
        params.streak.lastFreezeAwardStreak,
      ],
    );

    for (const ms of params.milestones) {
      await conn.query(
        `INSERT INTO milestones (id, user_id, type, achieved_on, label)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE label = VALUES(label)`,
        [ms.id, params.user.id, ms.type, ms.achievedOn, ms.label],
      );
    }

    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function savePushSubscription(
  userId: string,
  subscription: { endpoint: string; [key: string]: unknown },
): Promise<boolean> {
  if (!pool || !dbConnected) return false;
  const id = `push-${Buffer.from(subscription.endpoint).toString('base64url').slice(0, 48)}`;
  await pool.query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, subscription_json)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE subscription_json = VALUES(subscription_json)`,
    [id, userId, subscription.endpoint, JSON.stringify(subscription)],
  );
  return true;
}

export async function deleteAllUserDataInMysql(userId: string): Promise<boolean> {
  if (!pool || !dbConnected) return false;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM score_overrides WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM day_scores WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM completions WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM leaks WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM chat_messages WHERE user_id = ?', [userId]);
    await conn.query(
      'DELETE FROM plan_items WHERE day_plan_id IN (SELECT id FROM day_plans WHERE user_id = ?)',
      [userId],
    );
    await conn.query('DELETE FROM day_plans WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM task_templates WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM streaks WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM milestones WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM push_subscriptions WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM users WHERE id = ?', [userId]);
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
