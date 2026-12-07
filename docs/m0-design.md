# M0 — Design Wireframes & Locked Scoring Constants

This artifact captures the **M0 Design** milestone (PRD §18): mobile-first (`390px`) screen wireframes and locked scoring constants referenced in `/server/config/scoring.ts`.

## Visual Direction (PRD §14)
- **Theme:** Dark, focused, minimal chrome (`#0a0a0c` canvas, `#121318` elevated cards, `#1c1e26` borders, `#f3f4f6` primary text, `#9ca3af` muted text).
- **Accent:** Single bold energetic orange (`#ff6a00`) for progress rings, compounding curve, headline 1% Challenge badge, and primary CTAs.
- **Navigation (390px one-handed reach):** Persistent bottom bar with 4 primary destinations (`Today`, `Coach`, `Progress`, `History`) + Settings icon in header and modal/sub-views for `Done Log`, `Day Review & Pick Tomorrow`, and `Streaks & Milestones`.

---

## Wireframes (390px Mobile-First)

### 1. Today (Home)
```
+---------------------------------------+
| 1% BETTER      Streak 7d  [1.07x] [*] |
|---------------------------------------|
|        (   77%   )   Discipline: 74   |
|        Potential %   "Strong day."    |
|---------------------------------------|
| [1% CHALLENGE · 1.5x]                 |
|  * Make your bed             [Done ✓] |
|---------------------------------------|
| TODAY'S COMMITTED PLAN     [+ Add]    |
|  [✓] Gym 30 min (diff 3)    3.30 pts  |
|  [ ] Read 20 pages (diff 2) 2.00 pts  |
|  [!] Log leak (scrolling)   -10%      |
|---------------------------------------|
| [ Talk to Coach ]     [ End Day → ]   |
|---------------------------------------|
| [Done Log (2)]                        |
|---------------------------------------|
|  Today  |  Coach  | Progress | History|
+---------------------------------------+
```

### 2. AI Coach Chat
```
+---------------------------------------+
| <- Coach Chat        Tone: [Balanced] |
|---------------------------------------|
| Quick: [Log a task] [How am I doing?] |
|        [Nightly review]               |
|---------------------------------------|
| You: "Made bed, gym 45m, scrolled 1h" |
|                                       |
| Coach: "Logged bed & gym. 1h scrolling|
| is the leak. Today = 77% potential."  |
| +-----------------------------------+ |
| | EXTRACTED ENTRIES (Confirm)       | |
| | • Make bed (1.5x) D:1 E:1.0 Q:1.0 | |
| | • Gym 45m         D:3 E:1.1 Q:1.0 | |
| | • Leak: scrolling 60 min          | |
| | [Accept]     [Edit]      [Reject] | |
| +-----------------------------------+ |
|---------------------------------------|
| [ Tell the coach what you did... ] [>]|
+---------------------------------------+
```

### 3. Day Review & Pick Tomorrow
```
+---------------------------------------+
| Day Review · Dec 7       [Override]   |
|---------------------------------------|
|   Potential: 77%   |  Discipline: 74  |
|   "Strong body, weak attention..."    |
|   [Tap for exact math breakdown v]    |
|---------------------------------------|
| WINS: Make bed (1.50), Gym 45m (3.30) |
| LEAK: Scrolling (60 min = -10 pts)    |
|---------------------------------------|
| PICK TOMORROW (Star 1 headline ★)     |
| Carry over missed?                    |
|  [ ] Read 20 pages   [Keep] [Drop]    |
|                                       |
| 1% Progression Suggestions:           |
|  ★ [✓] Phone outside room 1h (D:2)   |
|    [✓] Gym 32 min (+2m)      (D:3)   |
|    [ ] Drink water on waking (Easy)   |
|---------------------------------------|
|         [ Lock Tomorrow's Plan ]      |
+---------------------------------------+
```

---

## Locked Scoring Constants (PRD §11)

| Parameter | Locked Default | Config Key (`/server/config/scoring.ts`) |
|---|---|---|
| Day boundary | `4:00 AM` local | `dayBoundaryHour: 4` |
| Baseline allowance | `20%` of committed plan | `baselineAllowanceRatio: 0.20` |
| Headline challenge multiplier | `1.5×` | `headlineChallengeMultiplier: 1.5` |
| Leak penalty | `1` pt per `6` min, max `20`/day | `leakPenaltyMinutesPerPoint: 6`, `leakPenaltyMaxPerDay: 20` |
| Qualifying day | Challenge done OR Potential ≥ `50%` | `qualifyingMinPotentialPct: 50` |
| Freeze tokens | `+1` per `7`-day streak, max `2` | `freezeTokenStreakInterval: 7`, `freezeTokenMax: 2` |
| Habit graduation | `14` consecutive successful days | `habitGraduationDays: 14` |
| Max harder items/day | `3` | `maxHarderItemsPerDay: 3` |
| Default tone intensity | `50` (Middle of `0` Clear ↔ `100` Goggins) | `defaultToneIntensity: 50` |
| Factor bounds | Diff `[1,5]` int · Effort `[0.5,1.2]` · Quality `[0.5,1.0]` | `bounds` object |
| Anti-gaming plan floor | `3.5` base plan points (`4.2` PotentialPoints) | `minPlanPointsFloor: 3.5` |
| Category soft cap | `8.0` unplanned pts/category (`0.5×` overflow) | `categorySoftCapPoints: 8.0` |
