# Architectural & Product Decisions — 1% Better

This document records major technical and product decisions made while implementing **M0 through M4** from `1percent-better-PRD-v3.pdf` and `AGENTS.md`.

---

## 1. Resolving PRD §20.2 Open Questions

### 1.1 PWA vs. Native Android Build
- **Decision:** Ship a mobile-first, installable, offline-capable **PWA** first using `vite-plugin-pwa`, without creating a native Android/Gradle folder yet.
- **Rationale:** `AGENTS.md` explicitly states: *"Do not introduce a native Android build yet — PWA first (open question in PRD §20.2)."* Platform-sensitive features (notifications, local storage, export) are isolated behind clean service wrappers (`src/services/notifications.ts`, `src/services/backup.ts`) and documented in `docs/android-capacitor.md` so a Capacitor Android wrapper can be added cleanly later in one step.

### 1.2 AI Coach Confirmation Card vs. Auto-Save
- **Decision:** Always display the **Accept / Edit / Reject** confirmation card before committing AI-extracted tasks or leaks to the Done log.
- **Rationale:** Required by M1 scope (`F4`) and mitigates AI mis-parsing risk (§19). Users can adjust difficulty, effort, quality, duration, or leak minutes inline before accepting.

### 1.3 Hard Mode Definition (§8 F11, §20.2)
- **Decision:** Hard Mode uses a stricter configurable profile inside `/server/config/scoring.ts`:
  - Applies an **ideal day target floor** (`hardModeIdealDayPlanPoints = 8.0`, i.e. `9.6` PotentialPoints with 20% baseline) so tiny plans cannot yield high scores in Hard Mode.
  - Increases leak penalty rate from `1 pt / 6 min (max 20)` to `1 pt / 4 min (max 30)`.
  - Requires **both** the headline 1% Challenge completed **and** `Potential % >= 60` for a qualifying streak day (vs. `OR >= 50` in standard mode).
- **Rationale:** Directly answers §20.2 ("ideal day template" concept) in a purely deterministic, config-driven way without breaking standard mode's §10 worked example.

---

## 2. Deterministic Scoring & Local-First Offline Behavior

### 2.1 Single Source of Truth for Scoring Math
- **Decision:** All scoring weights live exclusively in `/server/config/scoring.ts` and all score arithmetic executes in pure TypeScript functions under `/server/src/scoring/`. The client never embeds independent scoring constants or computes authoritative scores.
- **Offline Handling:**
  - All user actions (onboarding, task CRUD, completion toggling, leak logging, reflection, tomorrow picks) write immediately to **IndexedDB via Dexie** (`src/db/dexie.ts`) and enqueue a sync payload in `sync_queue`.
  - When online, the client syncs the day's state to Express (`POST /api/days/:date/sync`), which runs the deterministic scoring engine, stores the snapshot in MySQL, and returns `day_scores`, `streak`, and `milestones` to be persisted in Dexie.
  - When offline, all previously computed `day_scores`, logs, and compounding history remain readable across offline reloads from Dexie. New offline mutations are queued safely in Dexie with a clear `"Offline — pending score sync"` status indicator until connectivity returns.

### 2.2 Anti-Gaming & Category Soft Caps (§9.7, §15.6)
- **Decision:**
  - **Minimum Plan Points Floor (`minPlanPointsFloor = 3.5`):** A realistic minimum day has ~3 tiny tasks (like Day 1: make bed `1.5` + water `1.0` + 5-min walk `1.0` = `3.5`). Plans smaller than `3.5` points (e.g., a single difficulty-1 task = `1.0` or `1.5` points) still have `PotentialPoints` floored at `3.5 × 1.20 = 4.20`. This satisfies PRD §15 Test 6 (*"a 1-tiny-task plan cannot yield a high Potential % by itself"*) without altering Day 1 (`83%`) or the §10 worked example (`PlanPoints = 6.50`, `PotentialPoints = 7.80`, `Potential% = 77`).
  - **Bonus Points Above Cap (§9.2, §15.5):** `PotentialPct` uses `min(PointsEarned, PotentialPoints)` as its numerator so surplus unplanned tasks cannot mask leak penalties or inflate Potential % above 100%, while `bonusPoints = max(0, PointsEarned - PotentialPoints)` is tracked and shown separately.
  - **Per-Category Soft Cap (`categorySoftCapPoints = 8.0`, `categoryOverflowMultiplier = 0.5`):** Unplanned/repeated entries in the same category beyond `8.0` base points in a single day scale at `0.5×` so spamming one category cannot dominate a day's score.

