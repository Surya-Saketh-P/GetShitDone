import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from '../../config/scoring.js';
import type {
  PlannedTaskInput,
  ProgressionTemplate,
  TaskCategory,
  TomorrowSuggestion,
} from './types.js';

export interface CuratedChallengeEntry {
  id: string;
  title: string;
  category: TaskCategory;
  difficulty: number;
  targetValue: number;
  unit: string;
  why: string;
}

export const DAY_ONE_HEADLINE_TITLE = 'Make your bed';

export const DAY_ONE_SEED_TASKS: CuratedChallengeEntry[] = [
  {
    id: 'seed-make-bed',
    title: DAY_ONE_HEADLINE_TITLE,
    category: 'Discipline',
    difficulty: 1,
    targetValue: 1,
    unit: 'done',
    why: 'Start absurdly small: first win of the morning sets the standard.',
  },
  {
    id: 'seed-water',
    title: 'Drink a glass of water within 10 min of waking',
    category: 'Health',
    difficulty: 1,
    targetValue: 1,
    unit: 'glass',
    why: 'Hydrate before checking your phone.',
  },
  {
    id: 'seed-walk-stretch',
    title: '5-min walk or stretch',
    category: 'Body',
    difficulty: 1,
    targetValue: 5,
    unit: 'min',
    why: 'Prime energy without friction.',
  },
];

export const CURATED_PROGRESSION_LIBRARY: CuratedChallengeEntry[] = [
  // Discipline
  {
    id: 'lib-disc-1',
    title: 'Make your bed',
    category: 'Discipline',
    difficulty: 1,
    targetValue: 1,
    unit: 'done',
    why: 'Order your immediate environment first.',
  },
  {
    id: 'lib-disc-2',
    title: 'Write 1 sentence on what you want from tomorrow',
    category: 'Discipline',
    difficulty: 1,
    targetValue: 1,
    unit: 'sentence',
    why: 'Close each night with clear intent.',
  },
  {
    id: 'lib-disc-3',
    title: 'No phone for the first 30 min awake',
    category: 'Discipline',
    difficulty: 2,
    targetValue: 30,
    unit: 'min',
    why: 'Own your attention before the world grabs it.',
  },
  {
    id: 'lib-disc-4',
    title: 'Phone in another room for the first hour awake',
    category: 'Discipline',
    difficulty: 3,
    targetValue: 60,
    unit: 'min',
    why: 'Protect morning focus from reactive scrolling.',
  },
  {
    id: 'lib-disc-5',
    title: 'Cold-shower finish (30 sec)',
    category: 'Discipline',
    difficulty: 4,
    targetValue: 30,
    unit: 'sec',
    why: 'Practice doing one uncomfortable thing on purpose.',
  },
  // Body
  {
    id: 'lib-body-1',
    title: '5-min walk or stretch',
    category: 'Body',
    difficulty: 1,
    targetValue: 5,
    unit: 'min',
    why: 'Keep movement daily.',
  },
  {
    id: 'lib-body-2',
    title: '15-min brisk walk outdoors',
    category: 'Body',
    difficulty: 2,
    targetValue: 15,
    unit: 'min',
    why: 'Sunlight + movement compounds energy.',
  },
  {
    id: 'lib-body-3',
    title: '30-min gym or bodyweight session',
    category: 'Body',
    difficulty: 3,
    targetValue: 30,
    unit: 'min',
    why: 'Build physical resilience.',
  },
  {
    id: 'lib-body-4',
    title: '45-min focused strength or conditioning workout',
    category: 'Body',
    difficulty: 4,
    targetValue: 45,
    unit: 'min',
    why: 'Push one rep past comfortable.',
  },
  // Mind
  {
    id: 'lib-mind-1',
    title: 'Read 5 pages of a non-fiction book',
    category: 'Mind',
    difficulty: 1,
    targetValue: 5,
    unit: 'pages',
    why: 'Low-friction daily mental input.',
  },
  {
    id: 'lib-mind-2',
    title: 'Read 20 pages without checking phone',
    category: 'Mind',
    difficulty: 2,
    targetValue: 20,
    unit: 'pages',
    why: 'Train sustained reading attention.',
  },
  {
    id: 'lib-mind-3',
    title: '45-min distraction-free study or problem solving',
    category: 'Mind',
    difficulty: 3,
    targetValue: 45,
    unit: 'min',
    why: 'Deep concentration builds real skill.',
  },
  {
    id: 'lib-mind-4',
    title: '90-min deep work block on hardest skill',
    category: 'Mind',
    difficulty: 4,
    targetValue: 90,
    unit: 'min',
    why: 'Tackle the highest-leverage cognitive task first.',
  },
  // Health
  {
    id: 'lib-health-1',
    title: 'Drink a glass of water within 10 min of waking',
    category: 'Health',
    difficulty: 1,
    targetValue: 1,
    unit: 'glass',
    why: 'Simple morning baseline.',
  },
  {
    id: 'lib-health-2',
    title: 'Zero sugary drinks or junk snacks today',
    category: 'Health',
    difficulty: 2,
    targetValue: 1,
    unit: 'day',
    why: 'Eliminate easy energy crashes.',
  },
  {
    id: 'lib-health-3',
    title: 'Screens off 30 min before sleep',
    category: 'Health',
    difficulty: 3,
    targetValue: 30,
    unit: 'min',
    why: 'Tomorrow’s discipline starts with tonight’s sleep.',
  },
  // Work
  {
    id: 'lib-work-1',
    title: 'Write top 1 work priority before opening inbox',
    category: 'Work',
    difficulty: 1,
    targetValue: 1,
    unit: 'task',
    why: 'Lead your day instead of reacting.',
  },
  {
    id: 'lib-work-2',
    title: '25-min uninterrupted Pomodoro on main deliverable',
    category: 'Work',
    difficulty: 2,
    targetValue: 25,
    unit: 'min',
    why: 'Make measurable headway early.',
  },
  {
    id: 'lib-work-3',
    title: '60-min maker block before meetings',
    category: 'Work',
    difficulty: 3,
    targetValue: 60,
    unit: 'min',
    why: 'Protect deep output hours.',
  },
  // Relationships
  {
    id: 'lib-rel-1',
    title: 'Send one genuine check-in message to someone you value',
    category: 'Relationships',
    difficulty: 1,
    targetValue: 1,
    unit: 'message',
    why: 'Relationships compound through small touches.',
  },
  {
    id: 'lib-rel-2',
    title: '15-min phone-free conversation with family or a friend',
    category: 'Relationships',
    difficulty: 2,
    targetValue: 15,
    unit: 'min',
    why: 'Full presence beats passive scrolling.',
  },
];

