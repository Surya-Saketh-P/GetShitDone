import { getToneBand } from '../scoring/engine.js';
import type { TaskCategory } from '../scoring/types.js';
import {
  type CoachContextInput,
  type CoachOutput,
  type ExtractedLeak,
  type ExtractedTask,
  validateCoachOutput,
} from './contract.js';

const DISTRESS_PATTERN =
  /\b(kill myself|end my life|suicide|want to die|self[- ]harm|hurt myself|hopeless)\b/i;

const LEAK_KEYWORDS: Array<{ pattern: RegExp; type: string }> = [
  {
    pattern:
      /\b(doom[- ]?scroll(?:ed|ing)?|scroll(?:ed|ing)?|instagram|tiktok|reels|youtube|twitter|x\.com)\b/i,
    type: 'scrolling',
  },
  { pattern: /\b(junk food|binge(?:d)?|fast food|soda|sugar|candy|chips)\b/i, type: 'junk food' },
  {
    pattern: /\b(procrastinat(?:ed|ing)|wasted|slacked|stalled|gaming)\b/i,
    type: 'procrastination',
  },
];

const CATEGORY_HINTS: Array<{ pattern: RegExp; category: TaskCategory; defaultDiff: number }> = [
  {
    pattern: /\b(bed|wake|cold shower|no phone|phone|journal|meditat|discipline)\b/i,
    category: 'Discipline',
    defaultDiff: 1,
  },
  {
    pattern: /\b(gym|run|walk|stretch|pushup|workout|lift|yoga|swim|exercise|cardio)\b/i,
    category: 'Body',
    defaultDiff: 3,
  },
  {
    pattern: /\b(read|pages|book|study|dsa|code|coding|course|practice|learn|write)\b/i,
    category: 'Mind',
    defaultDiff: 2,
  },
  {
    pattern: /\b(water|hydrat|clean eat|ate clean|meal|sleep|fasting|skipped junk|no sugar)\b/i,
    category: 'Health',
    defaultDiff: 2,
  },
  {
    pattern: /\b(work|ship|deploy|email|report|deliverable|deep work|pomodoro|project)\b/i,
    category: 'Work',
    defaultDiff: 3,
  },
  {
    pattern: /\b(call|family|friend|partner|check[- ]?in|parents|dinner with)\b/i,
    category: 'Relationships',
    defaultDiff: 2,
  },
];

function extractDurationMinutes(clause: string): number {
  const hourMatch = clause.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i);
  const anHourMatch = /\ban\s+hour\b/i.test(clause);
  const minMatch = clause.match(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/i);
  const pagesMatch = clause.match(/(\d+)\s*pages?\b/i);

  let minutes = 0;
  if (hourMatch) minutes += Math.round(Number(hourMatch[1]) * 60);
  else if (anHourMatch) minutes += 60;
  if (minMatch) minutes += Math.round(Number(minMatch[1]));
  if (minutes === 0 && pagesMatch) {
    minutes = Math.max(5, Math.round(Number(pagesMatch[1]) * 1.2));
  }
  return minutes;
}

function inferCategoryAndDifficulty(
  clause: string,
  durationMin: number,
  plannedMatch?: CoachContextInput['plannedTasks'][number],
): { category: TaskCategory; difficulty: number } {
  if (plannedMatch) {
    return { category: plannedMatch.category, difficulty: plannedMatch.difficulty };
  }
  for (const hint of CATEGORY_HINTS) {
    if (hint.pattern.test(clause)) {
      let difficulty = hint.defaultDiff;
      if (durationMin >= 60) difficulty = Math.min(5, Math.max(difficulty, 3));
      if (durationMin >= 90) difficulty = Math.min(5, difficulty + 1);
      if (/\b(cold shower)\b/i.test(clause)) difficulty = 4;
      return { category: hint.category, difficulty };
    }
  }
  const fallbackDiff = durationMin >= 45 ? 3 : durationMin >= 20 ? 2 : 1;
  return { category: 'Discipline', difficulty: fallbackDiff };
}

