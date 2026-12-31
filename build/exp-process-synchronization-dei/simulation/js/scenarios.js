/* eslint-env node, browser */
/*
 * Guided scenario presets for the Process Synchronization Virtual Lab.
 * Combines:
 *  - every preset from the reference simulator (/Documents/sync-lab.html PRE table),
 *  - every row of handout §11 ("Before you open the simulator"),
 *  - handout §2 six-step race table and S1 serial-order exercise,
 *  - post-test specific cases (Q2, Q4, Q6, Q7, Q9) and fairness/barging starvation.
 *
 * Every preset carries a machine-checkable `expect` list evaluated from engine state.
 */
(function (root) {
  'use strict';

  const PC_OK = { problem: 'pc', N: 3, P: 2, Q: 2, initialItems: 0, mutexEnabled: true, emptyEnabled: true, fullEnabled: true, protocol: 'standard', pol: 'rr', work: 1, maxCycles: 0, seed: 7, wakePolicy: 'fifo', quantum: 12, fairness: 'none' };
  const DP_OK = { problem: 'dp', n: 5, strategy: 'naive', locksEnabled: true, roomEnabled: true, mutexEnabled: true, pol: 'rr', work: 1, maxCycles: 0, seed: 7, wakePolicy: 'fifo', fairness: 'none', quantum: 12 };

  function pc(extra) { return Object.assign({}, PC_OK, extra || {}); }
  function dp(extra) { return Object.assign({}, DP_OK, extra || {}); }

  const S1_ALIGN = 'P0,P0,P0,P0,P0,P0,P0,C0,C0,C0,C0,C0,C0';
  const S1_RACE_PAT = S1_ALIGN + ',P0,P0,C0,C0,P0,C0';
  const S1_SERIAL_PAT = S1_ALIGN + ',P0,P0,P0,C0,C0,C0';

  const SCENARIOS = [
    // ───────────────────────── Bounded Buffer (PC) ─────────────────────────
    {
      key: 'pc-ok',
      remedyPatch: { mutexEnabled: true, emptyEnabled: true, fullEnabled: true },
      refKey: 'pc.ok',
      group: 'pc-core',
      problem: 'pc',
      title: 'Correct protocol (the remedy)',
      shortTitle: 'PC: Correct protocol',
      docxRef: 'Handout §6 (Bounded buffer), post-test Q10',
      config: pc({ pol: 'random', seed: 3, work: 2 }),
      predict: { category: 'none', horizon: 400 },
      observe: 'Zero failures for at least 400 steps. empty and full block producers/consumers at the right moments; mutex makes in/out/count updates atomic; count equals physical occupancy whenever nobody is mid-update inside the CS. Testing many interleavings supports correctness but only proofs/invariants establish safety in general (post-test Q10).',
      remedy: 'Already the textbook remedy: wait(empty/full) BEFORE lock(mutex), unlock(mutex) BEFORE signal(full/empty). Keep all three semaphores enabled.',
      runSteps: 400,
      expect: [
        { kind: 'categoryNever', category: 'race' },
        { kind: 'categoryNever', category: 'buffer' },
        { kind: 'neverDeadlock' },
        { kind: 'invariantsHold' },
        { kind: 'minCycles', min: 1 },
      ],
    },
    {
      key: 'pc-race',
      refKey: 'pc.race',
      group: 'pc-core',
      problem: 'pc',
      title: 'Race condition: mutex disabled',
      shortTitle: 'PC: Race (no mutex)',
      docxRef: 'Handout §2, §11 row 1 ("Buffer with mutex off; 2 producers, switching between them")',
      config: pc({ N: 3, P: 2, Q: 2, mutexEnabled: false, pol: 'rr', work: 1 }),
      predict: { category: 'race' },
      observe: 'Round-robin switches between processes every micro-instruction. Two producers read the same in pointer, write the same slot, and lose each other\'s in/count updates. count diverges from physical buffer occupancy.',
      remedy: 'Enable the mutex (live toggle, no reset needed): read → compute → write then runs inside one critical section. Incumbents already inside the CS when you flip the switch finish and leave first (overlap drains within ~15 micro-steps; mutex handoff to queued waiters is deferred until the last incumbent exits), so 0 new failures occur after step 200. Past count errors and cumulative overflow/collision counters are not rewritten.',
      runSteps: 200,
      remedyPatch: { mutexEnabled: true },
      expect: [
        { kind: 'categorySeen', category: 'race' },
      ],
    },
    {
      key: 'pc-11-2prod',
      group: 'handout-11',
      problem: 'pc',
      title: '§11.1 Two producers switching between them (mutex off)',
      shortTitle: '§11.1: 2 producers race',
      docxRef: 'Handout §11 row 1',
      config: pc({ N: 4, P: 2, Q: 0, mutexEnabled: false, pol: 'rr', work: 1 }),
      predict: { category: 'race', type: 'lost' },
      observe: 'With only producers (P=2, Q=0) alternating under round-robin, both load the same in into tmp_in and write buf[tmp_in]. Slot collisions overwrite unread items and lost updates corrupt in and count.',
            remedy: 'Reload with mutexEnabled = true (Apply remedy reloads from step 0): in/count updates become atomic, so lost = 0, overwrites = 0, and count = occupancy = 4. With Q = 0 the two producers then block cleanly on empty (expected capacity stall, NOT a race — compare Post-test Q4!).',
      runSteps: 120,
      remedyReset: { mutexEnabled: true },
      expect: [
        { kind: 'firstTypeSeen', type: 'lost' },
        { kind: 'categorySeen', category: 'race' },
      ],
    },
    {
      key: 'pc-s1-race',
      remedyPatch: { mutexEnabled: true },
      group: 'pc-core',
      problem: 'pc',
      title: 'Handout §2 six-step race: count = 5 becomes 4',
      shortTitle: 'S1: 6-step race (5 → 4)',
      docxRef: 'Handout §2 table (count = 5, P adds 1, C subtracts 1) and Exercise S1',
      config: pc({ N: 8, initialItems: 5, P: 1, Q: 1, mutexEnabled: false, pol: 'pattern', pattern: S1_RACE_PAT, work: 1 }),
      predict: { category: 'race', type: 'lost', step: 19 },
      observe: 'Steps 1–13 align P0 at ld count (its count++ micro-ops) and C0 at ld count (its count-- micro-ops); each puts/takes one item so occupancy is still 5 and count is still 5. Steps 14–19 are the exact 6 handout rows: (14) P reads 5, (15) P computes 6, (16) C reads 5, (17) C computes 4, (18) P writes 6, (19) C writes 4! Final count = 4 while physical occupancy = 5. (Because the lock is off, C0 entering CS while P0 is inside is also flagged at step 9.)',
            remedy: 'Live remedy: enable mutex — further critical sections become mutually exclusive (0 new lost updates), though count is already 4 and only a Reset restores a clean count. Or load preset "S1 solution: serial order" to see the interleaving-based S1 answer without changing the lock switch.',
      runSteps: 19,
      expect: [
        { kind: 'firstTypeStep', type: 'lost', step: 19 },
        { kind: 'countIs', value: 4 },
        { kind: 'occIs', value: 5 },
      ],
    },
    {
      key: 'pc-s1-serial',
      remedyReset: { protocol: 'standard', mutexEnabled: true, emptyEnabled: true, fullEnabled: true },
      group: 'pc-core',
      problem: 'pc',
      title: 'S1 solution: serial order gives the correct count 5',
      shortTitle: 'S1: Serial fix (5 stays 5)',
      docxRef: 'Handout Exercise S1 & Answer Key ("steps 1, 2, 5 (count = 6), then ... reads 6, calculates 5 and writes 5")',
      config: pc({ N: 8, initialItems: 5, P: 1, Q: 1, mutexEnabled: false, pol: 'pattern', pattern: S1_SERIAL_PAT, work: 1 }),
      predict: { category: 'race', type: 'lost', expect: 'absent', horizon: 19 },
      observe: 'Identical first 13 alignment steps (P0×7 puts one item, C0×6 takes one item → occupancy back to 5, count still 5). Steps 14–16 run ALL of P0\'s count++ RMW first (reads 5 → computes 6 → writes count = 6). Steps 17–19 then run C0\'s count-- RMW (reads 6 → computes 5 → writes count = 5). Zero lost updates, count = 5 = occupancy at step 19! Note: because mutex is still off, C0\'s lock(mutex) at step 9 is still flagged as entering the surrounding CS while P0 is inside — getting the right arithmetic result on ONE order does not prove mutual exclusion (S1 + Post-test Q10).',
      remedy: 'This preset remedy reloads clean initial state from step 0 with mutex, empty, and full all ENABLED (and standard protocol), reaching 0 failures in 300 steps. Compare with the baseline serial pattern you just ran: serializing read-modify-write by hand worked for that ONE order (count = 5) yet still logged a mutex overlap at step 9 because the lock was off; a real mutex guarantees mutual exclusion for EVERY interleaving.',
      runSteps: 19,
      expect: [
        { kind: 'typeNever', type: 'lost' },
        { kind: 'countIs', value: 5 },
        { kind: 'occIs', value: 5 },
      ],
    },
    {
      key: 'pc-buf',
      refKey: 'pc.buf',
      group: 'pc-core',
      problem: 'pc',
      title: 'Overflow and underflow: semaphores disabled',
      shortTitle: 'PC: Semaphores off',
      docxRef: 'Handout §6 mistake table, post-test Q4',
      config: pc({ N: 2, P: 3, Q: 1, emptyEnabled: false, fullEnabled: false, pol: 'rr', work: 1 }),
      predict: { category: 'buffer' },
      observe: 'Producers never block on empty, so they overwrite full slots (overflow / item loss). Consumers never block on full, so they read empty slots (underflow) and count can go negative.',
      remedy: 'Reload with empty and full enabled (Apply remedy resets counters cleanly): producers then block when empty = 0 and consumers when full = 0, 0 overflows/underflows. Try toggling empty/full ON live mid-run yourself instead: because disabled waits did not decrement them, their values are stale relative to physical slots and count is already corrupted — a few transient overflows occur before blocking resumes, and count ≠ occupancy persists until Reset. Safety damage is not undone retroactively!',
      runSteps: 300,
      remedyReset: { emptyEnabled: true, fullEnabled: true, mutexEnabled: true },
      expect: [
        { kind: 'categorySeen', category: 'buffer' },
      ],
    },
    {
      key: 'pc-overflow',
      group: 'handout-11',
      problem: 'pc',
      title: '§11.2 Semaphores off; run only the producer → Overflow',
      shortTitle: '§11.2: Overflow only',
      docxRef: 'Handout §11 row 2 ("Semaphores off; run only the producer")',
      config: pc({ N: 3, P: 1, Q: 0, emptyEnabled: false, fullEnabled: true, mutexEnabled: true, pol: 'rr', work: 1 }),
      predict: { category: 'buffer', type: 'overflow', step: 44 },
      observe: 'N = 3, one producer P0, no consumers. P0 fills slots 0, 1, 2 in cycles 1–3 without ever blocking on empty. On its 4th item it wraps in to 0 and overwrites unread item #1 at step 44 (OVERFLOW). count keeps rising (4, 5, …) while physical occupancy is capped at N = 3. Zero underflows occur.',
      remedy: 'LIVE patch here enables empty WITHOUT resetting counters — watch the stale-counter lesson! At step 120 empty is still 3 (disabled waits skipped decrementing it) even though 3 items occupy the buffer, so P0 commits 4 more transient overflows (last overflow at step 161; total failures rise from 6 to 10) until enough signal(empty) calls drain empty down to 0, after which P0 blocks cleanly on empty (stops at step 171, no deadlock). That shows why semaphore counters must stay consistent with resource state. For 0-failure clean recovery, click Reset with empty enabled (or load Correct protocol), which restores empty = N from step 0.',
      runSteps: 120,
      remedyPatch: { emptyEnabled: true },
      expect: [
        { kind: 'firstTypeStep', type: 'overflow', step: 44 },
        { kind: 'firstTypeStep', type: 'underflow', step: -1, optional: true },
        { kind: 'typeNever', type: 'underflow' },
        { kind: 'occIs', value: 3 },
      ],
    },
    {
      key: 'pc-underflow',
      group: 'handout-11',
      problem: 'pc',
      title: 'Underflow: full semaphore disabled (consumers only)',
      shortTitle: 'PC: Underflow only',
      docxRef: 'Handout §6 mistake table ("No full semaphore → Underflow")',
      config: pc({ N: 3, P: 0, Q: 2, fullEnabled: false, emptyEnabled: true, mutexEnabled: true, pol: 'rr', work: 1 }),
      predict: { category: 'buffer', type: 'underflow' },
      observe: 'Buffer starts empty. With full disabled, C0 passes wait(full) immediately and reads an empty slot at step 6 (UNDERFLOW). count is decremented below 0, mismatching physical occupancy 0. Zero overflows occur.',
      remedy: 'Enable the full semaphore (live toggle). New consumer cycles block on wait(full) until a producer supplies items.',
      runSteps: 80,
      remedyPatch: { fullEnabled: true },
      expect: [
        { kind: 'firstTypeStep', type: 'underflow', step: 6 },
        { kind: 'typeNever', type: 'overflow' },
      ],
    },
    {
      key: 'pc-q4',
      remedyReset: { Q: 1 },
      group: 'handout-11',
      problem: 'pc',
      title: 'Post-test Q4: N = 3, producer adds 4 items, no consumer',
      shortTitle: 'Q4: Blocks on empty (not deadlock)',
      docxRef: 'Post-test Q4 (answer C: "It blocks on empty after adding 3")',
      config: pc({ N: 3, P: 1, Q: 0, pol: 'rr', work: 1 }),
      predict: { category: 'none', horizon: 100 },
      observe: 'All three counting/mutex tools are ON. P0 produces 3 items (full = 3, empty = 0), then at step 41 blocks on wait(empty) when trying to add item 4. The buffer is NOT overwritten, and the simulator explicitly classifies this as EXPECTED BLOCKING (systemStall), NOT a protocol deadlock, because no consumer exists to release a slot. Note step 41 includes the failed attempt that joins empty\'s wait queue.',
      remedy: 'No protocol bug! Add a consumer (change Q to 1 and Apply & Reset) or run a consumer to free slots. This distinguishes capacity blocking from circular deadlock.',
      runSteps: 80,
      expect: [
        { kind: 'systemStall', value: 'buffer-full-no-consumer' },
        { kind: 'neverDeadlock' },
        { kind: 'noFailures' },
        { kind: 'occIs', value: 3 },
      ],
    },
    {
      key: 'pc-dead',
      remedyReset: { protocol: 'standard' },
      refKey: 'pc.dead',
      group: 'pc-core',
      problem: 'pc',
      title: 'Deadlock: lock(mutex) taken before wait(empty/full)',
      shortTitle: 'PC: Order-trap deadlock',
      docxRef: 'Handout §6 "The order trap", §11 row 3, post-test Q5',
      config: pc({ protocol: 'lock-before-wait', N: 2, P: 2, Q: 1, pol: 'rr', work: 1 }),
      predict: { category: 'deadlock', step: 6 },
      observe: 'Deadlock at step 6. Under round-robin, C0 runs lock(mutex) then blocks on wait(full) (buffer empty) while HOLDING the mutex (hold-and-wait!). P0 and P1 then block on lock(mutex). No semaphore value is negative, yet nobody can proceed: C0 needs a producer to signal full, producers need C0 to release mutex. Circular wait P0 → C0 (with P1 also queued on mutex) is shown in the wait-for graph.',
      remedy: 'Change Protocol to "Standard (wait resource before mutex)" — structural change, so Reset/Apply reloads the correct program; alternatively follow preset PC: Correct protocol.',
      runSteps: 40,
      expect: [
        { kind: 'deadlockAt', step: 6 },
        { kind: 'coffmanAllFour' },
        { kind: 'categorySeen', category: 'deadlock' },
      ],
    },
    {
      key: 'pc-order-full-trap',
      remedyReset: { protocol: 'standard' },
      group: 'handout-11',
      problem: 'pc',
      title: '§11.3 Order trap on a FULL buffer (pre-filled, manual 4 steps)',
      shortTitle: '§11.3: Full-buffer order trap',
      docxRef: 'Handout §11 row 3 ("Lock mutex before wait(empty); fill the buffer") & §6 order-trap paragraph',
      config: pc({ protocol: 'lock-before-wait', N: 2, initialItems: 2, P: 1, Q: 1, pol: 'pattern', pattern: 'P0,P0,P0,C0', work: 1 }),
      predict: { category: 'deadlock', step: 4 },
      observe: 'Buffer starts FULL (2/2, empty = 0). Pattern P0,P0,P0,C0 runs: (1) P0 produces item locally, (2) P0 locks mutex, (3) P0 blocks on wait(empty) STILL HOLDING mutex, (4) C0 — the only process that could free a slot — blocks on lock(mutex). Deadlock at step 4 with the exact textbook 2-process cycle P0 → C0 → P0.',
      remedy: 'Use standard order wait(empty) → lock(mutex). In standard order P0 blocks on empty BEFORE touching mutex, so C0 acquires mutex, takes an item, and wakes P0.',
      runSteps: 10,
      expect: [
        { kind: 'deadlockAt', step: 4 },
        { kind: 'categorySeen', category: 'deadlock' },
      ],
    },
    {
      key: 'pc-nosignal-full',
      remedyReset: { protocol: 'standard' },
      group: 'pc-core',
      problem: 'pc',
      title: 'Forgot signal(full): consumers starve then stall forever',
      shortTitle: 'PC: Missing signal(full)',
      docxRef: 'Handout §6 mistake table ("Forgot signal or unlock")',
      config: pc({ protocol: 'no-signal-full', N: 2, P: 1, Q: 1, pol: 'rr', work: 1 }),
      predict: { category: 'deadlock' },
      observe: 'Producers never execute signal(full). Initially full = 0; P0 puts an item (full stays 0 because signal was omitted), fills the buffer to capacity, then blocks on empty. C0 blocks on full forever because nobody ever signals full. At step 27 both P0 and C0 belong to the permanently blocked set D with no outside signaler → permanent system stall (no-progress-stall deadlock).',
      remedy: 'Switch Protocol back to standard so every put is paired with signal(full) and every take with signal(empty).',
      runSteps: 100,
      expect: [
        { kind: 'deadlockBy', step: 27 },
        { kind: 'categorySeen', category: 'deadlock' },
      ],
    },
    {
      key: 'pc-nosignal-empty',
      remedyReset: { protocol: 'standard' },
      group: 'pc-core',
      problem: 'pc',
      title: 'Forgot signal(empty): producers block after buffer fills',
      shortTitle: 'PC: Missing signal(empty)',
      docxRef: 'Handout §6 mistake table ("Forgot signal or unlock")',
      config: pc({ protocol: 'no-signal-empty', N: 2, P: 1, Q: 1, pol: 'rr', work: 1 }),
      predict: { category: 'deadlock' },
      observe: 'Consumers never signal empty. Producers consume all initial empty tokens, C0 consumes items but never replenishes empty, and eventually producers block on empty while consumers block on full with items stranded/lost: permanent no-progress stall first detected at step 53.',
      remedy: 'Switch Protocol back to standard so signal(empty) always follows unlock(mutex) in the consumer.',
      runSteps: 100,
      expect: [
        { kind: 'deadlockBy', step: 53 },
        { kind: 'categorySeen', category: 'deadlock' },
      ],
    },
    {
      key: 'pc-starve',
      refKey: 'pc.starve',
      group: 'pc-core',
      problem: 'pc',
      title: 'Starvation: adversarial scheduler ignores one process',
      shortTitle: 'PC: Starvation (unfair CPU)',
      docxRef: 'Handout §9 (Starvation)',
      config: pc({ P: 2, Q: 2, pol: 'starve', victim: 2, work: 1 }),
      predict: { category: 'starvation' },
      observe: 'Process index 2 is C0 (producers P0=0, P1=1 come first). The adversarial scheduler picks other runnable processes whenever any exist, so C0 is never scheduled while peers complete dozens of cycles. Others progress; C0 waits without bound — starvation, NOT deadlock.',
      remedy: 'Switch Scheduler to Round-robin (live). C0 is scheduled again, completes cycles, and its starvation recovery step is recorded.',
      runSteps: 300,
      remedyPatch: { pol: 'rr' },
      expect: [
        { kind: 'categorySeen', category: 'starvation' },
        { kind: 'neverDeadlock' },
      ],
    },
    {
      key: 'pc-lifo-starve',
      group: 'pc-core',
      problem: 'pc',
      title: 'Starvation: LIFO semaphore wake-up lets new arrivals overtake',
      shortTitle: 'PC: Starvation (LIFO queue)',
      docxRef: 'Handout §3 Bounded waiting, §5 semaphore queue discipline',
      config: pc({ N: 1, P: 5, Q: 1, work: 1, pol: 'random', seed: 4, wakePolicy: 'lifo' }),
      predict: { category: 'starvation' },
      observe: 'Only 1 buffer slot means producers queue on empty (and C0 on mutex/full). LIFO wakes the MOST RECENTLY queued process first, so fresh arrivals repeatedly overtake older sleepers: producers P0, P3, P4 complete 0 cycles at step 322 while P1, P2 and C0 complete many (P1 = 8, P2 = 4, C0 = 12 cycles at step 322). First starvation alert fires at exact step 322.',
      remedy: 'Change Wake-up order to FIFO (live): oldest waiter is served next, bounded waiting is restored.',
      runSteps: 500,
      remedyPatch: { wakePolicy: 'fifo' },
      expect: [
        { kind: 'categorySeen', category: 'starvation' },
        { kind: 'neverDeadlock' },
      ],
    },
    {
      key: 'pc-completed',
      remedyReset: { maxCycles: 0 },
      group: 'pc-core',
      problem: 'pc',
      title: 'Finite quota & Completed state (maxCycles = 3)',
      shortTitle: 'PC: Completed processes',
      docxRef: 'Process lifecycle states (Ready / Running / Blocked / Completed)',
      config: pc({ N: 2, P: 1, Q: 1, maxCycles: 3, pol: 'rr', work: 1 }),
      predict: { category: 'none', horizon: 150 },
      observe: 'Both P0 and C0 run exactly 3 produce/consume cycles, then enter the Completed state (grey in the diagram, pc parked on the final line). A process that has Completed never runs again and is excluded from runnable/deadlock checks.',
      remedy: 'Increase Max cycles per process (or set 0 for infinite looping) and Apply & Reset to run longer.',
      runSteps: 200,
      expect: [
        { kind: 'allCompleted' },
        { kind: 'neverDeadlock' },
        { kind: 'noFailures' },
      ],
    },

    // ───────────────────────── Dining Philosophers (DP) ─────────────────────────
    {
      key: 'dp-naive',
      remedyReset: { strategy: 'hier' },
      refKey: 'dp.naive',
      group: 'dp-core',
      problem: 'dp',
      title: 'Deadlock: everyone takes left fork first (naive)',
      shortTitle: 'DP: Naive deadlock',
      docxRef: 'Handout §7 trace table & §11 row 4, Exercise S2',
      config: dp({ strategy: 'naive', n: 5, pol: 'rr', work: 1 }),
      predict: { category: 'deadlock', step: 15 },
      observe: 'Steps 1–5: all five philosophers execute think(). Steps 6–10: Ph0..Ph4 each lock their left fork (fork0..fork4), so every fork has one owner. Steps 11–15: each tries its right fork, which is held by its right neighbour → all five block. Deadlock first detected at exact step 15 with cycle Ph0 → Ph1 → Ph2 → Ph3 → Ph4 (and all 4 Coffman conditions true). (Handout trace rows 1–5 omit the think rows and label left pickups 1–5; here think rows are explicit micro-instructions 1–5, so left pickups are steps 6–10.)',
      remedy: 'This preset remedy reloads clean state from step 0 with Strategy = Resource hierarchy (hier) (structural change, so a reload is used); over 300 steps all 5 philosophers eat (cycles [8,8,9,9,7]) with 0 failures and 0 deadlock. Any of the four remedies breaks a Coffman condition: hierarchy / waiter / odd-even break circular wait, both-or-neither breaks hold-and-wait, and try-lock breaks no-preemption/hold-and-wait (livelock risk). Changing only Scheduler live to Random merely DELAYS naive deadlock — it does NOT make the naive protocol deadlock-free.',
      runSteps: 30,
      expect: [
        { kind: 'deadlockAt', step: 15 },
        { kind: 'coffmanAllFour' },
        { kind: 'coffmanCycleTrue' },
      ],
    },
    {
      key: 'dp-left-cycle-free-hier',
      remedyPatch: { locksEnabled: true },
      group: 'handout-11',
      problem: 'dp',
      title: '§11.5 Same order with resource ordering on → at least one eats',
      shortTitle: '§11.5: Same turns + hierarchy',
      docxRef: 'Handout §11 row 5 ("Same order with resource ordering on → At least one philosopher eats"), post-test Q7',
      config: dp({ strategy: 'hier', n: 5, pol: 'rr', work: 1 }),
      predict: { category: 'none', horizon: 300 },
      observe: 'Compare directly with "DP: Naive deadlock": exact same round-robin turn order and think/lock timing, but forks are numbered and each philosopher takes the lower-numbered fork first. Ph4 takes fork 0 before fork 4 (post-test Q7!), so Ph4 blocks on fork 0 while holding nothing — fork 4 is left FREE. Ph3 grabs fork 3 then free fork 4 and completes its first meal at exact step 19 while Ph4 is still blocked! No circular wait forms and everyone eats eventually.',
      remedy: 'Already remedied by resource ordering (breaks circular wait).',
      runSteps: 120,
      expect: [
        { kind: 'neverDeadlock' },
        { kind: 'allAte' },
        { kind: 'coffmanNoCycle' },
      ],
    },
    {
      key: 'dp-race',
      refKey: 'dp.race',
      group: 'dp-core',
      problem: 'dp',
      title: 'Race: fork locks disabled (two eat with one fork)',
      shortTitle: 'DP: Fork locks off',
      docxRef: 'Handout §7 (each fork is a mutex)',
      config: dp({ strategy: 'naive', n: 5, locksEnabled: false, pol: 'rr', work: 3 }),
      predict: { category: 'race' },
      observe: 'Fork binary semaphores are disabled, so wait(fork) never blocks and holders list records everyone who "took" the fork. Neighbours end up holding the SAME fork simultaneously and eat together: fork mutual-exclusion violations and fork-race failures are detected purely from state (first fork-race violation at exact step 21). Whenever two processes hold a fork simultaneously, Coffman mutual-exclusion badge flips to false (violated); fork-unique invariant shows the offending fork and holders.',
      remedy: 'Enable Fork locks (live toggle): fork sharing stops immediately and each philosopher finishes one more meal safely. Watch what happens next under naive left-first order though: once forks are truly exclusive again, circular hold-and-wait reappears and the table DEADLOCKS (~step 245)! Moral: mutual exclusion alone is not enough — you also need a deadlock-free pickup protocol (hierarchy / waiter / both-or-neither / odd-even) via the strategy selector.',
      runSteps: 200,
      remedyPatch: { locksEnabled: true },
      expect: [
        { kind: 'categorySeen', category: 'race' },
        { kind: 'firstTypeStep', type: 'fork-race', step: 21 },
        { kind: 'forkViolationSeen' },
      ],
    },
    {
      key: 'dp-live',
      refKey: 'dp.live',
      group: 'dp-core',
      problem: 'dp',
      title: 'Livelock: try-lock + back-off in lockstep',
      shortTitle: 'DP: Livelock (lockstep)',
      docxRef: 'Handout §9 ("two people in a corridor who keep stepping the same way")',
      config: dp({ strategy: 'try-lock', n: 5, pol: 'rr', work: 1 }),
      predict: { category: 'livelock', step: 120 },
      observe: 'trylock never blocks (no hold-and-wait: when right fork is busy the philosopher immediately drops the left fork and backs off). Under round-robin every philosopher grabs its left fork in the same rhythm, fails on the right fork held by its left neighbour, drops left, pauses 1 step, and repeats in perfect symmetry. Processes stay Running/Ready and execute thousands of instructions, yet meals completed = 0 → LIVELOCK flagged at step 120. Contrast with deadlock: here processes are NOT blocked and Coffman hold-and-wait / circular-wait badges are false!',
      remedy: 'Click "Apply live remedy" to switch Scheduler to Random (breaks symmetry): meals start completing immediately and the live livelock badge clears. Or switch Protocol to hierarchy/waiter.',
      runSteps: 200,
      remedyPatch: { pol: 'random', seed: 5 },
      expect: [
        { kind: 'liveAt', step: 120 },
        { kind: 'neverDeadlock' },
        { kind: 'zeroTotalMeals' },
      ],
    },
    {
      key: 'dp-live-scripted',
      group: 'dp-core',
      remedyPatch: { pol: 'random', seed: 11 },
      problem: 'dp',
      title: 'Livelock then live recovery (symmetry broken by random scheduler)',
      shortTitle: 'DP: Livelock + recovery script',
      docxRef: 'Handout §9 (livelock remedy: randomness / backoff asymmetry)',
      config: dp({ strategy: 'try-lock', n: 5, pol: 'rr', work: 1 }),
      predict: { category: 'livelock' },
      observe: 'Scripted two-phase demonstration: Phase 1 runs 180 steps under deterministic round-robin and confirms livelock with 0 meals. Phase 2 switches the scheduler LIVE to random (seed 11) without resetting and runs 600 steps: philosophers desynchronize and everyone eats.',
      remedy: 'Randomized scheduling or randomized back-off (or deterministic hierarchy protocol) breaks symmetric retry loops.',
      runSteps: 180,
      script: [
        { action: 'run', steps: 180 },
        { action: 'live', patch: { pol: 'random', seed: 11 } },
        { action: 'run', steps: 600 },
      ],
      expect: [
        { kind: 'categorySeen', category: 'livelock' },
        { kind: 'neverDeadlock' },
        { kind: 'minCycles', min: 3 },
        { kind: 'liveNowFalse' },
      ],
    },
    {
      key: 'dp-starve',
      refKey: 'dp.starve',
      group: 'dp-core',
      problem: 'dp',
      title: 'Starvation: deadlock-free but unfair CPU scheduler',
      shortTitle: 'DP: Starvation (CPU bias)',
      docxRef: 'Handout §9 (Starvation)',
      config: dp({ strategy: 'hier', n: 5, pol: 'starve', victim: 2, work: 1 }),
      predict: { category: 'starvation' },
      observe: 'Hierarchy prevents deadlock completely (everyone else keeps eating!), but the scheduler deliberately bypasses Ph2 (victim index 2) whenever anyone else is runnable. Ph2 stays runnable (Ready) with 0 meals while total meals climb into the hundreds.',
      remedy: 'Switch Scheduler to Longest-waiting first (aging) or Round-robin (live): Ph2 gets CPU immediately and finishes a meal.',
      runSteps: 300,
      remedyPatch: { pol: 'longest' },
      expect: [
        { kind: 'categorySeen', category: 'starvation' },
        { kind: 'neverDeadlock' },
      ],
    },
    {
      key: 'dp-starve-both-intrinsic',
      group: 'dp-core',
      problem: 'dp',
      title: 'Starvation despite fair-looking protocol: barging on both-or-neither',
      shortTitle: 'DP: Intrinsic starvation (barging)',
      docxRef: 'Handout §9 (P1 overlaps P0 and P2) & §11 rows 6–7 ("Alternate P0 and P2 so their meals overlap → P1 starves", "Repeat with aging or FIFO → P1 eventually eats"), Exercise S3',
      config: dp({ strategy: 'both-or-neither', fairness: 'none', pol: 'timeslice', quantum: 12, work: 1, n: 5 }),
      predict: { category: 'starvation' },
      observe: 'Protocol is deadlock-free (hold-and-wait is broken, both forks are taken atomically or not at all). However with fork fairness = none and an OS time-slice runqueue (quantum = 12), a woken philosopher joins the back of the ready queue while running neighbours finish their quantum and re-grab both forks. Ph1 and Ph4 get overtaken repeatedly: they execute instructions and sleep briefly, yet finish 0 meals while others complete dozens. Starvation is first detected at step 249 with NO deadlock.',
      remedy: 'Live remedy: set Fork fairness to FIFO (ticket order) or Aging (longest-hungry first) via "Apply live remedy" — no reset. Woken/bypassed philosophers keep their priority and finish meals within a few dozen steps (watch their recovery step!).',
      runSteps: 350,
      remedyPatch: { fairness: 'fifo' },
      expect: [
        { kind: 'categorySeen', category: 'starvation' },
        { kind: 'neverDeadlock' },
        { kind: 'starvedNonEmpty' },
      ],
    },
    {
      key: 'dp-starve-recovery-script',
      remedyPatch: { fairness: 'fifo' },
      group: 'dp-core',
      problem: 'dp',
      title: 'Scripted proof: starvation without deadlock, cured live by FIFO fairness',
      shortTitle: 'DP: Starvation → FIFO cure',
      docxRef: 'Handout §11 rows 6–7 & S3 ("No. Others may keep overtaking one philosopher. Fairness needs FIFO service, aging...")',
      config: dp({ strategy: 'both-or-neither', fairness: 'none', pol: 'timeslice', quantum: 12, work: 1, n: 5 }),
      predict: { category: 'starvation' },
      observe: 'Script: 350 steps with fairness = none (starvation confirmed, deadlock never occurs, total meals keep rising) → apply fairness = fifo live → 600 more steps. Every philosopher eats; previously starved processes record a recovery step.',
      remedy: 'FIFO ticket order or aging on fork requests (bounded waiting).',
      script: [
        { action: 'run', steps: 350 },
        { action: 'live', patch: { fairness: 'fifo' } },
        { action: 'run', steps: 600 },
      ],
      runSteps: 350,
      expect: [
        { kind: 'categorySeen', category: 'starvation' },
        { kind: 'neverDeadlock' },
        { kind: 'allAte' },
        { kind: 'starvationAllRecovered' },
      ],
    },

    // ───────────────────────── DP Remedies (§8 table) ─────────────────────────
    {
      key: 'dp-hier',
      remedyPatch: { locksEnabled: true, pol: 'rr' },
      refKey: 'dp.hier',
      group: 'dp-remedies',
      problem: 'dp',
      title: 'Remedy: Resource ordering (hierarchy, lower fork first)',
      shortTitle: 'DP remedy: Hierarchy',
      docxRef: 'Handout §8 Remedies row 1, post-test Q7 (P4 picks fork 0)',
      config: dp({ strategy: 'hier', n: 5, pol: 'random', work: 1, seed: 7 }),
      predict: { category: 'none', horizon: 500 },
      observe: 'Every philosopher locks min(L, R) first, then max(L, R). Forks form a global acyclic order, so a cycle of processes waiting on higher forks can never close. P4 (left fork 4, right fork 0) locks fork 0 first — check Ph4\'s pseudocode line 1!',
      remedy: 'Resource ordering (breaks circular wait). Does not by itself guarantee fairness against an adversarial CPU scheduler (pair with round-robin/aging CPU policy).',
      runSteps: 500,
      expect: [
        { kind: 'neverDeadlock' },
        { kind: 'noFailures' },
        { kind: 'invariantsHold' },
        { kind: 'allAte' },
        { kind: 'firstForkOf', pid: 4, fork: 0 },
      ],
    },
    {
      key: 'dp-waiter',
      remedyPatch: { roomEnabled: true, locksEnabled: true },
      refKey: 'dp.waiter',
      group: 'dp-remedies',
      problem: 'dp',
      title: 'Remedy: Waiter (room semaphore = n − 1 = 4)',
      shortTitle: 'DP remedy: Waiter (n−1)',
      docxRef: 'Handout §8 Remedies row 2, post-test Q9',
      config: dp({ strategy: 'waiter', n: 5, roomEnabled: true, pol: 'random', work: 1, seed: 7 }),
      predict: { category: 'none', horizon: 500 },
      observe: 'Before touching forks a philosopher must wait(room), where room starts at n − 1 = 4. At most 4 philosophers can hold or seek forks at once; at least 1 philosopher stays outside the fork competition (semaphore room tracks tokens). Pigeonhole principle on 4 seated philosophers and 5 forks guarantees someone can acquire both forks. Only after eating does a philosopher signal(room). If room is toggled off live, deadlock protection is removed.',
      remedy: 'Keep roomEnabled = true (waiter semaphore enabled). Turning it off live removes the n − 1 guard (classic experiment: toggle "room" off and switch scheduler to see hold-and-wait circle return!).',
      runSteps: 500,
      expect: [
        { kind: 'neverDeadlock' },
        { kind: 'noFailures' },
        { kind: 'allAte' },
        { kind: 'invariantsHold' },
      ],
    },
    {
      key: 'dp-both',
      remedyPatch: { fairness: 'fifo', mutexEnabled: true, locksEnabled: true },
      refKey: 'dp.both',
      group: 'dp-remedies',
      problem: 'dp',
      title: 'Remedy: Both or neither (atomic pair under table mutex + CV)',
      shortTitle: 'DP remedy: Both or neither',
      docxRef: 'Handout §8 Remedies row 3, post-test Q6 (removes hold-and-wait)',
      config: dp({ strategy: 'both-or-neither', n: 5, fairness: 'fifo', pol: 'random', work: 1, seed: 7 }),
      predict: { category: 'none', horizon: 500 },
      observe: 'Each philosopher locks table_mutex, checks whether BOTH adjacent forks are free, and only then takes both. If not both are free (or its FIFO ticket turn has not come), cond_wait atomically RELEASES table_mutex and sleeps — so nobody ever holds one fork while waiting for the other! Hold-and-wait is false in the Coffman panel. Fork fairness = fifo guarantees a waiting philosopher cannot be bypassed once at the head of the ticket queue. Note: tryboth executes atomically inside one engine instruction; disabling table mutex still records overlapping holders on table.',
      remedy: 'Keep fairness = FIFO or Aging for bounded waiting (see "DP: Intrinsic starvation (barging)" to see what happens with fairness = none).',
      runSteps: 500,
      expect: [
        { kind: 'neverDeadlock' },
        { kind: 'noFailures' },
        { kind: 'allAte' },
        { kind: 'coffmanNoHoldWait' },
        { kind: 'invariantsHold' },
      ],
    },
    {
      key: 'dp-asym',
      remedyPatch: { locksEnabled: true, pol: 'rr' },
      refKey: 'dp.asym',
      group: 'dp-remedies',
      problem: 'dp',
      title: 'Remedy: Odd/even asymmetric fork order',
      shortTitle: 'DP remedy: Odd/even rule',
      docxRef: 'Handout §8 Remedies row 4 ("Odd philosophers take left first; even ones take right first"), pre-test Q7',
      config: dp({ strategy: 'asym', n: 5, pol: 'random', work: 1, seed: 7 }),
      predict: { category: 'none', horizon: 500 },
      observe: '0-based indexing convention used by this lab (matching §7 "Pi uses fork i (left) and fork (i+1) mod n (right)"): L = fork i, R = fork (i+1) mod n. Odd indices (Ph1, Ph3 — the 2nd and 4th seats) take L first; even indices (Ph0, Ph2, Ph4) take R first. So at n = 5 first forks are [fork1, fork1, fork3, fork3, fork0] and fork hold-and-wait edges are fork1→fork0, fork1→fork2, fork3→fork2, fork3→fork4, fork0→fork4: every edge goes from an odd fork to an even fork, and even forks lead at most into the sink fork(n−1), so the fork hold-and-wait graph is acyclic for every n (even or odd). (If your class numbers seats 1..5, "odd-numbered philosopher" P1, P3, P5 corresponds to 0-based Ph0, Ph2, Ph4 taking right first — mirror convention, also cycle-free.)',
      remedy: 'Asymmetric pickup order breaks circular wait (Coffman circular-wait badge stays false).',
      runSteps: 500,
      expect: [
        { kind: 'neverDeadlock' },
        { kind: 'noFailures' },
        { kind: 'allAte' },
        { kind: 'invariantsHold' },
      ],
    },
    {
      key: 'dp-waiter-room-off',
      group: 'dp-remedies',
      problem: 'dp',
      title: 'Negative control: Waiter protocol with room semaphore disabled',
      shortTitle: 'DP negative: room off',
      docxRef: 'Handout §8 Remedies (why each remedy\'s key mechanism matters)',
      config: dp({ strategy: 'waiter', n: 5, roomEnabled: false, pol: 'rr', work: 1 }),
      predict: { category: 'deadlock' },
      observe: 'The waiter program still contains wait(room) and signal(room), but room is DISABLED so every philosopher passes without taking a token — all 5 can compete for forks just like naive! Under round-robin this reproduces the all-left-then-all-right circular wait (exact step verified in live checklist below). This proves the remedy comes from the n − 1 semaphore token, not from the label on the protocol dropdown.',
      remedy: 'Reload with room semaphore enabled (Apply remedy resets to step 0 with room = n − 1 = 4): at most 4 philosophers can hold forks while competing, so at least one always finds both forks free — 0 deadlocks and everyone eats. Try toggling room ON *live* without Reset after step 20 instead: all 5 already hold left forks and form a closed wait circle, so nobody wakes up! Deadlock prevention works from the start; it cannot retroactively unlock a formed cycle.',
      runSteps: 40,
      remedyReset: { roomEnabled: true },
      expect: [
        { kind: 'deadlockBy', step: 20 },
      ],
    },
    {
      key: 'dp-n2-asym-posttest',
      remedyPatch: { locksEnabled: true, pol: 'rr' },
      group: 'posttest',
      problem: 'dp',
      title: 'Post-test Q6 & Q9 interactive lab bench',
      shortTitle: 'DP: Compare all 4 remedies',
      docxRef: 'Post-test Q6, Q7, Q9 & S2/S3',
      config: dp({ strategy: 'hier', n: 5, pol: 'random', work: 1, seed: 21 }),
      predict: { category: 'none', horizon: 400 },
      observe: 'Benchmark bench: start from resource ordering under random scheduling, record observations to the Notebook, then switch Strategy through waiter (Q9: why 4 of 5 compete), both-or-neither (Q6: removes hold-and-wait), and asym. Compare Jain fairness index, total meals in fixed step budgets, and Coffman badges.',
      remedy: 'All four remedies break a Coffman condition; only fairness rules (FIFO/aging) additionally guarantee bounded waiting (S3).',
      runSteps: 400,
      expect: [
        { kind: 'neverDeadlock' },
        { kind: 'allAte' },
        { kind: 'invariantsHold' },
      ],
    },
  ];

  const GROUPS = [
    { key: 'pc-core', label: 'Producer–Consumer: Core Scenarios', problem: 'pc' },
    { key: 'dp-core', label: 'Dining Philosophers: Failures & Fairness', problem: 'dp' },
    { key: 'handout-11', label: 'Handout §11 Guided Table Experiments', problem: 'both' },
    { key: 'dp-remedies', label: 'Deadlock Remedies & Negative Controls', problem: 'dp' },
    { key: 'posttest', label: 'Post-test Exploration Benches', problem: 'both' },
  ];

  const TYPE_NAMES = {
    lost: 'lost update',
    mutex: 'mutex mutual-exclusion violation',
    'fork-race': 'fork mutual-exclusion violation',
    overwrite: 'slot overwrite collision',
    overflow: 'buffer overflow',
    underflow: 'buffer underflow',
    dead: 'deadlock',
    starve: 'starvation',
    live: 'livelock',
  };

  function getScenario(key) {
    return SCENARIOS.find((s) => s.key === key) || SCENARIOS[0];
  }

  /* Run a scenario's declarative script (or default runSteps) without touching DOM. */
  function runScenarioScript(eng, scenario, opts) {
    const o = opts || {};
    const recordHistory = o.recordHistory === true;
    if (scenario.script) {
      for (const step of scenario.script) {
        if (step.action === 'run') {
          eng.run(step.steps, { recordHistory });
        } else if (step.action === 'live') {
          eng.updateLive(step.patch);
        }
      }
      return eng;
    }
    const steps = scenario.runSteps || 300;
    if (scenario.config.pol === 'manual' && !(o.allowManualRun)) {
      // Default run respects manual policy (0 steps executed unless pidFn given).
      eng.run(steps, { recordHistory });
    } else {
      eng.run(steps, { recordHistory });
    }
    return eng;
  }

  /* Evaluate machine-checkable scenario expectations from current engine state. */
  function checkExpectations(eng, expectList) {
    const S = eng.state;
    const out = [];
    const add = (ok, text) => out.push({ ok: !!ok, text });
    (expectList || []).forEach((e) => {
      if (e.optional) return;
      switch (e.kind) {
        case 'firstFailureStep':
          add(S.firstFailure && S.firstFailure.step === e.step,
            `First failure at step ${e.step} (actual: ${S.firstFailure ? S.firstFailure.step : 'none'})`);
          break;
        case 'firstTypeSeen':
          add(S.firstByType && S.firstByType[e.type] != null,
            `Observed at least one "${TYPE_NAMES[e.type] || e.type}" event (actual first step: ${S.firstByType ? (S.firstByType[e.type] || 'none') : 'none'})`);
          break;
        case 'firstTypeStep':
          add(S.firstByType && S.firstByType[e.type] === e.step,
            `First "${TYPE_NAMES[e.type] || e.type}" at step ${e.step} (actual: ${S.firstByType ? (S.firstByType[e.type] || 'none') : 'none'})`);
          break;
        case 'typeNever':
          add(!S.firstByType || S.firstByType[e.type] == null,
            `Zero "${TYPE_NAMES[e.type] || e.type}" events (first seen: ${S.firstByType && S.firstByType[e.type] ? S.firstByType[e.type] : 'never'})`);
          break;
        case 'deadlockAt':
          add(S.firstDeadlockStep === e.step,
            `Deadlock first detected at exact step ${e.step} (actual: ${S.firstDeadlockStep == null ? 'none' : S.firstDeadlockStep})`);
          break;
        case 'deadlockBy':
          add(S.firstDeadlockStep != null && S.firstDeadlockStep <= e.step,
            `Deadlock first detected by step ${e.step} (actual: ${S.firstDeadlockStep == null ? 'none' : S.firstDeadlockStep})`);
          break;
        case 'neverDeadlock':
          add(S.firstDeadlockStep == null,
            `No deadlock ever occurred (first deadlock step: ${S.firstDeadlockStep == null ? 'none' : S.firstDeadlockStep})`);
          break;
        case 'noFailures':
          add(S.failLog.length === 0,
            `Zero failure events logged (actual failLog length: ${S.failLog.length})`);
          break;
        case 'categorySeen':
          add((S.categories[e.category] || 0) > 0,
            `Failure category "${e.category}" observed (count: ${S.categories[e.category] || 0})`);
          break;
        case 'categoryNever':
          add(!(S.categories[e.category] > 0),
            `Failure category "${e.category}" never occurred (count: ${S.categories[e.category] || 0})`);
          break;
        case 'liveAt':
          add(S.livelockInfo && S.livelockInfo.firstStep === e.step,
            `Livelock first detected at exact step ${e.step} (actual: ${S.livelockInfo ? S.livelockInfo.firstStep : 'none'})`);
          break;
        case 'liveNowFalse':
          add(!S.live,
            `Livelock is no longer active at the end of the run (live flag = ${S.live})`);
          break;
        case 'zeroTotalMeals':
          add(S.totalCycles === 0,
            `Zero completed meals/cycles during livelock (actual total cycles: ${S.totalCycles})`);
          break;
        case 'minCycles': {
          const minC = S.procs.length ? Math.min.apply(null, S.procs.map((p) => p.cycles)) : 0;
          add(S.procs.length > 0 && minC >= e.min,
            `Every process completed ≥ ${e.min} cycles (minimum actual: ${minC}; per-process: [${S.procs.map((p) => p.cycles).join(', ')}])`);
          break;
        }
        case 'allAte':
          add(S.procs.length > 0 && S.procs.every((p) => p.cycles >= 1),
            `Every process/philosopher has eaten/completed at least 1 cycle (cycles: [${S.procs.map((p) => p.cycles).join(', ')}])`);
          break;
        case 'allCompleted':
          add(S.procs.length > 0 && S.procs.every((p) => p.state === 'completed'),
            `All processes reached Completed state ([${S.procs.map((p) => p.name + ':' + p.state).join(', ')}])`);
          break;
        case 'starvedNonEmpty':
          add(Object.keys(S.starved).length > 0,
            `At least one process experienced starvation (starved ids: [${Object.keys(S.starved).join(', ')}])`);
          break;
        case 'starvationAllRecovered': {
          const recs = Object.values(S.starved);
          const allRec = recs.length > 0 && recs.every((r) => r.recoveredStep != null) && Object.keys(S.starvationOngoing).length === 0;
          add(allRec,
            `Every starved process later completed a cycle (recovery steps: [${recs.map((r) => (r.recoveredStep == null ? 'still starved' : r.recoveredStep)).join(', ')}]; ongoing starvation count: ${Object.keys(S.starvationOngoing).length})`);
          break;
        }
        case 'systemStall':
          add(S.systemStall && S.systemStall.kind === e.value,
            `Expected-blocking indicator "${e.value}" shown (actual: ${S.systemStall ? S.systemStall.kind : 'none'})`);
          break;
        case 'countIs':
          add(S.vars.count === e.value,
            `Shared count variable equals ${e.value} (actual: ${S.vars.count})`);
          break;
        case 'occIs': {
          const occ = S.buf.filter((x) => x !== null).length;
          add(occ === e.value, `Physical buffer occupancy equals ${e.value} (actual: ${occ})`);
          break;
        }
        case 'invariantsHold': {
          const bad = eng.invariants().filter((c) => c.ok === false);
          add(bad.length === 0,
            `All hard safety invariants hold (violations: ${bad.length ? bad.map((c) => c.id).join(', ') : '0'})`);
          break;
        }
        case 'coffmanAllFour':
          add(S.coffman.allFour === true,
            `All four Coffman conditions hold simultaneously (me=${S.coffman.me}, hw=${S.coffman.hw}, np=${S.coffman.np}, cw=${S.coffman.cw})`);
          break;
        case 'coffmanCycleTrue':
          add(S.coffman.cw === true, `Circular wait present in wait-for graph (cw=${S.coffman.cw})`);
          break;
        case 'coffmanNoCycle':
          add(S.coffman.cw === false, `No circular wait in wait-for graph (cw=${S.coffman.cw})`);
          break;
        case 'coffmanNoHoldWait':
          add(S.coffman.hw === false, `Hold-and-wait absent (hw=${S.coffman.hw})`);
          break;
        case 'forkViolationSeen':
          add(S.stats.forkViolations > 0 || S.failCounts['fork-race'] > 0,
            `Fork sharing violations recorded from holders state (forkViolations=${S.stats.forkViolations})`);
          break;
        case 'firstForkOf': {
          const p = S.procs[e.pid];
          const firstLock = p ? p.prog.find((x) => x.op === 'wait' || x.op === 'try') : null;
          const semName = firstLock ? firstLock.sem : null;
          add(semName === 'fork' + e.fork,
            `${p ? p.name : 'pid ' + e.pid} acquires fork${e.fork} first (first lock instruction targets ${semName || 'none'})`);
          break;
        }
        default:
          add(false, `Unknown expectation kind ${e.kind}`);
      }
    });
    return { ok: out.every((r) => r.ok), results: out };
  }

  const API = {
    SCENARIOS,
    GROUPS,
    getScenario,
    runScenarioScript,
    checkExpectations,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.SyncScenarios = API;
})(typeof window !== 'undefined' ? window : globalThis);
