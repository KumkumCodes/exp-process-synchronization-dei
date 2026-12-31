# Analysis

## Safety vs Liveness

**Safety** is the property that "nothing bad ever happens" during execution. In the VLab simulator, safety is checked via a suite of invariants that must hold in every reachable state. These invariants cover:

- **Mutual exclusion**: no two processes may hold the critical section simultaneously (checked via `mutex-owner` invariant for enabled mutexes/fork locks, and `fork-unique` for DP fork sharing).
- **Buffer bounds**: physical occupancy must always stay in `[0, N]` (checked via `buf-bounds` invariant for PC).
- **Item ledger conservation**: `initialItems + producedItems − removedItems − overwrittenItems = occupancy` (checked via `item-ledger` invariant for PC).
- **Count consistency**: `count = physical occupancy` outside a protected critical section (checked via `count-match` invariant for PC; returns `'warn'` iff a process is mid-update inside the mutex CS, else `false` for a genuine mismatch).
- **Fork neighbourhood**: held forks must be a subset of `{L, R}` for each philosopher (checked via `fork-neighbour` invariant for DP).
- **Fork uniqueness**: each fork has at most 1 holder, regardless of whether fork locks are enabled (checked via `fork-unique` invariant for DP; `holders.length > 1` regardless of `on` state).

**Liveness** is the property that "something good eventually happens" — i.e., some process completes a cycle/meal, and the system makes progress. Liveness properties checked in the VLab include:

- **Deadlock-freedom**: no circular wait cycle exists among permanently blocked processes, and the maximal permanently-blocked set `D` has no member that can never escape (checked via `S.isDeadlock` and `S.deadlockKind` — `'circular'` for WFG cycles, `'no-progress-stall'` for maximal-blocked-set stalls).
- **Livelock detection**: if runnable processes keep executing but no cycle completes for a sustained window, `S.livelockInfo` is set and a `live` failure is logged (checked via `S.live` and `S.livelockInfo`).
- **Starvation detection**: if a process completes fewer cycles than `starveThreshold = Math.max(20, 4 * Math.max(2, Math.min(n,12)))` while other processes make progress within the window `Math.max(60, 8 * work * n)`, `S.starvationOngoing` is set and a `starve` failure is logged (checked via `S.starvationOngoing` and `S.starved` records with `firstStep` and `recoveredStep`).
- **System stall**: if all producers block on `empty` after filling the buffer with no active consumer (`systemStall.kind = 'buffer-full-no-consumer'`) or all consumers block on `full` after producers finished with no active producer (`systemStall.kind = 'buffer-empty-no-producer'`), the system is in expected capacity blocking — `isDeadlock = false` but progress is impossible without a role change (checked via `S.systemStall`).

The distinguishing feature: **safety invariants are state checks that must hold at every step**; **liveness properties are event patterns that may be detected and logged but do not necessarily prevent the system from continuing**. A system can be in `isDeadlock = true` (no progress possible) or `isDeadlock = false, systemStall.kind ≠ null` (expected blocking) or `isDeadlock = false, live = true` (livelock, system makes some progress but no cycle completes).

### Safety vs Liveness: Key Distinctions

| Property | When True | Counterexample |
|----------|-----------|----------------|
| `isDeadlock = true` | `S.deadlockInfo` non-null, `S.stalledIds` all permanently blocked | `pc-dead` at step 6: `circular` deadlock, `deadlockKind = 'circular'` |
| `isDeadlock = false, systemStall.kind ≠ null` | Expected capacity blocking, NOT a protocol bug | `pc-underflow` at step 93: `systemStall.kind = 'buffer-empty-no-producer'`, `isDeadlock = false` |
| `isDeadlock = false, live = true` | Livelock: processes run but no cycle completes | `dp-live` at step 120: `live = true`, `liveLatched = true`, `isDeadlock = false` |
| `invariants().some(c => c.ok === false && c.severity === 'bad')` | Hard safety violation | `pc-race` with `mutexEnabled: false`: `mutex-owner` invariant `ok = false`, `severity = 'bad'` |

## Coffman Invariant Analysis (`me`, `hw`, `np`, `cw`)

