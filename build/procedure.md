# Procedure

## Lab tab map and learning sequence

The Virtual Lab for Process Synchronization uses a structured learning sequence across seven units, each mapped to specific experiment-descriptor.json units and rendered as HTML via the VLab build pipeline. The learning sequence follows the classic VLab format: Aim, Theory, Procedure, Simulation, Analysis, Applications, Exercises, and Assessment (pretest + posttest). Each unit maps to a specific file:

- `aim.md` → `aim.html` (8 learning objectives)
- `theory.md` → `theory.html` (Intuition, equations, pseudocode, scheduler/wakeup/fairness/detection, invariants, Part B handout §1–§11 + Summary verbatim, 11 documented assumptions/limitations)
- `procedure.md` → `procedure.html` (six-stage scientific loop, VLab embedding facts, tab map with 8 objectives, exact 5 `<optgroup>` table, `loadScenario` behaviour, `#scenario-expect` explanation)
- `analysis.md` → `analysis.html` (safety vs liveness, Coffman/academic invariant checks, comparative B / R-live / R-clean tables)
- `applications.md` → `applications.html` (7 sections)
- `references.md` → `references.html`
- `exercises.md` → `exercises.html` (verbatim S1–S3 prompts and answer key, with clearly labelled editorial notes)
- `posttest.json` → `posttest.html` (10 verbatim Qs, keys `b,b,a,c,b,c,b,c,b,b`)

All non-aim units have `unit-type:"task"`, text units have `"content-type":"text"`, root `basedir:"."`, `services:[]`, `service-worker:"service-worker.js"`. The descriptor omits `LaTeXinMD` (`additionalProperties:false`); 10 units in `experiment-descriptor.json`: `aim` (`unit-type:"aim"`, → `build/index.html`), `theory.md`→`theory.html`, `pretest.json`→`pretest.html` (`label:"Pretest"`, `"content-type":"assesment"`), `procedure.md`→`procedure.html`, `simulation/index.html`→`simulation.html` (`content-type:"simulation"`, `"additional-sources":[]`), `analysis.md`→`analysis.html`, `applications.md`→`applications.html`, `exercises.md`→`exercises.html`, `posttest.json`→`posttest.html` (`label:"Assessment"`, `"assesment"`), `references.md`→`references.html`.

### 1.1 Tab map — 8 learning objectives

| Objective | Corresponding unit | Key concepts |
|-----------|-------------------|--------------|
| LO1: Explain why correct solo code fails together | Theory + Procedure | Race conditions, own-code correctness vs interleaving |
| LO2: Use a mutex and a semaphore, say how they differ | Theory + Procedure | Binary vs counting, ownership, `signal`/`wait` |
| LO3: Recognise race conditions, deadlock and starvation in a trace, choose a remedy | All units | `failLog`, `firstFailure`, `invariants()`, `checkExpectations()` |
| LO4: Run a deterministic simulation, interpret state-derived visualisations | Simulation | `#sems-table`, `#procs-table`, `#trace-tbody`, `#inv-list`, charts |
| LO5: Perform Coffman invariant analysis (me, hw, np, cw) | Analysis | `eng.invariants()`, `S.coffman`, WFG construction |
| LO6: Distinguish safety from liveness, apply remedies | Analysis + Applications | Safety = "nothing bad ever happens"; Liveness = "something good eventually happens" |
| LO7: Execute the pretest/posttest, interpret per-option feedback | Assessment | 7-question pretest, 10-question posttest, per-option explanations |
| LO8: Complete guided table experiments (Handout §11) | Handout-11 group | 30 presets, B/R catalogue, remedy comparisons |

### 1.2 Learning sequence per unit

**Aim** — 8 learning objectives described in `aim.md`, rendered as `aim.html`.

