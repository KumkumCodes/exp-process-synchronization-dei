# Procedure: Process Synchronization Virtual Lab

## Getting Started

1. **Open the lab** — Select **Process Synchronization** from the experiment list. The header badge shows the default preset `pc-ok` (Correct protocol).

2. **Choose a problem family** — Use the tabs `#tab-pc` (Producer–Consumer) and `#tab-dp` (Dining Philosophers). The active tab gets class `.active` and `aria-selected="true"`.

3. **Load a preset** — Select a scenario from the dropdown `#scenario-select` or click **Load / Reload scenario** `#btn-load-scenario`. This:
   - Pauses playback if running
   - Resets the engine to step 0 with fresh configuration (`eng.reset(Object.assign({}, sc.config))`)
   - Clears undo/redo stacks
   - Updates parameter forms and live lock checkboxes
   - Clears any locked prediction (`clearPrediction(true)`) then pre-fills the prediction form unlocked (`populatePredictionForm(sc.predict)`)
   - Renders `#scenario-info` and `#scenario-expect` (expectation checklist)

4. **Understand the control split** — Know which controls require **Reset** and which act **live** at the current step:
   - **Live toggles** (`#chk-mutex`, `#chk-empty`, `#chk-full`, `#chk-fork-locks`, `#chk-room`, `#chk-table-mutex`): Push one undo checkpoint and call `eng.updateLive()` at the current step. Structural fields passed to `updateLive` are silently ignored.
   - **Structural parameters** (`#param-N`, `#param-initialItems`, `#param-P`, `#param-Q`, `#param-protocol`, `#param-n`, `#param-strategy`): Applied only by clicking **Apply parameters & Reset** (`#btn-apply-params`) or pressing Enter inside a structural input. Live toggles and scheduler changes you made earlier are preserved across the structural reset.

5. **Use the prediction panel** — The prediction panel allows you to predict the outcome before running:
   - Select category, optional subtype, step number, and horizon
   - Click **Use & lock suggested prediction** `#btn-fill-pred` to lock it
   - Click **Clear prediction** to unlock and re-enable form inputs
   - Prediction locks disable form inputs and enable `#btn-pred-run`
   - `#pred-lock-badge` shows `Unlocked` or `Locked` (🔒)

## Running a Preset

6. **Run preset sequence** — Click **Run preset sequence** `#btn-run-script`:
   - Pushes one undo checkpoint (`eng.pushHistoryCheckpoint()`)
   - Pauses playback
   - Calls `Sc.runScenarioScript(eng, sc, {recordHistory: false})`
   - If `sc.script` exists (only `dp-live-scripted` and `dp-starve-recovery-script`), runs the script's `run` and `live` actions from the **current** engine state
   - Otherwise calls `eng.run(sc.runSteps || 300, {recordHistory: false})`
   - **Does not reset** — clicking twice continues accumulating from the first run's end step

7. **Apply live remedy** — Click **Apply live remedy** `#btn-remedy` on presets with `sc.remedyPatch`:
   - Applies `eng.updateLive(sc.remedyPatch)` at the current step without running further micro-steps
   - Pushes one undo checkpoint, so it is undoable

8. **Apply remedy + 300 steps** — Click **Remedy + 300 steps** `#btn-remedy-run`:
   - Same choice of `remedyPatch` vs `remedyReset`
   - Also runs afterwards: for `remedyPatch`, runs `eng.run(300, {recordHistory: false})` from the current step
   - For `remedyReset`, calls `eng.reset(next)` then `eng.run(300, {recordHistory: true})`

9. **Reset** — Click **Reset** `#btn-reset`:
   - Calls `resetSim()`: `eng.reset(eng.cfg)` back to step 0 with current (including live-patched) `cfg`
   - Clears undo/redo history (`eng.history` and `eng.redoStack`)
   - Sets `eng.maxHistory = 200`
   - Re-syncs all form fields via `syncFormFromCfg()`
   - Keeps locked predictions locked
   - Status: *"Reset to step 0 with current configuration (…). Locked predictions stay locked so you can test a different schedule."*

10. **Single step** — Click **Step** `#btn-step`:
    - Calls `stepOnce()`: if `pol === 'manual'`, steps `selectedManualPid` once; otherwise steps the scheduler's choice once
    - Pushes one undo snapshot per executed micro-step