function matchPlannedTask(
  clause: string,
  plannedTasks: CoachContextInput['plannedTasks'],
): CoachContextInput['plannedTasks'][number] | undefined {
  const lower = clause.toLowerCase();
  for (const task of plannedTasks) {
    const words = task.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'min', 'with', 'your'].includes(w));
    if (words.length > 0 && words.some((w) => lower.includes(w))) {
      return task;
    }
  }
  return undefined;
}

function cleanTaskTitle(clause: string): string {
  const stripped = clause.replace(/^(?:i\s+|then\s+|also\s+|and\s+|but\s+)/i, '').trim();
  if (!stripped) return 'Logged task';
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

function formatToneReply(
  tasks: ExtractedTask[],
  leaks: ExtractedLeak[],
  context: CoachContextInput,
  clarifyingQuestion: string | null,
): string {
  if (clarifyingQuestion) return clarifyingQuestion;

  const band = getToneBand(context.toneIntensity);
  if (tasks.length === 0 && leaks.length === 0) {
    if (typeof context.todayPotentialPct === 'number') {
      const pct = context.todayPotentialPct;
      const disc = context.todayDisciplineScore ?? 0;
      if (band === 'goggins') {
        return `Current score: ${pct}% potential, discipline ${disc}. Streak: ${context.currentStreak}d. Stop talking and stack the next rep.`;
      }
      if (band === 'clear') {
        return `You are at ${pct}% of today's potential (Discipline ${disc}, streak ${context.currentStreak}d). Tell me what you completed to log it.`;
      }
      return `Today sits at ${pct}% potential (Discipline ${disc}, ${context.currentStreak}d streak). Tell me what you got done or leaked.`;
    }
    return 'Tell me what you completed or any time leaks, and I will log and score them.';
  }

  const taskSummary = tasks.map((t) => `${t.title} (${t.category})`).join(', ');
  const leakSummary =
    leaks.length > 0
      ? ` Leak flagged: ${leaks.map((l) => `${l.minutes}m ${l.type}`).join(', ')}.`
      : '';

  if (band === 'goggins') {
    return `Ready to log: ${taskSummary || 'no wins yet'}.${leakSummary} Confirm the card — honesty is the whole game.`;
  }
  if (band === 'clear') {
    return `Prepared ${tasks.length} ${tasks.length === 1 ? 'entry' : 'entries'}${tasks.length ? `: ${taskSummary}` : ''}.${leakSummary} Review and confirm below.`;
  }
  return `Extracted: ${taskSummary || 'leak only'}.${leakSummary} Accept or tweak the card to lock it in.`;
}

/**
 * Deterministic fallback parser adhering strictly to PRD §12.4 contract.
 * Never computes final day scores — supplies only factors + one-line reasoning.
 */
export function runDeterministicCoachExtractor(context: CoachContextInput): CoachOutput {
  const text = context.message.trim();

  // Safety guardrail (PRD §12.3)
  if (DISTRESS_PATTERN.test(text)) {
    return validateCoachOutput({
      tasks: [],
      leaks: [],
      clarifying_question: null,
      reply:
        'It sounds like you are carrying a lot right now. I am a discipline tracker, not a therapist or doctor — please reach out to a trusted friend, family member, or professional support line right away.',
    });
  }

  // Status / check-in query ("How am I doing?")
  if (
    /^(how am i doing|status|score|review|summary|help)\??$/i.test(text) ||
    /\bhow am i doing\b/i.test(text)
  ) {
    return validateCoachOutput({
      tasks: [],
      leaks: [],
      clarifying_question: null,
      reply: formatToneReply([], [], context, null),
    });
  }

  // Split multi-item log by commas, semicolons, "but", or "and" (preserving phrases like "walk and stretch")
  const clauses = text
    .split(
      /(?:\s*[,;]\s*|\s+\bbut\b\s+|\s+\band\b\s+(?=(?:i\s+)?(?:did|made|read|gym|ran|walk|ate|skipped|scroll|doom|studied|worked|called|finished|slept)))/i,
    )
    .map((c) => c.trim())
    .filter(Boolean);

  const tasks: ExtractedTask[] = [];
  const leaks: ExtractedLeak[] = [];
  let clarifyingQuestion: string | null = null;

  for (const clause of clauses) {
    const durationMin = extractDurationMinutes(clause);

    // Check implausible single-session durations (§9.7: e.g. 14 hours of study)
    if (durationMin > 600) {
      clarifyingQuestion = `You mentioned ${Math.round(durationMin / 60)} hours in one block — how many focused minutes were actually completed?`;
      continue;
    }

    const leakHint = LEAK_KEYWORDS.find((k) => k.pattern.test(clause));
    const isSkippedPositive = /\bskipped\s+(?:junk|sugar|soda|scrolling)\b/i.test(clause);

    if (leakHint && !isSkippedPositive) {
      const leakMinutes = durationMin > 0 ? durationMin : 30;
      leaks.push({
        type: leakHint.type,
        minutes: leakMinutes,
      });
      continue;
    }

    // Ignore pure questions/filler
    if (clause.endsWith('?') && durationMin === 0) continue;

    const plannedMatch = matchPlannedTask(clause, context.plannedTasks);
    const { category, difficulty } = inferCategoryAndDifficulty(clause, durationMin, plannedMatch);

    let effortFactor = 1.0;
    let qualityFactor = 1.0;
    const notes: string[] = [];

    if (/\b(distracted|half|partial|rushed|tired|barely)\b/i.test(clause)) {
      effortFactor = 0.8;
      qualityFactor = 0.6;
      notes.push('partial focus / distracted');
    } else if (/\b(unresolved|stuck|incomplete)\b/i.test(clause)) {
      qualityFactor = 0.8;
      notes.push('mostly complete with unresolved piece');
    } else if (durationMin >= 45 && plannedMatch && /\b30\b/.test(plannedMatch.title)) {
      effortFactor = 1.1;
      notes.push('over-delivered vs 30m plan');
    } else if (/\b(intense|crushed|hard|pr|extra|focused|deep)\b/i.test(clause)) {
      effortFactor = 1.1;
      notes.push('high effort and focus');
    }

    if (durationMin > 0 && notes.length === 0) {
      notes.push(`${durationMin} min logged`);
    } else if (notes.length === 0) {
      notes.push('completed as stated');
    }

    tasks.push({
      title: plannedMatch ? plannedMatch.title : cleanTaskTitle(clause),
      category,
      duration_min: durationMin,
      planned_task_id: plannedMatch ? plannedMatch.id : null,
      difficulty,
      effort_factor: effortFactor,
      quality_factor: qualityFactor,
      reasoning: `${notes.join(', ')}; judged D:${difficulty} E:${effortFactor} Q:${qualityFactor}.`,
    });
  }

  return validateCoachOutput({
    tasks,
    leaks,
    clarifying_question: clarifyingQuestion,
    reply: formatToneReply(tasks, leaks, context, clarifyingQuestion),
  });
}

const FUNCTION_DECLARATION_PARAMETERS = {
  type: 'object',
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: {
            type: 'string',
            enum: ['Body', 'Mind', 'Discipline', 'Work', 'Health', 'Relationships'],
          },
          duration_min: { type: 'number' },
          planned_task_id: { type: ['string', 'null'] },
          difficulty: { type: 'integer', minimum: 1, maximum: 5 },
          effort_factor: { type: 'number', minimum: 0.5, maximum: 1.2 },
          quality_factor: { type: 'number', minimum: 0.5, maximum: 1.0 },
          reasoning: { type: 'string' },
        },
        required: [
          'title',
          'category',
          'duration_min',
          'planned_task_id',
          'difficulty',
          'effort_factor',
          'quality_factor',
          'reasoning',
        ],
      },
    },
    leaks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string' },
          minutes: { type: 'number', minimum: 0 },
        },
        required: ['type', 'minutes'],
      },
    },
    clarifying_question: { type: ['string', 'null'] },
    reply: { type: 'string' },
  },
  required: ['tasks', 'leaks', 'clarifying_question', 'reply'],
};