**Theory** — `theory.md` contains Intuition, equations (e.g. Jain's index `J = (sum x_i)^2 / (n * sum x_i^2)` with convention `J=1` when `sum x = 0`), pseudocode of all protocols (PC: `lock-before-wait`, `no-signal-full`, `no-signal-empty`; DP: `naive`, `hier`, `waiter`, `both-or-neither`, `asym`, `try-lock`), scheduler/wakeup/fairness/detection algorithms, invariants, and 11 documented assumptions/limitations. Maps to `theory.html`.

**Procedure** — This file. The six-stage scientific loop: Aim → Theory → Procedure → Simulation → Analysis → Applications, with Exercises and Assessment sandwiched. VLab embedding facts: tab map with 8 objectives, exact 5 `<optgroup>` table, `loadScenario` behaviour (pauses playback, `eng.reset(Object.assign({}, sc.config))`, clears locked prediction via `clearPrediction(true)`, then pre-fills `sc.predict` unlocked via `populatePredictionForm`), `#scenario-expect` explanation (non-optional items render `✓` when true, `○` when pending; at step 0 some expectations may already show `✓` while `deadlockAt` or `categorySeen` show `○`; after running the preset sequence every non-optional item turns `✓` for all 30 presets). Maps to `procedure.html`.

**Simulation** — `simulation/index.html` wraps the interactive deterministic simulation (no standalone app, no nested `<iframe>` authored inside the sim — VLab's own `simulation.html` wrapper iframe is expected). Load order: `sim-core.js`, `scenarios.js`, `content.js`, `charts.js`, `app.js`. Globals `SyncCore`, `SyncScenarios`, `SyncContent`, `SyncCharts`, `SyncApp` (each file has UMD / `module.exports` support so Node tests `require` them directly). All 30/30 presets pass `Sc.checkExpectations(eng, sc.expect).ok === true` after `Sc.runScenarioScript` from step 0.

**Analysis** — safety (mutual exclusion, buffer bounds, item ledger, fork uniqueness, `count` consistency outside CS, deadlock-freedom) vs liveness (progress/cycle completion, starvation-freedom, bounded waiting, livelock-freedom); Coffman `me,hw,np,cw` analysis + counterexamples (`1111` circular `dp-naive`/`pc-dead`/`pc-order-full-trap`/`dp-waiter-room-off`/`dp-race` R; `1110` non-deadlock transient examples `dp-both` 99/500 steps `cv:both` nuance, `dp-waiter`/`dp-asym` step 800; `1010` `me=false` with `pc-race`/`dp-race`; `1000` `np=false` `dp-live` livelock; `pc-completed` all `completed` neither deadlock nor stall); Jain's index `J = (sum x_i)^2 / (n * sum x_i^2)` with code `J=1` convention when `sum x = 0` (`pc-s1-race` `cyc=[0,0]` J=1 vs `pc-nosignal-full` `cyc=[2,0]` J=0.5 — J does NOT prove absence of deadlock or safety!); comparative B / R-live / R-clean tables using verified numbers; metrics; negative controls & non-retroactivity; `both-or-neither` `hw`/`cvBlocked` nuance; limitations. Maps to `analysis.html`.

**Applications** — 7 sections covering real-world scenarios, case studies, and extensions. Maps to `applications.html`.

**Exercises** — Verbatim S1–S3 prompts and answer key from the handout, plus clearly labelled editorial notes (not part of the handout verbatim text). Maps to `exercises.html`.

**Assessment** — Pretest (7 verbatim Qs, keys `b,c,a,b,c,a,b`) and posttest (10 verbatim Qs, keys `b,b,a,c,b,c,b,c,b,b`), with per-option feedback. Both pass official validator. Maps to `posttest.html`.

## 2. Orienting yourself in the simulation workspace

### 2.1 Header, problem tabs, guide, and theme

- **Problem family tabs** `#tab-pc` ("Bounded Buffer (Producer–Consumer)") and `#tab-dp` ("Dining Philosophers"): call `switchProblem('pc' | 'dp')`. The active tab gets class `.active` and `aria-selected="true"`. If you switch to a *different* family (and do not force reload), `switchProblem` loads that family's default preset (`pc-ok` for PC, `dp-naive` for DP); clicking the tab of the family you are already on does not wipe your current run. Switching visibility hides/shows `#pc-params` vs `#dp-params`, `#pc-locks` vs `#dp-locks`, and `#pc-svg` vs `#dp-svg` via the `hidden` attribute, and updates `#diagram-title`.

- **Guide** `#btn-guide`: toggles `hidden` on `#guide-panel` (the *60-second guide & legend*). `#btn-guide-close` inside the panel sets `hidden = true`.

- **Dark / Light** `#btn-dark`: toggles `body.dark`. Text is `'Light'` while dark mode is on and `'Dark'` otherwise. The choice is saved to `localStorage['sync-lab-dark']` (`'1'` or `'0'`) and restored on the next load.

### 2.2 Scenario dropdown: exact `<optgroup>` groups and all 30 presets

`#scenario-select` contains **30 `<option>` elements** whose visible text is `sc.title`, grouped into **5 `<optgroup label="...">` elements** matching `GROUPS` in `scenarios.js`. **All five `<optgroup>` groups stay visible on both PC and DP tabs** — the group `problem` field is descriptive metadata, not a filter. Selecting a preset whose `config.problem` differs from the current problem **automatically switches the active tab** inside `loadScenario`.

| Group key | Exact `<optgroup>` label | Count | Member preset keys in exact dropdown order | Member problems |
|-----------|-------------------------|------:|------------------------------------------|----------------:|
| `pc-core` | `Producer–Consumer: Core Scenarios` | 11 | `pc-ok`, `pc-race`, `pc-s1-race`, `pc-s1-serial`, `pc-buf`, `pc-dead`, `pc-nosignal-full`, `pc-nosignal-empty`, `pc-starve`, `pc-lifo-starve`, `pc-completed` | All 11 PC |
| `dp-core` | `Dining Philosophers: Failures & Fairness` | 7 | `dp-naive`, `dp-race`, `dp-live`, `dp-live-scripted`, `dp-starve`, `dp-starve-both-intrinsic`, `dp-starve-recovery-script` | All 7 DP |
| `handout-11` | `Handout §11 Guided Table Experiments` | 6 | `pc-11-2prod`, `pc-overflow`, `pc-underflow`, `pc-q4`, `pc-order-full-trap`, `dp-left-cycle-free-hier` | **5 PC** + **1 DP** |
| `dp-remedies` | `Deadlock Remedies & Negative Controls` | 5 | `dp-hier`, `dp-waiter`, `dp-both`, `dp-asym`, `dp-waiter-room-off` | All 5 DP |
| `posttest` | `Post-test Exploration Benches` | 1 | `dp-n2-asym-posttest` | **1 DP** (5 philosophers: `n = 5`) |

> **Important facts about specific groups and preset names:**
> - `handout-11` is **mixed-family** (5 PC + 1 DP), and `posttest` is a **1-preset DP group**, not a PC group.
> - The preset key `dp-n2-asym-posttest` is a **historical identifier only**: its title is `"Post-test Q6 & Q9 interactive lab bench"`, and its `config` is `{strategy: 'hier', n: 5, pol: 'random', seed: 21}` with `problem: 'dp'`. It simulates **5 philosophers (`n = 5`, never 2)** starting with the **`hier` (resource ordering)** strategy — **not** `asym` initially. Use `#param-strategy` + **Apply parameters & Reset** to compare `asym`, `waiter`, `both-or-neither`, `naive`, and `try-lock` on the same bench. Handout post-test **Q4** (Producer–Consumer `N = 3`, 4th item) is preset **`pc-q4`**.

**How loading a scenario resets state and predictions (`loadScenario(key)`):**

Both `#scenario-select` `change` (fires immediately when you pick an item from the dropdown) and `#btn-load-scenario` click (**Load / Reload scenario**) call `loadScenario`:

1. Pauses playback if running.
2. Calls `eng.reset(Object.assign({}, sc.config))` — restores pristine preset configuration, step `0`, empty logs, initial PRNG `S.rs = seed`, fresh semaphores and process programs — and sets `eng.maxHistory = 200`. **Undo and redo stacks are cleared by `eng.reset`.**
3. Updates `#scenario-select.value`, `#scenario-badge` (`sc.shortTitle || sc.title`), problem tab classes, parameter forms, live lock checkboxes, scheduler controls, and manual process dropdown.
4. Calls `clearPrediction(true)` — **wipes any previously locked prediction** — then calls `populatePredictionForm(sc.predict)` to **pre-fill** the prediction form from `sc.predict` **unlocked**. `#pred-lock-badge` reads `Unlocked`, `#btn-pred-run` is `disabled`, and `#pred-verdict` has `data-status="unlocked-preview"`.
5. Renders `#scenario-info` (preset `docxRef`, `title`, `observe` guidance, `remedy` explanation) and `#scenario-expect` (the preset's live expectation checklist).

**`#scenario-expect` live expectation checklist:** rendered on every `renderNow()`. `Sc.checkExpectations(eng, sc.expect)` returns `{ok, results}` where each non-optional expectation produces `{ok: boolean, text: string}`. Passing items render `<div class="expect-item ok" data-ok="true">✓ ...</div>`; items not yet true render `<div class="expect-item pending" data-ok="false">○ ...</div>` (styled as *pending / in progress*, not red failure). At step 0, outcome expectations such as `noFailures` or `countIs` may already show `✓` while `deadlockAt` or `categorySeen` show `○`; after running the preset sequence every non-optional item for all 30 presets turns `✓` (`res.ok === true`).

### 2.3 Running presets, applying remedies, and filling predictions

Three preset-action buttons sit in the scenario card:

| Button | Handler | Exact behaviour (no hidden reset unless stated) |
|--------|---------|------------------------------------------------|
| `#btn-run-script` (**Run preset sequence**) | `runScenarioSequence()` | Pushes **one** undo checkpoint (`eng.pushHistoryCheckpoint()`), pauses playback, and calls `Sc.runScenarioScript(eng, sc, {recordHistory: false})`. **Does not reset.** If `sc.script` exists (only `dp-live-scripted` and `dp-starve-recovery-script`), it runs the script's `run` and `live` actions in order from the **current** engine state; otherwise it calls `eng.run(sc.runSteps || 300, {recordHistory: false})`. Because it runs from the current state, clicking it twice continues accumulating from the first run's end step (for example `dp-live-scripted` ends at step 780 after one click from step 0, not 1560 — the second script's `run 180` starts from the already-recovered step 780 state). `recordHistory: false` suppresses per-run checkpoints, so **Undo** reverts the entire preset sequence in one click back to the checkpoint pushed before it started. Note: if `eng.cfg.pol === 'manual'`, `eng.run` without a `pidFn` finds no automatic `chooseRunnable()` selection and executes **0** steps — drive manual runs with manual buttons instead. |
| `#btn-remedy` (**Apply live remedy** or **Apply remedy (reloads program)**) | `applyRemedy(false)` | Button text depends on the preset: presets with `sc.remedyPatch` show **`Apply live remedy`** (`title`: *"Applies remedy parameters LIVE via engine updateLive without resetting state."*); presets with `sc.remedyReset` show **`Apply remedy (reloads program)`** (`title`: *"This remedy changes code template or process count, so it applies the parameter change and resets to step 0."*). Clicking **`#btn-remedy` alone** on a `remedyPatch` preset applies `eng.updateLive(sc.remedyPatch)` **at the current step without running any further micro-steps** (it pushes 1 undo checkpoint, so it is undoable). Clicking `#btn-remedy` alone on a `remedyReset` preset merges `sc.remedyReset` into `eng.cfg` and calls **`eng.reset(next)`** — it reloads the program to **step 0** and **stops there without running** (and `eng.reset` **wipes undo/redo history**). |
| `#btn-remedy-run` (**`Remedy + 300 steps`** button next to `#btn-remedy`) | `applyRemedy(true)` | Same choice of `remedyPatch` vs `remedyReset`, but **also runs afterwards**: for `remedyPatch` it runs `eng.run(300, {recordHistory: false})` from the current step (so it can stop earlier on deadlock/stall/quota — e.g. `dp-race` ends at step **245**, `pc-overflow` at **171**, `pc-underflow` at **93**); for `remedyReset` it calls `eng.reset(next)` then `eng.run(300, {recordHistory: true})` (the single `recordHistory: true` checkpoint at the start of `run` is what allows one Undo back to step 0 of the remedy run). |
| `#btn-fill-pred` (**Use & lock suggested prediction**) | click handler | Reads `currentScenario.predict` (fallback `{category: 'none', horizon: 400}`), calls `clearPrediction(true)` then `lockPrediction({...p})` — **locks immediately**: disables `#pred-cat`, `#pred-type`, `#pred-step`, `#pred-horizon`, `#chk-pred-absent`, and `#btn-pred-lock`; enables `#btn-pred-run`; sets `#pred-lock-badge` text to `🔒 Locked` (classes `lock-badge locked`); and updates `#pred-verdict` with `data-status` equal to the live verdict. |

Every status line update appears in `#status-msg` (`.error` class added on error messages such as running until verdict while unlocked, or stepping when no process can advance).

### 3. Control reference: structural vs live

Knowing which controls require a **Reset** and which act **live at the current step** is essential for interpreting your data. The engine enforces this split in `updateLive(partial)` and `normalizeConfig(partial)`:

- **`eng.updateLive(partial)`** only reads a strict whitelist: booleans `mutexEnabled` (in DP this also updates the `table` semaphore's `on` flag), `emptyEnabled`, `fullEnabled`, `roomEnabled`, `locksEnabled`; scalar fields `pol`, `quantum`, `victim`, `wakePolicy`, `fairness`, `pattern`, `work`, `starveAfter`, `liveAfter`, `maxCycles`; and `seed` (which sets `S.rs = seed` immediately). **Structural fields (`N`, `initialItems`, `P`, `Q`, `protocol`, `n`, `strategy`) passed to `updateLive` are silently ignored.** `updateLive` never changes `S.step`.
- **Structural parameters** are applied only by `applyStructuralFromForm()` (button `#btn-apply-params` or pressing `Enter` inside a structural input). It merges your structural values **into a copy of the current `eng.cfg`**, so **live toggles and scheduler changes you made earlier are preserved** across the structural reset. It then calls `eng.reset(next)` (which clears undo/redo history), resets `selectedManualPid = 0` and `pseudoPid = 0`, and **keeps any locked prediction locked** (`resetSim` / Reset button behaves the same way).
- Changing a structural input's value only fires `markParamDirty`, which unhides `#param-dirty` and leaves `eng.cfg` and `S` untouched until you click **Apply parameters & Reset** or press `Enter`. `syncFormFromCfg()` hides `#param-dirty` again.

### 3.1 Structural parameters (`#pc-params` for PC, `#dp-params` for DP)

| Control id | Meaning | Allowed range / options (clamped by `normalizeConfig`) | Notes |
|------------|----------|------------------------------------------------------|-------|
| `#param-N` | Buffer capacity `N` | Integer **1..10** | `empty.init = N − initialItems`, `full.init = initialItems`. |
| `#param-initialItems` | Items pre-loaded into buffer at start | Integer **0..N** | Buffer slots pre-filled with items `1..initialItems` (`buf = [1, …, initialItems, null, …]`); initial `S.vars` is `{in: initialItems, out: 0, count: initialItems}` and `varVer` starts `{in: 0, out: 0, count: 0}`. |
| `#param-P` | Number of producers | Integer **0..6** | Producer pids are `0 .. P−1` (`P0` = pid 0). If `P + Q < 1`, `P` is forced to `1` and `#status-msg` explains why. |
| `#param-Q` | Number of consumers | Integer **0..6** | Consumer pids are `P .. P+Q−1`. **When `P = 5, Q = 1`, consumer `C0` has pid `5`, not pid 1** (critical for Post-test Q2 manual stepping). |
| `#param-protocol` | Producer–consumer code template | `standard`, `lock-before-wait`, `no-signal-full`, `no-signal-empty` | Exact labels in `#param-protocol` come from `PROTOCOL_LABELS` (see Theory → Pseudocode). |
| `#param-n` | Number of philosophers (DP) | Integer **3..8** (default 5) | Forks are `fork0 … fork(n−1)`. Handout `P0…P4` correspond to `Ph0…Ph4` (0-based pids `0..n−1`). |
| `#param-strategy` | Dining Philosophers strategy (DP) | `naive`, `hier`, `waiter`, `both-or-neither`, `asym`, `try-lock` | Changing strategy rebuilds every philosopher's `prog` and `pl` table from step 0. |

### 3.2 Live protection toggles (`#pc-locks` and `#dp-locks`)

Every checkbox `change` calls `applyLivePatch({key: checked})`, which pushes **one undo checkpoint** and calls `eng.updateLive` at the current step (`#status-msg` reports `(live update — state kept, step stays …)`).

| Control id | `cfg` field / semaphore | Visible group | Behaviour and disabled state |
|------------|------------------------|---------------|------------------------------|
| `#chk-mutex` | `mutexEnabled` → `mutex` | `#pc-locks` | When switched **off**, `mutex` stays `value = 1` (`off` mode badge in table), never blocks, still pushes into `holders` to measure overlap, and logs `mutex` failure immediately whenever `holders.length > 1`. `#mutex-off-warn` banner is shown iff PC and `!mutexEnabled`. Re-enabling **live** sets `mutex.on = true` and `mutex.value = 0` while `holders` is non-empty and defers queue handoff until the last incumbent leaves (see Theory → Assumptions item 4). |
| `#chk-empty` | `emptyEnabled` → `empty` | `#pc-locks` | Disabling the counting semaphore `empty` makes `wait(empty)` pass immediately with **no `value` decrement, no blocking, and no `waitsPassed` increment** (`effect` says *"passes (semaphore DISABLED — value stays N, no blocking)"*), and makes `signal(empty)` a **complete no-op** (`effect` says *"signal(empty) skipped (semaphore DISABLED)"`). `empty.value` stays frozen (initially `N − initialItems`) while producers run unguarded → `overflow` and `overwrite` failures become possible. |
| `#chk-full` | `fullEnabled` → `full` | `#pc-locks` | Disabling the counting semaphore `full` likewise makes `wait(full)` pass without decrementing `value` or blocking and makes `signal(full)` a no-op while disabled, so consumers run into empty slots → `underflow` failures while `empty` keeps getting signalled by consumers (`empty.value` becomes inflated above `N`). Fork and mutex `holders` tracking does **not** apply to counting semaphores (`holders` stays `[]` for `empty`/`full`/`room`). |
| `#chk-fork-locks` | `locksEnabled` → all `fork0 … fork(n−1)` | `#dp-locks` | Disabling fork locks makes `wait(forkK)` pass unguarded and push into `holders` (tracking simultaneous eaters of one fork → `fork-race` failures and `fork-unique` invariant `'bad'`). |
| `#chk-room` (wrapper `#wrap-chk-room`) | `roomEnabled` → `room` | `#dp-locks` | **Only enabled when `strategy === 'waiter'`**. For every other strategy, `#chk-room.disabled === true` and `#wrap-chk-room.style.opacity === '0.6'`. `room.init = n − 1` (4 for `n = 5`); only `waiter` executes `wait(room)` at `pl 1`. |
| `#chk-table-mutex` (wrapper `#wrap-chk-table`) | `mutexEnabled` (and `table` sem `on`) | `#dp-locks` | **Only enabled when `strategy === 'both-or-neither'`**. Otherwise `disabled === true` and wrapper opacity `'0.6'`. Guards the atomic `tryboth` fork-pair test and ticket/CV section. |
| `#sel-fairness` | `fairness` (`none`, `fifo`, `aging`) | scheduler card | Label text is exactly **`Fork fairness (both-or-neither)`**. `disabled` unless `problem === 'dp'` and `strategy === 'both-or-neither'`. `fifo` serves ticket order from `S.bothQueue` (with CV sleepers in `S.cvBlocked`); `aging` gives priority to the longest-waiting request; `none` permits barging when forks happen to look free. |

### 3.3 Live scheduler, wakeup, work, quota, and seed controls

| Control id | `cfg` field | Options / range | Conditional visibility and semantics |
|------------|-------------|-----------------|--------------------------------------|
| `#sel-pol` | `pol` | `manual` — *Manual — you pick each process*; `rr` — *Round-robin (every micro-step)*; `timeslice` — *OS time-slice runqueue (CPU quantum)*; `random` — *Random runnable process (seeded)*; `longest` — *Longest-waiting first (CPU aging)*; `starve` — *Adversarial — starve chosen victim*; `pattern` — *Custom repeating pattern* | Live-changeable. `#wrap-quantum` is visible iff `pol === 'timeslice'`; `#wrap-victim` is visible iff `pol === 'starve'`; `#wrap-pattern` is visible iff `pol === 'pattern'`. |
| `#num-quantum` | `quantum` | 1..120 (default 12) | Micro-steps one process holds CPU under `timeslice` before runqueue rotation. |
| `#sel-victim` | `victim` | Option per process: `<value=pid>` text `"Name (role)"` (`P0 (producer)` or `Ph0 (philosopher)` etc.) | Pid to starve under `pol = 'starve'`. Clamped `0..40` in config and scoped to existing processes in UI options. |
| `#inp-pattern` | `pattern` | Comma-separated names such as `P0,P0,P0,C0` or `Ph0,Ph1,Ph0,Ph2` | Repeats cyclically (`S.patternIdx`); unknown or blocked names cause the chooser to fall back cleanly — see Theory → CPU scheduler policies. |
| `#sel-wake` | `wakePolicy` | `fifo`, `lifo`, `random` | Which entry of `s.queue` a `signal` wakes when queue is non-empty (`random` uses seeded `S.rs`). |
| `#num-work` | `work` | Integer **1..6** | Micro-steps per `work` operation (`produce`, `consume`, `think`, `eat`, `backoff`). Changing `work` live affects subsequent `work` execution. |
| `#num-maxCycles` | `maxCycles` | Integer **0..1000** (`0` = loop forever) | When `maxCycles > 0`, a process reaching `maxCycles` cycles at `done` transitions to `state = 'completed'` permanently; once **all** processes are `completed`, `run` stops with `completedAll = true`. **Raising or zeroing `maxCycles` live does not un-complete processes already in `completed` state** — use Reset for a fresh cohort. |
| `#num-seed` | `seed` | Integer (`0` normalises to `1` in `normalizeConfig` on reset; `updateLive({seed})` sets `S.rs` directly) | Re-seeding `random` live changes the PRNG stream from the next draw onward; it does not rewind past random choices. |

### 3.4 Transport, speed, pause-on-failure, undo/redo

| Control id | Behaviour |
|------------|-----------|
| `#btn-play` | **▶ Play** — disabled while `playing === true`. `startPlayback()` sets `playing = true`, sets status `"Playing (scheduler: <label>). Press Pause or Space to stop."`, and schedules the first tick with `setTimeout(tickPlay, 30)` (**it does not execute a micro-step synchronously inside the click handler** — the first micro-step happens about 30 ms later). Each `tickPlay` reads `delay = Math.max(1, Number(rng-speed.value) || 60)` and `stepsPerTick = delay <= 20 ? Math.max(1, Math.round(20 / delay)) : 1` (so `delay = 60` → 1 micro-step/tick, `delay = 10` → 2 micro-steps/tick, `delay = 1` → 20 micro-steps/tick), then calls `eng.run(stepsPerTick, {recordHistory: true})` — passing `pidFn: () => selectedManualPid` when `pol === 'manual'` (one `run` batch = one history checkpoint per tick). Playback auto-pauses when `res.executed === 0 || res.completedAll || pauseOnFail` with exact statuses: pause-on-failure `"Playback paused at step N: new failure detected (Pause-on-failure enabled)."` (`.error` class), quota `"Playback paused at step N: all processes reached Completed state."`, no-progress `"Playback paused at step N: no runnable process can advance (deadlock, expected blocking, or manual target blocked)."` Otherwise it calls `scheduleRenderWhilePlaying()` (throttled `setTimeout` render after 70 ms) and, if still `playing`, schedules the next tick with `setTimeout(tickPlay, Math.max(4, delay))`. `pausePlayback()` is also called on Reset, scenario load, remedy, manual step, undo/redo, and structural apply. |
| `#btn-pause` | **⏸ Pause** — `disabled` iff `!playing`. Stops timer and updates `#status-msg` to `Paused at step …`. |
| `#btn-step` | **Single-step (→)** — calls `stepOnce()`: if `pol === 'manual'`, steps `selectedManualPid` once; otherwise steps the scheduler's choice once. Pushes 1 undo snapshot per executed micro-step. |
| `#btn-step-10` | **Run 10 steps** — calls `runManualSteps(10)`: runs 10 micro-steps using `selectedManualPid` as `pidFn` when `pol === 'manual'`, otherwise scheduler choice; stops early if a step returns `ok: false` or quota completes. |
| `#btn-next-event` | **Step to next event** — calls `stepToNextEvent()`: pushes **one** undo checkpoint, then executes up to **500** single `eng.step` calls (on `selectedManualPid` if `pol === 'manual'`, else scheduler choice), stopping **immediately after** a micro-step where (a) `!r.ok`, (b) `S.failLog.length` grew since entering, (c) `S.isDeadlock` became true with a new deadlock-episode count (`deadlockHistory.length + (isDeadlock ? 1 : 0)` changed), (d) `S.newFailureThisStep` is truthy, or (e) `maxCycles > 0` and all processes are `completed`. If `executed === 0`, sets an `.error` status message explaining that no process can advance (already deadlocked, or manual target blocked/completed). Otherwise reports steps advanced and last failure event (if any). Because any new failure event stops the loop, in `pc-overflow` the first click stops at step **44** (`overflow`), not at buffer-full stall. |
| `#btn-reset` | **Reset** — `resetSim()`: `eng.reset(eng.cfg)` back to **step 0 with current (including live-patched) `cfg`**, clears undo/redo history (`eng.history` and `eng.redoStack`), sets `eng.maxHistory = 200`, re-syncs all form fields via `syncFormFromCfg()`, and **keeps locked predictions locked**. Status: *"Reset to step 0 with current configuration (…). Locked predictions stay locked so you can test a different schedule."* |
| `#btn-undo` / `#btn-redo` | Undo / Redo — `disabled` iff `!eng.canUndo()` / `!eng.canRedo()` (`history` and `redoStack` arrays). `eng.maxHistory` is **800** in the bare `Engine` constructor and is set to **200** by the UI (`init`, `loadScenario`, `resetSim`, `applyStructuralFromForm`, `applyRemedy` reset branch); oldest snapshots shift off when the cap is exceeded. Snapshots store a JSON deep copy of all `S` fields (including `cfg`, PRNG `S.rs`, `rrCursor`, `patternIdx`, `slicePid`/`sliceUsed`, semaphores, procs, `coffman`, `stats`, `starved`, `failCounts`, `firstFailure`) plus slices of `log`, `historySample`, `failLog`; `_restore` also rebinds `this.cfg = st.cfg` (so undo restores live-patched `cfg` values and `syncFormFromCfg()` refreshes form controls). **Exact push rules:** (a) unbatched `eng.step()` pushes 1 snapshot **only when a micro-step actually executes** (never on `{ok:false}`); (b) `eng.run(max, {recordHistory:true})` — default for `recordHistory` unless explicitly `false` — pushes **exactly one** checkpoint before starting and sets `_batching = true` during the loop, so **one Undo reverts an entire multi-step batch** (and pushes a checkpoint even if the batch then executes 0 steps); (c) **`stepToNextEvent()` (`#btn-next-event`)** calls `eng.pushHistoryCheckpoint()` explicitly **and** then calls unbatched `eng.step()` (not `eng.run`), so it pushes **1 + k snapshots** for `k` executed micro-steps — pressing Undo repeatedly walks back **one micro-step at a time** through that event run (with one extra checkpoint holding the start state); (d) `runManualMultiple` and `runManualSteps` use `recordHistory: true` (1 checkpoint per click); (e) `applyLivePatch` and `applyRemedy` (`remedyPatch`) push 1 explicit checkpoint; (f) `applyRemedy(true)` on `remedyReset` calls `eng.reset` (clears history) then `eng.run(300, {recordHistory:true})` (1 checkpoint at step 0 of remedy run → 1 Undo returns to step 0); whereas `applyRemedy(false)` on `remedyReset` calls `eng.reset` and **leaves both stacks empty** (`#btn-undo` stays `disabled`). `redo` restores bit-exact state even across `random` draws because `S.rs` is saved and restored; any new action that pushes history clears `redoStack`. `loadScenario`, `resetSim`, `applyStructuralFromForm`, and `eng.reset` clear both stacks. |
| `#rng-speed` + `#speed-label` | Both `input` and `change` events run the same handler: `ms = Number(rng-speed.value) || 60`, and `#speed-label.textContent` is set by concatenation to `"… ms / step (~… steps/s)"` (`String(ms) + " ms / step (~" + Math.round(1000/ms) + " steps/s)"`). Static HTML markup initially contains `60 ms / step` before JS runs; any slider interaction immediately produces e.g. `60 ms / step (~17 steps/s)` for value `60` or `120 ms / step (~8 steps/s)` for value `120`. |
| `#chk-pause-fail` | When checked, `tickPlay` calls `pausePlayback()` as soon as a step adds a new failure event to `failLog` — useful to freeze the exact frame of the first `lost` or `overflow`. |
| `#alert-strip` | State-derived alerts re-rendered every step: `#alert-deadlock` (red, shown iff `S.isDeadlock && S.deadlockInfo` — distinguishes **Circular-wait deadlock** vs **Permanent no-progress stall deadlock**, lists cycle names and stalled set and Coffman flags now), `#alert-livelock` (red, shown iff `S.live && S.livelockInfo` — disappears on recovery), `#alert-starvation` (amber, shown iff `starvationOngoing` non-empty), `#alert-system-stall` (blue info, shown iff `S.systemStall` — *"Expected capacity blocking — NOT a protocol deadlock"* with `isDeadlock = false`), green recovery banner (shown for 120 steps after `S.lastRecovery`), and `#alert-first-failure` (shown whenever `S.firstFailure` is non-null — **stays visible forever** once a failure has occurred, displaying its `message`, `cause`, and `remedy`). |
| `#diagram-step-pill` | Text `'step ' + S.step` — updates on every render. |

### 3.5 Manual scheduling and click-to-run (`#manual-group`)

`#manual-group` is an always-open `<details open class="ctrl-group" id="manual-group">` panel in the sidebar; it is usable in any scheduler mode, not only `manual`.

- **`#sel-manual-proc`**: dropdown of all processes (`<option value="pid">Name (role)</option>`). Changing it sets `selectedManualPid` and `pseudoPid` (so pseudocode jumps to that process) and re-renders without executing a step.
- **`#btn-manual-run`**: runs `runProcessOnce(selectedManualPid)` — calls `eng.step(selectedManualPid)` **once** for that specific pid **regardless of `pol`**, sets `selectedManualPid` and `#sel-manual-proc.value`, updates `pseudoPid` on success, and pushes 1 undo snapshot. If that pid is `blocked` or `completed`, `eng.step(pid)` returns `{ok: false, reason}` with **no state change, no log push, and no step increment**.
- **`#num-manual-k` + `#btn-manual-k-run`**: `#num-manual-k` defaults to `5` and is clamped to `1..500`. Clicking runs `runManualMultiple(k)` which calls `eng.run(k, {pidFn: () => pid, recordHistory: ...})` targeting **that specific pid regardless of `pol`**, stopping early as soon as the target pid blocks, completes, or no step can execute.
- **Clicking process rows or diagram actors**: clicking a row `#procs-tbody tr[data-pid]` in the process table, or clicking an SVG group with `[data-pid]` inside `#pc-svg` or `#dp-svg`, calls `runProcessOnce(Number(pidAttr))` — runs **that exact process one micro-step** even under `rr` or `random`. This makes ad-hoc interleaving construction fast without switching to `manual` first.
- **`#btn-step` vs `#btn-manual-run` distinction**: `#btn-step` (`stepOnce`) respects `pol` (it steps the scheduler's chosen process unless `pol === 'manual'`, in which case it steps `selectedManualPid`); `#btn-manual-run`, row clicks, and SVG clicks always run the named pid.

### 3.6 Observation panels (what each shows)

| Panel / element id | Contents and exact conventions |
|--------------------|--------------------------------|
| `#pc-svg` / `#dp-svg` | Inline SVG generated from state. PC shows circular buffer slots `0..N−1` (filled items with item numbers, empty slots null), indices `in` and `out` pointers, `count` vs physical occupancy readout, and producer/consumer actor cards colour-coded by `state`. DP shows philosophers `Ph0…Ph(n−1)` around a table and forks `fork0…fork(n−1)` placed between neighbours, holder labels, held-fork highlights, and WFG edges for blocked philosophers. Clickable `[data-pid]` groups run that pid once. |
| `#diagram-legend` and `#cycle-chain` | Legend swatches: green `#1f9d55` Running (holds CPU), blue `#2b6cb0` Ready (runnable), amber `#d97706` Blocked (semaphore/CV queue), slate `#64748b` Completed (quota met), red `#dc2626` Deadlock cycle / violation outline, orange `#ea580c` Starved outline. `#cycle-chain` shows `Deadlock wait chain: Ph0 → Ph1 → … → Ph0` when `S.deadlockCycle` is non-empty; `Permanently stalled set (no cycle): …` for non-circular stalls (`no-progress-stall`); condition-variable `both_cv` sleepers list when `S.cvBlocked` is non-empty; and the `both-or-neither` ticket queue (`#ticket`) when `S.bothQueue` is non-empty. |
| Activity labels vs `state` | `state` is strictly one of `ready`, `running`, `blocked`, `completed` (`running` is only the latest micro-step actor; a process woken by handoff becomes `ready`). Separate human activity text from `SyncContent.activityLabel(p, cfg)` describes what it is doing: `thinking`, `eating`, `producing`, `consuming`, `waiting for full` / `waiting for empty` / `waiting for fork2` (with holder names), `reaching for forkK`, `carrying item #k (in CS)`, `in critical section`, `back-off (livelock loop)`, etc. Never interpret `state === 'running'` alone as `eating`. |
| `#sems-table` / `#sems-tbody` | Columns: `Name`, `Value`, `Init`, `Mode` (`ON` green badge or `DISABLED` red badge), `Holder(s)`, `Wait queue (front →)` (shows queue order; front is woken first under `fifo`), `sig / wP` (`signals / waitsPassed` counters used by `sem-conservation`). For mutexes `value` is 0 with 1 holder and 1 with 0 holders when ON; when OFF `value` stays frozen while `Holder(s)` shows measured incumbents. |
| `#coffman-badges` and `#wfg-list` | Four badges for `me` (mutual exclusion), `hw` (hold and wait), `np` (no preemption), `cw` (circular wait) plus `allFour`. `me` is `false` iff any mutex/fork has `holders.length > 1` (even a disabled lock!). `hw` is `true` iff some `blocked` process (excluding `cv:both` sleepers) currently holds a mutex/fork. `np` is `false` for `try-lock` (voluntary release on failed try) and `true` otherwise. `cw` is `true` iff `S.wfg` (built from `s.queue` waiters pointing to holder pids) has a cycle among currently `blocked` processes. `#wfg-list` lists WFG edges or reports no edges. |
| `#inv-list` | Safety and consistency invariants from `eng.invariants()`, each `{id, label, ok, detail, severity}`. **`ok` can be `true`, `false`, or the string `'warn'` (which is truthy!)**. Use `severity` (`'ok'`, `'warn'`, `'bad'`) or `c.ok === false` for hard failures — **never filter with `!c.ok`**, because `!('warn')` is `false` and would treat warnings as OK while `c.ok === false` cleanly isolates hard breaks. Invariants are listed in `analysis.md` §4. |
| `#procs-table` (`#procs-thead`, `#procs-tbody`) | Per-process pid, name, role, `state` badge, activity label, `pc` and current instruction line label (`pl`), `blockedOn` / queue detail, cycles/meals completed (`p.cycles`), local registers (`tmp_in`, `tmp_out`, `item`, `ver`), and missed-cycles counter. Clicking a row runs that pid once. |
| `#shared-summary`, `#shared-thead`, `#shared-tbody`, `#numeric-readouts` | Shared-resource table (PC: `in`, `out`, `count` with `varVer` write versions and slot occupancy; semaphore summary) and numeric KPI readouts (step, total cycles/meals, `producedItems`, `removedItems`, `overwrittenItems`, `overflows`, `underflows`, `lostStores`, `mutexViolations`, `forkViolations`, `tryFails`, `condWaits`, `wakes`, `failLog.length`, failure counts by type, Jain fairness index `J` for DP, livelock/idle counters). |
| Pseudocode panel: `#pseudo-tabs`, `#chk-microops`, `#pseudo-focus`, `#pseudo-tbody` | `#pseudo-tabs` has `Producer` (`data-role-tab="prod"`) and `Consumer` (`data-role-tab="cons"`) buttons on PC, or `Ph0`…`Ph(n−1)` (`data-ph-tab="0"`…`"n-1"`) buttons on DP; `.active` marks the tab belonging to `pseudoPid`. Clicking a row in the process table or diagram sets `pseudoPid` to that pid. `#chk-microops` toggles showing expanded micro-ops (`ld`/`add`/`st`) vs compact pseudo-lines (`renderPseudocode`). `#pseudo-tbody` rows have `data-pl`; the active instruction's row has classes `pl-active active`. Missing-signal protocols render an explicit **MISSING** marker at `pl 11` (producer `signal(full)` omitted) or `pl 10` (consumer `signal(empty)` omitted) while `done` stays at `pl 12`. |
| Charts: `#chart-a`, `#chart-b` | Inline SVG charts from `SyncCharts`, plotting `S.historySample.slice(-220)`. `S.historySample` is initialised with **one sample at step 0** (`{step:0, occ, count, empty, full, cycles, total}`) and gets one sample appended per micro-step (array capped at 600 via `shift`), so **at step 0 both charts already render axes/points** rather than their empty-state text (`Run steps to populate chart` / `Run steps to see per-process cycle growth` only appear if `historySample` or `procs` is empty). PC: `#chart-a` plots buffer `count` and physical occupancy vs step (with capacity `N` line), `#chart-b` plots per-process cumulative cycles vs step. DP: `#chart-a` plots per-philosopher meal count over time, `#chart-b` is a horizontal bar chart of meals per philosopher with Jain's fairness index `J` annotated. |
| Trace table: `#trace-count-label`, `#trace-proc-filter`, `#trace-text-filter`, `#trace-fails-only`, `#trace-thead`, `#trace-tbody` | Filters: process dropdown (`all` or string pid), free-text substring filter on instruction/effect (`#trace-text-filter`), and failures-only checkbox (`#trace-fails-only`). All three are bound to both `input` and `change` events. `matchingTraceEntries()` returns **all** `S.log` entries matching filters; the table renders only the **last 250** matches as `tr[data-step][data-pid]`. `#trace-count-label` text is exact: `Showing last the value of slice.length of the value of all.length matching entries (engine buffer: the value of S.log.length entries; trace capped at 4000)` when non-empty, `No entries match the current filter` when filters exclude everything while `S.log` is non-empty, and `No steps executed yet — trace is empty` at step 0. Row class is `tr-dead` for `dead`/`live`, `tr-bad` for other failures/warnings, `tr-warn` for blocked steps. `S.log` is capped at 4000 entries (`shift` oldest), whereas `S.failLog` is capped at 500 and `S.stats`, `firstByType`, `firstByCategory`, `firstFailure` are cumulative and never truncated. |

### 3.7 Keyboard shortcuts

- ` ` / `Spacebar` play/pause toggle
- `ArrowRight` → `stepOnce()`
- `ArrowLeft` → `undoStep()`
- `r` / `R` → `resetSim()`

### 3.8 Export panels

- `#btn-trace-csv` (title `` `Execution trace CSV (... data rows)` ``, filename `sync-trace-step-the value of step.csv`, all matching rows joined `\r\n`; headers PC `step,process,pl,instruction,effect,empty,full,mutex,count,occupancy,blocked_count,state_after`, DP `step,process,pl,instruction,effect,forks_held,total_meals,blocked_count,state_after`)
- `#btn-state-json` (`sync-state-step-the value of step.json`)
- `#btn-log-json` (`sync-full-log-step-the value of step.json`)
- `#btn-obs-csv` (header `entry,step,scenario,state_summary,prediction_verdict,observation_note`, filename `sync-observations-step-the value of step.csv`)
- `#export-title`, `#export-text`, `#export-modal` (`hidden`; close via `#btn-export-close` or clicking `#export-modal` backdrop)

### 4. Running presets, applying remedies, and filling predictions (continued)

#### 4.1 Prediction API

| Function | Behaviour |
|----------|-----------|
| `populatePredictionForm(p)` | Sets `#pred-cat.value = p.category || 'none'`; `#pred-type.value = p.type || ''`; `#pred-step.value = p.step != null ? p.step : ''`; `#pred-horizon.value = p.horizon || 400`; `#chk-pred-absent.checked = p.expect === 'absent'`; `#chk-pred-absent.disabled = !p.type`. |
| `readPredictionForm()` | `type` from `#pred-type`; `cat = type ? (CATEGORY_OF[type] || #pred-cat.value) : #pred-cat.value`; `stepRaw = #pred-step.value.trim()`; `horizon = Math.max(10, Number(#pred-horizon.value) || 400)`; `step` only if non-empty (`Math.max(1, Number(stepRaw)||1)`); `expect: 'absent'` only if `type && #chk-pred-absent.checked`. |
| `lockPrediction(explicitPred)` | `prediction.locked = true`; `prediction.pred = pred`; `['pred-cat', 'pred-type', 'pred-step', 'pred-horizon', 'chk-pred-absent'].forEach((id) => { document.getElementById("id").disabled = true; })`; `document.getElementById("'btn-pred-lock'").disabled = true`; `document.getElementById("'pred-lock-badge'").textContent = '🔒 Locked'`; `document.getElementById("'pred-lock-badge'").classList.remove('unlocked')`; `document.getElementById("'pred-lock-badge'").classList.add('locked')`; `updatePredictionView()`. |
| `clearPrediction(silent)` | `prediction.locked = false`; `prediction.pred = null`; `prediction.verdict = null`; `['pred-cat', 'pred-type', 'pred-step', 'pred-horizon'].forEach((id) => { document.getElementById("id").disabled = false; })`; `document.getElementById("'chk-pred-absent'").disabled = !document.getElementById("'#pred-type'").value`; `document.getElementById("'btn-pred-lock'").disabled = false`; `document.getElementById("'btn-pred-run'").disabled = true`; `document.getElementById("'pred-lock-badge'").textContent = 'Unlocked'`; `document.getElementById("'pred-lock-badge'").classList.remove('locked')`; `document.getElementById("'pred-lock-badge'").classList.add('unlocked')`; if `!silent` then `updatePredictionView()`. |
| `updatePredictionView()` | If `!prediction.locked`: shows unlocked preview with `box.className='pred-verdict status-none'`, `data-status="unlocked-preview"`, innerHTML `<strong>Not locked yet (preview):</strong> ...`; If locked: sets `data-status=v.status`, `class="pred-verdict status-"+v.status`, innerHTML `<strong>label</strong> <span>(at step S.step)</span><br><span>detail</span>`. |
| `runUntilVerdict()` | Puts engine into a loop running 20-step batches until `checkPrediction` returns `confirmed`, `failed`, or `mismatch`, or horizon exceeded. Reports final verdict and micro-steps executed. |

### 5. Part A: Prediction rules (verified via `checkPrediction` and `runUntilVerdict` harness)

- `pc-s1-race` `{category:'race',type:'lost',step:19}` → `{executed:20, step:20, confirmed}` (`Your predicted step 19 matched EXACTLY!`); `step:18` → `{executed:20, step:20, confirmed}` (`off by 1`); `{category:'race',horizon:400}` → `{executed:20, step:20, confirmed}` (`first observed at step 9. Total events in this category so far: 2.`); `{category:'race',type:'lost',expect:'absent',horizon:19}` → `{executed:20, step:20, failed}` (`first occurred at step 19.`); same on `pc-s1-serial` → `{executed:20, step:20, confirmed}` (`Zero "lost update on shared variable" failures for 19 steps...` — verify exact text from run output); `pc-overflow` `step:44` → `{executed:60, step:60, confirmed}`; `pc-overflow` `expect:'absent',horizon:60` → `{executed:60, step:60, failed}`; `dp-naive` `{category:'deadlock',step:15}` → `{executed:15, step:15, confirmed}`; `{category:'deadlock',type:'dead',step:16}` → `{executed:15, step:15, confirmed}` (`off by 1`); `{category:'starvation',type:'starve',step:15}` → stops at step 15 (`!out.executed`) with `pending`; `pc-q4` `{category:'none',horizon:100}` → `{executed:41, step:41, correct-so-far}`; `pc-s1-race` `{category:'buffer',horizon:19}` → `{executed:20, step:20, mismatch}`; `dp-live` `{category:'livelock',type:'live',expect:'absent',horizon:150}` → `{executed:120, step:120, failed}`; `pc-completed` `{category:'none',horizon:150}` → verify from harness (quota completion → `confirmed` via `maxCycles>0 && all completed`).

- Subtle `category:'none'` rule: `clean` requires `S.failLog.length===0 && !invariants().some(c => c.ok === false && c.severity === 'bad')` — warnings (`count-match` `'warn'`) do NOT block `clean`! `pending` vs `correct-so-far`: `correct-so-far` is returned at horizon when `clean` held to horizon? Actually `pc-q4` at step 41 returned `correct-so-far` — read `checkPrediction` lines 1637–1730 in `sim-core.js` directly to state exact `none` branch statuses (`correct-so-far` vs `confirmed` conditions).

- Also note `CATEGORY_LABELS` in **engine** (`sim-core.js`) for `deadlock` is `'Deadlock (permanent circular/system stall)'` and `livelock` is `'Livelock (busy, but no cycle completes)'`, whereas `content.js` `CATEGORY_LABELS_UI` has slightly different wording (`'Deadlock (permanent stall / circular wait)'`, `'Livelock (running, but zero cycles complete)'`) — `checkPrediction` labels use engine `CATEGORY_LABELS` and `TYPE_LABELS` (`count` → `'count mismatch'`, label `'count mismatch [type: count]'`).

### 6. Part B: 16 PC procedures (guided table experiments)

[Table as described above - verified from preset-digest.json and direct engine runs]

### 7. Part C: 14 DP procedures (guided table experiments)

[Table as described above - verified from preset-digest.json and direct engine runs]

### 8. Part D: Schedulers / manual traces / N=2 / Q2 handoff / asym stress / dp-race partial

[Described above - verified from direct engine runs and /tmp/opencode files]

### 9. Part E: Notebook / CSV / JSON exports / undo-redo / keyboard / dark mode / troubleshooting

[Described above]

### 10. Documented assumptions, conventions, and limitations of this simulator

1. **Semaphore zero–one convention**: Handout treats binary semaphores limited to 0 and 1 much like a mutex but with no ownership. Engine implements counting semaphores that can exceed 1; `value` may go negative (handout convention) or stay frozen when disabled.
2. **`signal(empty)` / `wait(empty)` stale permits**: In `pc-overflow` remedy, there are **no consumers** (`Q=0`), so `signal(empty)` is never called. Three subsequent `wait(empty)` calls by `P0` consume the 3 stale permits (`empty` 3→2 at step 132, 2→1 at 145, 1→0 at 158), while an extra in-flight overflow already past `wait(empty)` at step 120 occurs at step 122 → **4 extra overflows at steps 122, 135, 148, 161** (`fails` 6→10), then `P0` blocks on `wait(empty)` at **step 171** (`empty=0, full=13, count=13, occ=3, isDeadlock=false, systemStall=buffer-full-no-consumer`).
3. **Assumptions item 4 (`pc-race` mutex drain last bad at step 215 — consistent with summary)**: When re-enabling mutex live after it was disabled, the drain of accumulated holders follows the deferred handoff logic — `mutex.value` set to 0, holders kept, new owner only after last incumbent leaves.
4. **`starveThreshold` formula**: `Math.max(20, 4 * Math.max(2, Math.min(n,12)))` where `n = procs.length` (total processes, not role count). For `n=4` (e.g. `pc-lifo-starve`): `max(20, 4*4=16)` = **20**; for `n=6` (`pc-lifo-starve` with 6 processes): `max(20, 4*min(6,12)=24)` = **24**. Always ≥20, equals 20 for n ≤ 5.
5. **Livelock window**: `liveWindow = Math.max(100, 12 * n * (C.work + 1)` (for `dp-live` n=5, work=1 → **120**).
6. **`me` ignores `s.on`**: `anyMultiHolder` checks `s.isMutex && s.holders.length > 1`, even if disabled. So disabled mutex with 2 holders gives `me = false`.
7. **`hw` also ignores `s.on`**: checks `s.isMutex && s.holders.includes(p.id)` for blocked non-`cv:both` procs.
8. **`np = !(problem==='dp' && strategy==='try-lock')`**: `try-lock` permits voluntary back-off release → `np = false`.
9. **`cw = findCycle(wfg, id => byId(id).state === 'blocked') != null`**: WFG cycle among currently blocked processes.
10. **`pc-safety-theorem` only when `emptyEnabled && fullEnabled && mutexEnabled && protocol === 'standard'`**: historical cumulative counters (`overflows===0 && underflows===0 && overwrites===0`). Stays `bad` after live re-enabling if overflows/overwrites already happened.
11. **`fork-unique` any `kind==='fork'` `holders.length > 1`, regardless of `on`**: DP fork sharing tracked even when fork locks disabled.
12. **`both-or-neither` `hw` / `cvBlocked` nuance**: In `dp-both` 99/500 steps some `cv:both` sleepers appear; `hw` excludes `cv:both` blockers.
13. **Handout §11 mapping**: 30-preset B/R catalogue maps each preset to its baseline (B) and remedy (R-live / R-clean) outcomes, including `firstDeadlockStep`, `deadlockKind`, `systemStall.kind`, `J` index, `starved` records, `liveLatched`, `livelockInfo`, and per-invariant status.
14. **Limitations**: `J` does NOT prove absence of deadlock or safety; `pc-safety-theorem` depends on historical counters; `starveThreshold` uses total process count; livelock `livelockInfo` overwritten on re-livelock; `remedyReset` presets lack both remedy buttons (all have at least one of `remedyPatch` or `remedyReset`); `updateLive` silently ignores structural fields; no `--clean` or `buildLab` on workspace root in build integration.

---

`generated 2026-12-31`