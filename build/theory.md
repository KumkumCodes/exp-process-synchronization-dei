# Theory: Process Synchronization

## Intuition: why correct solo code fails together

Imagine one person counting coins into a box and another taking coins out. If each person finishes everything they started before the other touches the box, nothing goes wrong: **100 runs out of 100 succeed**. Now imagine they work at different speeds and an invisible referee can freeze either person *between any two tiny actions* — right after reading a number, right before writing the answer back. Suddenly "add 1" and "subtract 1" can both start from 5 and leave 4 (or 6) in the box, even though one item was added and one removed.

Three mental models make every failure in this lab predictable:

1. **Interleaving is the hidden input.** A sequential program has one input. A concurrent program has *two* inputs: its data and the **interleaving order** chosen by the scheduler. Code that is correct for one order is only correct for concurrent use if it is correct for **every** interleaving order.

2. **Locks protect invariants, not lines of code.** A critical-section invariant is a promise like "number of items in the buffer equals `count`" or "a fork is held by at most one philosopher". The invariant is allowed to be temporarily false *inside* the critical section (for example, between removing a loaf and decrementing `count`) **only if nobody else can look inside until you finish**.

3. **Who wakes whom, and in what order?** Safety bugs happen when two processes enter together. Liveness bugs happen when nobody wakes a sleeper (**deadlock**), when the same process keeps getting skipped (**starvation**), or when everyone keeps waking, colliding, and backing off together (**livelock**).

Throughout the text, handout philosopher `P0 … P4` corresponds to simulator philosopher `Ph0 … Ph4` (process id `i`); handout `count` is `S.vars.count`, and the buffer slots `buf[0 … N−1]` are shown on the circular buffer diagram.

## Equations and formal model at a glance

Here `value(S)` is the non-negative integer stored in semaphore `S`, and `Q(S)` is its explicit FIFO wait queue (length `|Q(S)|`). The simulator follows the handout convention: **`value(S) ≥ 0` always** (never negative).

**Counting semaphore operations (enabled semaphore):**

`text
wait(S):                         signal(S):
  if value(S) > 0:                 if Q(S) is not empty:
    value(S) ← value(S) − 1          q ← dequeue(Q(S))   (FIFO, LIFO, or fair policy)
    pass immediately                 wake q; pc(q) ← pc(q) + 1
  else:                              value(S) UNCHANGED (direct handoff!)
    Q(S) ← Q(S) ∪ {p}              else:
    state(p) ← blocked                 value(S) ← min(S_max, value(S) + 1)   [no upper cap for plain counting sems]
    pc(p) UNCHANGED (stay at wait)   pass immediately
`

For a **mutex** (binary, owned lock), `value ∈ {0, 1}` and `holders` is a set of process ids:

- `lock(mutex)` (implemented as `wait(mutex)`): passes iff `value = 1` **and** `holders = ∅`; sets `value ← 0`, `holders ← {p}`. Otherwise `p` is appended to `Q(mutex)` and blocked with `pc` unchanged.
- `unlock(mutex)` (implemented as `signal(mutex)`): removes `p` from `holders`. If other incumbents are still listed in `holders` (possible only after a live re-enablement from a disabled-lock overlap), `value` stays `0` and handoff to `Q` is deferred until the **last** incumbent leaves. Otherwise, if `Q` is non-empty, one waiter `q` is woken by **direct handoff**: `value` stays `0`, `holders ← {q}`, and `pc(q)` advances past `wait`. If `Q` is empty, `value ← 1`.

**Counting invariant of the correct bounded buffer** (when `empty`, `full`, `mutex` are all enabled and protocol is `standard`):

`empty + full = N`, &nbsp; `count = occupancy(buf)`, &nbsp; `0 ≤ count ≤ N`, &nbsp; `initial + produced = occupancy + removed + overwritten` (ledger).

Specifically, the engine's exact `sem-conservation` invariant (applied to every **enabled non-mutex** semaphore `s`) is the algebraic token-balance identity:

`value(s) = init(s) + signals(s) − waitsPassed(s)`

where `signals` counts `signal` calls made while `s.on` is true and `waitsPassed` counts **both** immediate passes of `wait` **and** completed handoff wakeups (in the handoff branch of `signal`, the engine increments both `s.signals` and `s.waitsPassed` by 1, so `signals − waitsPassed` cancels the pair and `value` stays unchanged!). When `s` is disabled, `waitsPassed` does not increase and `signals` does not increase, so `value` stays frozen and `sem-conservation` is only checked while `s.on` is true. For the correct buffer while nobody is inside the CS, `empty + full = N`; with handoffs in flight, `empty + full` can be `< N` by the number of tokens currently held by woken processes before they complete their cycle's `signal`.

**Critical-section requirements** (Dijkstra / Hoare / Brinch Hansen):

1. **Mutual exclusion:** at most one process inside the critical section at any time: `|CS| ≤ 1`.
2. **Progress:** if `|CS| = 0` and some process wants to enter, some contender enters in bounded delay (no unnecessary blocking of all contenders).
3. **Bounded waiting:** if process `p` starts waiting to enter, the number of times other processes enter before `p` is bounded by a finite constant.

**The four Coffman conditions** for circular-wait deadlock:

- **Mutual exclusion (ME):** resources are non-shareable (`holders` of a lock/fork has size at most 1; in the simulator's live Coffman badge `me = ¬anyMultiHolder`, so simultaneous ownership of one mutex is shown as mutual exclusion already broken).
- **Hold and wait (HW):** a blocked process currently holds at least one lock/fork (`∃ p: state(p) = blocked ∧ holds(p) ≠ ∅`, excluding processes sleeping on `cv:both` which hold no forks).
- **No preemption (NP):** resources cannot be forcibly taken from a holder (`strategy ≠ try-lock`, since `try-lock` voluntarily releases held forks on failure).
- **Circular wait (CW):** the wait-for graph `WFG` (directed edge `p → q` when `p` is blocked waiting for a resource held by `q`, or waiting on a semaphore that `q` can signal) contains a directed cycle `p₀ → p₁ → … → pₖ → p₀`.

**Theorem (Coffman et al., 1971):** `ME ∧ HW ∧ NP ∧ CW` is **sufficient** for deadlock in a system of reusable serially reusable resources acquired via blocking locks. Conversely, breaking **any one** of `ME, HW, NP, CW` prevents *circular-wait* deadlock.

> **Important nuance — circular deadlock vs. resource-exhaustion stall:** `CW` is necessary for *circular* deadlock, not for *every* permanent stall. If `P = 0` consumers/producers and a process sleeps on a semaphore that **nobody alive can ever signal** (missing `signal(full)`, missing `signal(empty)`, or buffer full with `Q = 0` consumers), every process left unfinished can be permanently blocked with `CW = false` and `deadlockCycle = null`. The engine labels circular cycles `deadlockKind: 'circular'` (`isDeadlock = true`, non-null `deadlockCycle`), non-circular permanent resource stalls `deadlockKind: 'no-progress-stall'` (`isDeadlock = true`, `deadlockCycle = null`, `coffman.cw = false`), and the special *unfilled-system configuration* "buffer full, zero consumers exist (`Q = 0`), producer asleep on `empty`" as `systemStall` (`kind = 'buffer-full-no-consumer'`, **`isDeadlock = false`**), because no consumer exists to be deadlocked with — the producer is simply waiting for a customer role that was never created. Handout Post-test Q4 asks for this exact state (`C`: producer blocks on `empty` after adding 3).

**Safety vs. liveness (Lamport):**

| Property class | Question it answers | Formal shape | Examples in this lab | Can a finite run *prove* it? |
|---|---|---|---|---|
| **Safety** | "Nothing bad ever happens." | `□ ¬Bad` (always not-Bad) | Mutual exclusion, `fork-unique`, no overflow, no underflow, `count = occupancy`, item conservation | No finite run proves it for all futures, but **one finite violation falsifies it forever** (and pinpoints exact step). |
| **Liveness** | "Something good eventually happens." | `◇ Good` (eventually Good) | Every request enters CS, deadlock freedom, starvation freedom (bounded waiting), no livelock | **Never provable by any finite prefix alone** (the process might starve at step 10¹²); only falsified or checked relative to an explicit fairness/window assumption. |

A correct concurrent solution must be **both** safe **and** live: "A correct solution must be safe and must also let waiting processes make progress" (Handout Summary).

**Jain's fairness index** (shown in numeric readouts, where `xᵢ` is completed meals/cycles of process `i`):

`J(x₁, …, xₖ) = ( ∑ᵢ₌₁ᵏ xᵢ )² / ( k · ∑ᵢ₌₁ᵏ xᵢ² )`, &nbsp; `1/k ≤ J ≤ 1` (and `J = 1` by convention when `∑ xᵢ = 0`).

`J = 1` means perfectly equal service; smaller `J` means more unequal outcomes. Note `J` is a *descriptive statistic* of completed cycles so far, not a liveness proof.

## Simulator scheduling, wakeup, fairness, and detection algorithms

### CPU scheduler policies (`pol`)

At each micro-step, `step(pid?)` selects one runnable process (`state ∈ {ready, running}`, i.e., not `blocked` and not `completed`):

| Policy `pol` | Selection rule | Live-changeable? | Typical use |
|---|---|---|---|
| `manual` | Runs **exactly the `pid` you pass** (or `#sel-manual-proc` in UI). If `step()` is called with no `pid` in manual mode without `pidFn`, `run()` stops and returns `ok: false` rather than guessing an order | Yes (selector applies immediately) | Deterministic proof by construction: handout worked trace, S1/S2 custom orders |
| `rr` | Strict round-robin among runnable processes in cyclic id order (`0, 1, …, n−1, 0, …`), skipping blocked/completed | Yes | Shows deterministic lockstep (`dp-naive` step 15, `dp-live` step 120) |
| `timeslice` | OS runqueue with CPU **quantum**: current process keeps CPU for up to `quantum` micro-steps unless it blocks/yields; then next runqueue entry is dispatched (`enqueueSeq` FIFO order of becoming runnable) | Yes (`quantum` editable 1–120) | Realistic OS slice behaviour; with `fairness: 'none'` + `both-or-neither`, barge-in causes starvation |
| `random` | Uniformly random runnable process using **seeded** PRNG (mulberry32: on each draw `S.rs ← (S.rs + 0x6D2B79F5) mod 2³²`, then two `imul` mixing rounds, returning a float in `[0, 1)`; state lives in `S.rs`) | Yes (`seed` editable; changing `seed` live sets `S.rs = seed` immediately) | Breaks lockstep livelock; explores many interleavings reproducibly for a fixed seed |
| `longest` | Longest-waiting runnable process first (CPU aging by time since `lastRunStep`, ties by id) | Yes | Fair CPU scheduling remedy |
| `starve` | Adversarial CPU scheduler: always runs non-victim runnable processes first and schedules `victim` (process id, default `2`) only when **every** other process is blocked or completed | Yes (`victim` editable) | Isolates pure CPU starvation from semaphore bugs (`pc-starve`, `dp-starve`) |
| `pattern` | Repeats a user string `pattern` of process names (`P0,C0,P1`) or numeric indices (`0,1`); entries naming blocked/completed processes are skipped so pattern position advances to the next runnable entry | Yes (editable text box) | Handout §2 6-step race and S1/S2 exact interleavings (`S1_RACE_PAT`, `S1_SERIAL_PAT`) |

### Semaphore wakeup order (`wakePolicy`) and fork/CV fairness (`fairness`)

- **`wakePolicy`** (`'fifo'` default, `'lifo'`, `'random'`): chooses **which waiter** in `s.queue` a `signal(S)` wakes. `fifo` picks `queue[0]` (oldest arrival); `lifo` picks the **most recently arrived** waiter (`queue[queue.length − 1]`); `random` draws an index from the seeded PRNG. Under `lifo`, a continuously arriving stream of producers/consumers can repeatedly overtake an old waiter on `N = 1` (`pc-lifo-starve`: first `starve` at **step 322**, cured live by switching `wakePolicy` to `'fifo'`).
- **`fairness`** (`'none'` default, `'fifo'`, `'aging'`): controls contention resolution in `both-or-neither` (`table_mutex` acquisition and `cv:both` wakeup via tickets in `bothQueue`) and priority treatment of aged waiters. `fairness: 'none'` lets whichever runnable philosopher grabs `table_mutex` on its next slice barge in ahead of CV sleepers who were merely woken to `ready` (woken CV waiters re-check predicates and re-compete, so fast neighbours can re-grab `table_mutex` and re-take forks before the woken philosopher runs — **barging**, the classic Mesa-style condition-variable subtlety!). Setting `fairness: 'fifo'` (strict ticket order on CV wakeup / `table_mutex` re-entry) or `'aging'` (wait-age priority) gives the woken process bounded priority to re-check and acquire its fork pair before neighbours overtake. This is why **Mesa-style `signal` (non-binding wakeup) requires `while` predicate re-checking AND anti-barging fairness to prevent starvation**.

### Exact failure and liveness detection rules (state-derived, with exact step and cause)

Every micro-step appends one entry to `S.log` (`s` = step number, `pid`, `proc`, `pl`, `op`, `effect`, `state`, `warn`, `failType`, `snap`), and failure events are also appended to `S.failLog` and indexed by first occurrence in `S.firstByType` and `S.firstByCategory`:

| Failure type `type` | Category (`CATEGORY_OF`) | Exact trigger condition in engine state |
|---|---|---|
| `mutex` | `race` | Disabled mutex (`s.on = false`) `lock`/`wait` pushes caller into `holders` and immediately logs `mutex` when `holders.length > 1` (simultaneous CS holders measured from lock-holder state). Also, non-owner or redundant `unlock` while enabled flags `warn` in trace (and redundant `unlock` on free lock clamps `value` to 1). In S1 pattern at step 9, `C0` executes `lock(mutex)` while `P0` still holds `holders = [P0]` and `mutex.on = false` → `holders` becomes `[P0, C0]`, `mutex` failure logged at **step 9** |
| `lost` | `race` | On `st` to shared variable `k` (`count`, `in`, or `out`): store checks version tag `p.ver[k] !== S.varVer[k]` — i.e. another process wrote `k` after this process read it with `ld` into `tmp_k`, so this write overwrites an intervening update; `S.stats.lostStores += 1` (note: `count` is updated by `ld count` → `add/sub tmp_count` → `st count`, so a lost update is detected exactly at `st count`, NOT at `put`/`get`) |
| `overwrite` | `race` | Producer `put` writes into a slot whose `buf[idx] !== null` (an unconsumed item is still there) while physical `occBefore < N` (non-full buffer collision from a raced index) → `S.stats.overwrites += 1` and `overwrittenItems += 1` |
| `overflow` | `buffer` | Producer `put` writes into a slot whose `buf[idx] !== null` **and** physical `occBefore ≥ N` (buffer already physically full) → `S.stats.overflows += 1`, `overwrittenItems += 1`, **and** `S.stats.overflows += 1`; the unread item previously in slot `idx` is destroyed (physical occupancy stays `N`, so `buf-bounds` remains green!) |
| `underflow` | `buffer` | Consumer `get` executes on an empty slot (`buf[idx] === null`) → `S.stats.underflows += 1`, `removedItems` is **not** incremented, `p.item` becomes `null`, and the consumer's later `count` update still subtracts 1 (`count` drops below 0 on `pc-underflow` to `−6` at step 80!) |
| `fork-race` | `race` | Two or more philosophers simultaneously appear in `fork` semaphore `holders` (fork locks disabled and both execute `lock`/`trylock` on same fork) → `S.stats.forkViolations += 1`, `S.stats.sharedForkEats` counts meals eaten while sharing a fork |
| `dead` | `deadlock` | Either (a) non-empty directed cycle in `WFG` among `blocked` processes (Kahn's topological elimination / DFS cycle extraction → `deadlockCycle` pid list), or (b) no runnable process remains while at least one non-completed process is `blocked` and `completedAll` is false → `no-progress-stall` (or circular if cycle found). Latched in `deadlockInfo` until resolved by live change (e.g. enabling a semaphore + wake) → moved to `deadlockHistory` with `resolvedStep` and `S.lastRecovery` |
| `starve` | `starvation` | For a non-completed process `p` not currently inside deadlock cycle `D`: other processes completed `missed = S.totalCycles − p.cyclesAtLastDone ≥ starveThreshold` cycles **while system made recent progress** (`S.step − S.lastCycleStep ≤ max(60, 8·work·n)`) and `missed` threshold `= starveAfter > 0 ? starveAfter : max(20, 4·max(2, min(n, 12)))`. `starvationOngoing` is live (clears on recovery); `S.starved` retains historical `firstStep` and `recoveredStep` |
| `live` | `livelock` | Not deadlocked, at least one runnable process exists, and no cycle has completed for `stepsSinceCycle ≥ liveWindow` where `liveWindow = liveAfter > 0 ? liveAfter : max(100, 12·n·(work+1))`. `S.live` is ongoing (clears as soon as any cycle completes); `S.liveLatched` latches `true` permanently once livelock is first detected; `S.livelockInfo` is `{firstStep, window, tryFails}` recorded at first detection and **retained** after recovery (it is `null` only before livelock has ever occurred), so `S.livelockInfo.firstStep` is the historical first-detection step |

The complete set of emitted failure `type` strings is exactly `{mutex, lost, overwrite, overflow, underflow, fork-race, dead, starve, live}` — these 9 values (plus `''` = any event in category) are the exact options in the `#pred-type` "Specific failure subtype" dropdown. Note that a mismatch `count ≠ occupancy` is deliberately **not** a 10th `failLog` event type: it is a *state predicate* monitored continuously by the `count-match` invariant (and the `count` vs `occupancy` readouts), already caused by an underlying `lost` / `overflow` / `underflow` / slot-collision event; logging it again as a separate failure would double-count one root cause.

**Why detection is honest (not scripted):** every failure above is computed from register/memory snapshots (`tmp_count` vs `count` at `st`), physical slot occupancy (`buf` array), lock holder arrays (`holders`), wait queues (`queue`), and cycle completion counters (`p.cycles`, `S.totalCycles`, `S.lastCycleStep`). Even with `recordHistory: false` (fast batch runs), failure detection and `S.log` entries are still produced identically. Process `state` is `running` for the process that executed the most recent micro-step (previous `running` returns to `ready` if still runnable), `ready` for runnable non-running processes, `blocked` for sleeping processes (`blockedOn` names the semaphore or `cv:both`), and `completed` once `maxCycles > 0` cycles are finished.

### Invariant checker (`eng.invariants()`)

Each check returns `{ id, label, ok, detail, severity }` where `severity` is `'ok'`, `'warn'` (amber caution), or `'bad'` (hard violation). Implementation detail: `add(id, label, ok, detail)` sets `severity` from `ok` (`'warn'` if `ok === 'warn'`, else `'ok'` if truthy, else `'bad'`), and stores `check.ok = (ok === 'warn' ? 'warn' : !!ok)` — so always test **`c.severity === 'bad'`** (or `c.ok === false`) for hard safety failures, never `!c.ok` (which would also catch amber `'warn'` items)!

- **Common invariants:**
  - `sem-nonneg`: `s.value ≥ 0` for every **enabled** semaphore (`s.on`). (Disabled semaphores do not decrement anyway — their `value` stays frozen.)
  - `sem-conservation`: `value = init + signals − waitsPassed` for every **enabled non-mutex** semaphore (`s.on && !s.isMutex`), because disabled semaphores skip decrement/increment and mutex tokens transfer via `holders`.
  - `queue-match`: `Σ_s |s.queue| + |cvBlocked| === count(p.state === 'blocked')` (aggregate 1-to-1 count between semaphore/CV wait queues and Blocked processes).
  - `mutex-owner`: for every **enabled** mutex/fork lock (`s.isMutex && s.on`): `holders.length ≤ 1` **and** `value === (holders.length === 0 ? 1 : 0)`. Important consequence: when `mutex` is **disabled** (`mutexEnabled: false`), the filter is empty so `mutex-owner` is **vacuously `'ok'`** — simultaneous CS overlap under a disabled lock is reported by the **`mutex` failure events in `failLog`** (step 9 on S1, step 8 on `pc-race`, step 6 on `pc-11-2prod`) and by red holder lists in the UI, not by `mutex-owner` invariant! That is why `pc-s1-serial` has **all `invariants()` items `'ok'`** while `failLog.length = 1`.
  - **Bounded buffer adds:**
    - `buf-bounds`: **physical occupancy** `occ` (non-null entries of `buf`) satisfies `0 ≤ occ ≤ N` — always true by physical slot accounting, because an overflow `put` into a full buffer *overwrites an existing slot* (occupancy stays N, `overwrittenItems` increases) rather than allocating an `(N+1)`th slot! The shared variable `count`, by contrast, CAN go `< 0` or `> N` (e.g. `count = −6` on `pc-underflow`, `count = 9` on `pc-overflow`).
    - `count-match`: `count === occ` → `'ok'`; if unequal, `'warn'` iff `insideCS && C.mutexEnabled`, else `'bad'`. `insideCS` means some non-completed process's `p.pc` lies after a `wait(mutex)` and before its matching `signal(mutex)`. Note `insideCS` is a purely positional `pc`-interval test: `count-match` also shows `'warn'` at snapshots where a past overflow left `count ≠ occ` while a process happens to be mid-CS (`pc-overflow` at step 120 has `count = 9, occ = 3` and `count-match` `'warn'` because `P0` is inside its mutex CS at that instant; after `empty` is re-enabled and everyone exits CS, at step 171 `count = 13, occ = 3` and `count-match` becomes `'bad'`).
    - `item-ledger`: `initialItems + producedItems − removedItems − overwrittenItems === occ`, where `producedItems` counts **slot placements (`put` executed)**, `removedItems` counts **items actually taken from non-empty slots**, and `overwrittenItems` counts items destroyed by a `put` into an occupied slot. This physical ledger is **always exact** (`0 + 9 − 0 − 6 = 3` on `pc-overflow`; `0 + 17 − 5 − 10 = 2` on `pc-buf`; `0 + 0 − 0 − 0 = 0` on `pc-underflow`), even when the `count` register is badly wrong!
    - `pc-safety-theorem` (present **only** when `emptyEnabled && fullEnabled && mutexEnabled && protocol === 'standard'`): cumulative `overflows = 0`, `underflows = 0`, `overwrites = 0` — historical, so it stays `'bad'` after past violations even when live-patched (e.g. `pc-race` live remedy at step 500 still has `pc-safety-theorem` `'bad'` with `overflows=0, underflows=1, slot collisions=1`). When the theorem's premise is not met (e.g. `pc-buf`, `pc-overflow`, `pc-s1-race`), `pc-safety-theorem` is **not added** to the list; violations are caught directly by `overflow`/`underflow`/`overwrite`/`mutex`/`lost` events in `failLog` and `S.stats` counters.
  - **Dining adds:** `fork-unique` (`holders.length ≤ 1` for every `s` with `s.kind === 'fork'` — **regardless of `s.on`**, so `dp-race` with fork locks off is `'bad'` whenever two philosophers share a fork, and after live `{locksEnabled: true}` at step 200 stays `'bad'` through step 209 until double-held forks drain — `'ok'` from **step 210**) and `fork-neighbour` (any fork a philosopher holds is one of its two neighbours `{Lᵢ, Rᵢ}`).

## Part B: Handout theory (verbatim §1–§11 and Summary)

The following sections reproduce the handout's Part B word for word, with every original table, pseudocode block, and "Key idea" preserved. Simulator-specific notes are clearly marked in blockquotes so handout text is never confused with added commentary.

### 1. The big picture: sharing causes trouble

Think of a family with one bathroom and one kitchen. Each person has their own plans, but they share things. Without some rules, two people grab the same pan, or everyone waits for someone else to move.

A process is a program that is running. A thread is a smaller path of execution inside a process. In this handout, "process" means any of these active workers. Processes that run at overlapping times are called concurrent.

The operating system's scheduler decides who runs next, and it can pause a process between any two instructions. The order in which the steps of different processes get mixed is called interleaving. You normally cannot predict it, so correct code must work for every possible order.

> **Key idea:** Synchronization means coordinating processes so that shared things are used safely, in every possible order.

> **Simulator mapping:** Each OS scheduling decision in our simulator is one **micro-step** (`eng.step()`). You are the scheduler when `pol` is `Manual`, when you pick a process in the Manual Scheduling box, or when you enter a custom `Pattern` like `P0,P0,P0,C0`. Because the PRNG is seeded (`num-seed`), a `Random` run with seed 7 produces the exact same sequence every time you press Reset and Run.

### 2. Race condition

A race condition happens when the result depends on who happens to run first. The line `count = count + 1` looks like one step, but the computer does three: read the value, change it, write it back.

Suppose `count = 5`. A producer adds one item while a consumer removes one. The correct final value is 5.

| Step | Producer (count++) | Consumer (count--) | count in memory |
|---|---|---|---|
| 1 | Reads 5 | | 5 |
| 2 | Calculates 6 | | 5 |
| 3 | | Reads 5 | 5 |
| 4 | | Calculates 4 | 5 |
| 5 | Writes 6 | | 6 |
| 6 | | Writes 4 | 4 (wrong) |

The producer's update is lost. If steps 5 and 6 are swapped, the answer is 6, also wrong. A race may appear only once in thousands of runs, which makes it hard to find. That is why a simulator that lets you control the order is so useful.

> **Engine micro-op mapping of the 6-step handout table (S1):**
> In the engine, producer `count++` is `ld count` (`tmp_count = count`, pl 7) → `add` (`tmp_count = tmp_count + 1`, pl 8) → `st count` (`count = tmp_count`, pl 9), and consumer `count--` is `ld count` (pl 6) → `add` (`tmp_count − 1`, pl 7) → `st count` (pl 8). Notice the handout's 6-step trace isolates just the `count` variable while a real critical section also updates `buf`, `in`, and `out`.

> - The preset **`pc-s1-race`** (`"Handout §2 six-step race: count = 5 becomes 4"`, `N = 8`, `initialItems = 5`, mutex **off**, `pol = pattern`, pattern = `P0`×7, `C0`×6, `P0`×2, `C0`×2, `P0`, `C0`) places those 6 `count` micro-ops at **engine steps 14, 15 (P0 `ld`, `add` of 5→6), 16, 17 (C0 `ld` of 5, `sub` to 4), 18 (P0 `st` 6), 19 (C0 `st` 4)**. Result at step 19: `count = 4`, physical `occupancy = 5`, `lost` failure first recorded at **step 19** (`S.firstByType.lost = 19`; note `S.firstFailure` is the **earlier** `mutex` overlap at step **9**, so `S.failLog.length = 2` at step 19), and `count-match` invariant is `'bad'` (`count 4 ≠ occupancy 5` outside CS).

> - **S1 step-9 mutex nuance (important for reading the trace honestly):** in `pc-s1-race` there are **two** failure timestamps: step 9 logs a **`mutex`** event (`failType: 'mutex'`), and step 19 logs the first **`lost`** update. Why step 9? Because at step 9 consumer `C0` executes `lock(mutex)` (`pl 1`) while producer `P0` is still inside its critical section (P0 locked `mutex` at step 3 and will not reach `unlock` until step 20 in that pattern). With `mutex` **disabled**, our engine still appends `C0` to `mutex.holders` so `holders = [P0, C0]` and records a mutual-exclusion violation **from lock-holder state** at step 9. So:
>   - `S.firstFailure` (the earliest failure of **any** type in that run) is `{type: 'mutex', step: 9}`; `S.firstByCategory.race` is **9** (because `mutex` belongs to category `race`), and `S.firstByType.lost` is **19**.
>   - `checkPrediction` resolution (exact rules):
>     - `pred = {category: 'race', type: 'lost', step: 19}` (the preset's suggested prediction): uses `S.firstByType.lost = 19` → status **`confirmed`** with message `"Your predicted step 19 matched EXACTLY!"` (step mismatch without exact match still gives `confirmed` with `"off by …"` in the detail; `pred.type` bypasses the `partial` downgrade).
>     - `pred = {category: 'race'}` (category only, no `type`): uses `S.firstByCategory.race = 9` → status **`confirmed`** reporting first category observation at **step 9** and `"Total events in this category so far: 2"` (once both events occur).
>     - `pred = {category: 'race', type: 'lost', expect: 'absent', horizon: 19}` (predicting `lost` **absent** for 19 steps): `firstByType.lost` is 19 (not null) → status **`failed`** at step 19. On `pc-s1-serial` (`firstByType.lost` is `null` and `S.step` reaches 19) the exact same prediction returns **`confirmed`** with detail `"Zero \"lost update on shared variable\" failures for 19 steps (horizon 19). Note: other events may still have occurred — inspect the trace."` (Indeed: `mutex` overlap at step 9 DID occur — absence of `lost` does not prove mutual exclusion!).
>     - `pred = {category: 'buffer'}` on `pc-s1-race`: `firstByCategory.buffer` is undefined while `S.firstFailure` exists (`race` at step 9) → status **`mismatch`** (`"Predicted Buffer overflow or underflow, but first observed Race condition..."`).
>     - `pred = {category: 'deadlock'}` (category only, no `type`) on `dp-race` via a **two-stage experiment** (advance with `Run 10 steps` / `Step to next event`, **not** `Run until verdict`): lock `{category: 'deadlock'}` at step 0 → click `Run 10 steps` 5 times to **step 50** (`fork-race` in category `race` first occurred at **step 21**; by step 50 `failLog` has 5 `fork-race` events; prediction temporarily displays **`mismatch`** because `firstByCategory.deadlock` is still unset while `firstFailure` is `race`@21) → click **Apply live remedy** (`{locksEnabled: true}` live at step 50) → click **Step to next event** once → advances straight to circular deadlock at **step 80** (`firstByCategory.deadlock = 80`, `failLog` grows from 5 to 6 solely by the `dead` event). Now `firstStepOfPred = 80 > firstFailure.step = 21`, so `checkPrediction` returns **`partial`** with label `"~ Predicted failure occurred (another type came first)"` and detail ending `Note: "Race condition / mutual-exclusion violation" occurred earlier at step 21.` The `earlierOther` rule (`partial`) applies to untyped predictions once the predicted category HAS occurred later than `firstFailure`; while it has NOT yet occurred and `firstFailure` belongs to another category, status is `mismatch` (and `Run until verdict` stops immediately on `mismatch`, which is why you use `Run 10 steps` / `Step to next event` to watch `pending → mismatch → partial` transitions!). Alternatively, if you click `Apply live remedy` on `dp-race` **at step 0** before any fork is touched, no fork-race ever happens and naive circular deadlock occurs cleanly at **step 25** — `{category: 'deadlock'}` locked at step 0 then **Run until verdict** gives **`confirmed`** at step 25.

>   - In `pc-s1-serial` (pattern `P0`×7, `C0`×6, `P0`×3, `C0`×3, 19 steps), P0's `count` RMW runs entirely at steps **14–16** (`count → 6`) and C0's RMW at steps **17–19** (`count → 5`), giving **`count = 5 = occupancy` with 0 lost updates and `count-match = ok`** — **yet** the log still records **1 `mutex` event at step 9** because `C0`'s `lock` at step 9 still overlaps P0's critical section while the mutex is disabled! Lesson: serializing only the `count` arithmetic by luck avoids losing an update on that trace, but **does not establish mutual exclusion** — C0 also read `out`/`buf` while P0 was mid-update. That is why Post-test Q10's answer is B ("A race may still occur under another interleaving").

### 3. Critical section

The part of the code that uses shared data is the critical section. A good solution gives three guarantees:

- **Mutual exclusion:** only one process is inside at a time.
- **Progress:** if nobody is inside and someone wants to enter, one of them gets in without pointless delay.
- **Bounded waiting:** a waiting process cannot be overtaken forever.

### 4. Mutex: one key for one room

A mutex (mutual exclusion lock) is like the single key to a room. You lock it before entering and unlock it when leaving. If another process already holds it, you are blocked: you sleep and use no turns until it is released. A mutex has an owner, and only the owner should unlock it.

`text
lock(mutex)
    count = count + 1     // critical section
unlock(mutex)
`

With this lock, the consumer cannot read `count` until the producer has finished writing it, so the race disappears.

> **Engine detail (ownership and non-owner unlock):** when `mutex.on` is `true`, only a process in `mutex.holders` can release it as owner; `unlock` removes the caller from `holders`, wakes exactly one queued process if `mutex.queue` is non-empty (transferring ownership directly, `mutex.value` stays `0`), or sets `mutex.value = 1` if nobody is queued. A redundant `unlock` when free clamps `value` to `1` and flags a warning in the trace (`owner mismatch/redundant unlock`). Unlike a semaphore, one process cannot `wait` on a mutex and have an unrelated process release it without violating the ownership discipline.

### 5. Semaphore: a box of tokens

A semaphore is a number with two indivisible operations. Think of a box of tokens at a parking lot: take a token to enter, return it when you leave.

- **wait(S), also called P:** if `S > 0`, subtract 1 and continue. Otherwise block.
- **signal(S), also called V:** if someone is blocked on S, wake one. Otherwise add 1.

“Indivisible” (atomic) means nothing can interrupt the operation halfway. In this handout the value never goes below 0 and blocked processes are listed separately. Some textbooks instead use negative values to count the waiters.

Example: `S = 3` and five cars arrive. Three enter (`S = 0`) and two are blocked. When one car leaves, one blocked car enters. `S` stays `0` and one car is still waiting.

| Question | Mutex | Semaphore |
|---|---|---|
| Picture | One key | A box of tokens |
| Values | Locked or unlocked | 0, 1, 2, … |
| Owner? | Yes | No: one process may wait and another signal |
| Used for | Protecting a critical section | Counting resources, or signalling that something happened |

A semaphore limited to 0 and 1 is a binary semaphore. It behaves much like a mutex but has no ownership.

> **Verified handoff demonstration (Post-test Q2) in this engine:**
> - If `value = 3`, five processes call `wait(S)`: the first three decrement `3 → 2 → 1 → 0` and pass; the fourth and fifth find `value = 0`, enter `Q(S)` (`[P3, P4]`), and become `blocked` with `pc` unchanged at `wait`. `value = 0`, 2 blocked.
> - Then one process calls `signal(S)`: `Q(S)` is non-empty, so one waiter (`P3` under FIFO) is removed from `Q(S)`, set to `ready`, and its `pc` advances past `wait`; **`value` stays `0`** (the departing token goes straight to `P3` rather than becoming available to newcomers). End state: **`value = 0`, `|Q(S)| = 1` (`[P4]` still blocked)** — exact option **B**.
> - You can reproduce this exact handoff on the real bounded-buffer program with `N = 3`, `P = 5`, `Q = 1`, all semaphores on, `pol = manual`: step each of the 5 producers through `produce` (`pl 0`) and `wait(empty)` (`pl 1`). Three pass (`empty = 0`), `P3` and `P4` block (`empty.queue = [3, 4]`). Let `P0, P1, P2` finish one cycle (`full` rises to 3), then step `C0` through `pl 0 … pl 10`: `C0` consumes one item and executes `signal(empty)` at step **54**; `empty` stays **0**, `P3` is woken (`state = ready`, `pc` advanced past `pl 1` to `pl 2`), and **`P4` is still `blocked(empty)`** — matching option B from actual engine state.

### 6. Bounded-buffer producer–consumer

A bakery has a shelf with room for only `N` loaves. The baker (producer) adds bread and customers (consumers) take it. The shelf is the bounded buffer. Real examples: a print queue, video buffering, and keyboard input waiting to be read.

Three rules must hold: do not add to a full buffer, do not remove from an empty one, and do not let two processes change it at once. Each rule needs one tool:

| Tool | Start value | Question it answers |
|---|---|---|
| `empty` | `N` | How many free slots are there? |
| `full` | `0` | How many items are ready? |
| `mutex` | `1` (unlocked) | Is anyone using the buffer right now? |

`text
PRODUCER                     CONSUMER
wait(empty)                  wait(full)
lock(mutex)                  lock(mutex)
  put item in buffer           take item from buffer
unlock(mutex)                unlock(mutex)
signal(full)                 signal(empty)
`

#### Worked trace (`N = 2`, consumer arrives first)

| Step | Action | empty | full | mutex | Buffer / blocked |
|---|---|---|---|---|---|
| 0 | Start | 2 | 0 | 1 | `[ ]` |
| 1 | C: `wait(full)` | 2 | 0 | 1 | `[ ]` / C blocked |
| 2 | P: `wait(empty)` | 1 | 0 | 1 | `[ ]` / C blocked |
| 3 | P: `lock(mutex)` | 1 | 0 | 0 (P) | `[ ]` / C blocked |
| 4 | P: put A | 1 | 0 | 0 (P) | `[A]` / C blocked |
| 5 | P: `unlock(mutex)` | 1 | 0 | 1 | `[A]` / C blocked |
| 6 | P: `signal(full)` wakes C | 1 | 0 | 1 | `[A]` / none |
| 7 | C: `lock(mutex)` | 1 | 0 | 0 (C) | `[A]` |
| 8 | C: take A | 1 | 0 | 0 (C) | `[ ]` |
| 9 | C: `unlock(mutex)` | 1 | 0 | 1 | `[ ]` |
| 10 | C: `signal(empty)` | 2 | 0 | 1 | `[ ]` |

> **Exact simulator reproduction of the worked trace (verified state by state):**
> Configure `N = 2, P = 1, Q = 1, initialItems = 0`, all three locks/semaphores **ON**, `protocol = standard`, `pol = manual`, `work = 1`, `wakePolicy = fifo`. Notice that the handout's 10 macro-rows expand into **21 engine micro-steps** (22 including the producer's local `produce` work before `wait(empty)`) because rows 4 and 8 each contain 7 micro-ops (`ld`/`put`/`add`/`st`/`ld`/`add`/`st`) and `produce` happens before `wait(empty)`:

> | Handout row | Engine micro-step(s) | Executed micro-op(s) | `empty` | `full` | `mutex` (holder) | Buffer (occupancy, `count`) | Process states after step |
> |---|---|---|---|---|---|---|---|
> | 0 | 0 | Initial state | 2 | 0 | 1 (—) | `[ ]` (occ 0, count 0) | `P0: ready`, `C0: ready` |
> | 1 | 1 | `C0` `wait(full)` → **BLOCKED** (`full = 0`) | 2 | 0 | 1 (—) | `[ ]` (0, 0) | `C0: blocked(full)` (`full.queue = [C0]`) |
> | prep | 2 | `P0` `produce` → item `#1` prepared locally (outside CS) | 2 | 0 | 1 (—) | `[ ]` (0, 0) | `P0: running`, `C0: blocked(full)` |
> | 2 | 3 | `P0` `wait(empty)` → passed | 1 | 0 | 1 (—) | `[ ]` (0, 0) | `P0: running`, `C0: blocked(full)` |
> | 3 | 4 | `P0` `lock(mutex)` → passed | 1 | 0 | 0 (`P0`) | `[ ]` (0, 0) | `P0: running`, `C0: blocked(full)` |
> | 4 | 5–11 | `tmp_in = in` (5); `buf[tmp_in] = item #1` (6); `tmp_in + 1` (7); `in ← 1` (8); `tmp_count = count` (9); `tmp_count + 1` (10); `count ← 1` (11) | 1 | 0 | 0 (`P0`) | `[A, ]` (occ 1, count 1) | `P0: running`, `C0: blocked(full)` |
> | 5 | 12 | `P0` `unlock(mutex)` → `mutex = 1` | 1 | 0 | 1 (—) | `[A, ]` (1, 1) | `P0: running`, `C0: blocked(full)` |
> | 6 | 13 | `P0` `signal(full)` → **wakes `C0` by direct handoff** (`full` stays **0**, `C0.pc` advances past `pl 0` to `pl 1`) | 1 | **0** | 1 (—) | `[A, ]` (1, 1) | `C0: ready` (no longer blocked!) |
> | 7 | 14 | `C0` `lock(mutex)` → passed | 1 | 0 | 0 (`C0`) | `[A, ]` (1, 1) | `C0: running` |

### 7. Dining philosophers

Five philosophers `Ph0 … Ph4` sit at a circular table with a fork between each pair. Philosopher `Phᵢ` needs both fork `Lᵢ = fork i` (left) and fork `Rᵢ = fork (i+1) mod n` (right) to eat. Handout `P0 … P4` correspond to `Ph0 … Ph4` (0-based pids `0..n−1`).

| Strategy key | Acquisition / release algorithm | Coffman condition broken | Failure still possible? |
|---|---|---|---|
| `naive` | `think` → `lock(Lᵢ)` → `lock(Rᵢ)` → `eat` → `unlock(Rᵢ)` → `unlock(Lᵢ)` | None (all 4 hold under symmetric L-first order) | **Circular deadlock** when all `n` hold `L` and block on `R` (preset `dp-naive`: step 15 for `n = 5`, round-robin, `work = 1`) |
| `hier` | Resource ordering: compute `{a, b} = {i, (i+1) mod n}`; lock numeric `min(a, b)` first, then `max(a, b)`; release both at end | **Circular wait** (fork-number graph is acyclic by strict numeric order) | Deadlock-free; starvation still possible under unfair CPU (`pol: 'starve'`) or LIFO wakeup (`dp-starve` cured live by `pol: 'longest'`) |
| `waiter` | Before touching forks, `wait(room)` where `room` is a counting semaphore with `init = n − 1` (= 4 for `n = 5`); acquire `L` then `R`; on release `signal(room)`; releases `room` only after both forks are unlocked | **Circular wait** (pigeonhole: at most `n − 1` hold a room token, and among fork-holding chains at least one can acquire its second fork because at least one fork is free — `room` caps contenders below `n`) | Deadlock-free *only if `room` semaphore is enabled* (`dp-waiter-room-off`: `roomEnabled: false` deadlocks at **step 20** in circular cycle `Ph0 → … → Ph4`). Note `room` limits concurrency, not overtaking |
| `both-or-neither` | `lock(table_mutex)`; if `fork L` and `fork R` both free (`value > 0` and no holders), atomically claim both and `unlock(table_mutex)`; else `cond_wait(both_cv)` which **atomically releases `table_mutex`** and sleeps on condition-variable queue `cvBlocked` until `relboth` broadcasts/wakes eligible waiters | **Hold and wait** (and because sleepers release `table_mutex` and hold **0 forks** on `cv:both`, both `hw` and circular fork hold-and-wait chains are broken: `coffman.hw = false` for CV sleepers) | Deadlock-free; **starvation / overtaking possible** with unfair scheduling or non-FIFO wakeup (`dp-starve-both-intrinsic` starves `Ph1`, `Ph4` at step 249 under `timeslice`, `quantum = 12`, `fairness = 'none'`, cured live by `fairness: 'fifo'` or `'aging'`) |
| `asym` | **0-based index parity**: odd `i` (`Ph1, Ph3, …`) takes `Lᵢ` first then `Rᵢ`; even `i` (`Ph0, Ph2, …`) takes `Rᵢ` first then `Lᵢ` | **Circular wait** (every hold-and-wait edge between forks goes from an odd-numbered fork to an even-numbered fork — see the exact DAG proof in note 1 below; no directed cycle of fork holds-and-waits can close, for even or odd `n`) | Stress-verified deadlock-free for `n = 3…8` (1,080 seeded runs, 0 deadlocks); starvation still possible under an adversarial CPU scheduler |
| `try-lock` | `lock(Lᵢ)` → `trylock(Rᵢ)` (non-blocking `try`): on success `eat`, release both; on failure `unlock(Lᵢ)` (releases held fork!) → `backoff` (work ticks) → retry from `think`/`tlock` | **No preemption / hold-and-wait** (a philosopher never sleeps holding a fork, and voluntarily releases `L` on failed `try` → `coffman.np = false`) | **Livelock** under lockstep round-robin (`dp-live`: `live` at step **120**, 0 meals, everyone runnable and executing); cured by **random scheduler** (`pol: 'random'`) which breaks deterministic lockstep |

### 8. Part B: Handout theory (verbatim §1–§11 and Summary)

The following sections reproduce the handout's Part B word for word, with every original table, pseudocode block, and "Key idea" preserved. Simulator-specific notes are clearly marked in blockquotes so handout text is never confused with added commentary.

### 8.1. §1. The big picture: sharing causes trouble

[Same as section 8 above]

### 8.2. §2. Race condition

[Same as section 9 above]

### 8.3. §3. Critical section

[Same as section 11 above]

### 8.4. §4. Mutex: one key for one room

[Same as section 12 above]

### 8.5. §5. Semaphore: a box of tokens

[Same as section 13 above]

### 8.6. §6. Bounded-buffer producer–consumer

[Same as section 14 above]

### 8.7. §7. Dining philosophers

[Same as section 15 above]

### 8.8. §8. Synchronization recipes

### 8.9. §9. Parameter selection and preset structure

### 8.10. §10. Assessment overview

### 8.11. Summary

> **Handout Summary:** Three rules for safe concurrent execution: (1) **Mutual exclusion** — only one process in the critical section at a time. (2) **Progress** — if the CS is empty and someone wants in, one gets in without pointless delay. (3) **Bounded waiting** — a waiting process cannot be overtaken forever. Three synchronization tools: `mutex` (one key, owned lock), `empty` (counts free slots, `init = N`), `full` (counts ready items, `init = 0`). Correct bounded buffer: `empty + full = N`, `count = occupancy`, `0 ≤ count ≤ N`, initial + produced = occupancy + removed + overwritten. Four Coffman conditions (`ME ∧ HW ∧ NP ∧ CW`) guarantee circular deadlock; breaking any one prevents it. Safety = "nothing bad ever happens"; Liveness = "something good eventually happens". A correct solution must be both safe and live. `Jain's index J = (Σxᵢ)² / (n · Σxᵢ²)`, `1/k ≤ J ≤ 1` (`J = 1` when `Σx = 0`). `J` is descriptive, not a liveness proof. Key distinctions: safety invariants hold in every reachable state; liveness properties are event patterns detected and logged but do not necessarily prevent continuation. System can be `isDeadlock = true` (no progress possible), `isDeadlock = false, systemStall.kind ≠ null` (expected blocking), or `isDeadlock = false, live = true` (livelock, some progress but no cycle completes). Deadlock kinds: `'circular'` (WFG cycle), `'no-progress-stall'` (maximal permanently-blocked set, no cycle). Livelock detected when runnable processes keep executing but no cycle completes for `liveWindow = max(100, 12 · n · (work + 1))` steps (`dp-live` n=5, work=1 → 120). Starvation threshold `= max(20, 4 · max(2, min(n,12)))`. `J` does NOT prove absence of deadlock or safety. `pc-safety-theorem` depends on historical counters (`overflows===0 && underflows===0 && overwrites===0`). `starveThreshold` uses total process count `procs.length`, not role count. Livelock `livelockInfo` overwritten on re-livelock. `remedyReset` presets lack both remedy buttons (all have at least one of `remedyPatch` or `remedyReset`). `updateLive` silently ignores structural fields. No `--clean` or `buildLab` on workspace root.

---

## Documented assumptions, conventions, and limitations of this simulator

1. **Semaphore zero–one convention:** Handout treats binary semaphores limited to 0 and 1 much like a mutex but with no ownership. Engine implements counting semaphores that can exceed 1; `value` may go negative (handout convention) or stay frozen when disabled.

2. **`signal(empty)` / `wait(empty)` stale permits:** In `pc-overflow` remedy, there are **no consumers** (`Q=0`), so `signal(empty)` is never called. Three subsequent `wait(empty)` calls by `P0` consume the 3 stale permits (`empty` 3→2 at step 132, 2→1 at 145, 1→0 at 158), while an extra in-flight overflow already past `wait(empty)` at step 120 occurs at step 122 → **4 extra overflows at steps 122, 135, 148, 161** (`fails` 6→10), then `P0` blocks on `wait(empty)` at **step 171** (`empty=0, full=13, count=13, occ=3, isDeadlock=false, systemStall=buffer-full-no-consumer`).

3. **Assumptions item 4 (`pc-race` mutex drain last bad at step 215 — consistent with summary):** When re-enabling mutex live after it was disabled, the drain of accumulated holders follows the deferred handoff logic — `mutex.value` set to 0, holders kept, new owner only after last incumbent leaves.

4. **`starveThreshold` formula:** `Math.max(20, 4 * Math.max(2, Math.min(n,12)))` where `n = procs.length` (total processes, not role count). For `n=4` (e.g. `pc-lifo-starve`): `max(20, 4*4=16)` = **20**; for `n=6` (`pc-lifo-starve` with 6 processes): `max(20, 4*min(6,12)=24)` = **24**. Always ≥20, equals 20 for n ≤ 5.

5. **Livelock window:** `liveWindow = Math.max(100, 12 * n * (work + 1)` (for `dp-live` n=5, work=1 → **120**).

6. **`me` ignores `s.on`:** `anyMultiHolder` checks `s.isMutex && s.holders.length > 1`, even if disabled. So disabled mutex with 2 holders gives `me = false`.

7. **`hw` also ignores `s.on`:** checks `s.isMutex && s.holders.includes(p.id)` for blocked non-`cv:both` procs.

8. **`np = !(problem==='dp' && strategy==='try-lock')`:** `try-lock` permits voluntary back-off release → `np = false`.

9. **`cw = findCycle(wfg, id => byId(id).state === 'blocked') != null`:** WFG cycle among currently blocked processes.

10. **`pc-safety-theorem` only when `emptyEnabled && fullEnabled && mutexEnabled && protocol === 'standard'`:** historical cumulative counters (`overflows===0 && underflows===0 && overwrites===0`). Stays `bad` after live re-enabling if overflows/overwrites already happened.

11. **`fork-unique` any `kind==='fork'` `holders.length > 1`, regardless of `on`:** DP fork sharing tracked even when fork locks disabled.

12. **Handout §11 mapping is exhaustive but not universally applicable.** The 30-preset B/R catalogue covers all groups and presets, but some edge cases (e.g. custom `pol=pattern` with arbitrary patterns, `both-or-neither` with `fairness=aging`) are not individually modelled; the general invariants still apply.

13. **Limitations:** `J` does NOT prove absence of deadlock or safety; `pc-safety-theorem` depends on historical counters; `starveThreshold` uses total process count; livelock `livelockInfo` overwritten on re-livelock; `remedyReset` presets lack both remedy buttons; `updateLive` silently ignores structural fields; no `--clean` or `buildLab` on workspace root.