function buildSystemInstruction(context: CoachContextInput): string {
  const band = getToneBand(context.toneIntensity);
  const toneGuide =
    band === 'clear'
      ? 'Tone: James Clear style — calm, concise, systems-focused.'
      : band === 'goggins'
        ? 'Tone: David Goggins style — blunt, high-accountability, never insulting.'
        : 'Tone: balanced — honest, direct, supportive.';

  return [
    'You are the 1% Better AI Coach.',
    toneGuide,
    'Rules:',
    '1. Never invent tasks the user did not state.',
    '2. Never compute final daily scores; only judge difficulty (1-5 int), effort_factor (0.5-1.2), quality_factor (0.5-1.0), and leaks with a one-line reasoning.',
    '3. Match planned_task_id when the user completed a planned item below.',
    '4. Ask at most 1 clarifying_question only when missing info changes the score or seems implausible (e.g. >10h single block).',
    '5. If the user expresses distress or self-harm, return empty tasks/leaks and advise speaking to a trusted person or professional.',
    `Context: headline=${JSON.stringify(context.todayHeadline ?? null)}, planned=${JSON.stringify(context.plannedTasks)}, streak=${context.currentStreak}, doneCount=${context.doneCount}.`,
  ].join('\n');
}

async function callGeminiFunctionCalling(
  context: CoachContextInput,
  apiKey: string,
): Promise<CoachOutput> {
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: buildSystemInstruction(context) }] },
      contents: [{ role: 'user', parts: [{ text: context.message }] }],
      tools: [
        {
          functionDeclarations: [
            {
              name: 'log_discipline_entries',
              description: 'Extract completed tasks, leaks, and coaching reply.',
              parameters: FUNCTION_DECLARATION_PARAMETERS,
            },
          ],
        },
      ],
      toolConfig: {
        functionCallingConfig: {
          mode: 'ANY',
          allowedFunctionNames: ['log_discipline_entries'],
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API HTTP ${response.status}`);
  }
  const json = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ functionCall?: { args?: unknown } }> };
    }>;
  };
  const args = json.candidates?.[0]?.content?.parts?.find((p) => p.functionCall)?.functionCall
    ?.args;
  return validateCoachOutput(args);
}

async function callOpenAiFunctionCalling(
  context: CoachContextInput,
  apiKey: string,
): Promise<CoachOutput> {
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: buildSystemInstruction(context) },
        { role: 'user', content: context.message },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'log_discipline_entries',
            description: 'Extract completed tasks, leaks, and coaching reply.',
            parameters: FUNCTION_DECLARATION_PARAMETERS,
          },
        },
      ],
      tool_choice: { type: 'function', function: { name: 'log_discipline_entries' } },
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI API HTTP ${response.status}`);
  }
  const json = (await response.json()) as {
    choices?: Array<{
      message?: { tool_calls?: Array<{ function?: { arguments?: string } }> };
    }>;
  };
  const rawArgs = json.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!rawArgs) {
    throw new Error('OpenAI response missing tool call arguments');
  }
  return validateCoachOutput(JSON.parse(rawArgs));
}

export function getActiveAiMode(): 'gemini' | 'openai' | 'deterministic-fallback' {
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'deterministic-fallback';
}

export async function runAiCoach(context: CoachContextInput): Promise<{
  parsed: CoachOutput;
  source: 'gemini' | 'openai' | 'deterministic-fallback';
}> {
  if (DISTRESS_PATTERN.test(context.message)) {
    return {
      parsed: runDeterministicCoachExtractor(context),
      source: 'deterministic-fallback',
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const parsed = await callGeminiFunctionCalling(context, geminiKey);
      return { parsed, source: 'gemini' };
    } catch (err) {
      console.warn('[ai] Gemini call failed or failed schema validation, falling back:', err);
    }
  }

  const openAiKey = process.env.OPENAI_API_KEY;
  if (openAiKey) {
    try {
      const parsed = await callOpenAiFunctionCalling(context, openAiKey);
      return { parsed, source: 'openai' };
    } catch (err) {
      console.warn('[ai] OpenAI call failed or failed schema validation, falling back:', err);
    }
  }

  return {
    parsed: runDeterministicCoachExtractor(context),
    source: 'deterministic-fallback',
  };
}
