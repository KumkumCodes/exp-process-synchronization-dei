# Applications

## Key Concepts at a Glance

### 1. Bounded-Buffer (Producer–Consumer)
- Models every data path with finite capacity and two unequal rates
- Real examples: kernel pipe, socket send buffer, thread-pool queue, message broker, sensor ring buffer
- Three guards: do not add to full buffer, do not remove from empty, protect critical section
- Tools: `empty` (counts free slots), `full` (counts ready items), `mutex` (ownership)

### 2. Dining Philosophers
- Models any task needing >1 exclusive resource at once
- Real examples: DB transaction locking several rows, device driver claiming DMA + controller, robot arm requesting 2 workspace cells
- Two precise questions: (1) what invariant must never break? (2) what progress is guaranteed?

### 3. Safety vs Liveness
- **Safety**: "Nothing bad ever happens" — mutual exclusion, no overflow, no underflow, correct count = occupancy, item conservation
- **Liveness**: "Something good eventually happens" — deadlock freedom, starvation freedom (bounded waiting), no livelock
- Both are required for a correct solution

### 4. Synchronization Tools and Trade-offs
| Strategy | Breaks | Strength | Residual Risk | Preset |
|---|---|---|---|---|
| `hier` | CW | No extra semaphore; static checkable | Still starves under unfair CPU | `dp-hier` |
| `waiter` | CW (pigeonhole) | Simple admission control; caps contention | Reduces parallelism; no fairness guarantee | `dp-waiter` |
| `both-or-neither` | HW | No hold-and-wait at all; Mesa CV pattern | Barging starvation unless `fairness: 'fifo'` or `'aging'` | `dp-both` |
| `asym` | CW (parity) | Distributed decision, no central semaphore | Parity seam on odd `n`; unfair CPU can still starve | `dp-asym` |
| `try-lock` | NP and HW | Never sleeps holding a resource; ideal for real-time | Deterministic lockstep livelock without randomized backoff | `dp-live` |

### 4. Key Invariants (what the engine checks)
- `buf-bounds`: physical occupancy `0 ≤ occ ≤ N` — always true by slot accounting
- `count-match`: `count === occ` → ok; unequal → warn if inside CS and mutex enabled, else bad
- `item-ledger`: `initialItems + produced − removed − overwritten = occ` — always exact even when count is wrong
- `fork-unique`: `holders.length > 1` for any fork — bad regardless of `on` state
- `pc-safety-theorem`: cumulative `overflows = underflows = overwrites = 0` — historical, stays bad after live patch

### 5. Real-World Analogues
- Pipes, terminal queues, kernel ring buffers → `empty`/`full`/`mutex`
- TCP send/receive buffers → sliding window as distributed counting semaphore
- Thread pools + work queues → bounded producer–consumer with rejection policies
- Message brokers (Kafka) + backpressure → deliberate propagation of "no free slots" upstream
- Database transactions + two-phase locking → hold-and-wait and deadlock
- Distributed mutex → Lamport logical clocks, Ricart–Agrawala permission exchange
- Language runtimes (Java synchronized, Go channels, C11 atomics, Rust ownership) → concrete API mappings and pitfalls

### 6. Practical Design Checklist (12 Rules)
1. Publish a lock-order hierarchy; enforce with static analysis or runtime validators
2. Never hold a lock across blocking I/O, user callbacks, or another lock's slow wait
3. Keep critical sections short and of bounded duration
4. Bound every queue and pool; define an explicit overflow policy
5. Always re-check predicates in a `while` loop after a CV wakeup; add FIFO/aging discipline
6. Use timeouts and randomized exponential backoff with jitter; never retry symmetric tryLock in lockstep
7. Prefer higher-level concurrent primitives — bounded blocking queues, channels, STM, thread-safe collections
8. Choose ownership-aware locks where ownership matters: mutex for mutual exclusion, semaphore for counting/signal
9. Design for fairness explicitly: FIFO wait queues, priority inheritance/ceilings, and anti-barging policies
10. Monitor progress, not just CPU activity: track completed cycles, queue wait times, and deadlines
11. Combine adversarial-schedule testing with invariant proofs: test random and adversarial schedulers, then argue safety via invariants and liveness via ordering/pigeonhole/fairness proofs
12. 100 clean runs are not a proof (Post-test Q10)