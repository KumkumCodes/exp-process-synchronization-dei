# Applications

The two problems studied in this experiment are not academic toys. **Bounded-buffer producer–consumer** is the abstract shape of every data path with a finite capacity and two unequal rates: a kernel pipe, a socket send buffer, a thread-pool work queue, a message broker, or a sensor ring buffer. **Dining philosophers** is the abstract shape of every task that needs more than one exclusive resource at once: a database transaction locking several rows, a device driver claiming a DMA channel and a controller, or a robot arm requesting two cells of a shared workspace. Both models reduce engineering questions to two precise ones: *what invariant must never be broken* (safety) and *what progress is guaranteed* (liveness).

The simulator deliberately exposes the machinery that production software hides: semaphore values and wait queues, lock owners, shared-variable load/add/store micro-ops, wait-for graphs, Coffman condition badges, and live toggles (`#chk-mutex`, `#chk-empty`, `#chk-full`, `#chk-fork-locks`, `#chk-room`, `#chk-table-mutex`). That transparency lets us trace a real kernel bug back to the exact micro-step. Throughout this chapter, preset keys in backticks refer to the 30 curated scenarios of the Simulation tab, and section numbers refer to `theory.md`.

---

## 1. OS kernel synchronization primitives

### 1.1 Mutexes: ownership, critical sections, and priority inheritance

A **mutex** (mutual-exclusion lock) is a binary lock with an *owner*. Its operations are `lock(mutex)` (or `wait(mutex)`) and `unlock(mutex)` (or `signal(mutex)`); only the process that holds the lock may release it. This ownership rule is exactly Post-test Q3: **a mutex has an owner, a semaphore does not**. In the simulator's semaphores table, enabled mutexes display a named Holder in `holders`, while counting semaphores show an empty holder list plus a `value` and a wait `queue`.

Kernel use is pervasive: the Linux kernel's `struct mutex`, `spinlock_t` for short non-sleeping sections, the task-list `tasklist_lock`, inode and file locks, and the allocator's per-CPU locks all protect a structural invariant. Turning off `#chk-mutex` in `pc-race`, `pc-s1-race`, or `pc-11-2prod` removes enforcement while still recording `holders`, so simultaneous critical-section occupancy is measured directly: `pc-s1-race` reproduces the handout's six-step race in which `count = 5` ends as `4` because `C0` stores a stale `tmp_count`. In `pc-s1-serial`, one hand-picked serial interleaving produces the right `count = 5` and zero `lost` stores, yet a `mutex` overlap is still logged — a concrete illustration of Post-test Q10 that one lucky order proves nothing.

In real-time kernels, a simple blocking mutex creates **priority inversion**: a low-priority task L holds a mutex needed by a high-priority task H, a medium-priority task M preempts L, and therefore M indirectly delays H for an unbounded time. **Priority inheritance** temporarily boosts L to H's priority while L holds the mutex, so M cannot preempt it; the lock is then handed to H. Priority-protocol ceilings are the analogous mechanism in embedded Ada/Ravenscar systems. Ownership is what makes both inheritance and ceiling protocols possible — an unowned semaphore cannot identify which task to boost.

### 1.2 Counting semaphores: permits, `wait`/`signal`, and sign conventions

A **counting semaphore** is an integer permit counter with two atomic operations: `wait(S)` consumes one permit or blocks, and `signal(S)` adds a permit or wakes one waiter. The simulator (following the DEI handout) uses the **non-negative convention**: `value(S) ≥ 0` always, with blocked processes held explicitly in `Q(S)`. Many textbooks instead allow `value(S) < 0`, encoding `−value(S)` as the number of waiters; `value = −1` there corresponds to `value = 0, |Q| = 1` here. Both describe identical blocking behaviour, differing only in the numeric readout. Post-test Q2 (start at 3, five `wait`s, one `signal`) yields `value = 0` with one process still blocked in either convention.

For a capacity-`N` buffer, `empty` and `full` are complementary permit pools: `empty.init = N − initialItems` and `full.init = initialItems`, giving `empty + full = N` when no handoff is in flight, plus the token-balance invariant `value(s) = init(s) + signals(s) − waitsPassed(s)` (`sem-conservation`). Preset `pc-q4` (Post-test Q4) shows the correct use of `empty`: with `N = 3` and no consumers, the producer places 3 items and then blocks on `empty = 0` at step 41 with `isDeadlock = false` — the expected `systemStall` of `buffer-full-no-consumer`, not an overwrite. Disabling `#chk-empty` in `pc-overflow` removes that guard and lets `in` wrap around `mod N` to overwrite unread items (`count = 9`, physical occupancy `3`); disabling `#chk-full` in `pc-underflow` lets consumers `get` from empty slots (`count = −6`, physical occupancy `0`, and `empty` inflated to `9` by spurious `signal(empty)` calls). Both live controls are also combined in `pc-buf`, proving that a working mutex alone cannot enforce capacity.

### 1.3 Binary semaphores versus mutexes