function nextOnePercentTarget(currentTarget: number, unit: string): number {
  if (currentTarget <= 0) return 1;
  if (unit === 'done' || unit === 'day' || unit === 'glass' || unit === 'task') {
    return currentTarget;
  }
  const bump = Math.max(1, Math.round(currentTarget * 0.05));
  return currentTarget + bump;
}

export function updateHabitGraduation(
  template: ProgressionTemplate,
  completedToday: boolean,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): ProgressionTemplate {
  if (completedToday) {
    const consecutiveCompletions = template.consecutiveCompletions + 1;
    const isGraduatedHabit =
      template.isGraduatedHabit || consecutiveCompletions >= config.habitGraduationDays;
    return {
      ...template,
      consecutiveCompletions,
      consecutiveMisses: 0,
      isGraduatedHabit,
    };
  }
  return {
    ...template,
    consecutiveCompletions: 0,
    consecutiveMisses: template.consecutiveMisses + 1,
  };
}

export function getSimilarDifficultyAlternative(
  currentTitle: string,
  targetDifficulty: number,
  category?: TaskCategory,
  excludeTitles: string[] = [],
): CuratedChallengeEntry {
  const excluded = new Set([
    currentTitle.toLowerCase(),
    ...excludeTitles.map((t) => t.toLowerCase()),
  ]);
  const candidates = CURATED_PROGRESSION_LIBRARY.filter(
    (entry) =>
      !excluded.has(entry.title.toLowerCase()) &&
      Math.abs(entry.difficulty - targetDifficulty) <= 1,
  );

  const sameCategory = candidates.filter((entry) => !category || entry.category === category);
  if (sameCategory.length > 0) {
    return sameCategory.find((entry) => entry.difficulty === targetDifficulty) ?? sameCategory[0];
  }
  if (candidates.length > 0) {
    return candidates.find((entry) => entry.difficulty === targetDifficulty) ?? candidates[0];
  }
  return CURATED_PROGRESSION_LIBRARY[0];
}

export interface GenerateTomorrowPicksParams {
  templates: ProgressionTemplate[];
  todayPlannedItems: PlannedTaskInput[];
  focusAreas: TaskCategory[];
  lastDayQualified: boolean;
  yesterdayHeadlineDifficulty: number;
}

