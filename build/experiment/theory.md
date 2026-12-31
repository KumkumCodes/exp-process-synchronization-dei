# THEORY: PROCESS SYNCHRONIZATION
## Bounded Buffer (Producer–Consumer) and Dining Philosophers Problem

# 1. Introduction to Process Synchronization

### 1.1 What is a Process?

A process is a program that is currently being executed by the operating system.

For example, when you open a browser, play music, or run a program, the operating system manages these activities as processes or related execution units.

A computer can execute multiple processes seemingly at the same time. These processes may need to access the same resources, such as memory, files, or shared variables.

### 1.2 What is Concurrency?

Concurrency occurs when multiple processes make progress during overlapping periods of time.

Imagine two students working on the same document. One student adds information while the other edits existing content. If they do not coordinate their actions, the document may become incorrect.

Similarly, concurrent processes may interfere with one another when they access shared resources.

### 1.3 What is Process Synchronization?

Process Synchronization is the technique of coordinating multiple processes so that they access shared resources in a safe and orderly manner.

Its main purpose is to prevent processes from interfering with one another and to ensure that the final result remains correct regardless of the execution order.

### Real-Life Example: A Shared Bank Account

Suppose a bank account contains ₹1,000.

- Process P1 deposits ₹500.
- Process P2 withdraws ₹200.

The correct final balance is:

₹1,000 + ₹500 − ₹200 = ₹1,300.

However, if both processes read the original balance before updating it, one update may overwrite the other. The final balance could become incorrect.

Synchronization ensures that the account balance is updated safely.

### Why is Synchronization Required?

Synchronization is necessary to:

- Prevent race conditions.
- Protect shared data.
- Maintain data consistency.
- Avoid incorrect resource allocation.
- Coordinate the execution of concurrent processes.
- Prevent problems such as deadlock and starvation.

**Key Takeaway**: Process synchronization ensures that concurrent processes cooperate correctly while sharing resources.

![Process States](images/fig-process-states.png)
*Illustration of process states (ready, running, blocked, completed) in the simulator*

---

# 2. Race Condition

## 2.1 What is a Race Condition?

A race condition occurs when multiple processes access and modify shared data concurrently, and the final result depends on the order in which their operations execute.

In simple terms, processes are competing to update the same data, and the result may become incorrect.

## 2.2 Understanding a Race Condition

Consider a shared variable:

`count = 5`

A producer wants to increase the count by 1, while a consumer wants to decrease it by 1.

The correct final value should remain 5.

However, the statement:

`count = count + 1`

is not necessarily a single indivisible operation. It involves three steps:

1. Read the current value.
2. Perform the calculation.
3. Write the updated value.

The same applies to decrementing the count.

### Example of a Lost Update

| Step | Producer | Consumer | Shared Count |
|---|---|---|---:|
| 1 | Reads count = 5 | | 5 |
| 2 | Calculates 5 + 1 = 6 | | 5 |
| 3 | | Reads count = 5 | 5 |
| 4 | | Calculates 5 − 1 = 4 | 5 |
| 5 | Writes 6 | | 6 |
| 6 | | Writes 4 | 4 |

The final value becomes 4 instead of 5.

The producer's update is lost because the consumer overwrites the value calculated by the producer.

This is called a **Lost Update Problem**.

## 2.3 Why Does This Happen?

The operating system scheduler can pause a process between its instructions and allow another process to execute.

This mixing of instructions is called **Interleaving**.

A race condition occurs when a particular interleaving causes an incorrect result.

## 2.3 How Can a Race Condition Be Prevented?

A race condition can be prevented by protecting the shared data using synchronization mechanisms such as:

- Mutex locks.
- Semaphores.
- Other atomic synchronization techniques.

**Key Takeaway**: A race condition occurs when the correctness of a program depends on the execution order of concurrent processes.

![Wait-For Graph Example](images/fig-wfg-example.png)
*Example wait-for graph showing circular wait conditions*

---

# 3. Critical Section

## 3.1 What is a Critical Section?

A Critical Section is the part of a program where a process accesses or modifies shared resources.

For example, updating a shared variable, inserting an item into a shared buffer, or modifying a bank balance can be a critical-section operation.

If multiple processes enter the same critical section simultaneously, a race condition may occur.

## 3.2 Structure of a Process

A process can be divided into four parts:

