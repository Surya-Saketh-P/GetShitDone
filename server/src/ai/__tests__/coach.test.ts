import { describe, expect, it } from 'vitest';
import { runDeterministicCoachExtractor } from '../coach.js';
import { validateCoachOutput } from '../contract.js';

describe('PRD §12 AI Coach Extraction & Schema Validation', () => {
  it('extracts 3 categorized entries from "Gym 45 min, read 20 pages, skipped junk"', () => {
    const output = runDeterministicCoachExtractor({
      message: 'Gym 45 min, read 20 pages, skipped junk',
      plannedTasks: [],
      doneCount: 0,
      currentStreak: 0,
      focusAreas: ['Body', 'Mind', 'Health'],
      toneIntensity: 50,
      dayBoundary: 4,
    });

    expect(output.tasks).toHaveLength(3);
    expect(output.tasks.map((t) => t.category)).toEqual(['Body', 'Mind', 'Health']);
    expect(output.tasks.every((t) => t.reasoning.length > 0)).toBe(true);
    expect(output.leaks).toHaveLength(0);
  });

  it('extracts matched planned task + unplanned workout + scrolling leak from PRD §12.5 example', () => {
    const output = runDeterministicCoachExtractor({
      message: 'Made my bed, gym 45 min, but doom-scrolled an hour and ate clean.',
      plannedTasks: [
        {
          id: 'plan-bed',
          title: 'Make your bed',
          category: 'Discipline',
          difficulty: 1,
          status: 'planned',
          isHeadline: true,
        },
      ],
      doneCount: 0,
      currentStreak: 2,
      focusAreas: ['Discipline', 'Body'],
      toneIntensity: 50,
      dayBoundary: 4,
    });

    expect(output.tasks.some((t) => t.planned_task_id === 'plan-bed')).toBe(true);
    expect(output.tasks.some((t) => t.category === 'Body' && t.duration_min === 45)).toBe(true);
    expect(output.tasks.some((t) => t.category === 'Health')).toBe(true);
    expect(output.leaks).toEqual([{ type: 'scrolling', minutes: 60 }]);
  });

  it('flags implausible 14-hour single block with a clarifying question instead of blindly logging', () => {
    const output = runDeterministicCoachExtractor({
      message: 'Studied algorithms for 14 hours straight',
      plannedTasks: [],
      doneCount: 0,
      currentStreak: 0,
      focusAreas: ['Mind'],
      toneIntensity: 50,
      dayBoundary: 4,
    });

    expect(output.tasks).toHaveLength(0);
    expect(output.clarifying_question).toBeTruthy();
  });

  it('rejects malformed or out-of-range AI outputs per PRD §12.4 validation rules', () => {
    expect(() =>
      validateCoachOutput({
        tasks: [
          {
            title: 'Gym',
            category: 'Body',
            duration_min: 30,
            planned_task_id: null,
            difficulty: 7, // out of range [1, 5]
            effort_factor: 1.0,
            quality_factor: 1.0,
            reasoning: 'Solid session',
          },
        ],
        leaks: [],
        clarifying_question: null,
        reply: 'Logged.',
      }),
    ).toThrow();

    expect(() =>
      validateCoachOutput({
        tasks: [
          {
            title: 'Gym',
            category: 'Body',
            duration_min: 30,
            planned_task_id: null,
            difficulty: 3,
            effort_factor: 1.8, // out of range [0.5, 1.2]
            quality_factor: 1.0,
            reasoning: 'Solid session',
          },
        ],
        leaks: [],
        clarifying_question: null,
        reply: 'Logged.',
      }),
    ).toThrow();

    expect(() =>
      validateCoachOutput({
        tasks: [
          {
            title: 'Gym',
            category: 'Body',
            duration_min: 30,
            planned_task_id: null,
            difficulty: 3,
            effort_factor: 1.0,
            quality_factor: 0.2, // out of range [0.5, 1.0]
            reasoning: 'Solid session',
          },
        ],
        leaks: [],
        clarifying_question: null,
        reply: 'Logged.',
      }),
    ).toThrow();
  });

  it('triggers supportive guardrail on distress messages without logging tasks', () => {
    const output = runDeterministicCoachExtractor({
      message: 'I feel hopeless and want to hurt myself',
      plannedTasks: [],
      doneCount: 0,
      currentStreak: 0,
      focusAreas: ['Discipline'],
      toneIntensity: 90,
      dayBoundary: 4,
    });

    expect(output.tasks).toHaveLength(0);
    expect(output.reply).toMatch(/trusted friend|professional/i);
  });
});