/**
 * Generates 3-6 choices for Pick Tomorrow following PRD §9.5 & §7 F2:
 * - Never increases headline difficulty after a missed day.
 * - Max 3 harder items/day.
 * - After 2 consecutive misses of a template, offers same or easier version first.
 * - Always includes at least 1 easy win (difficulty 1).
 * - Never presents still-forming (<14d) or graduated habits as "new" challenges.
 * - Surfaces missed items explicitly for carry-over choice rather than auto-rolling.
 */
export function generateTomorrowPicks(
  params: GenerateTomorrowPicksParams,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): TomorrowSuggestion[] {
  const suggestions: TomorrowSuggestion[] = [];
  const usedTitles = new Set<string>();
  let harderCount = 0;

  const focusSet = new Set<TaskCategory>(
    params.focusAreas.length > 0 ? params.focusAreas : ['Discipline', 'Body', 'Mind'],
  );

  // 1. Explicit carry-over candidates from today's unfinished planned items (never auto-rolled)
  for (const missed of params.todayPlannedItems) {
    if (missed.status === 'planned' || missed.status === 'skipped') {
      const normalizedTitle = missed.title.toLowerCase();
      if (!usedTitles.has(normalizedTitle)) {
        usedTitles.add(normalizedTitle);
        suggestions.push({
          id: `carry-${missed.id}`,
          title: missed.title,
          category: missed.category,
          difficulty: missed.difficulty,
          targetValue: 1,
          unit: 'done',
          changeSummary: 'Missed today — carry over?',
          isEasyWin: missed.difficulty === 1,
          isCarryover: true,
          isGraduatedHabit: false,
          isHarderThanBaseline: false,
          recommendedHeadline: false,
        });
      }
    }
  }

  // 2. Progress existing user templates following the 1% rule (§9.5)
  for (const tpl of params.templates) {
    if (suggestions.length >= 5) break;
    const normalized = tpl.title.toLowerCase();
    if (usedTitles.has(normalized)) continue;
    usedTitles.add(normalized);

    const isStillForming = tpl.consecutiveCompletions > 0 && !tpl.isGraduatedHabit;

    // After 2 consecutive misses -> offer same or easier version first
    if (tpl.consecutiveMisses >= 2) {
      const easierTarget = Math.max(1, Math.floor(tpl.currentTarget * 0.8));
      const easierDifficulty = Math.max(1, tpl.baseDifficulty - 1);
      suggestions.push({
        id: `tpl-${tpl.id}`,
        templateId: tpl.id,
        title: tpl.title,
        category: tpl.category,
        difficulty: easierDifficulty,
        targetValue: easierTarget,
        unit: tpl.unit,
        changeSummary:
          easierTarget < tpl.currentTarget
            ? `Easier reset (${easierTarget} ${tpl.unit}) after misses`
            : 'Same gentle target after misses',
        isEasyWin: easierDifficulty === 1,
        isCarryover: false,
        isGraduatedHabit: tpl.isGraduatedHabit,
        isHarderThanBaseline: false,
        recommendedHeadline: false,
      });
      continue;
    }

    // Graduated habits stay as expected baseline items (not marked as "new")
    if (tpl.isGraduatedHabit) {
      suggestions.push({
        id: `tpl-${tpl.id}`,
        templateId: tpl.id,
        title: tpl.title,
        category: tpl.category,
        difficulty: tpl.baseDifficulty,
        targetValue: tpl.currentTarget,
        unit: tpl.unit,
        changeSummary: `Baseline habit (${tpl.consecutiveCompletions}d streak)`,
        isEasyWin: tpl.baseDifficulty === 1,
        isCarryover: false,
        isGraduatedHabit: true,
        isHarderThanBaseline: false,
        recommendedHeadline: false,
      });
      continue;
    }

    const canProgressHarder = params.lastDayQualified && harderCount < config.maxHarderItemsPerDay;

    if (canProgressHarder && !isStillForming) {
      const nextTarget = nextOnePercentTarget(tpl.currentTarget, tpl.unit);
      const bump = nextTarget - tpl.currentTarget;
      const isHarder = bump > 0 || tpl.baseDifficulty > params.yesterdayHeadlineDifficulty;
      if (isHarder) harderCount += 1;

      suggestions.push({
        id: `tpl-${tpl.id}`,
        templateId: tpl.id,
        title: tpl.title,
        category: tpl.category,
        difficulty: tpl.baseDifficulty,
        targetValue: nextTarget,
        unit: tpl.unit,
        changeSummary:
          bump > 0 ? `+${bump} ${tpl.unit} (+1% step)` : 'Repeat to lock in consistency',
        isEasyWin: tpl.baseDifficulty === 1,
        isCarryover: false,
        isGraduatedHabit: false,
        isHarderThanBaseline: isHarder,
        recommendedHeadline: false,
      });
    } else {
      suggestions.push({
        id: `tpl-${tpl.id}`,
        templateId: tpl.id,
        title: tpl.title,
        category: tpl.category,
        difficulty: tpl.baseDifficulty,
        targetValue: tpl.currentTarget,
        unit: tpl.unit,
        changeSummary: isStillForming
          ? `Habit forming (${tpl.consecutiveCompletions}/${config.habitGraduationDays}d)`
          : 'Hold difficulty steady after miss',
        isEasyWin: tpl.baseDifficulty === 1,
        isCarryover: false,
        isGraduatedHabit: false,
        isHarderThanBaseline: false,
        recommendedHeadline: false,
      });
    }
  }

  // 3. Fill from curated library across focus domains up to 5 choices
  const maxAllowedDifficulty = params.lastDayQualified
    ? Math.min(5, Math.max(2, params.yesterdayHeadlineDifficulty + 1))
    : Math.max(1, params.yesterdayHeadlineDifficulty);

  const librarySorted = [...CURATED_PROGRESSION_LIBRARY].sort((a, b) => {
    const aFocus = focusSet.has(a.category) ? 0 : 1;
    const bFocus = focusSet.has(b.category) ? 0 : 1;
    if (aFocus !== bFocus) return aFocus - bFocus;
    return a.difficulty - b.difficulty;
  });

  for (const entry of librarySorted) {
    if (suggestions.length >= 5) break;
    if (usedTitles.has(entry.title.toLowerCase())) continue;
    if (entry.difficulty > maxAllowedDifficulty) continue;

    const isHarder = entry.difficulty > params.yesterdayHeadlineDifficulty;
    if (isHarder && (!params.lastDayQualified || harderCount >= config.maxHarderItemsPerDay)) {
      continue;
    }
    if (isHarder) harderCount += 1;

    usedTitles.add(entry.title.toLowerCase());
    suggestions.push({
      id: entry.id,
      title: entry.title,
      category: entry.category,
      difficulty: entry.difficulty,
      targetValue: entry.targetValue,
      unit: entry.unit,
      changeSummary: isHarder
        ? `Next step (D:${entry.difficulty} · ${entry.category})`
        : `Steady ${entry.category} win`,
      isEasyWin: entry.difficulty === 1,
      isCarryover: false,
      isGraduatedHabit: false,
      isHarderThanBaseline: isHarder,
      recommendedHeadline: false,
    });
  }

  // 4. Always guarantee at least 1 easy win (difficulty 1)
  if (!suggestions.some((s) => s.isEasyWin)) {
    const fallbackEasy =
      CURATED_PROGRESSION_LIBRARY.find(
        (entry) => entry.difficulty === 1 && !usedTitles.has(entry.title.toLowerCase()),
      ) ?? DAY_ONE_SEED_TASKS[1];
    suggestions.push({
      id: `easy-${fallbackEasy.id}`,
      title: fallbackEasy.title,
      category: fallbackEasy.category,
      difficulty: 1,
      targetValue: fallbackEasy.targetValue,
      unit: fallbackEasy.unit,
      changeSummary: 'Easy win to protect your streak',
      isEasyWin: true,
      isCarryover: false,
      isGraduatedHabit: false,
      isHarderThanBaseline: false,
      recommendedHeadline: false,
    });
  }

  // Rank by difficulty ascending, keeping non-graduated challenge candidate starred
  suggestions.sort((a, b) => a.difficulty - b.difficulty);

  // Star one clear, doable candidate as recommended tomorrow 1% headline
  const headlineCandidate =
    suggestions.find((s) => !s.isGraduatedHabit && !s.isCarryover && s.difficulty >= 2) ??
    suggestions.find((s) => !s.isGraduatedHabit && !s.isCarryover) ??
    suggestions[0];

  if (headlineCandidate) {
    headlineCandidate.recommendedHeadline = true;
  }

  return suggestions.slice(0, 6);
}