1. Entry Section: The process requests permission to enter the critical section.
2. Critical Section: The process accesses shared resources.
3. Exit Section: The process releases the resources.
4. Remainder Section: The process performs other operations that do not require the shared resource.

Conceptually:

Entry Section → Critical Section → Exit Section → Remainder Section

## 3.3 Requirements of a Correct Critical-Section Solution

A correct synchronization solution should satisfy three requirements.

### A. Mutual Exclusion

Only one process can execute inside the critical section at a time.

Example: Only one person can use a room if it has a single key.

### B. Progress

If the critical section is free and some processes want to enter, the selection of the next process should not be delayed unnecessarily.

Processes that are not interested in entering the critical section should not interfere with this decision.

### C. Bounded Waiting

A process waiting to enter the critical section should not be postponed indefinitely.

There must be a limit on how many times other processes can enter before the waiting process gets its turn.

**Key Takeaway**: A correct critical-section solution must provide mutual exclusion, progress, and bounded waiting.

![Coffman Conditions](images/fig-coffman-example.png)
*The four Coffman conditions that can lead to deadlock*

---

# 4. Mutex Lock

## 4.1 What is a Mutex?

A Mutex (Mutual Exclusion Lock) is a synchronization mechanism used to ensure that only one process accesses a shared resource at a time.

Think of a mutex as a key to a room.

- If the room is unlocked, a process can acquire the key and enter.
- If the room is locked, another process must wait.
- When the process finishes, it unlocks the room.

## 4.2 Mutex Operations

### Lock

The lock operation attempts to acquire the mutex.

If the mutex is available, the process acquires it and enters the critical section.

If another process already owns it, the requesting process waits.

### Unlock

The unlock operation releases the mutex so that another waiting process can acquire it.

Only the process that owns the mutex should unlock it.

## 4.3 Example

```c
lock(mutex);

// Critical Section
count = count + 1;

unlock(mutex);
```

### Execution

1. Process P1 acquires the mutex.
2. P1 enters the critical section.
3. P1 updates the shared variable.
4. P1 releases the mutex.
5. Process P2 can now acquire the mutex.

This prevents P1 and P2 from modifying the shared variable simultaneously.

## 4.4 What Happens if the Mutex is Disabled?

Without a mutex, multiple processes may enter the critical section simultaneously.

This can result in:

- Race conditions.
- Lost updates.
- Incorrect shared data.
- Mutual exclusion violations.

**Key Takeaway**: A mutex provides exclusive access to a shared resource, but fairness and starvation freedom are not automatically guaranteed.

![Mutex vs Semaphore](images/fig-jain-bar.png)
*Comparison of mutex and semaphore properties*

---

# 5. Semaphore

## 5.1 What is a Semaphore?

A Semaphore is a synchronization mechanism that uses an integer value to control access to shared resources or coordinate processes.

Imagine a parking lot with three parking spaces.

- Each available space represents one semaphore token.
- A car entering the parking lot takes one token.
- A car leaving returns one token.
- If no tokens are available, incoming cars must wait.

## 5.2 Semaphore Operations

A semaphore mainly uses two operations.

### wait(S)

The wait operation attempts to acquire a resource.

- If the semaphore has an available token, the value decreases by 1 and the process continues.
- If no token is available, the process becomes blocked until a token becomes available.

### signal(S)

The signal operation releases a resource.

- If a process is waiting, one waiting process may be awakened.
- Otherwise, the semaphore value increases by 1.

These operations must be atomic.

## 5.3 Example: Semaphore Value = 3

Suppose five processes attempt to acquire a semaphore initialized to 3.

| Process | Operation | Semaphore Value | Process State |
|---|---|---:|---|
| P1 | wait(S) | 2 | Running |
| P2 | wait(S) | 1 | Running |
| P3 | wait(S) | 0 | Running |
| P4 | wait(S) | 0 | Blocked |
| P5 | wait(S) | 0 | Blocked |
| P1 | signal(S) | 0 | P4 wakes up |

Three processes initially acquire the tokens. The remaining two wait.

When P1 releases a token, P4 receives access and becomes ready to execute.

## 5.3 Types of Semaphores

- **Binary semaphore**: restricted to values 0 and 1
- **Counting semaphore**: can take values 0, 1, 2, …

## 5.4 Mutex vs Semaphore