| Property | Mutex | Binary semaphore | Counting semaphore |
|---|---|---|---|
| Value domain | `0` or `1` | `0` or `1` | `0, 1, 2, …` |
| Ownership | Yes (`holders` names one owner) | No | No |
| Who may release | Only the owning process/thread | Any process/thread may `signal` | Any process/thread may `signal` |
| Typical use | Protect a critical section | Event notification / handoff | Resource pool or flow control |
| Priority inheritance | Supported by real-time kernels | Not applicable | Not applicable |
| Simulator analogue | `mutex`, `table`, each `fork` | `room` used as a binary gate when `n = 2` | `empty`, `full`, `room` (`init = n − 1`) |

Because a semaphore has no owner, it can express producer-to-consumer signalling across process boundaries (`signal(full)` executed by a producer wakes a consumer) — precisely what Post-test Q3 option B gets wrong. Conversely, the order trap in `pc-dead` and `pc-order-full-trap` shows what happens when the owned lock is held across a blocking semaphore wait: all four Coffman conditions become true and the system deadlocks.

### 1.4 Futexes, turnstiles, direct handoff, and barging

A modern kernel avoids a system call on the uncontended fast path. Linux **futexes** (`FUTEX_WAIT`, `FUTEX_WAKE`) use an atomic user-space integer: contention is resolved in user space, and only a genuinely blocking wait or wakeup enters the kernel, where a wait queue and a priority-ordered **rt_mutex / turnstile** (Solaris, Linux real-time mutexes) manage the sleepers. A key design choice is **direct handoff** versus **increment-then-compete**: on `signal` with a non-empty `Q(S)`, our engine wakes one waiter by `wakePolicy`, advances its program counter past `wait`, and leaves `value` unchanged (`empty + full` may temporarily dip below `N` by the number of in-flight handoffs). Direct handoff prevents a newly arriving barger from stealing the token from the just-woken waiter.

Queue discipline is a liveness choice, not a cosmetic detail: `wakePolicy: 'fifo'` wakes the oldest waiter; `'lifo'` wakes the newest. Under `N = 1` with a stream of producers, LIFO lets arrivals repeatedly overtake an ancient producer — `pc-lifo-starve` first flags starvation at step 322, and switching `wakePolicy` live to `'fifo'` drains the starvation by step 800. Similar turnstile FIFO and priority-ordered wake queues are why kernel mutexes provide bounded waiting rather than mere mutual exclusion.

### 1.5 Condition variables and Mesa-style wakeups

A **condition variable** lets a thread sleep until a predicate becomes true, always paired with a mutex. The critical rule is that `cond_wait(mutex, cv)` **atomically releases the mutex and sleeps**; on wakeup it re-acquires the mutex and must re-check the predicate in a `while` loop. In `both-or-neither`, `table_mutex` guards the atomic check of both neighbouring forks; when the pair is not free, the philosopher sleeps on `cv:both` (`cvBlocked`) with **zero forks held**, which makes `coffman.hw = false` for sleepers and breaks hold-and-wait (Post-test Q6, answer C).

Because Mesa-style `signal` only makes a sleeper *ready* without handing it the resource, a fast neighbour may barge in and take the forks before the woken philosopher runs. `dp-starve-both-intrinsic` (`fairness: 'none'`, `pol: 'timeslice'`) exhibits exactly this: `Ph1` and `Ph4` starve from step 249 with meals `[15, 0, 7, 6, 0]` while `isDeadlock = false`. Switching `fairness` live to `'fifo'` (ticket order on CV wakeup and `table_mutex` re-entry) or `'aging'` restores bounded waiting; `dp-both` with `fairness: 'fifo'` achieves `[7, 7, 7, 7, 7]` and Jain index `J = 1`.

### 1.6 Reader–writer locks and bounded kernel queues

**Reader–writer locks** (`pthread_rwlock_*`, Linux `down_read`/`down_write`) permit concurrent readers but exclude writers; they are the natural primitive for routing tables, page tables, inode caches, and file-system metadata. A writer-preferring or fair implementation is needed because a naive reader-preferring lock can starve writers indefinitely — the same overtaking phenomenon as `pc-lifo-starve`. Kernel work queues (`workqueue`, `kthread_worker`) and the block layer's request queues are bounded producer–consumer structures built from spinlocks and `wait_queue_head_t`, coupling `wait_event` to the empty/full predicates of `pc-ok`.

### 1.7 Mechanism-to-structure map

