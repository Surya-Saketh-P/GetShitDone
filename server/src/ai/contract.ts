import { z } from 'zod';
import { DEFAULT_SCORING_CONFIG } from '../../config/scoring.js';

export const TaskCategorySchema = z.enum([
  'Body',
  'Mind',
  'Discipline',
  'Work',
  'Health',
  'Relationships',
]);

export const ExtractedTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: TaskCategorySchema,
  duration_min: z.number().min(0).max(1440),
  planned_task_id: z.string().nullable(),
  difficulty: z
    .number()
    .int()
    .min(DEFAULT_SCORING_CONFIG.bounds.difficultyMin)
    .max(DEFAULT_SCORING_CONFIG.bounds.difficultyMax),
  effort_factor: z
    .number()
    .min(DEFAULT_SCORING_CONFIG.bounds.effortMin)
    .max(DEFAULT_SCORING_CONFIG.bounds.effortMax),
  quality_factor: z
    .number()
    .min(DEFAULT_SCORING_CONFIG.bounds.qualityMin)
    .max(DEFAULT_SCORING_CONFIG.bounds.qualityMax),
  reasoning: z.string().trim().min(3).max(400),
});

export const ExtractedLeakSchema = z.object({
  type: z.string().trim().min(1).max(100),
  minutes: z.number().min(0).max(1440),
});

/**
 * PRD §12.4 Output Contract (model supplies judgments + rationale; backend computes math).
 */
export const CoachOutputSchema = z.object({
  tasks: z.array(ExtractedTaskSchema).max(15),
  leaks: z.array(ExtractedLeakSchema).max(10),
  clarifying_question: z.string().trim().min(1).max(300).nullable(),
  reply: z.string().trim().min(1).max(800),
});

export type CoachOutput = z.infer<typeof CoachOutputSchema>;
export type ExtractedTask = z.infer<typeof ExtractedTaskSchema>;
export type ExtractedLeak = z.infer<typeof ExtractedLeakSchema>;

export function validateCoachOutput(raw: unknown): CoachOutput {
  const parsed = CoachOutputSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Coach output failed PRD §12.4 schema validation: ${details}`);
  }
  return parsed.data;
}

export const CoachContextSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  todayHeadline: z
    .object({
      id: z.string(),
      title: z.string(),
      status: z.string(),
    })
    .nullable()
    .optional(),
  plannedTasks: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        category: TaskCategorySchema,
        difficulty: z.number().int().min(1).max(5),
        status: z.string(),
        isHeadline: z.boolean(),
      }),
    )
    .default([]),
  doneCount: z.number().int().min(0).default(0),
  currentStreak: z.number().int().min(0).default(0),
  recentAvgPotentialPct: z.number().min(0).max(100).optional(),
  todayPotentialPct: z.number().min(0).max(100).optional(),
  todayDisciplineScore: z.number().min(0).max(100).optional(),
  focusAreas: z.array(TaskCategorySchema).default(['Discipline', 'Body', 'Mind']),
  toneIntensity: z.number().min(0).max(100).default(50),
  dayBoundary: z.number().int().min(0).max(12).default(4),
});

export type CoachContextInput = z.infer<typeof CoachContextSchema>;