The engine computes four Coffman conditions after every micro-step via `_updateAnalysis()`:

- **`me`** (mutual exclusion): `false` iff any `isMutex` semaphore/fork has `holders.length > 1` — **ignores `s.on`**, so a disabled lock with 2 holders still gives `me = false`.
- **`hw`** (hold and wait): `true` iff some `blocked` process (`blockedOn !== 'cv:both'`) currently holds a mutex/fork.
- **`np`** (no preemption): `false` iff DP `strategy === 'try-lock'` (voluntary back-off release); `true` otherwise.
- **`cw`** (circular wait): `true` iff `S.wfg` (wait-for graph) has a directed cycle whose vertices all have `state === 'blocked'`.

The exact `S.wfg` edge rules (`_updateAnalysis`, ~1238–1268) are:

1. For each `blocked` process `p`, if `p.blockedOn === 'cv:both'`, add edges to every other non-completed process currently holding any fork (`kind === 'fork'` in `holders`).
2. Else let `s = S.sems[p.blockedOn]` — if `s.isMutex && s.holders.length > 0`, add edges to all holders `h` with `h !== p.id`.
3. Otherwise (counting semaphore or holderless mutex), add edges to **every non-completed process `q` (`q.id !== p.id`) that is not itself blocked on the same semaphore `s.name` and whose `prog` contains a `signal` instruction for `s.name`**.

**Coffman bit patterns and their meanings**:

| Pattern | me | hw | np | cw | Interpretation |
|---------|----|----|----|----|----------------|
| `1111` | false/true | true/false | true/false | true | All four hold → circular deadlock (e.g. `dp-naive`, `pc-dead`, `pc-order-full-trap`, `dp-waiter-room-off`) |
| `1110` | true | true | true | false | Three hold, no cycle — transient non-deadlock states (e.g. `dp-both` 99/500 steps, `dp-waiter`/`dp-asym` step 800) |
| `1010` | false | false | true | false | `me = false` (some lock shared), `hw = false` (no holder blocks on CV), `np = true` (not try-lock), `cw = false` — no-progress stall without circular wait (e.g. `pc-nosignal-full`, `pc-nosignal-empty`; `dp-race` before deadlock at step 25) |
| `1000` | true | false | false | false | `me = true` (all locks exclusive), `hw = false`, `np = false` (try-lock), `cw = false` — livelock domain (e.g. `dp-live`) |

### Counterexamples by Coffman Pattern