11. **Run 10 steps** — Click **Run 10 steps** `#btn-step-10`:
    - Calls `runManualSteps(10)`: runs 10 micro-steps using `selectedManualPid` as `pidFn` when `pol === 'manual'`, otherwise scheduler choice
    - Stops early if a step returns `ok: false` or quota completes

## Live Protection Toggles

12. **Toggle mutex** `#chk-mutex` (#pc-locks group):
    - When switched **off**, `mutex` stays `value = 1` (off mode badge in table), never blocks, still pushes into `holders` to measure overlap, and logs `mutex` failure immediately whenever `holders.length > 1`
    - `#mutex-off-warn` banner shown iff PC and `!mutexEnabled`
    - Re-enabling **live** sets `mutex.on = true` and `mutex.value = 0` while `holders` is non-empty and defers queue handoff until the last incumbent leaves

13. **Toggle empty** `#chk-empty` (#pc-locks group):
    - Disabling makes `wait(empty)` pass immediately with **no `value` decrement, no blocking, and no `waitsPassed` increment**
    - Makes `signal(empty)` a **complete no-op** (`signal(empty)` skipped (semaphore DISABLED))
    - `empty.value` stays frozen (initially `N − initialItems`) while producers run unguarded → `overflow` and `overwrite` failures possible

14. **Toggle full** `#chk-full` (#pc-locks group):
    - Disabling makes `wait(full)` pass without decrementing `value` or blocking and makes `signal(full)` a no-op while disabled
    - So consumers run into empty slots → `underflow` failures while `empty` keeps getting signalled by consumers (`empty.value` becomes inflated above `N`)

15. **Toggle fork locks** `#chk-fork-locks` (#dp-locks group):
    - Disabling makes `wait(forkK)` pass unguarded and push into `holders` (tracking simultaneous eaters of one fork → `fork-race` failures and `fork-unique` invariant `'bad'`)

16. **Toggle room** `#chk-room` (#dp-locks group):
    - **Only enabled when `strategy === 'waiter'`**. For every other strategy, `#chk-room.disabled === true` and `#wrap-chk-room.style.opacity === '0.6'`
    - `room.init = n − 1` (4 for `n = 5`); only `waiter` executes `wait(room)` at `pl 1`

17. **Toggle table mutex** `#chk-table-mutex` (#dp-locks group):
    - **Only enabled when `strategy === 'both-or-neither'`**. Otherwise `disabled === true` and wrapper opacity `'0.6'`
    - Guards the atomic `tryboth` fork-pair test and ticket/CV section

## Scheduler, Wakeup, Work, Quota, and Seed Controls

18. **Scheduler policy** `#sel-pol`:
    - `manual` — Manual — you pick each process
    - `rr` — Round-robin (every micro-step)
    - `timeslice` — OS time-slice runqueue (CPU quantum); `#wrap-quantum` visible iff `pol === 'timeslice'`
    - `random` — Random runnable process (seeded)
    - `longest` — Longest-waiting first (CPU aging)
    - `starve` — Adversarial — starve chosen victim
    - `pattern` — Custom repeating pattern

19. **Quantum** `#num-quantum` — Micro-steps one process holds CPU under `timeslice` before runqueue rotation (1..120, default 12)

20. **Victim** `#sel-victim` — Pid to starve under `pol = 'starve'` (clamped 0..40, scoped to existing processes)

21. **Pattern** `#inp-pattern` — Comma-separated names such as `P0,P0,P0,C0` or `Ph0,Ph1,Ph0,Ph2` (repeats cyclically)

22. **Wake policy** `#sel-wake` — Which entry of `s.queue` a `signal` wakes when queue is non-empty:
    - `fifo` — picks `queue[0]` (oldest arrival)
    - `lifo` — picks most recently arrived waiter
    - `random` — uses seeded `S.rs`

23. **Work** `#num-work` — Micro-steps per `work` operation (`produce`, `consume`, `think`, `eat`, `backoff`) (1..6)

24. **Max cycles** `#num-maxCycles` — When `maxCycles > 0`, a process reaching `maxCycles` cycles at `done` transitions to `state = 'completed'` permanently (0 = loop forever). **Raising or zeroing `maxCycles` live does not un-complete processes already in `completed` state** — use Reset for a fresh cohort (0..1000)

25. **Seed** `#num-seed` — Re-seeding `random` live changes the PRNG stream from the next draw onward; does not rewind past random choices (0 normalises to 1 in `normalizeConfig` on reset)

## Undo/Redo and Controls

26. **Undo** `#btn-undo` / **Redo** `#btn-redo`:
    - Pushes snapshots per micro-step (unbatched `eng.step()`) or one checkpoint per `eng.run(max, {recordHistory:true})` batch
    - `history` capped at 200 (UI) / 800 (Engine); oldest snapshots shift off when cap exceeded
    - `redo` cleared by any action that pushes history; also cleared by `loadScenario`, `resetSim`, `applyStructuralFromForm`, `eng.reset`

27. **Transport controls**:
    - **Play** `#btn-play` — Starts playback, schedules first tick with `setTimeout(tickPlay, 30)`
    - **Pause** `#btn-pause` — Disabled iff `!playing`; stops timer
    - **Speed** `#rng-speed` + `#speed-label` — `ms = Number(rng-speed.value) || 60`; label shows `"… ms / step (~… steps/s)"`
    - **Pause on failure** `#chk-pause-fail` — When checked, `tickPlay` pauses on new failure events

## Observation Panels

28. **Process table** `#procs-table` — pid, name, role, state badge, activity label, `pc` and current instruction line label (`pl`), `blockedOn` / queue detail, cycles/meals completed (`p.cycles`), local registers (`tmp_in`, `tmp_out`, `item`, `ver`), missed-cycles counter

29. **Sems table** `#sems-table` — Name, Value, Init, Mode (ON/DISABLED), Holder(s), Wait queue (front →), sig / wP (signals / waitsPassed counters)

30. **Coffman badges** `#coffman-badges` — Four badges for `me` (mutual exclusion), `hw` (hold and wait), `np` (no preemption), `cw` (circular wait) plus `allFour`

31. **WFG list** `#wfg-list` — Wait-for graph edges or reports no edges

32. **System stall** `#alert-system-stall` — Blue info banner: *"Expected capacity blocking — NOT a protocol deadlock"* with `isDeadlock = false`

33. **Trace table** `#trace-tbody` — Filterable by process, text substring, and failures-only

34. **Charts** `#chart-a`, `#chart-b` — Inline SVG plots from `SyncCharts`

35. **Activity labels** — Separate human activity text from `SyncContent.activityLabel(p, cfg)` (thinking, eating, producing, consuming, waiting, etc.)

## Prediction

36. **Lock prediction** — Locks `#pred-cat`, `#pred-type`, `#pred-step`, `#pred-horizon`, `#chk-pred-absent`; enables `#btn-pred-run`; badge `🔒 Locked`; status shows label + `(at step S.step)` + detail

37. **Unlock prediction** — Re-enables all form inputs; shows unlocked preview with `data-status="unlocked-preview"`

## Exiting the Lab

38. **Close export modal** — When opening the simulation, an export box may appear. Close it via `#btn-export-close` or clicking the `#export-modal` backdrop. **Issue fix**: Ensure `#btn-export-close` has `click` event handler that sets `#export-modal.hidden = true` and removes any backdrop overlay. If the close tab is not working, check that `#export-modal` is not `display: none` initially and that the backdrop click handler does not call `process.exit()` prematurely.

## Learning Objectives Mapping

| LO | Referenced Units |
|-----|---|
| LO1 | Theory + Procedure |
| LO2 | Theory + Procedure |
| LO3 | All units |
| LO4 | Simulation |
| LO5 | Analysis |
| LO6 | Analysis + Applications |
| LO7 | Assessment |
| LO8 | Handout-11 group |

---

**Key references**: `aim.md` (8 learning objectives), `theory.md` (intuition, equations, pseudocode, 11 assumptions/limitations), `procedure.md` (this file), `analysis.md` (safety vs liveness, Coffman checks), `exercises.md` (S1–S3 prompts), `preset-digest.json` (30-preset B/R catalogue).
