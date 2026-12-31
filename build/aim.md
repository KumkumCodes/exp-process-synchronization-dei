### Aim of the experiment

Why do programs that work perfectly when run alone sometimes produce wrong answers, freeze forever, or leave one process waiting endlessly when they run together? In this experiment you will **see** concurrency happen one atomic step at a time on two classic problems — the **Bounded-Buffer Producer–Consumer** problem and **Dining Philosophers** — by controlling the exact interleaving of instructions, switching locks and semaphores on and off **live**, and predicting failures *before* you run them.

The theory and question bank follow the course handout *Process Synchronization: Problem 4 — Producer–Consumer and Dining Philosophers* (Dayalbagh Educational Institute). The interactive simulation is a deterministic, event-driven micro-step engine built specifically for this lab: every semaphore value, wait queue, lock owner, buffer slot, fork holder, process state, Coffman flag, and failure verdict is computed from state, never scripted as animation.

**Learning objectives**

By the end of this experiment, you will be able to:

1. Explain why programs that are correct on their own can fail when they run together — because non-atomic read–modify–write sequences interleave.
2. Use a **mutex** and a **counting semaphore**, state how they differ (ownership vs. counting, `lock`/`unlock` vs. `wait`/`signal`, direct handoff on `signal`), and explain why a mutex must be released before sleeping on a resource semaphore.
3. Trace the bounded-buffer protocol with `empty`, `full`, and `mutex` and verify the three safety rules: never overflow, never underflow, never access the buffer concurrently.
4. Recognise **race condition**, **buffer overflow/underflow**, **deadlock**, **starvation**, **livelock**, and **system stall** in an execution trace, distinguish **safety** failures from **liveness** failures, and choose an appropriate remedy.
5. State the four **Coffman conditions** (mutual exclusion, hold and wait, no preemption, circular wait), read a wait-for graph, and explain why breaking *any one* of the four conditions prevents circular-wait deadlock.
6. Compare Dining Philosophers remedies — **resource ordering**, **waiter/room semaphore**, **both-or-neither** (with mutex and condition variable), **odd/even asymmetry**, and **try-lock with backoff** — and explain which Coffman condition each one breaks.
7. Explain why preventing deadlock does **not** automatically prevent starvation, and how **FIFO wakeup** or **aging/fairness** restores progress for overtaken processes.
8. Design reproducible experiments using **manual scheduling**, custom **order patterns**, **seeded random** scheduling, **time-slice quanta**, **single-step**, **undo/redo**, and **prediction locking**, and justify why passing 100 unlucky-free test runs does not prove a concurrent program correct.

**What you will do in the simulator**

- Run **30 curated scenario presets** organised in five groups (bounded-buffer core, dining core, handout §11 table, deadlock/livelock/starvation remedies, and post-test demonstrations), or build your own configuration from **capacity N (1–10)**, **producers P (0–6)**, **consumers Q (0–6)**, **initial items**, **philosopher count n (3–8)**, protocol/strategy, work ticks, and maximum cycles.
- Toggle **mutex**, **`empty`**, **`full`**, **fork locks**, **`room`**, and **`table` mutex** on or off **while the simulation is running** to observe both instant consequences and non-retroactive recovery limits.
- Lock a **prediction** (failure category, optional exact failure subtype, optional exact step, or "predict ABSENT for H steps") before executing, then run until the verdict and compare against machine-verified expectations.
- Inspect state-derived diagrams, pseudocode with live program-counter highlighting, shared-resource and semaphore tables, Coffman condition badges, wait-for graphs, invariant checks, time-series charts, Jain fairness index, a filterable micro-op trace, and an **observation notebook** with CSV/JSON export.

**Prerequisites**

- No prior operating-systems background is required for the pre-test; everyday ideas of locks, queues, and shared shelves are enough to start.
- For the full experiment, familiarity with basic programming concepts (variables, loops, function calls, and `if` conditions) is helpful. All necessary theory is in the **Theory** tab.