| Mechanism | OS / software structure | Coffman condition or safety/liveness property | Simulator toggle / preset |
|---|---|---|---|
| Owned binary mutex | Kernel `struct mutex`, `pthread_mutex_t`, `ReentrantLock` | ME safety (`\|CS\| ≤ 1`); prevents `mutex`, `lost`, `fork-race` | `#chk-mutex`; `pc-race`, `pc-s1-race`, `pc-s1-serial`, `dp-race` |
| Counting semaphore (`empty`, `full`) | Pipe capacity, socket window, bounded queue | `0 ≤ count ≤ N`; prevents `overflow` and `underflow` | `#chk-empty`, `#chk-full`; `pc-q4`, `pc-overflow`, `pc-underflow`, `pc-buf` |
| Direct handoff / turnstile | Linux futex + rt_mutex, Solaris turnstiles | Bounded waiting; prevents barging starvation | `wakePolicy: 'fifo'` vs `'lifo'`; `pc-lifo-starve` |
| Condition variable + mutex | `pthread_cond_wait`, Java `wait`/`notify`, `cv:both` | Breaks HW (`hw = false`); Mesa predicate re-check | `dp-both`, `dp-starve-both-intrinsic`, `dp-starve-recovery-script` |
| Admission semaphore (`room`) | Connection/session limit, pool semaphore | Breaks CW by pigeonhole (`init = n − 1`) | `#chk-room`; `dp-waiter`, `dp-waiter-room-off` |
| Total resource ordering | Lock hierarchy, `hier`, lockdep validator | Breaks CW (acyclic resource graph) | `dp-hier`, `dp-left-cycle-free-hier`, `dp-n2-asym-posttest` |
| Non-blocking try + backoff | `trylock`, `NOWAIT`, `CAS` retry loops | Breaks NP and HW; risks livelock without jitter | `try-lock`; `dp-live`, `dp-live-scripted` |

---

## 2. Bounded buffers in real systems

### 2.1 Pipes, terminal queues, and kernel ring buffers

A POSIX `pipe()` is a fixed-capacity byte ring buffer in kernel memory. `read()` blocks when the buffer is empty and `write()` blocks when it is full (or returns `EAGAIN` on a non-blocking descriptor) — the exact behaviour of `wait(full)` and `wait(empty)` in `standard`. An `O_NONBLOCK` write on a full pipe fails with `EAGAIN`, the systems analogue of a non-blocking `try` on `empty`. Unix terminal drivers maintain input and output queues with analogous high-water/low-water marks so a fast producer (a paste or a burst of serial input) cannot overwrite unread keystrokes; the line discipline hands characters to the reader only when available.

A circular buffer keeps two modulo-`N` indices, `in ← (in + 1) mod N` and `out ← (out + 1) mod N`, plus a separate integer `count ∈ [0, N]`. Keeping `count` as a plain integer rather than deriving occupancy from `(in − out) mod N` is convenient for atomically signalling `empty` and `full`, but it creates a second piece of shared state that must be protected by the same mutex. That is why the handout's `count++` decomposition (`ld count`, `add`, `st count`) is such an instructive bug: `in`, `out`, and `count` can all suffer lost updates if the mutex is disabled (`pc-race`, `pc-s1-race`).

### 2.2 Sockets, TCP flow control, and sliding windows

Every TCP socket has a kernel **send buffer** and **receive buffer**. When an application calls `send()` on a full send buffer, it blocks (or returns `EAGAIN`); when `recv()` finds an empty receive buffer, it blocks. The TCP **sliding window** is a distributed counting-semaphore analogue: the receiver advertises available buffer space (`rwnd`), which limits how many bytes the sender may place "in the buffer" (in flight plus buffered), and an ACK releases permits as bytes are consumed. Network congestion control adds a second permit pool (`cwnd`). If the advertised window shrinks to zero (zero-window condition), the sender blocks exactly like a producer on `empty = 0`; persist timers and zero-window probes guard against lost window updates — the network equivalent of a missing `signal(empty)` (`pc-nosignal-empty`, where the buffer is physically empty yet free-slot tokens have leaked away).

### 2.3 Thread pools, executors, and web-server request queues

A thread pool is a bounded buffer whose items are *tasks*: producer threads submit `Runnable`/`Callable` objects into a work queue, and worker threads consume them. Java's `ArrayBlockingQueue` is a fixed-capacity array ring buffer with one `ReentrantLock` and `notEmpty`/`notFull` condition variables — a direct implementation of `mutex`, `full`, and `empty`; `LinkedBlockingQueue` defaults to `Integer.MAX_VALUE` capacity unless bounded explicitly. `ThreadPoolExecutor` uses `offer`/`put` and a `RejectedExecutionHandler` (`AbortPolicy`, `CallerRunsPolicy`, `DiscardPolicy`) to choose what happens when the queue is full: block the producer, throw, or shed load.