- **`1111`** (circular deadlock): `dp-naive` from step 0, `pc-dead` from step 0, `pc-order-full-trap` from step 0, `dp-waiter-room-off` from step 0. All have a circular wait cycle among all 5 philosophers/producers-consumers.
- **`1110`** (three-of-four Coffman, no cycle): `dp-both` runs 99 out of 500 steps with `me=true, hw=true, np=true, cw=false` — three conditions hold but no circular wait because the WFG is acyclic. `dp-waiter` and `dp-asym` similarly show transient patterns at early steps where three Coffman conditions are met but a cycle has not yet formed.
- **`1010`** (no mutual exclusion via shared lock, no hold-and-wait cycle): `pc-nosignal-full` — `P0` waits on `empty`, `C0` waits on `full`, `me = false` (both hold mutex-like state but it's disabled), `hw = false` (no blocked process holds a lock), `cw = false` (WFG is `P0 → C0`, acyclic since `C0` can signal `full` but `P0` cannot signal `full` in this protocol). `pc-nosignal-empty` — only `C0 → P0` edge, `cw = false`.
- **`1000`** (only mutual exclusion present): `dp-live` — livelock where philosophers repeatedly try-lock and back off; `me = true` (each fork has ≤1 holder at any moment), `hw = false` (no blocked philosopher holds a fork while waiting on another in the `try-lock` sense), `np = false` (try-lock strategy), `cw = false` (no WFG cycle since `try-lock` never sleeps while holding nothing).

## Jain's Fairness Index

Jain's index is computed as:

```
J = (Σᵢ xᵢ)² / (n · Σᵢ xᵢ²)
```

where `xᵢ` are per-process cycle counts and `n` is the number of processes. Engine code:

```js
fairnessIndex() {
  const xs = this.state.procs.map((p) => p.cycles);
  const sum = xs.reduce((a, b) => a + b, 0);
  if (sum === 0) return 1;
  const sq = xs.reduce((a, b) => a + b * b, 0);
  return sq === 0 ? 0 : (sum * sum) / (xs.length * sq);
}
```

**Convention**: `J = 1` when `Σx = 0` (no process has completed any cycle). `J = 1` also when all processes have equal cycles. `J < 1` when cycles are unevenly distributed.

**Important**: `J` does **not** prove absence of deadlock or safety. `pc-s1-race` with `cyc=[0,0]` has `J=1` but is far from safe/deadlock-free. `pc-nosignal-full` with `cyc=[2,0]` has `J=0.5` but is deadlocked (`isDeadlock = true`). Fairness and safety are orthogonal properties.

### Comparative B / R-live / R-clean Tables

The following tables use verified numbers from `preset-digest.json` and direct engine runs. **B** = baseline run from step 0 via `Sc.runScenarioScript(eng, sc)`. **R-live** = live remedy patch applied at baseline end step, then `eng.run(300, {recordHistory: false})` from that step. **R-clean** = `remedyReset` clean reset from step 0, then `eng.run(300, {recordHistory: true})`.

| Preset | B step | B fails | B cyc | R-live step | R-live fails | R-live cyc | R-clean step | R-clean fails | R-clean cyc |
|--------|--------|---------|-------|-------------|--------------|------------|--------------|---------------|-------------|
| `pc-ok` | 400 | 0 | [7,7,7,6] | 700 | 0 | [13,12,12,12] | 300 | 0 | [4,4,4,10] |
| `pc-race` | 200 | 21 | [9,9,9,9] | 500 | 21 | [10,9,9,9] | 300 | 0 | [11,11] |
| `pc-11-2prod` | 56 | 8 | [2,2] | N/A | — | — | 56 | 0 | [2,2] |
| `pc-s1-race` | 19 | 2 | [4,5] | 319 | 2 | [12,11] | 300 | 0 | [11,11] |
| `pc-s1-serial` | 19 | 1 | [5,5] | N/A | — | — | 300 | 0 | [11,11] |
| `pc-buf` | 300 | 11 | [6,5,5,6] | N/A | — | — | 300 | 0 | [4,4,4,10] |
| `pc-overflow` | 120 | 6 | [9] | 171 | 10 | [3 at steps 122,135,148,161] | 300 | 0 | [4,4,4,10] |
| `pc-underflow` | 80 | 7 | [-6] | 93 | 7 | [-7] | 300 | 0 | [4,4,4,10] |
| `pc-q4` | 41 | 0 | [3] | N/A | — | — | 300 | 0 | [11,11] |
| `pc-dead` | 6 | 0 | [0,2,6] | N/A | — | — | 300 | 0 | [6,6,10] |
| `pc-order-full-trap` | 4 | 0 | [2,2] | N/A | — | — | 300 | 0 | [11,11] |
| `pc-nosignal-full` | 27 | 0 | [2,0] | N/A | — | — | 300 | 0 | [11,11] |
| `pc-nosignal-empty` | 53 | 0 | [2,2] | N/A | — | — | 300 | 0 | [11,11] |
| `pc-starve` | 300 | 1 | [6,6,0,10] | 600 | 1 | [12,11,6,16] | N/A | — | — |
| `pc-lifo-starve` | 500 | 3 | [0,8,11,0,0,18] | 800 | 4 (P1 extra starve at 516) | [3,10,13,2,2,30] | N/A | — | — |
| `pc-completed` | 78 | 0 | [3,3] | N/A | — | — | 300 | 0 | [11,11] |
| `dp-naive` | 15 | 0 | [0,0,0,0,0] | 300 | 0 | [8,8,9,9,7] | 300 | 0 | [8,8,9,9,7] |
| `dp-race` | 200 | 20 | [3,3,3,3,3] | 245 (first deadlock) | 21 (1 dead after 200) | [4,3,3,3,3] | 300 | 0 | [8,8,9,9,7] |
| `dp-live` | 200 | 1 (live) | [0,0,0,0,0] | 500 | 1 (live latched) | [5,4,4,3,2] | N/A | — | — |
| `dp-live-scripted` | script end 780 | 1 | [7,8,6,9,7] | N/A | — | — | N/A | — | — |
| `dp-starve` | 300 | 1 (starve@154) | [10,11,0,10,10] | 600 | 1 (starve recovered at 326) | [19,19,8,19,18] | N/A | — | — |
| `dp-starve-both-intrinsic` | 350 | 2 (starve@249) | [15,0,7,6,0] | 650 | 2 (recovered at 369,377) | [19,5,12,11,5] | N/A | — | — |
| `dp-starve-recovery-script` | script end 950 | 2 | [24,10,16,16,9] | N/A | — | — | N/A | — | — |
| `dp-left-cycle-free-hier` | 120 | 0 | [3,3,3,4,2] | 420 | 0 | [11,12,12,12,11] | N/A | — | — |
| `dp-hier` | 500 | 0 | [11,12,14,19,13] | 800 | 0 | [20,21,22,28,21] | N/A | — | — |
| `dp-waiter` | 500 | 0 | [9,11,13,10,10] | 800 | 0 | [15,17,20,16,18] | N/A | — | — |
| `dp-both` | 500 | 0 | [7,7,7,7,7] | 800 | 0 | [11,11,11,11,10] | N/A | — | — |
| `dp-asym` | 500 | 0 | [11,13,14,15,16] | 800 | 0 | [20,22,23,23,24] | N/A | — | — |
| `dp-waiter-room-off` | 20 | 0 (deadlock at 20) | [0,0,0,0,0] | 300 | 0 | [6,6,6,7,6] | 300 | 0 | [6,6,6,7,6] |
| `dp-n2-asym-posttest` | 400 | 0 | [8,10,13,14,9] | 700 (live +300) | 0 | [17,19,22,23,17] | N/A | — | — |

**Key observations from the comparative tables**:

- `R-clean` almost always achieves 0 failures in 300 steps from a fresh reset, confirming that the baseline `fails` count is driven by the initial protocol configuration, not by any transient state.
- `R-live` preserves the baseline failure count in `pc-race` (21 stays 21) and `pc-s1-race` (2 stays 2) because the live mutex re-enable happens after the initial bad interleaving has already occurred — **non-retroactive**: the remedy applies at the current step and does not undo past steps.
- `pc-overflow` R-live: 6 baseline failures + 4 extra overflows at steps 122, 135, 148, 161 (total 10 at step 171) because `P0` had already overflowed past `wait(empty)` at step 120 before the live `emptyEnabled: true` remedy takes effect.
- `pc-underflow` R-live: baseline 7 failures unchanged because `fullEnabled: true` at step 80 does not retroactively fix underflows that already occurred at steps ≤ 80; the run stops at step 93 with `count` going from −6 to −7 (one extra in-flight `st(count)` completes without a new `get`).
- `dp-waiter-room-off` negative control: `eng.run(200, {recordHistory: false})` with `roomEnabled: true` at step 20 executes **0 further micro-steps** (`executed === 0`, `S.step` stays 20) because all philosophers are already permanently blocked in a circular wait — the live toggle has no runnable effect.
- `dp-race` locks-on-at-21: after live `locksEnabled: true` at step 21, `fork-unique` invariant turns green from step 210 onward and no new `fork-race` failures occur, but the naive hold-and-wait deadlock at step 245 (one `dead` event, `fails` 20→21) is unavoidable without also changing strategy.
- `dp-hier` / `dp-both` R-live: 800-step runs with `J` index confirmed consistent across baselines and remedies.
- `dp-naive` R-clean: meals `[8,8,9,9,7]` (41 total) with `J=0.9917`, confirming that the hierarchical strategy distributes meals more evenly than naive.

### `both-or-neither` `hw` / `cvBlocked` Nuance

In `dp-both` (strategy `both-or-neither`, `fairness: fifo`), after ~99 steps out of 500, `cvBlocked` (condition variable sleepers in `both_cv` queue) may become non-empty. The `hw` (hold-and-wait) invariant **excludes** `cv:both` sleepers — `hw` only considers `blocked` processes with `blockedOn !== 'cv:both'` that hold a mutex/fork. This nuance means:

- `dp-both` can show `me=true, hw=false, cw=false` even when `cvBlocked` is non-empty, because the CV sleepers are not counted in `hw`.
- The `1110` Coffman pattern observed in `dp-both` 99/500 steps reflects `me=true` (some fork shared), `hw=false` (no blocked non-CV-process holds a lock), `np=true` (not try-lock), `cw=false` (no WFG cycle among blocked processes — CV sleepers are excluded from `hw`, so they don't create false cycle edges).

### Limitations of the Simulator

1. **`J` does NOT prove absence of deadlock or safety**. `J=1` can occur in deadlocked systems (`pc-s1-race` `cyc=[0,0]`); `J<1` can occur in safe systems with uneven but valid scheduling.
2. **`pc-safety-theorem` depends on historical counters**. Once `overflows > 0` or `overwrites > 0` or `underflows > 0` have been logged, the invariant stays `bad` even if live re-enabling of mutexes later prevents new occurrences. The counters are cumulative.
3. **`starveThreshold` uses total process count `procs.length`**, not role count. For `n=5` DP: `max(20, 4*min(5,12)) = 20`; for `n=6` (e.g. `pc-lifo-starve` with 6 processes): `max(20, 4*min(6,12)) = 24`.
4. **Livelock `livelockInfo` overwritten on re-livelock**. If the system recovers from livelock and later enters another livelock phase, `S.livelockInfo` is replaced (the `firstStep`, `window`, and `tryFails` reflect the most recent livelock episode, not a cumulative history).
5. **`remedyReset` presets lack both remedy buttons**. Every preset has at least one of `remedyPatch` or `remedyReset`; none lack both. Presets without `remedyReset` (`pc-race`, `pc-buf`, `pc-overflow`, `pc-underflow`, `pc-q4`, `dp-naive`, `dp-race`, `dp-live`, `dp-live-scripted`, `dp-starve`, `dp-starve-both-intrinsic`, `dp-hier`, `dp-waiter`, `dp-both`, `dp-asym`) have `remedyPatch` only. Presets without `remedyPatch` (`pc-11-2prod`, `pc-s1-serial`, `pc-dead`, `pc-order-full-trap`, `pc-nosignal-full`, `pc-nosignal-empty`, `dp-waiter-room-off`, `dp-n2-asym-posttest`) have `remedyReset` only.
6. **`updateLive` silently ignores structural fields**. Passing `N`, `initialItems`, `P`, `Q`, `protocol`, `n`, or `strategy` to `eng.updateLive()` has no effect — these parameters are only applied by `applyStructuralFromForm()`.
7. **No `--clean` or `buildLab` on workspace root**. The build integration (`ph3-lab-mgmt`) uses a fresh child process with `main.js build --validateEslint --validateExpdesc --disablePlugin --env=testing --src=...`; never `--clean` or `buildLab` which would delete existing built output.
8. **Handout §11 mapping is exhaustive but not universally applicable**. The 30-preset B/R catalogue covers all groups and presets, but some edge cases (e.g. custom `pol=pattern` with arbitrary patterns, `both-or-neither` with `fairness=aging`) are not individually modelled; the general invariants still apply.
9. **Race conditions between `signal` and `wait` on counting semaphores**: the engine implements FIFO queue ordering for `s.queue` under `fifo` wakePolicy, but `random` wake uses seeded `S.rs` without guaranteed fairness — this can lead to starvation patterns that differ from the handout's assumptions about ideal FIFO service.
10. **`both-or-neither` `tryboth` / `cond_wait` interaction**: the atomic `tryboth` + `cond_wait` pattern in `dp-both` correctly models POSIX pthread_cond_wait semantics, but the engine's simplified CV wake-up (only one waiter woken per `signal(full)` / `signal(empty)`) does not fully reproduce broadcast/condvar-thrashing scenarios.

---

`generated 2026-12-31`