# Theory: Process Synchronization

This chapter combines the complete theory of the course handout *Process Synchronization — Problem 4: Producer–Consumer and Dining Philosophers* (sections 1–11 and Summary, reproduced verbatim, with all original tables) with formal equations, algorithm explanations, pseudocode, simulator micro-op conventions, and documented assumptions and limitations.

> **How to use this tab with the simulator**
> Read §1–§5 to understand locks and semaphores, §6 for Producer–Consumer, and §7–§9 for Dining Philosophers, deadlock, and starvation. Keep the simulator open in the **Simulation** tab. For every concept below, run the matching preset (in parentheses) and verify it on the trace rather than trusting memory. Remember the handout's rule: **predict first, then run it.**

---

## Intuition: why correct solo code fails together

Imagine one person counting coins into a box and another taking coins out. If each person finishes everything they started before the other touches the box, nothing goes wrong: **100 runs out of 100 succeed**. Now imagine they work at different speeds and an invisible referee can freeze either person *between any two tiny actions* — right after reading a number, right before writing the answer back. Suddenly "add 1" and "subtract 1" can both start from 5 and leave 4 (or 6) in the box, even though one item was added and one removed.

Three mental models make every failure in this lab predictable:

1. **Interleaving is the hidden input.** A sequential program has one input. A concurrent program has *two* inputs: its data and the **interleaving order** chosen by the scheduler. Code that is correct for one order is only correct for concurrent use if it is correct for **every** interleaving order.
2. **Locks protect invariants, not lines of code.** A critical-section invariant is a promise like "number of items in the buffer equals `count`" or "a fork is held by at most one philosopher". The invariant is allowed to be temporarily false *inside* the critical section (for example, between removing a loaf and decrementing `count`) **only if nobody else can look inside until you finish**.
3. **Who wakes whom, and in what order?** Safety bugs happen when two processes enter together. Liveness bugs happen when nobody wakes a sleeper (**deadlock**), when the same process keeps getting skipped (**starvation**), or when everyone keeps waking, colliding, and backing off together (**livelock**).

Throughout the text, handout philosopher `P0 … P4` corresponds to simulator philosopher `Ph0 … Ph4` (process id `i`); handout `count` is `S.vars.count`, and the buffer slots `buf[0 … N−1]` are shown on the circular buffer diagram.

---

## Equations and formal model at a glance

Here `value(S)` is the non-negative integer stored in semaphore `S`, and `Q(S)` is its explicit FIFO wait queue (length `|Q(S)|`). The simulator follows the handout convention: **`value(S) ≥ 0` always** (never negative).

**Counting semaphore operations (enabled semaphore):**

```text
wait(S):                         signal(S):
  if value(S) > 0:                 if Q(S) is not empty:
    value(S) ← value(S) − 1          q ← dequeue(Q(S))   (FIFO, LIFO, or fair policy)
    pass immediately                 wake q; pc(q) ← pc(q) + 1
  else:                              value(S) UNCHANGED (direct handoff!)
    Q(S) ← Q(S) ∪ {p}              else:
    state(p) ← blocked                 value(S) ← min(S_max, value(S) + 1)   [no upper cap for plain counting sems]
    pc(p) UNCHANGED (stay at wait)   pass immediately
```

For a **mutex** (binary, owned lock), `value ∈ {0, 1}` and `holders` is a set of process ids:

- `lock(mutex)` (implemented as `wait(mutex)`): passes iff `value = 1` **and** `holders = ∅`; sets `value ← 0`, `holders ← {p}`. Otherwise `p` is appended to `Q(mutex)` and blocked with `pc` unchanged.
- `unlock(mutex)` (implemented as `signal(mutex)`): removes `p` from `holders`. If other incumbents are still listed in `holders` (possible only after a live re-enablement from a disabled-lock overlap), `value` stays `0` and handoff to `Q` is deferred until the **last** incumbent leaves. Otherwise, if `Q` is non-empty, one waiter `q` is woken by **direct handoff**: `value` stays `0`, `holders ← {q}`, and `pc(q)` advances past `wait`. If `Q` is empty, `value ← 1`.

**Counting invariant of the correct bounded buffer** (when `empty`, `full`, `mutex` are all enabled and protocol is `standard`):

`empty + full = N`, &nbsp; `count = occupancy(buf)`, &nbsp; `0 ≤ count ≤ N`, &nbsp; `initial + produced = occupancy + removed + overwritten` (ledger).

Specifically, the engine's exact `sem-conservation` invariant (applied to every **enabled non-mutex** semaphore `s`) is the algebraic token-balance identity:

`value(s) = init(s) + signals(s) − waitsPassed(s)`

where `signals` counts `signal` calls made while `s.on` is true and `waitsPassed` counts **both** immediate passes of `wait` **and** completed handoff wakeups (in the handoff branch of `signal`, the engine increments both `s.signals` and `s.waitsPassed` by 1, so `signals − waitsPassed` cancels the pair and `value` stays unchanged!). When `s` is disabled, `waitsPassed` does not increase and `signals` does not increase, so `value` stays frozen and `sem-conservation` is only checked while `s.on` is true. For the correct buffer while nobody is inside the CS, `empty + full = N`; with handoffs in flight, `empty + full` can be `< N` by the number of tokens currently held by woken processes before they complete their cycle's `signal` (e.g. `C0` woken by handoff holds a `full` token implicitly until it finishes).

**Critical-section requirements (Dijkstra / Hoare / Brinch Hansen):**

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
| **Liveness** | "Something good eventually happens." | `◇ Good` (eventually Good) | Every request eventually enters CS, deadlock freedom, starvation freedom (bounded waiting), no livelock | **Never provable by any finite prefix alone** (the process might starve at step 10¹²); only falsified or checked relative to an explicit fairness/window assumption. |

A correct concurrent solution must be **both** safe **and** live: "A correct solution must be safe and must also let waiting processes make progress" (Handout Summary).

**Jain's fairness index** (shown in numeric readouts, where `xᵢ` is completed meals/cycles of process `i`):

`J(x₁, …, xₖ) = ( ∑ᵢ₌₁ᵏ xᵢ )² / ( k · ∑ᵢ₌₁ᵏ xᵢ² )`, &nbsp; `1/k ≤ J ≤ 1` (and `J = 1` by convention when `∑ xᵢ = 0`).

`J = 1` means perfectly equal service; smaller `J` means more unequal outcomes. Note `J` is a *descriptive statistic* of completed cycles so far, not a liveness proof.

---

## Pseudocode of protocols and strategies implemented in the engine

Line tags `pl` in the simulator's **Pseudocode** panel match the engine's program instructions exactly. With "Micro-ops" enabled you see every `ld`/`add`/`st`; with it off, related micro-ops are grouped under their logical pseudocode line.

### Bounded buffer — `standard` protocol (`pl` tags match engine)

```text
PRODUCER (role = producer)                CONSUMER (role = consumer)
pl 0: produce item locally (work, ×work)  pl 0: wait(full)
pl 1: wait(empty)                         pl 1: lock(mutex)        [wait(mutex)]
pl 2: lock(mutex)  [wait(mutex)]          pl 2: tmp_out = out
pl 3: tmp_in = in                         pl 3: item = buf[tmp_out]  (take; slot ← empty)
pl 4: buf[tmp_in] = item  (put)           pl 4: tmp_out = tmp_out + 1
pl 5: tmp_in = tmp_in + 1                 pl 5: out = tmp_out mod N
pl 6: in = tmp_in mod N                   pl 6: tmp_count = count
pl 7: tmp_count = count                   pl 7: tmp_count = tmp_count − 1
pl 8: tmp_count = tmp_count + 1           pl 8: count = tmp_count
pl 9: count = tmp_count                   pl 9: unlock(mutex)       [signal(mutex)]
pl10: unlock(mutex) [signal(mutex)]      pl10: signal(empty)
pl11: signal(full)                        pl11: consume item locally (work, ×work)
```

- `in` and `out` are **modulo `N`** ring-buffer indices (`in ← (in + 1) mod N`, `out ← (out + 1) mod N`).
- `count` is a **plain integer** (`0 … N` in correct runs), never reduced modulo `N`.
- `done` (`pl 12`) marks completion when `maxCycles > 0` and `p.cycles ≥ maxCycles`; with `maxCycles = 0` (default) processes loop forever.

### Bounded buffer — broken protocols (`protocol` dropdown)

| Protocol key | What changes in the program | What breaks |
|---|---|---|
| `standard` | Correct order: `wait(resource sem)` **before** `lock(mutex)`; both `signal`s present | Nothing (when all 3 locks/semaphores enabled) |
| `lock-before-wait` | `lock(mutex)` moved **before** `wait(empty)` (producer) / `wait(full)` (consumer) | **Order trap deadlock**: producer sleeps on `empty = 0` while holding `mutex`, so consumer cannot enter CS to `signal(empty)`. Cycle `P → C` with all 4 Coffman conditions true |
| `no-signal-full` | Producer omits final `signal(full)` | Once initial `full = 0` supply is exhausted, consumers block forever on `full` (non-circular permanent stall `no-progress-stall` or deadlock depending on waiters — preset `pc-nosignal-full` reaches `no-progress-stall` at step 27 with `count = 2 = occupancy`) |
| `no-signal-empty` | Consumer omits final `signal(empty)` | Free-slot tokens leak away (`empty` drops to 0 even after slots are removed); producers eventually sleep forever on `empty` while physical slots sit empty — preset `pc-nosignal-empty` at step 53 with `count = 0 = occupancy` |

In addition to the dropdown protocols, three toggles modify any protocol **live**: `mutexEnabled` (`mutex`), `emptyEnabled` (`empty`), `fullEnabled` (`full`). Disabling `empty` or `full` makes `wait` pass without checking or decrementing and makes `signal` skip its increment/wakeup — producing real **overflow** (`occupancy > N` attempt / writing into occupied slot → `overflow`, and overwriting an unread item → `overwrite` + lost item) and **underflow** (`get` from an empty slot → `underflow`).

### Dining philosophers — strategies (`strategy` dropdown)

Fork naming convention (0-based): philosopher `i` has **left fork `Lᵢ = fork i`** and **right fork `Rᵢ = fork (i+1) mod n`**. Thus `Ph4` has `L = fork 4`, `R = fork 0`. On the circular SVG table, `fork f` is drawn on the arc between `Ph f` and `Ph ((f−1+n) mod n)`. Every fork `fork f` is a binary mutex semaphore (`isMutex = true`, `kind = 'fork'`, `init = 1`). In the tables and trace, handout `Pᵢ` = simulator `Phᵢ`.