Web servers (Nginx, Apache, Jetty, Tomcat) apply the same pattern to connections and HTTP requests: an accept queue has a kernel backlog (`listen(fd, backlog)`), and a worker pool has a bounded request queue. Once the queue saturates, the server must refuse, shed, or apply backpressure; a slow downstream database turns a growing queue into unbounded latency (Little's Law: `L = λ · W`, so unbounded `W` makes `L` grow without limit). Bounded queues coupled with `maxCycles`-style finite quotas (`pc-completed`) make resource exhaustion visible and testable rather than inevitable.

### 2.4 Streaming systems and backpressure

Message brokers such as Apache Kafka partition topics into append-only logs with configurable retention and consumer-group offsets; a slow consumer causes lag, and bounded `max.poll.records` plus pause/resume implements flow control. High-performance ring buffers such as LMAX Disruptor replace a locked queue with a preallocated circular array, a sequence counter for the producer claim (`wait(empty)`), and per-consumer sequence barriers (`wait(full)`), using atomic CAS and cache-line padding instead of kernel blocking. In every such design, **backpressure** is the deliberate propagation of "no free slots" upstream so that the producer slows down, rather than letting memory grow until the process is killed by the OOM killer. An unbounded queue does not eliminate blocking; it merely converts clean blocking at capacity into memory exhaustion under sustained overload.

### 2.5 Ring-buffer invariants and stale-counter hazards

| Invariant | Meaning | Violated by | Simulator readouts / preset |
|---|---|---|---|
| `buf-bounds` | `0 ≤ occupancy(buf) ≤ N`; physical slots never exceed `N` | Always true physically; a full-buffer `put` overwrites a slot | `pc-overflow` (`occ = 3 = N`, `count = 9`) |
| `count-match` | Shared `count` equals physical occupancy | Lost stores, unguarded `put`/`get` | `pc-s1-race` (`count = 4`, `occ = 5`), `pc-buf` |
| `item-ledger` | `initialItems + produced − removed − overwritten = occupancy` | Violation indicates an accounting bug in the engine; otherwise exact even when `count` is wrong | `pc-buf`: `0 + 17 − 5 − 10 = 2` |
| `sem-conservation` | `value(s) = init(s) + signals(s) − waitsPassed(s)` | Disabled semaphore leaving stale permits | `pc-overflow`: `empty` frozen at `3` while all slots are full |
| `pc-safety-theorem` | With `empty`, `full`, `mutex` enabled and `standard`, cumulative `overflows = underflows = overwrites = 0` | Historical violations never erased by a live patch | `pc-race`, `pc-overflow`, `pc-underflow` |

Two subtle hazards deserve emphasis. First, **index wrap-around**: when `N = 3` and `in` cycles `0 → 1 → 2 → 0`, a producer whose `empty` guard is disabled writes into slot `0` again and silently destroys item `#1` (`pc-overflow`, step 44). An ABA-like confusion arises if code compares only raw indices without checking `count` or slot occupancy: index `0` is the same number on two different laps. Second, **non-retroactive live re-enablement**: restoring `#chk-empty` on `pc-overflow` resumes from the stale `empty = 3` rather than `N − occupancy = 0`, producing four more transient overflows before the counter drains. Production fixes therefore require restoring the *counter* (or resetting the queue state), not merely re-enabling the check.

---

## 3. Databases and transactions

### 3.1 Row, page, and table locks; latches; two-phase locking

A database transaction typically acquires several locks on rows, index entries, pages, or whole tables before committing. **Latches** are short, non-blocking-protocol mutexes protecting in-memory page structures; **locks** are longer-held, transaction-scoped, and may be stored in a lock table with wait queues. Strict **two-phase locking (2PL)** requires a transaction to acquire locks in a growing phase and release them only in a shrinking phase after (or at) commit; this guarantees serializability but admits **hold-and-wait** and therefore deadlock. Auto-exclusive row locks taken one row at a time while scanning an `UPDATE ... WHERE ...` are a classic deadlock source when two transactions scan the same rows in opposite orders.

### 3.2 Lock ordering, timeouts, and deadlock detection

DBMSs fight transaction deadlocks with the same four strategies as the dining table:

- **Preventive resource ordering:** assign a global numerical order to lockable objects (by table ID, page ID, or row key) and require every transaction to acquire locks in ascending order. This is `hier` in the simulator, which breaks **circular wait**; for `Ph4` with `n = 5`, adjacent forks `{4, 0}` are locked as `fork 0` then `fork 4` (Post-test Q7, answer B). Static analysis tools such as Linux `lockdep` apply the same acyclic-order check to kernel lock classes.
- **Wait-for graph detection:** PostgreSQL, Oracle, MySQL/InnoDB, and SQL Server maintain a **wait-for graph (WFG)** of "transaction A waits for a lock held by transaction B" edges and periodically run a cycle-detection thread; on finding a cycle it aborts a **victim** transaction (by least work done, youngest age, or fewest locks) and rolls it back. Our engine constructs `S.wfg` every micro-step and extracts `S.deadlockCycle` by DFS, labelling circular deadlock `deadlockKind: 'circular'`; it separately reports `no-progress-stall` when no cycle exists but no runnable process remains (for example, the missing `signal` in `pc-nosignal-full` and `pc-nosignal-empty`).
- **Timeouts and non-blocking acquisition:** `NOWAIT`, `LOCK_TIMEOUT`, `SELECT ... FOR UPDATE SKIP LOCKED`, and `tryLock(timeout)` bound the wait. This is the `try-lock` strategy; if two transactions retry in lockstep after identical timeouts, they **livelock** instead of deadlocking — exactly `dp-live` (0 meals at step 120 despite all processes runnable). The engineering cure is randomized exponential backoff with jitter, mirrored by the `pol: 'random'` live cure in `dp-live-scripted`.

### 3.3 MVCC, optimistic concurrency control, and retries

**Multiversion concurrency control (MVCC)** (PostgreSQL, InnoDB, Oracle) lets readers see a consistent snapshot without taking row locks, so readers do not block writers and vice versa. Writers still detect conflicts: under **optimistic concurrency control** (OCC) or snapshot isolation, a transaction validates its read set at commit via compare-and-swap or version checks and **aborts and retries** on conflict. This sacrifices blocking for retry loops: under heavy contention, lockstep retries waste CPU without committing (livelock), so production OCC uses randomized backoff and abort limits. MVCC thus reduces the scope of hold-and-wait but never removes the need for conflict resolution or fairness.

### 3.4 Dining philosophers as a transaction model

| Database / transaction concept | Dining-philosophers analogue | Simulator preset / mechanism |
|---|---|---|
| Transaction holding row A and requesting row B | Philosopher holds `Lᵢ` and waits for `Rᵢ` | `naive`, `dp-naive` (deadlock at step 15) |
| Global lock ordering by object ID | Total order `fork 0 < … < fork n − 1` | `hier`, `dp-hier`, `dp-left-cycle-free-hier` |
| Concurrency limit / admission control | `room` counting semaphore with `init = n − 1` | `waiter`, `dp-waiter`, `dp-waiter-room-off` |
| Atomic multi-key acquisition or abort | Check both forks under `table_mutex`, else sleep on `cv:both` | `both-or-neither`, `dp-both` |
| `NOWAIT` plus backoff and retry | `trylock(Rᵢ)`, release `Lᵢ`, `backoff` | `try-lock`, `dp-live` |
| Background deadlock detector + victim abort | `S.wfg` cycle extraction and `deadlockCycle` | `pc-dead`, `dp-naive`, `dp-waiter-room-off` |
| Starvation under unfair victim selection | Neighbour overtaking / CV barging | `dp-starve`, `dp-starve-both-intrinsic` |

Historical context matters here: Dijkstra's 1965 and 1968 work introduced semaphores, the critical-section problem, and the dining philosophers as formal models of resource sharing; Hoare's 1974 monitor paper and Brinch Hansen's *Operating System Principles* provided structured alternatives; Coffman, Elphick, and Shoshani (1971) stated the four necessary conditions; and Thomasian's work on deadlock prevention in database systems connected these ideas to transaction lock managers.

---

## 4. Dining philosophers in resource allocation

### 4.1 Exclusive reusable resources and Coffman's four conditions

A **serially reusable exclusive resource** can be used by at most one task at a time yet is not consumed by use: printers, USB devices, DMA channels, I/O controllers, GPU command buffers, hardware registers, tape drives, and physical machinery such as forklifts competing for loading bays or robotic arms sharing a work cell. A task that needs two such resources at once is a philosopher with two neighbouring forks. Coffman's theorem states that **four conditions together are sufficient for circular-wait deadlock**, so disabling any one of them is a engineering remedy:

| Condition | Meaning at the table | Real engineering instance | Simulator badge / demonstration |
|---|---|---|---|
| Mutual exclusion (`me`) | A fork has one holder | A printer or DMA channel cannot be shared mid-transfer | `me = ¬anyMultiHolder`; `dp-race` with `#chk-fork-locks` off shows `me = false` and `fork-race` |
| Hold and wait (`hw`) | Hold one fork while requesting the other | Transaction holds row lock A while waiting for row B | `coffman.hw`; `both-or-neither` sleepers hold zero forks → `hw = false` (Post-test Q6) |
| No preemption (`np`) | A held fork cannot be forcibly taken | Kernel cannot yank an in-flight DMA channel without corrupting state | `coffman.np = false` under `try-lock`, which voluntarily drops `Lᵢ` |
| Circular wait (`cw`) | `WFG` contains a cycle `Ph0 → … → Ph4 → Ph0` | Circular lock wait across services or devices | `dp-naive` step 15, `pc-dead`, `pc-order-full-trap` step 4, `dp-waiter-room-off` step 20 |

### 4.2 Remedies and their trade-offs

| Strategy | How it works | Coffman condition broken | Strengths | Residual risk | Preset |
|---|---|---|---|---|---|
| `hier` | Lock `min(Lᵢ, Rᵢ)` first, then `max`; `Ph4` takes `fork 0` before `fork 4` | CW | No extra semaphore; resource graph acyclic; static checkable | Still starves under unfair CPU (`pol: 'starve'`) | `dp-hier`, `dp-starve`, `dp-left-cycle-free-hier` |
| `waiter` | `wait(room)` with `init = n − 1 = 4` before touching forks | CW (pigeonhole: 5 forks among at most 4 contenders → at least one can get both) | Simple admission control; caps contention and context switches | Reduces parallelism by one; does not guarantee fairness; fails if `room` is disabled | `dp-waiter`, `dp-waiter-room-off` (Post-test Q9) |
| `both-or-neither` | Under `table_mutex`, claim both forks atomically or `cond_wait(both_cv)` with zero forks held | HW (and `np` in effect) | No hold-and-wait at all; Mesa CV pattern | Barging starvation unless `fairness: 'fifo'` or `'aging'` | `dp-both`, `dp-starve-both-intrinsic`, `dp-starve-recovery-script` |
| `asym` | Odd `i` takes `Lᵢ` first; even `i` takes `Rᵢ` first (0-based parity) | CW (breaks uniform ring orientation) | Distributed decision, no central semaphore | Parity seam on odd `n` needs care; unfair CPU can still starve | `dp-asym`, `dp-n2-asym-posttest` |
| `try-lock` | `lock(Lᵢ)`, then non-blocking `trylock(Rᵢ)`; on failure unlock `Lᵢ` and back off | NP and HW | Never sleeps holding a resource; ideal for real-time paths | Lockstep **livelock** without randomized backoff | `dp-live`, `dp-live-scripted` |

**Why `waiter` works (Post-test Q9):** admitting at most `n − 1 = 4` of 5 philosophers means at most 4 hold a first fork, and 5 forks exist on the table; by the pigeonhole principle at least one fork remains free, so at least one holder can acquire its second fork and finish, releasing forks for others. The negative control `dp-waiter-room-off` disables `#chk-room`, letting all 5 enter and deadlock at step 20 — a remedy is only as good as the mechanism that enforces it. Notice also that `waiter` prevents deadlock, **not** starvation: overtaking still depends on the wakeup and CPU policies.

### 4.3 Negative controls and the cost of a disabled guard

`dp-race` (`#chk-fork-locks` off) demonstrates that deadlock-freedom is meaningless without mutual exclusion: two philosophers share a fork (`fork-race`, 20 violations by step 200, `fork-unique` bad). Re-enabling fork locks live stops new shared-fork acquisitions, drains old holders by step 210, and then reveals the *underlying* naive circular deadlock at step 245 — two distinct bugs masked by one another. `pc-s1-serial` similarly shows that a correct-looking result on one interleaving does not repair a disabled mutex. These negative controls teach a durable engineering habit: verify the **guard** and the **protocol** independently, because fixing one can expose the other.

---

## 5. Real-time, embedded, and safety-critical systems

### 5.1 Priority inversion and the Mars Pathfinder case

In July 1997, NASA's **Mars Pathfinder** lander experienced repeated system resets caused by priority inversion in VxWorks: a low-priority meteorology task held a mutex on the shared data bus while a medium-priority communications task preempted it, delaying the high-priority scheduler task until its watchdog fired. Enabling VxWorks' built-in **priority inheritance** on that mutex eliminated the resets. This real incident is the canonical justification for owned mutexes with priority inheritance rather than unowned binary semaphores, and it is why `#chk-mutex` is not merely a correctness switch in safety-critical design.

### 5.2 Bounded waiting, deadlines, and finite quotas

Real-time tasks need *bounded* blocking time, not merely eventual progress. Admission control (`room` with `init = n − 1`) bounds the number of contenders for exclusive resources; FIFO waiting queues (`wakePolicy: 'fifo'`, `fairness: 'fifo'`) and CPU aging (`pol: 'longest'`) bound overtaking; priority ceilings bound the duration of critical sections. The simulator's `maxCycles` parameter models a finite mission quota: `pc-completed` reaches `state = 'completed'` for every process at step 78 with `cycles = [3, 3]`, `count = 0 = occupancy`, and `isDeadlock = false` — proving that "no runnable process" is normal completion, not a stall. Conversely, an unbounded wait in an interrupt handler or a driver holding a spinlock across disk I/O violates any deadline analysis.

### 5.3 Watchdogs cannot detect livelock

A hardware **watchdog timer** typically checks whether a task still feeds it (i.e. whether the CPU is executing), then resets the system if the feed stops. That check catches deadlock (blocked tasks stop feeding) but is blind to **livelock**: in `dp-live`, all five philosophers remain `ready`/`running` and execute 200 micro-steps, yet `cycles = [0, 0, 0, 0, 0]` and `tryFails = 40`, with `live` detected at step 120. A CPU-activity monitor would report "healthy" while the system accomplished zero work. Safety-critical designs therefore monitor **progress counters and deadlines** (a meal completed, a frame published, a sensor sampled), not just CPU liveness, and break symmetric retry loops with randomized jitter — as `dp-live-scripted` does by switching `pol` live to `'random'`.

---

## 6. Distributed systems and multi-machine coordination

### 6.1 Distributed mutual exclusion: logical clocks and permissions

When processes share no memory, a semaphore's integer cannot live in one shared address space. **Lamport logical clocks** (1978) order events by happens-before (`a → b` implies `L(a) < L(b)`), giving a total tie-broken order across nodes. **Ricart–Agrawala** (1981) implements a distributed mutex by permission: to enter the critical section, a site multicasts a timestamped request and waits for a reply from every other site; a site grants immediately if it is not requesting or if the requester's timestamp is smaller, otherwise it queues the request and replies after its own exit. The request/reply exchange is the message-passing analogue of `wait`/`signal` with ownership and FIFO-ish ordering; its cost is `O(n)` messages per critical section and its vulnerability is a failed or unreachable participant. Centralized lock services, leases, and etcd/ZooKeeper ephemeral nodes are the practical descendants.

### 6.2 Distributed deadlock: wait-for graphs and probes

A distributed transaction spanning several databases can form a cycle whose edges live on different machines, so no single local WFG sees the whole loop. Two classical approaches mirror our `S.wfg` cycle detection: **edge chasing** propagates a "wait-for" probe along dependency edges to see whether it returns to its initiator, while the **Chandy–Misra–Haas** algorithm sends probes with a `(initiator, blocked process)` pair along wait edges, marking dependencies encountered and declaring deadlock when a probe returns to its initiator. Our `S.wfg` and `deadlockCycle` are the single-node version of the same graph-theoretic idea, with `no-progress-stall` distinguishing a missing-signal stall from a genuine cycle.

### 6.3 Distributed dining philosophers: the drinking philosophers problem

Chandy and Misra (1984) posed and solved the **drinking philosophers problem**, a generalization in which each philosopher needs a *set* of resources drawn from an arbitrary conflict graph rather than just two adjacent forks. Their hygienic solution attaches a **clean/dirty state** and a direction to each resource (fork/bottle): a hungry philosopher requests the dirty resources it needs; a holder that receives such a request cleans the resource if it is dirty and hands it over, but keeps a resource that is already clean until it finishes eating, at which point it makes it dirty and passes it on. This combination of directional passing and clean/dirty marks guarantees **deadlock freedom and starvation freedom** without a global ordering or a central arbiter. It is the distributed counterpart of the local `hier`/`both-or-neither` trade-off, showing that fairness must be designed into the protocol rather than hoped for from the scheduler.

### 6.4 Consensus, leases, and the limits of testing

Leader election (Raft, Paxos), leases with timeouts, and consensus logs replace single-node mutexes when the *state itself* is replicated; a local mutex cannot protect a shared resource across machines whose clocks and failure modes differ. Finally, Post-test Q10's warning grows sharper in distributed settings: passing 100 test runs proves only that 100 particular schedules were safe, not that all interleavings, message delays, or crash orderings are. Concurrent-state-space exploration uses **partial order reduction** to avoid revisiting equivalent interleavings, and **systematic model checking** (Spin with Promela, TLA+) or stateless model checking (CHESS) to explore adversarial schedules and check safety/liveness specifications formally. Our invariant checker (`count-match`, `item-ledger`, `sem-conservation`, `fork-unique`, `pc-safety-theorem`) is a small, transparent instance of that "check the invariant at every step" philosophy.

---

## 7. Modern language runtimes and concurrency tooling

### 7.1 Java

Java's `synchronized` provides an intrinsic owned monitor lock (reentrant by the owning thread), while `java.util.concurrent.locks.ReentrantLock` adds `tryLock()` and `tryLock(long, TimeUnit)` for timeout-based non-blocking acquisition. `java.util.concurrent.Semaphore` supplies counting permits with `acquire()`/`release()` and `tryAcquire()`; `ArrayBlockingQueue.put()`/`take()` implement `wait(empty)`/`wait(full)` over a bounded ring buffer with `notFull`/`notEmpty` condition variables. Thread pools built with `Executors.newFixedThreadPool` still need a **bounded** `BlockingQueue` and a rejection policy, or a slow downstream service can exhaust heap memory. A classic Java pitfall is calling `wait()` outside a `while` loop guarding the predicate (Mesa-style spurious wakeups and barging) or holding a lock while performing blocking I/O.

### 7.2 Go

Go channels are typed conduits whose optional capacity is a bounded buffer: a buffered channel of capacity `N` is essentially `empty`/`full` permit counting plus an internal lock and wait queues. Sending on a full channel blocks (the producer waiting on `empty`); receiving from an empty channel blocks (the consumer waiting on `full`); closing a channel broadcasts termination to receivers. The `select` statement with a `default` branch turns a possibly blocking send or receive into a non-blocking try, analogous to `try-lock`, and a `time.After` case supplies timeout backoff. Because goroutine scheduling is cooperative at blocking points, a symmetric `select { case ch <- x: default: }` retry loop can livelock just like `dp-live` unless jitter or a random backoff breaks lockstep.

### 7.3 C and C++

POSIX threads provide `pthread_mutex_t` (`pthread_mutex_lock`/`unlock`, `PTHREAD_MUTEX_ERRORCHECK` to catch non-owner unlock), `pthread_cond_t` (`pthread_cond_wait` with predicate loop), and named or unnamed POSIX semaphores (`sem_wait`/`sem_post`, with `sem_timedwait` for bounded waits). C++11 added `std::mutex`, `std::lock_guard`, `std::unique_lock`, and `std::condition_variable`; C++20 added `std::counting_semaphore<N>` and `std::binary_semaphore`, plus `std::stop_token` for cancellation. Rust-free systems still rely on disciplined lock hierarchies and tools like ThreadSanitizer and `lockdep` to catch data races and lock-order inversions that the compiler cannot see.

### 7.4 Rust ownership and transactional memory

Rust's ownership and `Send`/`Sync` type system prevents **data races** at compile time: mutable access to `Mutex<T>` is available only through the `MutexGuard` obtained by `lock()`, so unsynchronized shared mutation is rejected before the program runs. Crucially, Rust **does not prevent deadlock**: two threads locking two `Mutex`es in opposite orders still compile cleanly and can block forever, just as `dp-naive` deadlocks with perfectly exclusive forks. Software transactional memory (STM, as in Clojure `ref`/`dosync` and Haskell's STM monad) instead wraps a group of shared reads and writes in an optimistic atomic block that retries on conflict — the `both-or-neither` idea extended to arbitrary state, with contention-driven livelock mitigated by retry limits and backoff.