### 2.3 Discipline Score Normalization (§9.4, §10)
- **Decision:** Discipline (0–100) sums 5 weighted components:
  1. `Commitments kept` (45 pts): Difficulty-weighted share of committed planned items marked `done` (`partial` items receive 0 credit toward "fully completed", though they still earn partial task points toward Potential %).
  2. `Leak control` (20 pts): `20 × (1 − min(leakMinutes, 180) / 180)`. Matches `~13–14/20` at 60 min and hits `0/20` at the 180 min cap.
  3. `Consistency` (15 pts): `15 × (0.5 × (qualifyingLast7 / 7) + 0.5 × min(streakCount / 7, 1))`.
  4. `Difficulty-seeking` (10 pts): `10` if any completed item today exceeds yesterday's max difficulty OR achieves `effortFactor > 1.0` (over-delivery, matching §10's gym example); `5` if matching yesterday's max; `0` otherwise.
  5. `Headline challenge` (10 pts): `10` if today's 1% Challenge is completed, else `0`.

---

## 3. AI Coach Provider & Graceful Local Fallback

- **Decision:** The backend AI Coach (`server/src/ai/coach.ts`) uses server-side LLM function-calling (`GEMINI_API_KEY` via Gemini REST tool-calling or `OPENAI_API_KEY` via OpenAI tool-calling) and validates **every** response against strict Zod schemas matching PRD §12.4.
- **Unconfigured / Rate-Limited / Offline Fallback:** When no API key is configured in `.env` (or if an external LLM request fails), the server falls back to a deterministic rule-based extractor that still produces the exact §12.4 JSON contract (`tasks`, `leaks`, `clarifying_question`, `reply`), passes the same Zod validation, applies implausibility checks (e.g. `> 600 min` single session triggers a clarifying question), and adapts phrasing to the user's `tone_intensity` (`Clear` → `Middle` → `Goggins`) — without ever performing score arithmetic in the extractor.
- **Rationale:** Ensures zero server key exposure, deterministic behavior in tests/local demos without requiring paid API credentials out of the box, and instant plug-in of live Gemini/OpenAI keys via `.env`.

---

## 4. MySQL / MariaDB Persistence & Graceful Boot

- **Decision:** Server persistence targets MySQL/MariaDB via `mysql2/promise` matching PRD §13 (`server/src/db/schema.sql`), plus a user-space local MariaDB bootstrap script (`server/scripts/setup-local-db.sh`) so development works without `root`/`sudo`.
- **Rationale:** Keeps the database layer strictly compliant with §13 while allowing unit tests (`npm test`) to run fast and side-effect-free without requiring a running DB, and keeping the client local-first even if the database daemon is stopped.

---

## 5. Soft Deletes vs. User "Delete All" Privacy Control

- **Decision:** Task templates, plan items, completions, and leaks use soft deletes (`deleted_at` timestamp) with UI undo/restore so accidental deletions never lose user logs (`AGENTS.md` Hard Rule #4). Separately, Settings exposes **Export (JSON / CSV / Encrypted Backup)** and **Delete All Data** (`AGENTS.md` Hard Rule #3 & PRD §14) with a double-confirmation prompt to honor single-user privacy control.
