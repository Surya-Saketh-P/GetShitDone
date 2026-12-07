import { db } from '../db/dexie';

export interface ExportBundle {
  version: number;
  exportedAt: string;
  users: unknown[];
  taskTemplates: unknown[];
  dayPlans: unknown[];
  planItems: unknown[];
  completions: unknown[];
  leaks: unknown[];
  dayScores: unknown[];
  scoreOverrides: unknown[];
  chatMessages: unknown[];
  streaks: unknown[];
  milestones: unknown[];
}

export async function createExportBundle(): Promise<ExportBundle> {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    users: await db.users.toArray(),
    taskTemplates: await db.taskTemplates.toArray(),
    dayPlans: await db.dayPlans.toArray(),
    planItems: await db.planItems.toArray(),
    completions: await db.completions.toArray(),
    leaks: await db.leaks.toArray(),
    dayScores: await db.dayScores.toArray(),
    scoreOverrides: await db.scoreOverrides.toArray(),
    chatMessages: await db.chatMessages.toArray(),
    streaks: await db.streaks.toArray(),
    milestones: await db.milestones.toArray(),
  };
}

export async function exportAsCsv(): Promise<string> {
  const scores = (await db.dayScores.toArray()).sort((a, b) => a.date.localeCompare(b.date));
  const headers = [
    'date',
    'potential_pct',
    'discipline_score',
    'points_earned',
    'potential_points',
    'bonus_points',
    'leak_minutes',
    'leak_penalty',
    'compounding_index',
    'headline_done',
    'verdict',
  ];
  const rows = scores.map((s) =>
    [
      s.date,
      s.potentialPct,
      s.disciplineScore,
      s.pointsEarned,
      s.potentialPoints,
      s.bonusPoints,
      s.leakMinutes,
      s.leakPenalty,
      s.compoundingIndex,
      s.headlineDone,
      `"${s.verdict.replace(/"/g, '""')}"`,
    ].join(','),
  );
  return [headers.join(','), ...rows].join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBundleWithPassphrase(
  bundle: ExportBundle,
  passphrase: string,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(bundle));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded,
  );
  const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  return JSON.stringify(
    {
      format: 'one-percent-better-encrypted-v1',
      salt: toB64(salt),
      iv: toB64(iv),
      ciphertext: toB64(new Uint8Array(ciphertext)),
    },
    null,
    2,
  );
}

export async function decryptAndRestoreBundle(rawText: string, passphrase?: string): Promise<void> {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  let bundle: ExportBundle;

  if (parsed.format === 'one-percent-better-encrypted-v1') {
    if (!passphrase) throw new Error('Passphrase required to decrypt backup.');
    const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const salt = fromB64(String(parsed.salt));
    const iv = fromB64(String(parsed.iv));
    const ciphertext = fromB64(String(parsed.ciphertext));
    const key = await deriveAesKey(passphrase, salt);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    bundle = JSON.parse(new TextDecoder().decode(plain)) as ExportBundle;
  } else {
    bundle = parsed as unknown as ExportBundle;
  }

  if (!bundle || typeof bundle !== 'object' || !Array.isArray(bundle.users)) {
    throw new Error('Invalid backup file format.');
  }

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
    ],
    async () => {
      if (bundle.users.length) await db.users.bulkPut(bundle.users as never[]);
      if (bundle.taskTemplates?.length)
        await db.taskTemplates.bulkPut(bundle.taskTemplates as never[]);
      if (bundle.dayPlans?.length) await db.dayPlans.bulkPut(bundle.dayPlans as never[]);
      if (bundle.planItems?.length) await db.planItems.bulkPut(bundle.planItems as never[]);
      if (bundle.completions?.length) await db.completions.bulkPut(bundle.completions as never[]);
      if (bundle.leaks?.length) await db.leaks.bulkPut(bundle.leaks as never[]);
      if (bundle.dayScores?.length) await db.dayScores.bulkPut(bundle.dayScores as never[]);
      if (bundle.scoreOverrides?.length)
        await db.scoreOverrides.bulkPut(bundle.scoreOverrides as never[]);
      if (bundle.chatMessages?.length)
        await db.chatMessages.bulkPut(bundle.chatMessages as never[]);
      if (bundle.streaks?.length) await db.streaks.bulkPut(bundle.streaks as never[]);
      if (bundle.milestones?.length) await db.milestones.bulkPut(bundle.milestones as never[]);
    },
  );
}