### 7.5 Simulator-to-API mapping and real-world pitfalls

| Simulator concept / preset | Concrete API in production | Real-world pitfall |
|---|---|---|
| `#chk-mutex`, `pc-race`, `pc-s1-race` | `pthread_mutex_lock`, `synchronized`, `std::lock_guard` | Forgetting the guard; unlocking from the wrong thread; holding lock across I/O |
| Post-test Q3 (ownership vs. signalling) | `Mutex` vs. `pthread_cond_signal` / `Semaphore.release()` | Trying to enforce ownership on a semaphore, or signalling from a non-waiter |
| `empty`/`full`, `pc-q4`, `pc-overflow`, `pc-underflow` | `ArrayBlockingQueue.put`/`take`, `pipe()`/`read`/`write`, `sem_wait`/`sem_post` | Disabling capacity checks or re-enabling with stale counters |
| Direct handoff, `wakePolicy`, `pc-lifo-starve` | Linux futex + rt_mutex, Solaris turnstiles, `pthread_cond_signal` | LIFO barging and starvation of long-waiting sleepers |
| `cv:both`, `dp-starve-both-intrinsic` | `pthread_cond_wait`, `Object.wait()`, `std::condition_variable::wait` | Using `if` instead of `while`; Mesa barging without fairness |
| `hier`, Post-test Q7 | Lock hierarchy, `std::scoped_lock`, Linux `lockdep` | Inverting order on one code path (e.g. `Ph4` taking `fork 4` first) |
| `waiter`, `room = n − 1`, `dp-waiter-room-off` | Bounded semaphore pool, DB connection pool, admission control | Leaving the admission guard off; assuming admission implies fairness |
| `both-or-neither`, Post-test Q6 | `pthread_mutex` + CV predicate, STM atomic block | Check-then-act race outside the table mutex |
| `try-lock`, `dp-live` | `tryLock(timeout)`, `NOWAIT`, `select` with `default`, CAS loops | Deterministic lockstep retry livelock without jitter |
| `S.wfg`, `deadlockCycle` | DBMS deadlock detector, Chandy–Misra–Haas probes | Confusing missing-signal stall (`no-progress-stall`) with a circular wait |
| `pol: 'starve'`, `fairness: 'none'` | OS CPU scheduler priority inversion, unfair runqueues | Assuming deadlock-freedom guarantees starvation-freedom (`pc-starve`, `dp-starve`, `dp-starve-both-intrinsic`) |
| `maxCycles`, `pc-completed` | Finite job quotas, watchdog progress counters | Interpreting normal `completed` state as deadlock, or CPU activity as progress |