| Strategy key | Acquisition / release algorithm | Coffman condition broken | Failure still possible? |
|---|---|---|---|
| `naive` | `think` → `lock(Lᵢ)` → `lock(Rᵢ)` → `eat` → `unlock(Rᵢ)` → `unlock(Lᵢ)` | None (all 4 hold under symmetric L-first order) | **Circular deadlock** when all `n` hold `L` and block on `R` (preset `dp-naive`: step 15 for `n = 5`, round-robin, `work = 1`) |
| `hier` | Resource ordering: compute `{a, b} = {i, (i+1) mod n}`; lock numeric `min(a, b)` first, then `max(a, b)`; release both at end | **Circular wait** (fork-number graph is acyclic by strict numeric order) | Deadlock-free; starvation still possible under unfair CPU (`pol: 'starve'`) or LIFO wakeup (`dp-starve` cured live by `pol: 'longest'`) |
| `waiter` | Before touching forks, `wait(room)` where `room` is a counting semaphore with `init = n − 1` (= 4 for `n = 5`); acquire `L` then `R`; on release `signal(room)`; releases `room` only after both forks are unlocked | **Circular wait** (pigeonhole: at most `n − 1` hold a room token, and among fork-holding chains at least one can acquire its second fork because at least one fork is free — `room` caps contenders below `n`) | Deadlock-free *only if `room` semaphore is enabled* (`dp-waiter-room-off`: `roomEnabled: false` deadlocks at **step 20** in circular cycle `Ph0 → … → Ph4`). Note `room` limits concurrency, not overtaking |
| `both-or-neither` | `lock(table_mutex)`; if `fork L` and `fork R` both free (`value > 0` and no holders), atomically claim both and `unlock(table_mutex)`; else `cond_wait(both_cv)` which **atomically releases `table_mutex`** and sleeps on condition-variable queue `cvBlocked` until `relboth` broadcasts/wakes eligible waiters | **Hold and wait** (and because sleepers release `table_mutex` and hold **0 forks** on `cv:both`, both `hw` and circular fork hold-and-wait chains are broken: `coffman.hw = false` for CV sleepers) | Deadlock-free; **starvation / overtaking possible** with unfair scheduling or non-FIFO wakeup (`dp-starve-both-intrinsic` starves `Ph1`, `Ph4` at step 249 under `timeslice`, `quantum = 12`, `fairness = 'none'`, cured live by `fairness: 'fifo'` or `'aging'`) |
| `asym` | **0-based index parity**: odd `i` (`Ph1, Ph3, …`) takes `Lᵢ` first then `Rᵢ`; even `i` (`Ph0, Ph2, …`) takes `Rᵢ` first then `Lᵢ` | **Circular wait** (every hold-and-wait edge between forks goes from an odd-numbered fork to an even-numbered fork — see the exact DAG proof in note 1 below; no directed cycle of fork holds-and-waits can close, for even or odd `n`) | Stress-verified deadlock-free for `n = 3…8` (1,080 seeded runs, 0 deadlocks); starvation still possible under an adversarial CPU scheduler |
| `try-lock` | `lock(Lᵢ)` → `trylock(Rᵢ)` (non-blocking `try`): on success `eat`, release both; on failure `unlock(Lᵢ)` (releases held fork!) → `backoff` (work ticks) → retry from `think`/`tlock` | **No preemption / hold-and-wait** (a philosopher never sleeps holding a fork, and voluntarily releases `L` on failed `try` → `coffman.np = false`) | **Livelock** under lockstep round-robin (`dp-live`: `live` at step **120**, 0 meals, everyone runnable and executing); cured by **random scheduler** (`pol: 'random'`) which breaks deterministic lockstep |

**Two honest technical notes on `asym` and `room` (documented assumptions, verified by state):**