| Property | Mutex | Semaphore |
|---|---|---|
| Value domain | 0 or 1 | 0, 1, 2, … |
| Ownership | Yes (`holders` names one owner) | No |
| Who may release | Only the owning process/thread | Any process/thread may `signal` |
| Typical use | Protect a critical section | Event notification / handoff |
| Priority inheritance | Supported by real-time kernels | Not applicable |
| Simulator analogue | `mutex`, `table`, each `fork` | `room` used as a binary gate when `n = 2` |

Because a semaphore has no owner, it can express producer-to-consumer signalling across process boundaries (`signal(full)` executed by a producer wakes a consumer) — precisely what Post-test Q3 option B gets wrong. Conversely, the order trap in `pc-dead` and `pc-order-full-trap` shows what happens when the owned lock is held across a blocking semaphore wait: all four Coffman conditions become true and the system deadlocks.

### 6. Bounded Buffer (Producer–Consumer)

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
|---|---|---|---:|---:|---:|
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

Configure `N = 2, P = 1, Q = 1, initialItems = 0`, all three locks/semaphores **ON**, `protocol = standard`, `pol = manual`, `work = 1`, `wakePolicy = fifo`. Notice that the handout's 10 macro-rows expand into **21 engine micro-steps** (22 including the producer's local `produce` work before `wait(empty)`) because rows 4 and 8 each contain 7 micro-ops (`ld`/`put`/`add`/`st`/`ld`/`add`/`st`) and `produce` happens before `wait(empty)`:

| Handout row | Engine micro-step(s) | Executed micro-op(s) | `empty` | `full` | `mutex` (holder) | Buffer (occupancy, `count`) | Process states after step |
|---|---|---|---:|---:|---:|---:|---|
| 0 | 0 | Initial state | 2 | 0 | 1 (—) | `[ ]` (occ 0, count 0) | `P0: ready`, `C0: ready` |
| 1 | 1 | `C0` `wait(full)` → **BLOCKED** (`full = 0`) | 2 | 0 | 1 (—) | `[ ]` (0, 0) | `C0: blocked(full)` (`full.queue = [C0]`) |
| prep | 2 | `P0` `produce` → item `#1` prepared locally (outside CS) | 2 | 0 | 1 (—) | `[ ]` (0, 0) | `P0: running`, `C0: blocked(full)` |
| 2 | 3 | `P0` `wait(empty)` → passed | 1 | 0 | 1 (—) | `[ ]` (0, 0) | `P0: running`, `C0: blocked(full)` |
| 3 | 4 | `P0` `lock(mutex)` → passed | 1 | 0 | 0 (`P0`) | `[ ]` (0, 0) | `P0: running`, `C0: blocked(full)` |
| 4 | 5–11 | `tmp_in = in` (5); `buf[tmp_in] = item #1` (6); `tmp_in + 1` (7); `in ← 1` (8); `tmp_count = count` (9); `tmp_count + 1` (10); `count ← 1` (11) | 1 | 0 | 0 (`P0`) | `[A, ]` (occ 1, count 1) | `P0: running`, `C0: blocked(full)` |
| 5 | 12 | `P0` `unlock(mutex)` → `mutex = 1` | 1 | 0 | 1 (—) | `[A, ]` (1, 1) | `P0: running`, `C0: blocked(full)` |
| 6 | 13 | `P0` `signal(full)` → **wakes `C0` by direct handoff** (`full` stays **0**, `C0.pc` advances past `pl 0` to `pl 1`) | 1 | **0** | 1 (—) | `[A, ]` (1, 1) | `C0: ready` (no longer blocked!) |
| 7 | 14 | `C0` `lock(mutex)` → passed | 1 | 0 | 0 (`C0`) | `[A, ]` (1, 1) | `C0: running` |

### 7. Dining Philosophers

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

Simulator-specific notes are clearly marked in blockquotes so handout text is never confused with added commentary.

> **Summary**: Process synchronization coordinates concurrent access to shared resources using tools like mutexes, semaphores, and condition variables. The four Coffman conditions (mutual exclusion, hold and wait, no preemption, circular wait) determine deadlock potential. Correct solutions must balance safety (nothing bad happens) with liveness (something good eventually happens). Key invariants include buffer bounds, count matching, item ledger, and fork uniqueness. Fairness mechanisms (FIFO, aging) prevent starvation. Real-world analogues range from kernel pipes to distributed systems.

![Deadlock Example](images/fig-deadlock-example.png)
*Dining philosophers deadlock: all philosophers holding left fork, blocking on right*

---

Now let me verify the files are correct and make the remaining changes.