### 7.6 Practical design checklist

1. **Publish a lock-order hierarchy** for every multi-lock acquisition; enforce it with static analysis or runtime validators (`lockdep`), including the wrap-around edge (`Ph4` takes `fork 0` before `fork 4`).
2. **Never hold a lock across blocking I/O, user callbacks, or another lock's slow wait.** Reserve all resources (`wait(empty)`) *before* acquiring the internal mutex, avoiding the `pc-dead` order trap.
3. **Keep critical sections short and of bounded duration**, especially in interrupt, real-time, and priority-inheriting contexts.
4. **Bound every queue and pool**, and define an explicit overflow policy (block, `EAGAIN`/reject, backpressure, or load shedding). Unbounded queues trade clean blocking for OOM.
5. **Pair every `wait` with a reachable `signal` on every exit path**, including errors and exceptions; use RAII/`defer`/`finally` so a forgotten `signal(full)` cannot leak permits (`pc-nosignal-full`, `pc-nosignal-empty`).
6. **Always re-check predicates in a `while` loop after a condition-variable wakeup**, and add FIFO or aging discipline to prevent barging starvation.
7. **Use timeouts and randomized exponential backoff with jitter** for non-blocking attempts; never retry symmetric `tryLock` in lockstep (`dp-live`).
8. **Prefer higher-level concurrent primitives** — bounded blocking queues, channels, STM, thread-safe collections — over hand-rolled semaphore triples.
9. **Choose ownership-aware locks where ownership matters**: mutexes for mutual exclusion, semaphores for counting and cross-thread/process signalling, `atomic`/futex fast paths for uncontended hot paths.
10. **Design for fairness explicitly**: FIFO wait queues, priority inheritance or ceilings, and anti-barging policies; deadlock-freedom alone does not imply bounded waiting.
11. **Monitor progress, not just CPU activity**: track completed cycles, queue wait times, and deadlines so watchdogs can detect livelock and starvation.
12. **Combine adversarial-schedule testing with invariant proofs**: test random and adversarial schedulers (`pol: 'random'`, `'starve'`, `'timeslice'`), then argue safety via invariants and liveness via ordering/pigeonhole/fairness proofs; 100 clean runs are not a proof (Post-test Q10).