1. **`asym` fork hold-and-wait DAG proof (exact for every `n ≥ 3`, even or odd, plus stress verification):** recall `Lᵢ = fork i` and `Rᵢ = fork (i+1) mod n`. In a hold-and-wait graph **on forks**, draw a directed edge `a → b` whenever a philosopher can hold fork `a` while blocked waiting for fork `b`. Each philosopher only ever holds one first-acquired fork while waiting for one second-acquired fork (`wait` #1 then `wait` #2), so there are at most two edges per adjacent pair:
   - For **even `i`** (`Ph0, Ph2, …`): takes `Rᵢ = fork (i+1) mod n` first and `Lᵢ = fork i` second → edge `fork (i+1) mod n → fork i`. For `i &lt; n − 1` this is `2k+1 → 2k` (odd source → even target, e.g. `fork1 → fork0`, `fork3 → fork2`).
   - For **odd `i`** (`Ph1, Ph3, …`): takes `Lᵢ = fork i` first and `Rᵢ = fork (i+1) mod n` second → edge `fork i → fork (i+1) mod n`. For `i &lt; n − 1` this is `(2k+1) → (2k+2)` (odd source → even target, e.g. `fork1 → fork2`, `fork3 → fork4`). If `i = n − 1` is odd (which happens only when `n` is **even**), its wrap edge is `fork (n−1) → fork 0` — again **odd source → even target**!
   - Therefore **every non-wrap edge has an odd-numbered source fork and an even-numbered target fork**. The **only** possible edge whose source is an even-numbered fork is the wrap edge when `n` is **odd** and `i = n − 1` is even: `R = (n−1+1) mod n = 0`, `L = n − 1`, giving `fork 0 → fork (n−1)` — and its target `fork (n−1)` is an **even** fork, which has **no outgoing edges at all** (a sink). Concretely:
     - `n = 5` first locks (`Ph0…Ph4`): `fork1, fork1, fork3, fork3, fork0` → edges `fork1→fork0`, `fork1→fork2`, `fork3→fork2`, `fork3→fork4`, `fork0→fork4`. Sinks: `fork2` and `fork4`; `fork0` only leads to sink `fork4`; no path ever returns to `fork1` or `fork3`.
     - `n = 3` edges: `fork1→fork0`, `fork1→fork2`, `fork0→fork2` (sink `fork2`).
     - `n = 4` edges: `fork1→fork0`, `fork1→fork2`, `fork3→fork2`, `fork3→fork0` (even sinks `fork0`, `fork2`).
   Since every edge points from an odd fork to an even fork, and even forks either have no outgoing edges (even `n`) or at most the single edge `fork 0 → fork (n−1)` into a dead-end even sink (odd `n`), the hold-and-wait graph on forks is a **DAG (acyclic)**. A philosopher blocked holding fork `a` and waiting for fork `b` implies edge `a → b`; a circular WFG cycle among philosophers would induce a directed cycle in this fork graph, which is impossible. Hence `asym` breaks **circular wait** (`cw` never becomes true), even though two neighbours (for example `Ph0` and `Ph1` at `n = 5`) can contend for the *same* first fork (`fork1`) and `Ph4` overlaps `fork0` with `Ph0`'s second request. Stress-verified in addition to preset `dp-asym`: **1,080 seeded runs** (`n ∈ {3, 4, 5, 6, 7, 8}`, `pol ∈ {rr, random, timeslice}`, seeds `1…60`, `quantum = 12`, 1,500 micro-steps each) produced **0 deadlocks and 0 failures** (`minMeals = 15`). Liveness note: deadlock-freedom still does not imply starvation-freedom against an adversarial CPU scheduler (`pol: 'starve'`).
2. **`room` semaphore only guards the Waiter strategy's program entry:** `roomEnabled` toggles the `room` semaphore's `on` flag, which is consulted by `wait(room)` and `signal(room)` instructions present in the `waiter` program. Switching to `waiter` with `roomEnabled: false` disables room admission control, so up to `n` philosophers enter fork acquisition and deadlock just like `naive` (verified at step 20).

---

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
| `overflow` | `buffer` | Producer `put` writes into a slot whose `buf[idx] !== null` **and** physical `occBefore ≥ N` (buffer already physically full) → `S.stats.overwrites += 1`, `overwrittenItems += 1`, **and** `S.stats.overflows += 1`; the unread item previously in slot `idx` is destroyed (physical occupancy stays `N`, so `buf-bounds` remains green!) |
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

---

## Part B: Handout theory (verbatim §1–§11 and Summary)

The following sections reproduce the handout's Part B word for word, with every original table, pseudocode block, and "Key idea" preserved. Simulator-specific notes are clearly marked in blockquotes so handout text is never confused with added commentary.

### 1. The big picture: sharing causes trouble

Think of a family with one bathroom and one kitchen. Each person has their own plans, but they share things. Without some rules, two people grab the same pan, or everyone waits for someone else to move.

A process is a program that is running. A thread is a smaller path of execution inside a process. In this handout, “process” means any of these active workers. Processes that run at overlapping times are called concurrent.

The operating system’s scheduler decides who runs next, and it can pause a process between any two instructions. The order in which the steps of different processes get mixed is called interleaving. You normally cannot predict it, so correct code must work for every possible order.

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

The producer’s update is lost. If steps 5 and 6 are swapped, the answer is 6, also wrong. A race may appear only once in thousands of runs, which makes it hard to find. That is why a simulator that lets you control the order is so useful.

> **Engine micro-op mapping of the 6-step handout table (S1):**
> In the engine, producer `count++` is `ld count` (`tmp_count = count`, pl 7) → `add` (`tmp_count = tmp_count + 1`, pl 8) → `st count` (`count = tmp_count`, pl 9), and consumer `count--` is `ld count` (pl 6) → `add` (`tmp_count − 1`, pl 7) → `st count` (pl 8). Notice the handout's 6-step trace isolates just the `count` variable while a real critical section also updates `buf`, `in`, and `out`.
>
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

```text
lock(mutex)
    count = count + 1     // critical section
unlock(mutex)
```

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

```text
PRODUCER                     CONSUMER
wait(empty)                  wait(full)
lock(mutex)                  lock(mutex)
  put item in buffer           take item from buffer
unlock(mutex)                unlock(mutex)
signal(full)                 signal(empty)
```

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
>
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
> | 8 | 15–21 | `tmp_out = out` (15); `item #1 = buf[tmp_out]` (16, slot empty); `tmp_out + 1` (17); `out ← 1` (18); `tmp_count = count` (19); `tmp_count − 1` (20); `count ← 0` (21) | 1 | 0 | 0 (`C0`) | `[ ]` (occ 0, count 0) | `C0: running` |
> | 9 | 22 | `C0` `unlock(mutex)` → `mutex = 1` | 1 | 0 | 1 (—) | `[ ]` (0, 0) | `C0: running` |
> | 10 | 23 | `C0` `signal(empty)` → queue empty so `empty` increments | 2 | 0 | 1 (—) | `[ ]` (0, 0) | `C0: running` (ready to loop) |
>
> Two values surprise students who only memorise the table — verify them in the simulator:
> 1. At row 6 (engine step 13), **`full` is still 0 after the wakeup**, because handoff gave the token directly to `C0` instead of incrementing `full` to 1 and letting `C0` decrement it later. Both conventions are equivalent *when `C0` next runs before any other consumer steals the token*; direct handoff additionally prevents a third process from barging in and stealing the token before `C0` wakes (a real OS semaphore design advantage!).
> 2. Row 4 (`count` reaches 1 only at micro-step 11, slot filled at micro-step 6) and row 8 (`slot emptied at micro-step 16`, `count` becomes 0 only at micro-step 21) pass through **transient instants inside the CS where `count ≠ occupancy`** (steps 6–10 and 16–20). That is exactly why `count-match` reports **`warn` (amber)** inside a protected CS instead of `'bad'`, and only flags `'bad'` when `count` and `occupancy` disagree **outside** the CS.

#### What goes wrong if the protocol is broken?

| Mistake | Result |
|---|---|
| No mutex | Race condition. With several producers, two may write into the same slot and one item is lost. |
| No `empty` semaphore | Overflow: a producer writes into a full buffer. |
| No `full` semaphore | Underflow: a consumer reads from an empty buffer. |
| `lock(mutex)` before `wait(empty)` | Deadlock when the buffer is full (see below). |
| Forgot signal or unlock | Others may stay blocked forever. |

The order trap: the buffer is full (`empty = 0`). The producer locks the mutex and then waits on `empty`, so it sleeps while holding the key. The consumer, the only one who can free a slot, now waits for that key. Neither can move.

> **Key idea:** Reserve the resource first (`empty` or `full`), then take the lock. Never go to sleep holding the lock that your helper needs.

> **Engine micro-step verification of the order trap — two sides of the same bug (`lock-before-wait` moves `lock(mutex)` before `wait(...)` for BOTH roles):**
>
> **A. `pc-dead` (`lock-before-wait`, `N = 2`, `P = 2`, `Q = 1`, `pol = rr` round-robin every micro-step, `work = 1`) — consumer-side trap on an EMPTY buffer:**
>
> | Engine step | Actor | Instruction executed | `mutex` (`holders`, `queue`) | `empty` / `full` | States after step |
> |---|---|---|---|---|---|
> | 1 | `P0` | `produce` (prepare item `#1` locally, `pl 0`) | `value = 1`, `h = []` | 2 / 0 | `P0: running`, others `ready` |
> | 2 | `P1` | `produce` (prepare item `#2` locally, `pl 0`) | `value = 1`, `h = []` | 2 / 0 | `P1: running` |
> | 3 | `C0` | **`lock(mutex)` BEFORE `wait(full)`** → acquires `mutex` | `value = 0`, `h = [C0]` | 2 / 0 | `C0: running` (now inside CS holding key!) |
> | 4 | `P0` | `lock(mutex)` (`pl 1`) → **BLOCKED** on `mutex` | `h = [C0]`, `Q = [P0]` | 2 / 0 | `P0: blocked(mutex)` |
> | 5 | `P1` | `lock(mutex)` (`pl 1`) → **BLOCKED** on `mutex` | `h = [C0]`, `Q = [P0, P1]` | 2 / 0 | `P1: blocked(mutex)` |
> | 6 | `C0` | **`wait(full)` (`pl 2`) with `full = 0` → BLOCKED while holding `mutex`** | `h = [C0]`, `Q = [P0, P1]` | **2 / 0** | `C0: blocked(full)`; `full.queue = [C0]` |
>
> At **step 6**: `isDeadlock = true`, `deadlockKind = 'circular'`, `deadlockCycle = ['P0', 'C0']` (`cycle` pids `[0, 2]`), all three processes stalled (`deadlockInfo.processes = ['P0', 'P1', 'C0']`), `coffman` **all four `true`**. Why is there a cycle when `C0` waits on `full`? `WFG` has `P0 → C0` (P0 waits on `mutex` held by `C0`) and `C0 → P0` (C0 sleeps on `full` and producer `P0` is the process able to `signal(full)` — yet `P0` cannot run because `P0` itself sleeps on `C0`'s `mutex`!). `count = 0` and physical `occupancy = 0` (`count-match` holds — nobody even reached the buffer access!). `deadlockInfo.detail` reads: `["P0 (holds nothing; waits for mutex)", "P1 (holds nothing; waits for mutex)", "C0 (holds mutex; waits for full)"]`.
>
> **B. `pc-order-full-trap` (`lock-before-wait`, `N = 2`, `initialItems = 2` pre-filled FULL buffer, `P = 1`, `Q = 1`, `pol = pattern` `P0,P0,P0,C0`) — producer-side order trap on a FULL buffer:**
> `P0` runs its first 3 micro-ops in its locked CS order: `lock(mutex)` (step 1, `mutex = 0`, holder `P0`), then `wait(empty)` (step 2 with `empty = 0` → **BLOCKED on `empty` while holding `mutex`**, `P0.pc` stays at `wait(empty)`), further pattern steps skip blocked `P0`, and at **step 4** `C0` runs `lock(mutex)` and **blocks on `mutex`** held by `P0`. Circular deadlock at **step 4**, cycle `P0 → C0` (`C0 → P0` because consumer `C0` is the process able to `signal(empty)`), `empty = 0`, `full = 2`, `count = 2 = occupancy`, all four Coffman flags `true`. This is the literal textbook sentence "The producer locks the mutex and then waits on `empty`, so it sleeps while holding the key. The consumer, the only one who can free a slot, now waits for that key."

### 7. Dining philosophers

Five philosophers sit around a table with one fork between each pair, so there are five forks. Each one repeats: think, get hungry, pick up both neighbouring forks, eat, put them down. The philosophers are processes and the forks are shared resources, like programs that each need both a scanner and a printer.

Philosophers are numbered `P0` to `P4`. Philosopher `Pi` uses fork `i` (left) and fork `(i+1) mod 5` (right). “mod 5” means that after 4 we return to 0, so `P4` uses forks 4 and 0. Each fork is a mutex.

```text
think()
lock(fork[left])
lock(fork[right])
eat()
unlock(fork[right])
unlock(fork[left])
```

This protects each fork, but suppose everyone picks up the left fork first:

| Step | Action | State |
|---|---|---|
| 1–5 | P0 to P4 each take their left fork | Every fork has an owner |
| 6 | P0 wants fork 1 | Blocked: held by P1 |
| 7 | P1 wants fork 2 | Blocked: held by P2 |
| 8 | P2 wants fork 3 | Blocked: held by P3 |
| 9 | P3 wants fork 4 | Blocked: held by P4 |
| 10 | P4 wants fork 0 | Blocked: held by P0. Deadlock |

> **Why the handout table says steps 1–10 and the simulator says deadlock at step 15 (exact 15 micro-step vs 10 macro-row mapping):**
> The handout's 10-row table lists **only the `lock` statements** — it omits the `think()` rows that precede them and counts each `lock` attempt as one macro-row. In the simulator's `dp-naive` preset (`n = 5`, `strategy = naive`, `pol = rr` round-robin every micro-step, `work = 1`):
>
> | Engine micro-step(s) | Who runs | Instruction | Resulting fork/lock state |
> |---|---|---|---|
> | 1–5 | `Ph0, Ph1, Ph2, Ph3, Ph4` (one each in RR order) | `think` (`work`, 1 tick) | All 5 forks still free (`value = 1`), `meals = [0,0,0,0,0]` |
> | 6–10 | `Ph0, Ph1, Ph2, Ph3, Ph4` | `lock(Lᵢ)` = `lock(fork i)` | Steps 6,7,8,9,10 give `Ph0`→`fork 0`, `Ph1`→`fork 1`, `Ph2`→`fork 2`, `Ph3`→`fork 3`, `Ph4`→`fork 4`: **all 5 forks held** (= handout row 1–5) |
> | 11 | `Ph0` | `lock(R₀)` = `lock(fork 1)` | **BLOCKED**: `fork 1` held by `Ph1` (= handout row 6; `WFG`: `Ph0 → Ph1`) |
> | 12 | `Ph1` | `lock(R₁)` = `lock(fork 2)` | **BLOCKED**: held by `Ph2` (= handout row 7; `Ph1 → Ph2`) |
> | 13 | `Ph2` | `lock(R₂)` = `lock(fork 3)` | **BLOCKED**: held by `Ph3` (= handout row 8; `Ph2 → Ph3`) |
> | 14 | `Ph3` | `lock(R₃)` = `lock(fork 4)` | **BLOCKED**: held by `Ph4` (= handout row 9; `Ph3 → Ph4`) |
> | 15 | `Ph4` | `lock(R₄)` = `lock(fork 0)` | **BLOCKED**: held by `Ph0` → **DEADLOCK first detected at engine step 15** (= handout row 10), cycle `Ph0 → Ph1 → Ph2 → Ph3 → Ph4 → Ph0` |
>
> At step 15: `isDeadlock = true`, `deadlockKind = 'circular'`, `coffman = {me: true, hw: true, np: true, cw: true, allFour: true}`, and **0 meals eaten** (`cycles = [0,0,0,0,0]`). Because a blocked process stays blocked on subsequent scheduler turns, `step()` returns `ok: false` once every philosopher is blocked (`all blocked`), which is why `run(200)` stops at `step = 15` rather than advancing empty ticks.

### 8. Deadlock

A deadlock is a group of processes in which each waits for something that only another member of the group can release. All four Coffman conditions must be true together, so breaking any one prevents deadlock.

| Condition | Meaning | At the table |
|---|---|---|
| Mutual exclusion | A resource has one user at a time | A fork has one holder |
| Hold and wait | Hold one while asking for more | Holds left, wants right |
| No preemption | Cannot be taken away by force | Nobody snatches a fork |
| Circular wait | Waiting forms a circle | `P0→P1→P2→P3→P4→P0` |

#### Remedies

| Remedy | How it works | Breaks |
|---|---|---|
| Resource ordering | Always take the lower-numbered fork first. `P4` takes fork `0` before fork `4`. | Circular wait |
| Waiter (semaphore = 4) | At most four philosophers may try for forks, so at least one can get both. | Circular wait |
| Both or neither | Under one mutex, take both forks only if both are free; otherwise wait. | Hold and wait |
| Odd/even rule | Odd philosophers take left first; even ones take right first. | Circular wait |

> **Engine parity convention note (handout 1-based words vs 0-based indices):**
> In the handout prose "Odd philosophers take left first; even ones take right first" uses everyday names `P1` (1st philosopher) and `P2` (2nd philosopher). Our `asym` strategy is defined explicitly on **0-based process ids**: odd `i` (`Ph1`, `Ph3`) takes `Lᵢ` first, even `i` (`Ph0`, `Ph2`, `Ph4`) takes `Rᵢ` first. Both conventions are the same odd/even rule once you state which numbering is used; we document `0`-based parity explicitly so `asym` is never ambiguous.
>
> **Post-test Q7 check:** `hier` (resource ordering) always locks the numerically smaller fork id first. For `Ph4` with `n = 5`, `{L₄, R₄} = {4, 0}` and `min(4, 0) = 0`, so `Ph4` executes `lock(fork 0)` **before** `lock(fork 4)` — exact answer **B**. You can verify by filtering the trace by process `Ph4` on preset `dp-hier` ("Remedy: Resource ordering (hierarchy, lower fork first)"): the first fork lock row is `fork 0`, the second is `fork 4`.

#### Deadlock detection algorithm used by the simulator (step by step)

1. Build the **wait-for graph** `WFG` over non-completed process ids: for each `blocked` process `p`:
   - If `p.blockedOn` is a semaphore name `s`: edges `p → h` for every holder `h` currently in `s.holders` (for a mutex/fork, `h` is the owner who can `unlock`); for a counting semaphore with no holders, edges `p → q` for every non-blocked (runnable) process `q` capable of executing `signal(s)` on its remaining program (excluding processes blocked on `s` themselves).
   - If `p.blockedOn === 'cv:both'`: edges to processes currently holding any `fork` semaphore (since a `relboth` by any fork holder triggers CV wakeup/broadcast).
2. Extract a directed simple cycle from `WFG` using depth-first search with colours (`white/grey/black`) and parent stack reconstruction among `blocked` vertices → `deadlockCycle` (ordered pid list, displayed in the UI as `Ph0 → Ph1 → … → Ph0` and highlighted on the SVG ring).
3. Independently compute `stalledIds`: if `isDeadlock` holds, `stalledIds` collects processes on the cycle plus processes blocked on a semaphore whose only potential signallers are themselves stalled, so secondary victims (like `P1` queued behind deadlocked `P0` on `mutex` in `pc-dead`) are visible even though they are not part of the minimal cycle.
4. Evaluate `coffman` from live state each micro-step (see formulas above). Never infer deadlock merely from "all processes are blocked": distinguish `circular`, `no-progress-stall`, and `systemStall` (`Q = 0` full buffer).

### 9. Starvation

Starvation means one process waits indefinitely while others keep making progress. The system is not stuck; it is unfair.

Example: use “both or neither”. `P1` shares one fork with `P0` and the other with `P2`. `P0` starts eating, then `P2` starts before `P0` finishes. `P0` eats again before `P2` finishes, and so on. One of `P1`’s forks is always busy, so `P1` never eats.

Remedies: serve waiting philosophers in arrival order (FIFO), or use aging: the longer someone waits, the higher their priority, until neighbours must let them go first. Note that preventing deadlock does not automatically prevent starvation.

A related problem is livelock: processes stay busy but achieve nothing, like two people in a corridor who keep stepping the same way. For example, all philosophers take the left fork, put it down, and retry in step.

> **Three verified ways to starve a process in the simulator (and how each is cured):**
>
> | Mechanism | Preset and exact numbers | Why it happens | Verified live cure (no reset) |
> |---|---|---|---|
> | **CPU scheduling starvation** (`pol: 'starve'`) | `pc-starve` (victim id `2` = `C0` with `P = 2`, `Q = 2`): baseline runs to step **300**, first `starve` at **step 266**, cycles `[6, 6, 0, 10]`, Jain `J = 0.7035`, `C0` in `starvationOngoing`. `dp-starve` (`hier`, victim `2` = `Ph2`): baseline runs to step **300**, first `starve` at **step 154**, cycles `[10, 11, 0, 10, 10]`, `J = 0.7986`, `Ph2` in `starvationOngoing` | Adversarial scheduler simply never picks `victim` while any non-victim can run; semaphores and mutexes work perfectly (`coffman.cw = false`, `isDeadlock = false`) | `pc-starve` → live `pol: 'rr'` + 300 steps → end step 600, `starvationOngoing = {}`, cycles `[12, 11, 6, 16]`, `C0` now at 6 cycles, 0 new failures (`failLog` stays 1), `J` rises to `0.9089`. `dp-starve` → live `pol: 'longest'` + 300 steps → end step 600, `starvationOngoing = {}`, cycles `[19, 19, 8, 19, 18]`, `J = 0.9366` |
> | **Semaphore queue barging / LIFO wakeup** (`wakePolicy: 'lifo'`) | `pc-lifo-starve` (`N = 1`, `P = 5`, `Q = 1`, `pol = random`, `seed = 4`, `wakePolicy = lifo`): baseline runs to step **500**; first `starve` at **step 322** (`P0, P3, P4`); at step 500 cycles = `[0, 8, 11, 0, 0, 18]` (`P0, P3, P4` still at 0!), `J = 0.4483`, 3 failure events | New arrivals on `empty` jump to the front of the LIFO queue ahead of an old producer who has waited longest | Switch `wakePolicy` live to `'fifo'` + 300 steps → end step **800**, `starvationOngoing = {}`, cycles = `[3, 10, 13, 2, 2, 30]` (every previously starved producer has now eaten; 1 additional starvation event is logged during the transition drain before `recoveredStep` is marked, so `failLog` total = 4). `S.starved` history retains `firstStep: 322` plus `recoveredStep` |
> | **CV barging in `both-or-neither` under time slices** (`fairness: 'none'`) | `dp-starve-both-intrinsic` (`pol = timeslice`, `quantum = 12`, `fairness = 'none'`): baseline runs to step **350**, first `starve` at **step 249** (`Ph1` and `Ph4`), meals at step 350 = `[15, 0, 7, 6, 0]`, `J = 0.5058`, `isDeadlock = false` | When one neighbour releases forks and signals `both_cv`, the woken philosopher becomes `ready`, but its *other* neighbour grabs `table_mutex` first on its time slice and re-takes the forks before the woken philosopher runs | Switch `fairness` live to `'fifo'` + 300 steps → end step **650**, `starvationOngoing = {}`, meals become `[19, 5, 12, 11, 5]` (`Ph1` 0→5 meals, `Ph4` 0→5 meals; `J` rises from 0.5058 to 0.80; 0 new failures). Historical `S.starved[1].firstStep` and `S.starved[4].firstStep` (keyed by numeric process id) stay `249` with `recoveredStep` recorded. Preset `dp-starve-recovery-script` **already runs this two-phase recovery in its preset script** (`run 350` → live `fairness: 'fifo'` → `run 600`), so clicking **Run preset sequence** immediately after loading the preset (from step 0; note `Run preset sequence` continues from the *current* state rather than resetting first) finishes at **step 950** with `starvationOngoing = {}` and meals `[24, 10, 16, 16, 9]` (and 2 historical `starve` events from step 249) |
> | **Livelock (contrast with starvation)** | `dp-live` (`try-lock`, `pol = rr`, `work = 1`): baseline runs 200 steps; `live` first detected at **step 120** (`liveWindow = max(100, 12·5·(1+1)) = 120`), `S.live = true` at step 200, meals `[0,0,0,0,0]`, `tryFails = 40`, `coffman` = `{me: true, hw: false, np: false, cw: false, allFour: false}` | Everyone grabs left fork on their RR slot, fails right fork, releases left, backs off, and re-acquires left on the next RR pass in perfect deterministic lockstep — all **runnable** (nobody blocked!). `np` and `hw` are false because failed `trylock` releases `L` voluntarily | Switch `pol` live to `'random'` (seed 5) + 300 steps: breaks lockstep symmetry; ends at **step 500** with `S.live = false`, meals = `[5, 4, 4, 3, 2]`, 0 new failures (`failLog` stays 1), `J` rises to 0.9257; `livelockInfo.firstStep` stays `120` historically. Preset `dp-live-scripted` **already includes this cure in its script** (`run 180` → live `{pol:'random', seed:11}` → `run 600`), so clicking "Run preset sequence" immediately after loading it (from step 0) ends at **step 780** with meals `[7, 8, 6, 9, 7]`, `S.live = false`, and historical `livelockInfo.firstStep = 120` |

### 10. Telling the failures apart

| Failure | What you see | Question to ask | Typical remedy |
|---|---|---|---|
| Race condition | Wrong or changing results | Did two processes use shared data at once? | Mutex |
| Deadlock | A group is permanently blocked | Who is waiting for whom? Is there a circle? | Fix the order; break a Coffman condition |
| Starvation | Others progress, one does not | Is someone always being overtaken? | FIFO queue or aging |
| Overflow / underflow | Buffer limits are broken | Was fullness or emptiness checked? | `empty` and `full` semaphores |

#### Complete comparison table including livelock and system stall

| Phenomenon | Process states (`p.state`) | Are cycles completing? | `isDeadlock` | `S.live` | `starvationOngoing` | `coffman` typical | Prediction category | Primary remedy |
|---|---|---|---|---|---|---|---|---|
| **Race condition** | `running`/`ready` (not stuck) | Yes (but wrong data!) | `false` | `false` | `{}` | `me` false during overlap, others vary | `race` (`mutex`, `lost`, `overwrite`, `fork-race`) | Enable `mutex` / fork locks |
| **Overflow / underflow** | Running through CS unguarded | Yes | `false` | `false` | `{}` | `me` may be true | `buffer` (`overflow`, `underflow`) | Enable `empty` and `full` |
| **Circular deadlock** | All cycle members `blocked` (others may also be `blocked`) | **No** | `true` (`deadlockKind: 'circular'`, non-null `deadlockCycle`) | `false` | `{}` (starvation is suppressed for processes inside deadlock cycle `D`) | **All 4 `true`** | `deadlock` (`dead`) | Break `CW` (ordering, `room`, odd/even) or `HW` (both-or-neither) or `NP` (try-lock) — usually needs **reset** once circular hold-and-wait has formed if held locks cannot be preempted |
| **Non-circular permanent stall (missing signal)** | All unfinished processes `blocked` on sems nobody can signal | **No** | `true` (`deadlockKind: 'no-progress-stall'`, `deadlockCycle: null`) | `false` | `{}` | `cw: false`, others per locks | `deadlock` (`dead`) | Restore missing `signal` (reset with fixed protocol; enabling a semaphore alone cannot invent past omitted signals) |
| **Buffer full, `Q = 0` consumers (`systemStall`)** | Producer(s) `blocked` on `empty`, **0 consumers exist** | **No** | **`false`** | `false` | `{}` | `cw: false` | `none` (safe: `empty` did its job preventing overflow! Post-test Q4) | Add consumers (`Q ≥ 1`) or raise `N` via **Apply parameters & Reset** (clean reload) |
| **Starvation** | Victim `ready`/`running`-deprived **or** `blocked` on contended sem/CV; others `ready`/`running`/`completed` | **Yes** (others progress) | `false` | `false` | Non-empty (`{pid: true}`) | Usually `cw: false` | `starvation` (`starve`) | FIFO wakeup, `fairness: fifo`/`aging`, fair CPU scheduler (`rr`/`longest`) — works **live** |
| **Livelock** | All involved processes **runnable** (`ready`/`running`), **none blocked** | **No** | `false` | **`true`** | `{}` (system not progressing) | `np: false`, `cw: false` (in `try-lock`) | `livelock` (`live`) | Randomised backoff / random scheduler (`pol: 'random'`) — works **live** |

Notice the diagnostic power of combining columns: **"nobody running" + `isDeadlock = false`** points to `systemStall` (configuration lacks a consumer role); **"everyone running + zero cycles"** is **livelock**, not starvation; **"others progressing + one left behind"** is **starvation**, not deadlock.

### 11. Before you open the simulator

The three controls are: turning the mutex on or off, turning semaphores on or off, and choosing the execution order (step by step or random). A disabled lock or semaphore lets every process pass without waiting. At each step, look at semaphore values, buffer contents, fork owners and the blocked list.

For each experiment, predict first, then run it.

| Experiment | What to look for |
|---|---|
| Buffer with mutex off; 2 producers, switching between them | Lost or overwritten items |
| Semaphores off; run only the producer | Overflow |
| `lock mutex` before `wait(empty)`; fill the buffer | Deadlock |
| Everyone takes the left fork in turn | Circular wait |
| Same order with resource ordering on | At least one philosopher eats |
| Alternate `P0` and `P2` so their meals overlap | `P1` starves |
| Repeat with aging or FIFO | `P1` eventually eats |

> **Mapping the handout §11 table to the 30 simulator presets (all verified against `expect` checks):**
>
> | Handout §11 row | Preset key (exact dropdown `title` in quotes) | Verified baseline result (exact engine run) | Remedy button behaviour (verified) |
> |---|---|---|---|
> | 1. Buffer with mutex off; 2 producers, switching between them | `pc-11-2prod` ("§11.1 Two producers switching between them (mutex off)") and `pc-race` ("Race condition: mutex disabled") | `pc-11-2prod` (`N=4, P=2, Q=0`, mutex off, `empty`/`full` on): first `mutex` overlap at **step 6**, **8** failure events by end step **56** (`lostStores = 4`, overwrites = 2, mutex overlap failures = 2), `count = 2`, `occupancy = 2`, `full = 4` (signalled 4 times, 2 items lost/overwritten!), `empty = 0`; ends in `systemStall` (`buffer-full-no-consumer`), `isDeadlock = false`. `pc-race` (`N=3, P=2, Q=2`, mutex off, `empty`/`full` on, `pol = rr`, 200 steps): first `mutex` at **step 8**, **21** failure events (`lostStores = 4`, overwrites = 1, underflows = 1), `count = 1` vs `occupancy = 2`, `count-match` broken, `coffman.me = false` | `pc-11-2prod` uses **`remedyReset {mutexEnabled: true}`**: reloads from step 0 with mutex ON and runs up to 300 steps → stops early at step **56** (all producers cleanly blocked on `empty` with `Q = 0`) with **0 failures**, `count = 4 = occupancy`, `full = 4`, `empty = 0`. `pc-race` uses **live `remedyPatch {mutexEnabled: true}`** at step 200: **0 new failure events** after step 200 (`failLog` stays 21), pre-existing overlap drains with last `mutex-owner` bad at **step 215** (no new multi-holder forms afterwards) and clean `mutex` ownership through step 500; cycles become `[10, 9, 9, 9]`. `count` and cumulative historical counters keep their inherited offset/history |
> | 2. Semaphores off; run only the producer | `pc-overflow` ("§11.2 Semaphores off; run only the producer → Overflow") and `pc-buf` ("Overflow and underflow: semaphores disabled") | `pc-overflow` (`N = 3, P = 1, Q = 0`, `emptyEnabled: false`, `full` and `mutex` on, 120 steps): first `overflow` at **step 44** (4th item wraps `in` to 0 and overwrites unread item `#1`), **6** failure events (all 6 `overflow`/`overwrites`), `underflows = 0`, `count = 9`, `occupancy = 3`, `empty = 3` (stale!), `full = 9` (`mutex` on so `count` updates are serialized with placement inside each CS → `count` equals total placed = 9, while physical slots still hold 3). `pc-buf` (`N = 2, P = 3, Q = 1`, `empty` and `full` off, `mutex` ON, 300 steps): first failure is `underflow` at **step 13**, **11** failure events (`overflows = 10`, `overwrites = 10`, `underflows = 1`), `count = 10`, `occupancy = 2` | `pc-overflow` uses **live `remedyPatch {emptyEnabled: true}`** (deliberate stale-counter demonstration): `empty` resumes from stale value **3** even though all 3 slots are full, so **4 more transient overflows** occur (last overflow at **step 161**) while three subsequent `wait(empty)` calls consume the 3 stale permits and bring `empty` down to `0`; then `P0` blocks on `empty` and run stops at **step 171** with `failsTotal = 10`, `count = 13`, `occupancy = 3`, `isDeadlock = false`. Clean reload (Reset with `empty` on, `empty = 3` initial and `count = 0`) gives 0 overflows and stops cleanly after 3 items. `pc-buf` uses **`remedyReset {emptyEnabled: true, fullEnabled: true, mutexEnabled: true}`** → 300 clean steps with **0 failures** (cycles `[4, 4, 4, 10]`) |
> | 3. `lock mutex` before `wait(empty)`; fill the buffer | `pc-dead` ("Deadlock: lock(mutex) taken before wait(empty/full)") and `pc-order-full-trap` ("§11.3 Order trap on a FULL buffer (pre-filled, manual 4 steps)") | `pc-dead` (`N = 2, P = 2, Q = 1`, `pol = rr`): consumer-side trap on empty buffer — `C0` locks `mutex` at step 3, producers block on `mutex` at steps 4–5, `C0` blocks on `wait(full)` holding `mutex` at **step 6** → circular deadlock `P0 → C0` (all 3 stalled incl. `P1`), `count = 0 = occupancy`, all 4 Coffman `true`. `pc-order-full-trap` (`N = 2`, `initialItems = 2`, pattern `P0,P0,P0,C0`): producer-side trap on full buffer — `P0` holds `mutex` and blocks on `empty = 0`, `C0` blocks on `mutex` → circular deadlock at **step 4**, cycle `P0 → C0`, `empty = 0, full = 2, count = 2 = occupancy`, all 4 Coffman `true` | Both use **`remedyReset {protocol: 'standard'}`**: reloads from step 0 with `protocol = standard` (`wait` before `lock`) and runs up to 300 steps → **0 failures, 0 deadlock** (`pc-dead` → cycles `[6, 6, 10]`; `pc-order-full-trap` → cycles `[11, 11]` with `count = 1 = occupancy`) |
> | 4. Everyone takes the left fork in turn | `dp-naive` ("Deadlock: everyone takes left fork first (naive)") | `n = 5`, `strategy = naive`, `pol = rr`, `work = 1`: circular deadlock at **engine step 15** (5 `think` steps 1–5 + 5 left-fork locks steps 6–10 + 5 right-fork blocks steps 11–15), cycle `Ph0 → Ph1 → Ph2 → Ph3 → Ph4 → Ph0`, `WFG` edges `{Ph0:[Ph1], Ph1:[Ph2], Ph2:[Ph3], Ph3:[Ph4], Ph4:[Ph0]}`, meals `[0,0,0,0,0]`, all 4 Coffman `true` | `dp-naive` uses **`remedyReset {strategy: 'hier'}`**: reloads clean from step 0 with Resource ordering (`hier`) and runs 300 steps → **0 failures, 0 deadlock**, meals = **`[8, 8, 9, 9, 7]`** (41 total meals), `J = 0.9917`. The other three remedies (`waiter`, `both`, `asym`) are separate presets in `dp-remedies` — see below. Note: switching only `pol` live to `random` delays naive deadlock but does **not** eliminate it |
> | 5. Same order with resource ordering on | `dp-left-cycle-free-hier` ("§11.5 Same order with resource ordering on → at least one eats") and `dp-hier` ("Remedy: Resource ordering (hierarchy, lower fork first)") | `dp-left-cycle-free-hier` (`hier`, `n = 5`, `pol = rr`, 120 steps): **0 failures, 0 deadlock**, meals `[3, 3, 3, 4, 2]` (at least one — in fact **all five** — eat), `J = 0.9574`. `dp-hier` (`hier`, `n = 5`, `pol = random`, 500 steps): 0 failures, 0 deadlock, meals `[11, 12, 14, 19, 13]`, `J = 0.9608` | Already remedied (`remedyPatch` keeps locks on: `{locksEnabled: true}` for `dp-left-cycle-free-hier` → step **420** meals `[11, 12, 12, 12, 11]`; `{locksEnabled: true, pol: 'rr'}` for `dp-hier` → step **800** meals `[20, 21, 22, 28, 21]` — both with 0 failures). `Ph4` locks `fork 0` before `fork 4` (Post-test Q7 = B) |
> | 6. Alternate `P0` and `P2` so their meals overlap | `dp-starve-both-intrinsic` ("Starvation despite fair-looking protocol: barging on both-or-neither") — models the neighbour-overtaking structure on `Ph1` whose two neighbours are `Ph0` and `Ph2` (= handout `P1` caught between handout `P0` and `P2`), though its concrete interleaving is driven by `timeslice` barging rather than literally alternating only two philosophers | `both-or-neither`, `pol = timeslice`, `quantum = 12`, `fairness = 'none'`, baseline 350 steps: first `starve` at **step 249** on **`Ph1` and `Ph4`**, meals `[15, 0, 7, 6, 0]`, `J = 0.5058`, `isDeadlock = false`, `starvationOngoing = {1: true, 4: true}` | **Live `remedyPatch {fairness: 'fifo'}`** (no reset!): + 300 steps → end step **650**, `starvationOngoing` **empty**, meals **`[19, 5, 12, 11, 5]`** (`Ph1` and `Ph4` both eat!), `J` rises to `0.80`, 0 new failures. Historical `S.starved[1]` and `S.starved[4]` keep `firstStep: 249` and gain `recoveredStep` |
> | 7. Repeat with aging or FIFO | `dp-starve-recovery-script` (scripted FIFO recovery) and `pc-lifo-starve` (FIFO wakeup queue) | `dp-starve-recovery-script` script is `[run 350 under fairness 'none' (starve at 249), live {fairness:'fifo'}, run 600]` → clicking "Run preset sequence" right after loading from step 0 finishes at **step 950** with `starvationOngoing` empty and meals `[24, 10, 16, 16, 9]` (and 2 historical `starve` failures at step 249). `pc-lifo-starve` baseline to step 500: `starve` at 322 on `P0, P3, P4`, cycles `[0, 8, 11, 0, 0, 18]` | `pc-lifo-starve` uses **live `remedyPatch {wakePolicy: 'fifo'}`** → by step 800 `starvationOngoing` is empty and all producers have eaten (`cycles = [3, 10, 13, 2, 2, 30]`). `dp-starve` demonstrates **CPU aging** (`pol: 'longest'`) curing `Ph2` starvation live (`starve` at 154 → cured by step 600). Handout §11 row 6 note: handout `P1` = simulator `Ph1` (0-based id `1`), whose two neighbours are indeed `Ph0` and `Ph2` — exactly matching handout §9 text ("P1 shares one fork with P0 and the other with P2")! |

#### Complete catalogue of all 30 presets (exact keys and `<optgroup>` groups in the Scenario dropdown)

The Scenario dropdown contains **exactly 30 presets** in **5 `<optgroup>` groups** (group keys and labels from `scenarios.js` `GROUPS`; note `GROUPS` objects use property `key`, not `id`). All 5 groups are visible in the dropdown regardless of which problem tab is active, and choosing a preset from another group automatically switches the problem tab (`loadScenario` switches PC↔DP to match `sc.config.problem`).

> **How `runSteps` and early stops work (`eng.run(maxSteps, opts)`):** `runSteps` is the **requested micro-step budget** passed to `eng.run`. Inside `eng.run`'s loop, after running `maxSteps` micro-steps it stops *immediately* if (a) `step()` returns `ok: false` — which happens when **no runnable process remains** (`chooseRunnable()` returns `null`: all non-completed processes are `blocked` or `completed`, i.e. deadlock, no-progress stall, or expected resource-exhaustion stall), or (b) `maxCycles > 0` and every process is `completed` (`completedAll`), or (c) an explicit `opts.stopOnFailure` / `stopOnDeadlock` / `stopOnStarvation` / `stopOnLive` flag is set (`runScenarioScript` does **not** set these — it stops on failure only indirectly if that failure causes no runnable process to remain). Consequently, the exact end steps of `Run preset sequence` from step 0 (no `script`) are: `dp-naive` stops at **15** (budget 30 — deadlock leaves 0 runnable processes), `pc-dead` at **6** (budget 40), `pc-order-full-trap` at **4** (budget 10), `pc-nosignal-full` at **27** (budget 100), `pc-nosignal-empty` at **53** (budget 100), `pc-q4` at **41** (budget 80 — expected stall, `isDeadlock = false`), `pc-11-2prod` at **56** (budget 120 — expected stall `buffer-full-no-consumer`), and `pc-completed` at **78** (budget 200 — all processes reached `maxCycles = 3` quota). Presets without a stall, deadlock, or quota run the full budget (`pc-ok` 400, `pc-race` 200, `pc-buf` 300, `pc-s1-*` 19, `pc-overflow` 120, `pc-underflow` 80, `pc-starve` 300, `pc-lifo-starve` 500, `dp-race` 200, `dp-live` 200, `dp-starve` 300, `dp-starve-both-intrinsic` 350, `dp-hier`/`dp-waiter`/`dp-both`/`dp-asym` 500, `dp-waiter-room-off` deadlock stops early at **20** despite budget 40, `dp-left-cycle-free-hier` 120, `dp-n2-asym-posttest` 400). Remedy runs request 300 micro-steps and likewise stop early if a stall/deadlock/quota prevents further progress (`dp-race` remedy stops at step **245**, `pc-overflow` remedy at **171**, `pc-underflow` remedy at **93**).

1. **`pc-core` — "Producer–Consumer: Core Scenarios" (11 presets)**
   - `pc-ok` — Correct protocol (the remedy). `N=3, P=2, Q=2`, all 3 on, `pol=random`, `work=2`, seed `3`, 400 steps → **0 failures, 0 deadlock**, cycles `[7, 7, 7, 6]` (Jain `J = 0.9959`); `count = 2, occupancy = 1` at final snapshot with `count-match` = `'warn'` (amber, because a process is mid-update inside the mutex CS at the snapshot instant). Remedy is live (keeps all 3 enabled); remedy+300 runs to step 700 with still 0 failures and cycles `[13, 12, 12, 12]`.
   - `pc-race` — Race condition: mutex disabled. `mutexEnabled: false`, `pol = rr`, 200 steps → first `mutex` at step 8, 21 failures, `lostStores = 4`, `count = 1` vs `occupancy = 2`. Live remedy `{mutexEnabled: true}`.
   - `pc-s1-race` — Handout §2 six-step race: `count = 5` becomes `4`. `N = 8`, `initialItems = 5`, mutex off, `pol = pattern`, 19 steps → `mutex` overlap at step 9, **`lost` at step 19**, `count = 4`, `occupancy = 5`, `cycles = [0, 0]`, `count-match` = `'bad'`. Suggested prediction `{category: 'race', type: 'lost', step: 19}` → **`confirmed` (exact step)**. Live remedy `{mutexEnabled: true}`: +300 steps → end step 319, **0 new failures** (`failLog` stays 2), `count = 5, occupancy = 6` (the −1 offset inherited from step 19 persists — only Reset clears it).
   - `pc-s1-serial` — S1 solution: serial order gives the correct `count` 5. Same config as `pc-s1-race` but `S1_SERIAL_PAT`: `count` RMW steps are P0 at **14, 15, 16** (`5 → 6`) then C0 at **17, 18, 19** (`6 → 5`) → `count = 5 = occupancy`, **0 `lost` updates** (`lost = 0`), and `count-match` = `'ok'` (all `invariants()` pass!), **yet `failLog.length = 1`** from the `mutex` overlap at step 9. Suggested prediction `{category: 'race', type: 'lost', expect: 'absent', horizon: 19}` → **`confirmed`** ("Zero … failures for 19 steps"). Remedy is `remedyReset` (all three locks/sems on + `standard`, clean 300 steps, 0 failures, cycles `[11, 11]`).
   - `pc-buf` — Overflow and underflow: `empty` and `full` disabled (`mutex` on — shows mutex alone does NOT prevent overflow/underflow!), `N = 2, P = 3, Q = 1`, 300 steps → first failure `underflow` at step 13, first `overflow` at step **48**, **11** failure events total (`failCounts = {underflow: 1, overflow: 10}`), `stats.underflows = 1`, `stats.overflows = 10`, `stats.overwrites = 10` (every overflow also overwrites an unread slot item), `producedItems = 17, removedItems = 5, overwrittenItems = 10` (ledger `0 + 17 − 5 − 10 = 2` = physical occupancy 2), `count = 10` vs `occupancy = 2`, cycles `[6, 5, 5, 6]`, `J = 0.9918`. `remedyReset {emptyEnabled: true, fullEnabled: true, mutexEnabled: true}` → clean 300 steps with **0 failures**, cycles `[4, 4, 4, 10]`.
   - `pc-dead` — Deadlock: `lock(mutex)` before `wait` (`lock-before-wait`, `N = 2, P = 2, Q = 1`, `pol = rr`) → circular deadlock at **step 6**, minimal cycle `S.deadlockInfo.cycle = ['P0', 'C0']` (`S.deadlockCycle = [0, 2]` numeric pids; `C0` holds `mutex` sleeping on `full`, `mutex.queue = ['P0', 'P1']`), while `stalledIds = [0, 1, 2]` (`deadlockInfo.processes = ['P0', 'P1', 'C0']`) also includes `P1` blocked behind `C0` on `mutex`, `cycles = [0, 0, 0]`, `count = 0 = occupancy`, `empty = 2, full = 0`, all 4 Coffman `true` (`coffman` `1111`). `remedyReset {protocol: 'standard'}` → 0 failures, cycles `[6, 6, 10]` at step 300.
   - `pc-nosignal-full` — Forgot `signal(full)` (`protocol = no-signal-full`, `N = 2, P = 1, Q = 1`, all sems on, `pol = rr`) → non-circular permanent stall at **step 27**: `deadlockKind = 'no-progress-stall'`, `isDeadlock = true`, `deadlockCycle = null`, `coffman.cw = false`, `coffman.hw = false`, `C0` blocked on `full = 0`, `P0` blocked on `empty = 0` (both blocked on different semaphores, nobody can signal the other!), `count = 2 = occupancy`, cycles `[2, 0]`, Jain `J = 0.5`. `remedyReset {protocol: 'standard'}` → 0 failures, cycles `[11, 11]`.
   - `pc-nosignal-empty` — Forgot `signal(empty)` (`protocol = no-signal-empty`, `N = 2, P = 1, Q = 1`, all sems on, `pol = rr`) → non-circular permanent stall at **step 53**: `no-progress-stall`, `isDeadlock = true`, `deadlockCycle = null`, `coffman.cw = false`, `empty = 0, full = 0`, **`count = 0 = occupancy` (buffer physically EMPTY yet producer asleep on `empty = 0` because 2 free-slot tokens were never signalled back!)**, cycles `[2, 2]`. `remedyReset {protocol: 'standard'}` → 0 failures.
   - `pc-starve` — Starvation from adversarial CPU policy (`pol = 'starve'`, victim id 2 = `C0`): `starve` at step **266**, 1 failure at step 300, `C0` cycles = 0 while others are `[6, 6, 0, 10]`, `J = 0.7035`, `starvationOngoing = {C0}`. Live `remedyPatch {pol: 'rr'}` cures: 0 new failures (`failLog` stays 1), `C0` recovers at **`recoveredStep = 336`** and reaches 6 cycles by step 600 (`cycles = [12, 11, 6, 16]`, `J = 0.9089`, `starvationOngoing` empty; historical `starved` record `{firstStep: 266, recoveredStep: 336}` remains).
   - `pc-lifo-starve` — Starvation from LIFO wakeup (`N = 1, P = 5, Q = 1`, `pol = random`, `seed = 4`, `wakePolicy = lifo`, `P0`…`P4` producers + `C0` consumer): `starve` first at step **322** (`P0, P3, P4` all first starved at step 322), at step 500 `failLog.length = 3`, cycles `[0, 8, 11, 0, 0, 18]` (`P0, P3, P4` at 0), `starvationOngoing = {P0, P3, P4}`, `J = 0.4483`. Live `remedyPatch {wakePolicy: 'fifo'}` cures ongoing starvation but with a realistic transition nuance: `P0` recovers at step **516**, `P3` at **542**, `P4` at **568**, and meanwhile `P1` (which had lagged near the miss threshold under LIFO) briefly crosses the 24-cycle miss threshold and logs **one** more `starve` event at **step 516** (`failLog.length` goes 3 → **4** at step 516 and stays **4** through step 800), before `P1` also recovers at step **595**. By **step 800**, `starvationOngoing` is **empty**, all 4 records in `S.starved` (`P0, P1, P3, P4`) have `recoveredStep` set (`{0:516, 1:595, 3:542, 4:568}`), and cycles are `[3, 10, 13, 2, 2, 30]` — every producer has eaten! Historical `S.starved` records persist as proof that starvation happened before the remedy.
   - `pc-completed` — Finite quota & `Completed` lifecycle state (`maxCycles = 3`, `N = 2, P = 1, Q = 1`, all on, `pol = rr`): all processes reach `state = 'completed'` at **step 78** with `cycles = [3, 3]`, `count = 0 = occupancy`, `empty = 2`, `full = 0`, **0 failures, `isDeadlock = false`**, `completedAll = true`. Demonstrates `Completed` is distinct from `Blocked`/deadlock. `remedyReset {maxCycles: 0}` restores infinite looping.

2. **`dp-core` — "Dining Philosophers: Failures & Fairness" (7 presets)**
   - `dp-naive` — Naive left-first circular deadlock at **step 15** (`pol = rr`, `work = 1`, `n = 5`), meals `[0,0,0,0,0]`, all 4 Coffman `true`. `remedyReset {strategy: 'hier'}` → meals `[8, 8, 9, 9, 7]` at step 300, 0 failures.
   - `dp-race` — Fork locks disabled (`naive`, `locksEnabled = false`, `pol = rr`, `work = 3`): first `fork-race` at **step 21**, **20** failure events by step 200, `forkViolations = 20`, `fork-unique` invariant `'bad'`, `coffman.me = false`, meals `[3,3,3,3,3]` (shared-fork overlap measured via `holders`). Live `remedyPatch {locksEnabled: true}` (at step 200): **0 new `fork-race` failure events** after step 200 (`failLog` stays at 20 from step 201 through 244!); pre-existing double-held forks drain so `fork-unique` invariant turns green (`ok`) from **step 210** onward, but naive hold-and-wait still produces **circular deadlock at step 245** (`deadlockCycle` = 5-cycle, `cycles = [4,4,4,4,4]`, `isDeadlock = true`), and that deadlock logs **one `dead` failure event** bringing `failLog.length` from 20 to **21** (`deltaFails = 1`). Also our clean `partial` prediction demo. (`locksEnabled` re-enabled at *other* steps gives different interleavings: at step 0 → deadlock at step 25; at step 50 → deadlock at step 80; at step 21 → survives past step 5000 deadlock-free because the uneven fork-holding alignment breaks symmetry — a great lesson that *when* you intervene matters!)
   - `dp-live` — `try-lock` + back-off livelock (`try-lock`, `pol = rr`, `work = 1`): `live` at **step 120**, `S.live = true` at step 200, `cycles = [0,0,0,0,0]`, `tryFails = 40`, `isDeadlock = false`, `coffman` flags `me = true, hw = false, np = false, cw = false`. Live `remedyPatch {pol: 'random', seed: 5}` (applied at step 200) → first meal completes at **step 213**, at step 500 `S.live = false` (while historical `livelockInfo.firstStep` stays `120`), meals `[5, 4, 4, 3, 2]`, `failLog.length` still `1`, `isDeadlock = false`.
   - `dp-live-scripted` — Scripted livelock → live recovery (`script`: run 180 under `rr` → live `{pol: 'random', seed: 11}` → run 600): baseline preset sequence ends at **step 780** with `live = false`, historical `livelockInfo.firstStep = 120`, `failLog.length = 1` (the single historical livelock detection), meals `[7, 8, 6, 9, 7]`. Shows historical vs ongoing livelock state cleanly. `remedyPatch {pol: 'random', seed: 11}`.
   - `dp-starve` — Deadlock-free `hier` starved by unfair CPU (`pol = 'starve'`, victim 2 = `Ph2`): `starve` at **step 154**, `cycles = [10, 11, 0, 10, 10]` at step 300 (`J = 0.7986`). Live `remedyPatch {pol: 'longest'}` → `Ph2` recovers at **`recoveredStep = 326`** (`missedAtRecovery` reset to 0) → step 600 `starvationOngoing` empty, meals `[19, 19, 8, 19, 18]`, `J = 0.9366`, `failLog` stays 1.
   - `dp-starve-both-intrinsic` — Intrinsic barging starvation in `both-or-neither` under `timeslice` (`quantum = 12`, `fairness = 'none'`): `starve` at **step 249** (`Ph1, Ph4`), meals `[15, 0, 7, 6, 0]` at step 350, `isDeadlock = false`, `J = 0.5058`. Live `remedyPatch {fairness: 'fifo'}` → `Ph1` recovers at **`recoveredStep = 369`** and `Ph4` at **`recoveredStep = 377`** → step 650 meals `[19, 5, 12, 11, 5]`, `starvationOngoing` empty, `failLog` stays 2, `J = 0.8`.
   - `dp-starve-recovery-script` — Scripted starvation → FIFO cure (`script`: run 350 → live `{fairness: 'fifo'}` → run 600): finishes at **step 950** with `starvationOngoing` empty, meals `[24, 10, 16, 16, 9]`, `S.starved` history under keys `'1'` (`Ph1`) and `'4'` (`Ph4`) with `{firstStep: 249, recoveredStep: 369, missedAtRecovery: 0}` and `{firstStep: 249, recoveredStep: 377, missedAtRecovery: 0}` respectively, `failLog.length = 2` (all historical). `remedyPatch {fairness: 'fifo'}`.

3. **`handout-11` — "Handout §11 Guided Table Experiments" (6 presets)**
   - `pc-11-2prod` — §11 row 1 two producers switching (`N = 4, P = 2, Q = 0`, mutex off): `mutex` at step 6, 8 failures by step 56, `lost = 4`, overwrites = 2, `count = 2, occupancy = 2`, then `buffer-full-no-consumer` stall. Suggested prediction `{category: 'race', type: 'lost'}` → `confirmed`. `remedyReset {mutexEnabled: true}` → step 56 clean stall with `count = 4 = occupancy`, 0 failures.
   - `pc-overflow` — §11 row 2 semaphores (`empty`) off, only producer (`N = 3, P = 1, Q = 0`, `emptyEnabled: false`): `overflow` at **step 44**, 6 failures by step 120, `count = 9, occupancy = 3`, `empty = 3`, `full = 9`. Suggested prediction `{category: 'buffer', type: 'overflow', step: 44}` → `confirmed` exact step. Live `remedyPatch {emptyEnabled: true}` demonstrates stale-counter transient overflows: because `empty.value` was never decremented while disabled (stayed at `3`) and at step 120 `P0` is *already past* `wait(empty)` inside its CS, `P0` still overflows once in its current cycle (`put` at **step 122**, overflow #7, `empty` still 3), then passes `wait(empty)` three more times (`3→2` at 132, `2→1` at 145, `1→0` at 158) with overflows at **steps 135, 148, 161** (overflows #8, #9, #10), and finally blocks on `wait(empty)` at **step 171** (`empty = 0, full = 13, count = 13, occ = 3`, `empty.queue = [P0]`, `fails = 10` = `6 + 4`, `isDeadlock = false`, `systemStall = buffer-full-no-consumer`, broken `severity === 'bad'` invariants = `count-match` and cumulative `pc-safety-theorem`).
   - `pc-underflow` — `full` semaphore disabled (`N = 3, P = 0, Q = 2`, `fullEnabled: false`, `empty` and `mutex` on): `underflow` at **step 6**, **7** failures by step **80**, `underflows = 7`, `overflows = 0`, `count = −6` vs `occupancy = 0`, `empty` inflated to **9** (every underflowing consumer still called `signal(empty)`!). Suggested prediction `{category: 'buffer', type: 'underflow'}` → `confirmed` at step 6. Live `remedyPatch {fullEnabled: true}`: **0 new failures** (`failLog` stays 7), stops at **step 93** with both consumers blocked on `wait(full)` (`full = 0`, `full.queue = [C1, C0]`). Exact transition: at step 80 `C0` was already at `pc = 4` (`pl 4`, *past* `get` — it took its slot before step 80!) and `C1` was already at `pc = 11` (`consume`) — both had passed `wait(full)` while it was disabled. Re-enabling `full` cannot retroactively block processes already past `wait(full)`; those two in-flight cycles simply finish: `C1` blocks on `wait(full)` at step **85**, and `C0` finishes its remaining `out`/`count` updates (`count` moves from inherited `−6` to `−7` at step 88, purely local register + `st` — **no new `get`, hence no new `underflow` event**) and blocks on `wait(full)` at step **93** (`empty` rises to 10 from their `signal(empty)` calls). `count` stays historically offset (`count-match` remains `'bad'` until Reset). Also `overflows = 0` throughout.
   - `pc-q4` — Post-test Q4 (`N = 3, P = 1, Q = 0`, all sems on, `standard`, `pol = rr`): producer completes 3 items (`full = 3, empty = 0`) and on its 4th `wait(empty)` blocks at **engine step 41** (`cycles = [3]`, `producedItems = 3`, `count = 3 = occupancy`, `overflows = 0`, **0 failures**, `isDeadlock = false`, `systemStall.kind = 'buffer-full-no-consumer'`). Suggested prediction `{category: 'none', horizon: 100}`: note that `eng.run` stops at step 41 (remaining process blocked, nothing else runnable) with 0 failures and `count-match` ok — `checkPrediction` for `category: 'none'` with default `pred.horizon` returns `confirmed` once `S.step >= horizon` **or** `maxCycles > 0` all completed; here horizon is 100 so at step 41 it returns **`correct-so-far`** (`"✓ Correct so far (41/100 steps)"`) because `S.step < 100` and `maxCycles = 0` — an excellent nuance to observe honestly in the UI! `remedyReset {Q: 1}` adds one consumer from clean state → runs full 300 steps, 0 failures, cycles `[11, 11]`.
   - `pc-order-full-trap` — §11 row 3 pre-filled full-buffer order trap (`initialItems = 2`, `pattern` `P0,P0,P0,C0`): circular deadlock at **step 4**, cycle `P0 → C0`, `empty = 0`. `remedyReset {protocol: 'standard'}` → 0 failures at step 300.
   - `dp-left-cycle-free-hier` — §11 row 5 same order with resource ordering on (`hier`, `n = 5`, `pol = rr`, 120 steps): 0 failures, 0 deadlock, meals `[3, 3, 3, 4, 2]` — every philosopher eats (not merely "at least one"), `J = 0.9574`.

4. **`dp-remedies` — "Deadlock Remedies & Negative Controls" (5 presets)**
   - `dp-hier` — Resource ordering (`hier`, `n = 5`, `pol = random`, `seed = 7`, 500 steps): 0 failures, 0 deadlock, meals `[11, 12, 14, 19, 13]`, `J = 0.9608`. `Ph4` locks `fork 0` first.
   - `dp-waiter` — Waiter / room semaphore (`waiter`, `roomEnabled = true`, `room.init = 4 = n − 1`, `n = 5`, `pol = random`, 500 steps): 0 failures, 0 deadlock, meals `[9, 11, 13, 10, 10]`, `J = 0.9839`.
   - `dp-both` — Both or neither (`both-or-neither`, `fairness = 'fifo'`, `n = 5`, `pol = random`, 500 steps): 0 failures, 0 deadlock, **perfectly equal meals `[7, 7, 7, 7, 7]`, Jain `J = 1` (1.00)**. Also demonstrates `cv:both` sleepers (`cvBlocked` array of sleeping pids): philosophers asleep on `cv:both` never hold a fork, and `coffman.cw` stays `false` throughout (`coffman.me = true`, so `allFour` never becomes true; `coffman` code is `1010` at step 500 and `1110` on 99 of the 500 micro-steps when a philosopher that finished eating briefly blocks on `wait(table)` at `pl 5` before `relboth` while still holding its two forks — see `procedure.md` and `analysis.md`).
   - `dp-asym` — Odd/even asymmetric rule (`asym`, 0-based parity, `n = 5`, `pol = random`, 500 steps): 0 failures, 0 deadlock, meals `[11, 13, 14, 15, 16]`, `J = 0.9847`.
   - `dp-waiter-room-off` — Negative control (`waiter` with `roomEnabled = false`, `pol = rr`, `work = 1`): `wait(room)` passes unguarded → circular deadlock at **step 20**, cycle `Ph0 → Ph1 → Ph2 → Ph3 → Ph4 → Ph0`, meals `[0,0,0,0,0]`, all 4 Coffman `true`. `remedyReset {roomEnabled: true}` reloads clean with `room` enabled → 300 steps, **0 failures, 0 deadlock**, meals `[6, 6, 6, 7, 6]`. (Toggling `roomEnabled` on *live* at step 20 cannot wake the 5 processes already asleep on fork semaphores — try `#chk-room` manually to verify!)

5. **`posttest` — "Post-test Exploration Benches" (1 preset)**
   - `dp-n2-asym-posttest` — Interactive bench for Post-test Q6, Q7, Q9 and Exercises S2/S3 (`strategy = 'hier'` initial config, `n = 5`, `pol = random`, 400 steps → 0 failures, 0 deadlock, meals `[8, 10, 13, 14, 9]`; use the **Strategy** dropdown to switch live-in-form to `asym` or `waiter` or `both-or-neither` and click **Apply parameters & Reset**, or toggle `room` / fork locks to test each remedy's mechanism). `remedyPatch {locksEnabled: true, pol: 'rr'}` runs on with 0 failures.

---

### Summary

- Concurrent processes can interleave in any order.
- A mutex answers “who may enter?”; a counting semaphore answers “how many are available?”.
- Race means wrong result, deadlock means a group is stuck, starvation means someone is left out.
- A correct solution must be safe and must also let waiting processes make progress.

---

## Documented assumptions, conventions, and limitations of this simulator

1. **Handout non-negative semaphore convention:** `value(S) ≥ 0` with an explicit wait queue `s.queue`. Textbooks that allow `S < 0` encode `-S` as the number of waiters; in that convention `S = -1` corresponds here to `value = 0, |queue| = 1`. Both represent identical blocking/wakeup behaviour, but numeric readouts differ by `|queue|` when processes are blocked. Post-test Q2 answer B (`value 0`, one process still blocked after `3 → 5 wait → 1 signal`) holds in **both** conventions (`-1` value with 1 waiter in negative convention, explicitly stated in handout "value never goes below 0").
2. **Direct handoff vs. increment-then-compete on `signal`:** when `queue` is non-empty, `signal` wakes a chosen waiter, advances its `pc` past the `wait`, and leaves `value` unchanged. In real OS kernels (e.g., Linux `futex`/mutex handoff, Solaris turnstile handoff) this avoids wakeup barging. Consequence: immediately after a handoff step, `empty + full` or `value` alone does not count the token now "owned" by the newly woken process until it completes its CS; our `sem-conservation` invariant accounts for `waitsPassed` and queue lengths exactly.
3. **Disabled mutex still tracks holders (measurement, not enforcement):** when `mutexEnabled = false`, `wait(mutex)` does **not** decrement `value` (stays 1) and never blocks — it executes `holders.push(p.id)` purely to **measure** whether two processes are inside the critical section together, and logs `mutex` (`fork-race` for fork locks) when `holders.length > 1`. `signal`/`unlock` removes `p` from `holders` and does not change `value` or wake anyone while `s.on === false`. Therefore `value = 1` on a disabled mutex means "lock disabled", not "nobody inside" — always read the **Owner / holders** column and **Process state** alongside `value` (the UI displays `off` badge and amber/red warnings on disabled locks).
4. **Live re-enablement of a mutex drains existing incumbents without handing off early:** if you flip `mutexEnabled` from `false` to `true` at step 200 of `pc-race` while 3 processes are mid-CS (exact `holders = ['C0', 'P0', 'C1']`, `mutex.queue = []`), `updateLive` sets `s.on = true` and `value` becomes `0` because `holders` is non-empty. New `lock` calls now block. Already-inside processes continue and `unlock` one by one; our engine defers handoff to queued waiters while `s.holders.length > 0` after removing the leaver, so a queued waiter is only promoted when the **last** disabled-era incumbent leaves. Hence `mutex-owner` (`holders.length ≤ 1`) can remain `'bad'` for a brief drain window (steps 201–215 in `pc-race`, last bad at step 215) and is clean forever after — with **0 new `mutex` failure events** recorded after step 200. If your teaching goal is "prove zero invariant violations after remedy", use `remedyReset` presets (`pc-11-2prod`, `pc-buf`, `dp-naive`, `dp-waiter-room-off`) which reload cleanly from step 0.
5. **Live toggles are non-retroactive (three distinct non-retroactivities):**
   - *Data values:* re-enabling `mutex` cannot undo a `count` that is already `4` while physical occupancy is `5` (`pc-s1-race` continues from `count = 4`; `pc-safety-theorem` and `lostStores` remain historical). Only **Reset** restores initial state.
   - *Semaphore counters:* re-enabling `empty` after it was disabled does not reset `empty.value` to `N − occupancy`. Because `empty` stayed at its initial `N` while producers filled the buffer unguarded, `empty.value` can exceed the true number of free slots — causing extra transient overflows after re-enablement until enough `wait(empty)` calls by producers consume those stale permits and bring `empty` down into line with physical free slots (`pc-overflow`). Similarly, re-enabling `full` after consumers underflowed restores future blocking only once `full` reaches `0`.
   - *Held resources in a formed circular wait:* enabling `room` or fork locks at runtime cannot release forks already held by philosophers asleep on circular `wait`s (`dp-waiter-room-off` at step 20 cannot be rescued by `roomEnabled: true` live because sleeping processes never re-execute the `wait(room)` line they already passed). Remedies that require processes to *un-acquire* locks (`hier`, `both-or-neither`, `waiter` strategy switch, or clean state) use `remedyReset`. The UI's **Apply live remedy** / **Remedy + 300 steps** buttons and status bar explicitly tell you whether a preset's remedy is a **live state-preserving patch** or a **clean reset reload** and append the preset's explanation.
6. **Atomicity granularity and instruction cost:** semaphore/lock operations (`wait`, `signal`, `lock`=`wait`, `unlock`=`signal`, `try`/`trylock`, `tryboth`, `relboth`) each take **1 micro-step** and cannot be preempted mid-operation (true OS atomicity via kernel/atomic instructions). `think`, `produce`, `eat`, `consume`, and `backoff` are `work` operations taking `work` micro-steps each (`work ∈ 1…6`, default 1). Shared-variable updates `in`, `out`, `count` are **never atomic in source** — each compiles to `ld` (read memory into local register `p.t`), local `add` (`±1` in private register), and `st` (write register back to shared memory), with `in`/`out` applied modulo `N` on `st`. `put` (`buf[tmp_in] = item`) and `get` (`item = buf[tmp_out]`) are each 1 micro-step inside the CS. Local registers `p.t` are **per-process** (two processes never share `tmp_in`/`tmp_count` — sharing registers would be a different bug!).
7. **Process lifecycle and `completed` vs `blocked`:** with `maxCycles = 0` processes loop forever (`done` wraps `pc` to 0). With `maxCycles = k > 0`, once a process finishes its `k`-th cycle it executes `done` and enters `completed` (grey on diagram, excluded from runnable set, never starves or counts as stalled). `pc-completed` demonstrates all processes reaching `completed` cleanly at step 78 — `completedAll` is success, **not** deadlock. `running` means "executed the latest micro-step" (single-CPU abstraction); a multi-core machine would have several `running` at once, which would produce the *same* race/CS violations as interleaved micro-steps because `ld`/`add`/`st` already model parallel overlap conservatively.
8. **Scheduler assumptions and fairness:** `rr` is fair over runnable processes on CPU turns, but fairness on CPU does **not** imply fairness on semaphore queues under `wakePolicy: 'lifo'` or CV barging under `fairness: 'none'` (`both-or-neither`). `starve` scheduler and `timeslice` with barging are included specifically to show that liveness depends on scheduler/queue discipline. `random` is deterministic **for a fixed seed** (`S.rs` PRNG state saved/restored in undo snapshots, so Undo/Redo is bit-exact even across random draws).
9. **Deadlock and liveness horizons are finite observations:** `starve` and `live` flags are reported relative to explicit progress windows (`starveThreshold`, `liveWindow` documented above). A process reported "not starving so far" could starve later under an adversarial schedule, and a run of 100, 1,000, or 1,000,000 steps with zero failures never constitutes a mathematical proof of correctness for all interleavings (Post-test Q10). Proofs of `standard` PC safety and `hier`/`waiter` deadlock-freedom rely on invariants and ordering/pigeonhole arguments given above, not on brute-force testing.
10. **Resource model and Coffman scope:** forks and mutexes are serially reusable exclusive resources; `room` and `empty`/`full` are counting semaphores (pooled identical tokens). `WFG` edges for counting semaphores are approximated to processes whose remaining program can `signal` that semaphore — this is a sound over-approximation of potential unblockers for cycle detection when combined with the "no runnable process remains" check. `coffman.me` reflects observed simultaneous lock ownership (`!anyMultiHolder`), which is why disabling locks and causing overlap shows `me: false` even while other Coffman conditions may hold. Coffman's theorem's `CW` necessity applies to hold-and-wait resource cycles, not to missing-signal or missing-role stalls (explicitly distinguished in this lab).
11. **Small parameter bounds and ring-buffer caps for legibility & memory:** capacity `N ∈ 1…10`, producers `P ∈ 0…6`, consumers `Q ∈ 0…6` (so `P + Q` can exceed 6 — e.g. Post-test Q2 uses `P = 5, Q = 1`), philosophers `n ∈ 3…8` (handout default 5), `work ∈ 1…6`, `quantum ∈ 1…120`, `maxCycles ∈ 0…1000`. Bounded in-memory buffers are ring-capped (oldest entries shift out): micro-op trace `S.log` keeps the last **4000** entries (CSV and log-JSON exports export what is currently retained, filtered for CSV); failure log `S.failLog` keeps the last **500** failure records (`firstFailure`, `firstByType`, `firstByCategory`, `failCounts`, `categories`, and `stats` counters are **cumulative and never truncated** by that cap!); `deadlockHistory` keeps last **30** resolved deadlock episodes; `historySample` records **1 sample per micro-step** and keeps the last **600** samples, with time-series charts plotting the most recent **220** samples (`slice(-220)`). The JSON state export (`compactStateJson`) includes only the last **100** `log` and **100** `failLog` entries to keep snapshots compact (use **Export log JSON** for all retained trace rows). Undo history keeps up to `eng.maxHistory` snapshots (UI sets **200**; each Undo restores exact state including `rs` PRNG state and logs).
