o# AGENTS.md — 1% Better

> Workspace rules for Google Antigravity. Antigravity auto-loads this file (and `GEMINI.md`)
> on every turn, from the workspace folder up to the repo root. Keep it short, factual, and current.
> Build the product per `1percent-better-PRD-v3.pdf` (the PRD is the source of truth for scope).

## What we're building
A personal, single-user daily-discipline PWA called **1% Better**. One small daily challenge,
chat-to-log of what you did, and an honest **Potential %** + **Discipline** score each day, with a
visible compounding curve. No accounts, no monetization, no social features in v1.

## Stack (do not swap without asking)
- **Client:** React + Vite, mobile-first PWA, installable, offline-capable.
- **Local storage:** IndexedDB via Dexie — local-first; writes must be durable (no lost logs).
- **Backend:** Node.js + Express REST API. The LLM key lives server-side only.
- **DB:** MySQL (server copy). Schema matches PRD §13.
- **AI:** LLM via tool/function-calling, JSON-schema validated (PRD §12).
- **Charts:** Recharts or Chart.js. **Notifications:** Web Push.

## Commands
- Install: `npm install` (root), `npm install` in `/server`.
- Dev: `npm run dev` (client), `npm run dev:server` (API).
- Test: `npm test` — must pass before any feature is "done".
- Lint/format: `npm run lint && npm run format`.
- Build: `npm run build`.

## Hard rules (the ones that matter)
1. **Scoring is deterministic.** The AI supplies only judgments (difficulty, effort, quality, leaks)
   and a rationale. The **backend does ALL arithmetic** as pure, unit-tested functions. Same inputs
   → same score. Scoring weights live in a single config file (`/server/config/scoring.ts`), never
   hard-coded in logic. See PRD §9, §11.
2. **The AI never invents tasks.** Log only what the user stated or confirmed. Never return a bare
   score — always attach a one-line rationale. Validate every model output against the schema in
   PRD §12.4 and reject out-of-range values (difficulty 1–5, effort 0.5–1.2, quality 0.5–1.0).
3. **Local-first & private.** All logs write to IndexedDB first, then sync. Data stays on-device
   unless backup is explicitly enabled. Minimize context sent to the AI. Support export + delete-all.
4. **Soft deletes only.** Completions and tasks are recoverable, never hard-deleted.
5. **Difficulty never jumps after a missed day.** Max 3 "harder" items per day (PRD §9.5).

## Conventions
- TypeScript everywhere; strict mode on.
- Keep the scoring engine framework-free and side-effect-free so it's trivially testable.
- One accent color (energetic orange `#ff6a00`) for progress; dark, minimal UI (PRD §14).
- Prefer small, composable functions. No new heavy dependencies without a note in the PR.

## Verification (end every feature with a runnable check)
- Scoring changes: implement/extend the **10 tests in PRD §15** and run `npm test`.
- UI changes: verify the daily loop in `/browser` at **390px width** — onboard, log via chat,
  see a score, pick tomorrow, reload offline and confirm state persists.

## Do NOT
- Do not add an account/auth system, social feed, or analytics SDK.
- Do not let the model do final score math.
- Do not hard-delete user data.
- Do not introduce a native Android build yet — PWA first (open question in PRD §20.2).
