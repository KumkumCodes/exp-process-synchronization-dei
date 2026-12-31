/* eslint-env node, browser */
/*
 * Process Synchronization Lab — deterministic, event-driven simulation engine.
 * Pure state machine with no DOM dependencies: runs in the browser (window.SyncCore)
 * and in Node (module.exports) for automated validation.
 *
 * Semantics (matching the Process Synchronization theory handout):
 *  - Enabled semaphore values never go below 0. Blocked processes are listed in
 *    explicit wait queues attached to each semaphore (FIFO default; LIFO/random optional).
 *  - wait(S):  if S disabled -> pass without decrementing (flagged as unprotected);
 *              else if S > 0 -> decrement by 1 and continue;
 *              else -> block at this instruction and join S.queue.
 *  - signal(S): if S disabled -> no-op;
 *               else if S.queue non-empty -> wake one waiter and hand the token/lock
 *               directly to it (S.value unchanged, woken process advances past its wait);
 *               else S.value += 1.
 *  - Mutexes and fork locks have owners (holders). Only enabled locks enforce exclusion;
 *    disabled locks still record simultaneous holders so mutual-exclusion violations are
 *    detected from state rather than scripted.
 *  - running = currently holding the CPU (the process that executed the latest step);
 *    ready = runnable and waiting for CPU; blocked = sleeping on a semaphore/condition
 *    queue; completed = finished maxCycles cycles and exited.
 */
(function (root) {
  'use strict';

  const CATEGORY_OF = {
    lost: 'race',
    mutex: 'race',
    'fork-race': 'race',
    overwrite: 'race',
    overflow: 'buffer',
    underflow: 'buffer',
    dead: 'deadlock',
    starve: 'starvation',
    live: 'livelock',
  };

  const CATEGORY_LABELS = {
    none: 'No failure (safe & deadlock-free)',
    race: 'Race condition / mutual-exclusion violation',
    buffer: 'Buffer overflow or underflow',
    deadlock: 'Deadlock (permanent circular/system stall)',
    starvation: 'Starvation (others progress, one does not)',
    livelock: 'Livelock (busy, but no cycle completes)',
  };

  const REMEDIES = {
    lost: 'Enable the mutex so the whole read → compute → write sequence runs inside one critical section.',
    mutex: 'Enable the mutex so only one process can be inside the critical section at a time.',
    'fork-race': 'Enable fork locks (binary semaphores / mutexes) so each fork has at most one holder.',
    overwrite: 'Enable mutex and semaphores so slot index and buffer state are updated atomically.',
    count: 'Guard shared counter updates with the mutex; verify count matches physical occupancy outside the CS.',
    overflow: 'Enable the empty counting semaphore (init N) so producers block instead of writing into a full buffer.',
    underflow: 'Enable the full counting semaphore (init 0) so consumers block instead of reading from an empty buffer.',
    dead: 'Break one Coffman condition: reserve slot before mutex (PC); resource ordering, waiter (n−1), both-or-neither, or odd/even (DP).',
    starve: 'Use a fair scheduler (round-robin / longest-waiting aging), FIFO wake-up queues, or fairness=fifo/aging on both-or-neither.',
    live: 'Break symmetry with a random scheduler or randomised back-off, or use a deadlock-free protocol (hierarchy / waiter / both-or-neither).',
  };

  const BASE_DEFAULTS = {
    problem: 'pc',           // 'pc' | 'dp'
    N: 3,                    // buffer capacity 1..10
    P: 2,                    // producers 0..6
    Q: 2,                    // consumers 0..6 (P+Q >= 1)
    initialItems: 0,         // pre-filled items in buffer 0..N (S1 uses N=8, initialItems=5)
    n: 5,                    // philosophers / forks 3..8
    mutexEnabled: true,      // PC mutex & DP table mutex (both-or-neither)
    emptyEnabled: true,      // PC empty semaphore
    fullEnabled: true,       // PC full semaphore
    roomEnabled: true,       // DP waiter room semaphore (init n-1)
    locksEnabled: true,      // DP per-fork binary semaphores
    protocol: 'standard',    // PC: standard | lock-before-wait | no-signal-full | no-signal-empty
    strategy: 'naive',       // DP: naive | hier | waiter | both-or-neither | asym | try-lock
    work: 1,                 // ticks per think/produce/consume/eat local work instruction (1..6)
    maxCycles: 0,            // 0 = loop forever; >0 = process becomes Completed after k cycles
    pol: 'rr',               // rr | timeslice | random | longest | starve | pattern | manual
    quantum: 12,             // CPU time-slice length (steps) for pol='timeslice'
    victim: 0,               // victim process index for pol='starve'
    seed: 7,                 // deterministic PRNG seed
    pattern: '0,1',          // process indices/names for pol='pattern' custom order
    wakePolicy: 'fifo',      // fifo | lifo | random (semaphore queue service order)
    fairness: 'none',        // none | fifo | aging (both-or-neither fork-request arbitration)
    starveAfter: 0,          // overtakes threshold (0 = auto max(8, 2n))
    liveAfter: 0,            // livelock observation window in steps (0 = auto)
  };

  function clampInt(v, lo, hi, def) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return def;
    return Math.max(lo, Math.min(hi, n));
  }

  function normalizeConfig(input) {
    const c = Object.assign({}, BASE_DEFAULTS, input || {});
    const inp = input || {};
    c.problem = c.problem === 'dp' ? 'dp' : 'pc';
    // Reference-compatible aliases.
    if (typeof inp.mutex !== 'undefined') c.mutexEnabled = !!inp.mutex;
    if (typeof inp.sem !== 'undefined') {
      c.emptyEnabled = !!inp.sem;
      c.fullEnabled = !!inp.sem;
      c.roomEnabled = !!inp.sem;
    }
    if (typeof inp.semEnabled !== 'undefined') {
      c.emptyEnabled = !!inp.semEnabled;
      c.fullEnabled = !!inp.semEnabled;
      c.roomEnabled = !!inp.semEnabled;
    }
    if (typeof inp.locks !== 'undefined') c.locksEnabled = !!inp.locks;
    if (inp.wrong) c.protocol = 'lock-before-wait';
    if (inp.strat) c.strategy = inp.strat;

    c.N = clampInt(c.N, 1, 10, 3);
    c.P = clampInt(c.P, 0, 6, 2);
    c.Q = clampInt(c.Q, 0, 6, 2);
    if (c.P + c.Q < 1) c.P = 1;
    c.initialItems = clampInt(c.initialItems, 0, c.N, 0);
    c.n = clampInt(c.n, 3, 8, 5);
    c.work = clampInt(c.work, 1, 6, 1);
    c.maxCycles = clampInt(c.maxCycles, 0, 1000, 0);
    c.victim = clampInt(c.victim, 0, 40, 0);
    c.starveAfter = clampInt(c.starveAfter, 0, 100000, 0);
    c.liveAfter = clampInt(c.liveAfter, 0, 1000000, 0);
    c.seed = (Number(c.seed) >>> 0) || 1;
    c.mutexEnabled = !!c.mutexEnabled;
    c.emptyEnabled = !!c.emptyEnabled;
    c.fullEnabled = !!c.fullEnabled;
    c.roomEnabled = !!c.roomEnabled;
    c.locksEnabled = !!c.locksEnabled;

    if (c.problem === 'pc') {
      if (!['standard', 'lock-before-wait', 'no-signal-full', 'no-signal-empty'].includes(c.protocol)) {
        c.protocol = 'standard';
      }
    } else {
      if (c.strategy === 'try') c.strategy = 'try-lock';
      if (!['naive', 'hier', 'waiter', 'both-or-neither', 'asym', 'try-lock'].includes(c.strategy)) {
        c.strategy = 'naive';
      }
    }
    if (!['rr', 'timeslice', 'random', 'longest', 'starve', 'pattern', 'manual'].includes(c.pol)) c.pol = 'rr';
    c.quantum = clampInt(c.quantum, 1, 120, 12);
    if (!['fifo', 'lifo', 'random'].includes(c.wakePolicy)) c.wakePolicy = 'fifo';
    if (!['none', 'fifo', 'aging'].includes(c.fairness)) c.fairness = 'none';
    return c;
  }

  function ins(op, extra, pl, text) {
    return Object.assign({ op, pl: pl == null ? 0 : pl }, extra || {}, text ? { text } : {});
  }

  function buildProgram(sections) {
    const labels = {};
    const prog = [];
    sections.forEach((item) => {
      if (typeof item === 'string') labels[item] = prog.length;
      else prog.push(Object.assign({}, item));
    });
    prog.forEach((o) => {
      if (o.gotoLabel) o.goto = labels[o.gotoLabel];
      if (o.failLabel) o.fail = labels[o.failLabel];
    });
    return prog;
  }

  // PC pseudocode line numbers (pl):
  // Producer lines (content.js PC_PSEUDO.prod):
  // 0 produce item (local work)
  // 1 wait(empty) [or lock(mutex) in lock-before-wait]
  // 2 lock(mutex) [or wait(empty) in lock-before-wait]
  // 3 tmp_in = in
  // 4 buf[tmp_in] = item
  // 5 tmp_in = tmp_in + 1
  // 6 in = tmp_in
  // 7 tmp_count = count
  // 8 tmp_count = tmp_count + 1
  // 9 count = tmp_count
  // 10 unlock(mutex)
  // 11 signal(full)
  // 12 end cycle / next item
  function pcProducerProg(C) {
    const body = [ins('work', { kind: 'produce' }, 0)];
    if (C.protocol === 'lock-before-wait') {
      body.push(ins('wait', { sem: 'mutex' }, 1, 'lock(mutex) [BEFORE wait]'));
      body.push(ins('wait', { sem: 'empty' }, 2));
    } else {
      body.push(ins('wait', { sem: 'empty' }, 1));
      body.push(ins('wait', { sem: 'mutex' }, 2, 'lock(mutex)'));
    }
    body.push(
      ins('ld', { key: 'in' }, 3),
      ins('put', {}, 4),
      ins('add', { key: 'in', delta: 1 }, 5),
      ins('st', { key: 'in', modN: true }, 6),
      ins('ld', { key: 'count' }, 7),
      ins('add', { key: 'count', delta: 1 }, 8),
      ins('st', { key: 'count' }, 9),
      ins('signal', { sem: 'mutex' }, 10, 'unlock(mutex)')
    );
    if (C.protocol !== 'no-signal-full') body.push(ins('signal', { sem: 'full' }, 11));
    body.push(ins('done', {}, 12));
    return body;
  }

  // Consumer lines (content.js PC_PSEUDO.cons):
  // 0 wait(full) [or lock(mutex)]
  // 1 lock(mutex) [or wait(full)]
  // 2 tmp_out = out
  // 3 item = buf[tmp_out]; buf[tmp_out] = empty
  // 4 tmp_out = tmp_out + 1
  // 5 out = tmp_out
  // 6 tmp_count = count
  // 7 tmp_count = tmp_count - 1
  // 8 count = tmp_count
  // 9 unlock(mutex)
  // 10 signal(empty)
  // 11 consume item (local work)
  // 12 end cycle
  function pcConsumerProg(C) {
    const body = [];
    if (C.protocol === 'lock-before-wait') {
      body.push(ins('wait', { sem: 'mutex' }, 0, 'lock(mutex) [BEFORE wait]'));
      body.push(ins('wait', { sem: 'full' }, 1));
    } else {
      body.push(ins('wait', { sem: 'full' }, 0));
      body.push(ins('wait', { sem: 'mutex' }, 1, 'lock(mutex)'));
    }
    body.push(
      ins('ld', { key: 'out' }, 2),
      ins('get', {}, 3),
      ins('add', { key: 'out', delta: 1 }, 4),
      ins('st', { key: 'out', modN: true }, 5),
      ins('ld', { key: 'count' }, 6),
      ins('add', { key: 'count', delta: -1 }, 7),
      ins('st', { key: 'count' }, 8),
      ins('signal', { sem: 'mutex' }, 9, 'unlock(mutex)')
    );
    if (C.protocol !== 'no-signal-empty') body.push(ins('signal', { sem: 'empty' }, 10));
    body.push(ins('work', { kind: 'consume' }, 11), ins('done', {}, 12));
    return body;
  }

  // DP pseudocode line numbers (content.js DP_PSEUDO):
  // Standard fork-based strategies: 0 think, 1 first fork, 2 second fork, 3 eat, 4 release 1st rel, 5 release 2nd rel, 6 cycle
  // waiter: 0 think, 1 wait(room), 2 L, 3 R, 4 eat, 5 signal R, 6 signal L, 7 signal room, 8 cycle
  // both-or-neither: 0 think, 1 lock(table), 2 tryboth CV, 3 unlock(table), 4 eat, 5 lock(table), 6 relboth, 7 unlock(table), 8 cycle
  // try-lock: 0 think, 1 try(L), 2 try(R), 3 eat, 4 unlock(R), 5 unlock(L), 6 cycle, 7 drop L (back-off release), 8 back-off pause + retry
  function dpPrograms(C) {
    const out = [];
    for (let i = 0; i < C.n; i++) {
      const L = 'fork' + i;
      const R = 'fork' + ((i + 1) % C.n);
      const st = C.strategy;
      let rows;
      if (st === 'naive') {
        rows = [
          ins('work', { kind: 'think' }, 0),
          ins('wait', { sem: L }, 1),
          ins('wait', { sem: R }, 2),
          ins('work', { kind: 'eat' }, 3),
          ins('signal', { sem: R }, 4, `unlock(${R})`),
          ins('signal', { sem: L }, 5, `unlock(${L})`),
          ins('done', {}, 6),
        ];
      } else if (st === 'hier') {
        const aNum = Math.min(i, (i + 1) % C.n);
        const bNum = Math.max(i, (i + 1) % C.n);
        const a = 'fork' + aNum, b = 'fork' + bNum;
        rows = [
          ins('work', { kind: 'think' }, 0),
          ins('wait', { sem: a }, 1, `lock(${a}) [lower index]`),
          ins('wait', { sem: b }, 2, `lock(${b}) [higher index]`),
          ins('work', { kind: 'eat' }, 3),
          ins('signal', { sem: b }, 4, `unlock(${b})`),
          ins('signal', { sem: a }, 5, `unlock(${a})`),
          ins('done', {}, 6),
        ];
      } else if (st === 'asym') {
        // Explicit 0-based convention: L = fork i, R = fork (i+1) mod n.
        // Docx §8: "Odd philosophers take left first; even ones take right first."
        // (Indices P0..P4 -> odd indices 1, 3 take L first; even indices 0, 2, 4 take R first.)
        const first = i % 2 === 1 ? L : R;
        const second = i % 2 === 1 ? R : L;
        rows = [
          ins('work', { kind: 'think' }, 0),
          ins('wait', { sem: first }, 1, `lock(${first}) [${i % 2 === 1 ? 'odd: left' : 'even: right'} first]`),
          ins('wait', { sem: second }, 2, `lock(${second}) [second]`),
          ins('work', { kind: 'eat' }, 3),
          ins('signal', { sem: second }, 4, `unlock(${second})`),
          ins('signal', { sem: first }, 5, `unlock(${first})`),
          ins('done', {}, 6),
        ];
      } else if (st === 'waiter') {
        rows = [
          ins('work', { kind: 'think' }, 0),
          ins('wait', { sem: 'room' }, 1),
          ins('wait', { sem: L }, 2),
          ins('wait', { sem: R }, 3),
          ins('work', { kind: 'eat' }, 4),
          ins('signal', { sem: R }, 5),
          ins('signal', { sem: L }, 6),
          ins('signal', { sem: 'room' }, 7),
          ins('done', {}, 8),
        ];
      } else if (st === 'both-or-neither') {
        rows = buildProgram([
          ins('work', { kind: 'think' }, 0),
          'tlock',
          ins('wait', { sem: 'table' }, 1, 'lock(table_mutex)'),
          ins('tryboth', { left: L, right: R }, 2, `if both ${L}, ${R} free: take BOTH else cond_wait(both_cv, table_mutex)`),
          ins('signal', { sem: 'table' }, 3, 'unlock(table_mutex)'),
          ins('work', { kind: 'eat' }, 4),
          ins('wait', { sem: 'table' }, 5, 'lock(table_mutex)'),
          ins('relboth', { left: L, right: R }, 6, `put down ${L} & ${R}; cond_signal/notify both_cv`),
          ins('signal', { sem: 'table' }, 7, 'unlock(table_mutex)'),
          ins('done', {}, 8),
        ]);
      } else {
        // try-lock: acquire L (retry via tL if busy? -> if L busy, also back off so lockstep stays symmetric),
        // try R non-blocking; if R busy release L and back off, then retry.
        rows = buildProgram([
          ins('work', { kind: 'think' }, 0),
          'tL',
          ins('try', { sem: L, failLabel: 'backoff' }, 1, `trylock(${L}) (non-blocking)`),
          ins('try', { sem: R, failLabel: 'dropL' }, 2, `trylock(${R}) (non-blocking)`),
          ins('work', { kind: 'eat' }, 3),
          ins('signal', { sem: R }, 4, `unlock(${R})`),
          ins('signal', { sem: L }, 5, `unlock(${L})`),
          'afterMeal',
          ins('done', {}, 6, 'cycle complete (next meal)'),
          'dropL',
          ins('signal', { sem: L }, 7, `unlock(${L}) — release first fork on failed try (back-off)`),
          'backoff',
          ins('work', { kind: 'backoff', fixedTicks: 1 }, 8, 'back-off pause (symmetric retry loop)'),
          ins('jmp', { gotoLabel: 'tL' }, 8, 'goto retry (repeat from trylock)'),
        ]);
        // Fix labels: when try(L) fails (busy) jump to 'backoff' (without releasing L since not held).
        // When try(R) fails jump to 'dropL' which releases L then falls through to 'backoff'.
        rows[1].fail = rows.findIndex((x) => x.op === 'work' && x.kind === 'backoff');
        // After completing a meal ('done' at index 8) continue to think (wrap to 0 automatically).
      }
      out.push(rows);
    }
    return out;
  }

  function kindWorkLabel(kind) {
    if (kind === 'think') return 'local, no lock';
    if (kind === 'eat') return 'using held forks';
    if (kind === 'produce') return 'make item locally';
    if (kind === 'consume') return 'use item locally';
    if (kind === 'backoff') return 'back-off pause';
    return kind;
  }

  function fmtInsText(S, o) {
    if (!o) return '—';
    if (o.text) return o.text;
    if (o.op === 'work') return `${o.kind} (${kindWorkLabel(o.kind)})`;
    if (o.op === 'wait') {
      const s = S.sems[o.sem];
      return s && s.isMutex ? `lock(${o.sem})` : `wait(${o.sem})`;
    }
    if (o.op === 'signal') {
      const s = S.sems[o.sem];
      return s && s.isMutex ? `unlock(${o.sem})` : `signal(${o.sem})`;
    }
    if (o.op === 'ld') return `tmp_${o.key} = ${o.key}`;
    if (o.op === 'add') return `tmp_${o.key} = tmp_${o.key} ${o.delta > 0 ? '+' : '−'} 1`;
    if (o.op === 'st') return o.modN ? `${o.key} = tmp_${o.key} mod ${S.cfg.N}` : `${o.key} = tmp_${o.key}`;
    if (o.op === 'put') return 'buf[tmp_in] = item';
    if (o.op === 'get') return 'item = buf[tmp_out] (take)';
    if (o.op === 'try') {
      const s = S.sems[o.sem];
      return s && s.isMutex ? `trylock(${o.sem})` : `trywait(${o.sem})`;
    }
    if (o.op === 'jmp') return 'goto retry';
    if (o.op === 'done') return 'cycle end (loop)';
    return o.op;
  }

  function findCycle(adj, allowed) {
    const color = {};
    let result = null;
    const nodes = Object.keys(adj).map(Number).filter((id) => !allowed || allowed(id)).sort((a, b) => a - b);
    function dfs(u, stack) {
      if (result) return;
      color[u] = 1;
      stack.push(u);
      const nb = (adj[u] || []).filter((v) => !allowed || allowed(v));
      for (const v of nb) {
        if (color[v] === 1) {
          result = stack.slice(stack.indexOf(v));
          return;
        }
        if (!color[v]) dfs(v, stack);
        if (result) return;
      }
      stack.pop();
      color[u] = 2;
    }
    for (const u of nodes) {
      if (!color[u]) {
        dfs(u, []);
        if (result) break;
      }
    }
    return result;
  }

  class Engine {
    constructor(config) {
      this.history = [];
      this.redoStack = [];
      this.maxHistory = 800;
      this.reset(config || {});
    }

    reset(config) {
      this.cfg = normalizeConfig(config || this.cfg || {});
      const C = this.cfg;
      this.history = [];
      this.redoStack = [];

      const S = {
        step: 0,
        cfg: Object.assign({}, C),
        rs: C.seed,
        rrCursor: 0,
        patternIdx: 0,
        seq: 0,
        ticketSeq: 0,
        totalCycles: 0,
        lastCycleStep: 0,
        lastActor: null,
        procs: [],
        sems: {},
        vars: { in: 0, out: 0, count: 0 },
        varVer: { in: 0, out: 0, count: 0 },
        buf: [],
        initialItems: C.problem === 'pc' ? C.initialItems : 0,
        log: [],
        failLog: [],
        failCounts: {},
        categories: {},
        firstByCategory: {},
        firstByType: {},
        firstFailure: null,
        newFailureThisStep: false,
        starved: {},
        starvationOngoing: {},
        live: false,
        liveLatched: false,
        livelockInfo: null,
        stalledIds: [],
        isDeadlock: false,
        deadlockCycle: null,
        deadlockInfo: null,
        deadlockKind: null,
        firstDeadlockStep: null,
        deadlockHistory: [],
        systemStall: null,
        _deadReported: false,
        slicePid: null,
        sliceUsed: 0,
        runqSeq: 0,
        wfg: {},
        coffman: { me: true, hw: false, np: true, cw: false, allFour: false },
        bothQueue: [],
        cvBlocked: [],
        stats: {
          producedItems: 0,
          removedItems: 0,
          overwrittenItems: 0,
          overwrites: 0,
          overflows: 0,
          underflows: 0,
          lostStores: 0,
          mutexViolations: 0,
          forkViolations: 0,
          sharedForkEats: 0,
          tryFails: 0,
          condWaits: 0,
          wakes: 0,
          execSinceCycle: 0,
        },
        historySample: [],
      };
      this.state = S;

      const addSem = (name, init, on, isMutex, kind) => {
        S.sems[name] = {
          name, value: init, init, on: !!on,
          isMutex: !!isMutex, kind: kind || (isMutex ? 'mutex' : 'count'),
          holders: [], queue: [], signals: 0, waitsPassed: 0, tryFails: 0,
        };
      };

      if (C.problem === 'pc') {
        S.buf = new Array(C.N).fill(null);
        for (let k = 0; k < C.initialItems; k++) S.buf[k] = k + 1;
        S.seq = C.initialItems;
        S.vars.in = C.initialItems % C.N;
        S.vars.out = 0;
        S.vars.count = C.initialItems;
        addSem('empty', C.N - C.initialItems, C.emptyEnabled, false, 'count');
        // Keep nominal init in token-conservation invariant equal to effective initial tokens.
        S.sems.empty.init = C.N - C.initialItems;
        addSem('full', C.initialItems, C.fullEnabled, false, 'count');
        addSem('mutex', 1, C.mutexEnabled, true, 'mutex');
        const pr = pcProducerProg(C);
        const cr = pcConsumerProg(C);
        for (let i = 0; i < C.P; i++) this._makeProc('P' + i, pr, 'producer');
        for (let i = 0; i < C.Q; i++) this._makeProc('C' + i, cr, 'consumer');
      } else {
        for (let i = 0; i < C.n; i++) addSem('fork' + i, 1, C.locksEnabled, true, 'fork');
        if (C.strategy === 'waiter') addSem('room', C.n - 1, C.roomEnabled, false, 'count');
        if (C.strategy === 'both-or-neither') addSem('table', 1, C.mutexEnabled, true, 'mutex');
        const progs = dpPrograms(C);
        for (let i = 0; i < C.n; i++) this._makeProc('Ph' + i, progs[i], 'philosopher');
      }
      S.runqSeq = S.procs.length;
      S.procs.forEach((p, i) => { p.enqueueSeq = i + 1; });
      this._updateAnalysis();
      this._sample();
      return S;
    }

    _makeProc(name, prog, role) {
      const S = this.state;
      const p = {
        id: S.procs.length,
        name,
        role,
        prog: prog.map((o) => Object.assign({}, o)),
        pc: 0,
        state: 'ready', // ready | running | blocked | completed
        blockedOn: null,
        blockedDetail: null,
        t: {},
        ver: {},
        item: null,
        workLeft: 0,
        workKind: null,
        cycles: 0,
        lastRunStep: -1,
        lastDoneStep: -1,
        cyclesAtLastDone: 0,
        completedStep: null,
        ticket: null,
        hungrySince: null,
        enqueueSeq: S.procs.length + 1,
      };
      S.procs.push(p);
      return p;
    }

    /* Live-updatable controls (no reset required). Structural fields still go via reset(). */
    updateLive(partial) {
      const p = partial || {};
      const C = this.cfg;
      const S = this.state;
      const boolMap = [
        ['mutexEnabled', ['mutex', 'table']],
        ['emptyEnabled', ['empty']],
        ['fullEnabled', ['full']],
        ['roomEnabled', ['room']],
        ['locksEnabled', Object.keys(S.sems).filter((k) => S.sems[k].kind === 'fork')],
      ];
      boolMap.forEach(([key, semNames]) => {
        if (typeof p[key] !== 'undefined') {
          C[key] = !!p[key];
          S.cfg[key] = C[key];
          semNames.forEach((nm) => {
            if (S.sems[nm]) S.sems[nm].on = C[key];
          });
        }
      });
      ['pol', 'quantum', 'victim', 'wakePolicy', 'fairness', 'pattern', 'work', 'starveAfter', 'liveAfter', 'maxCycles'].forEach((k) => {
        if (typeof p[k] !== 'undefined') {
          const n = normalizeConfig(Object.assign({}, C, { [k]: p[k] }));
          C[k] = n[k];
          S.cfg[k] = n[k];
        }
      });
      if (typeof p.seed !== 'undefined') {
        C.seed = (Number(p.seed) >>> 0) || 1;
        S.cfg.seed = C.seed;
        S.rs = C.seed;
      }
      this._updateAnalysis();
    }

    get procs() { return this.state.procs; }
    get sems() { return this.state.sems; }
    get stepCount() { return this.state.step; }

    runnable() {
      return this.state.procs.filter((p) => p.state === 'ready' || p.state === 'running');
    }

    nextProgramLine(p) {
      if (!p || p.state === 'completed') return '— (completed)';
      return fmtInsText(this.state, p.prog[p.pc]);
    }

    currentPl(p) {
      if (!p || p.state === 'completed' || !p.prog[p.pc]) return -1;
      return p.prog[p.pc].pl;
    }

    _rand() {
      const S = this.state;
      const t = (S.rs + 0x6D2B79F5) >>> 0;
      S.rs = t;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    }

    _parsePattern() {
      const raw = String(this.cfg.pattern || '');
      const tokens = raw.split(/[\s,;→>-]+/).map((s) => s.trim()).filter(Boolean);
      const ids = [];
      tokens.forEach((tok) => {
        const byName = this.state.procs.find((p) => p.name.toLowerCase() === tok.toLowerCase());
        if (byName) ids.push(byName.id);
        else if (/^\d+$/.test(tok)) {
          const n = Number(tok);
          if (n >= 0 && n < this.state.procs.length) ids.push(n);
        }
      });
      return ids.length ? ids : null;
    }

    chooseRunnable() {
      const S = this.state;
      const C = this.cfg;
      const r = this.runnable();
      if (!r.length || C.pol === 'manual') return null;

      if (C.pol === 'random') {
        return r[Math.floor(this._rand() * r.length) % r.length];
      }
      if (C.pol === 'longest') {
        return r.reduce((best, p) => {
          const a = p.lastRunStep < 0 ? -1 : p.lastRunStep;
          const b = best.lastRunStep < 0 ? -1 : best.lastRunStep;
          return a < b || (a === b && p.id < best.id) ? p : best;
        }, r[0]);
      }
      if (C.pol === 'timeslice') {
        // OS-style FIFO runqueue with fixed CPU time quantum: current process keeps the
        // CPU until it blocks or exhausts its quantum; woken/preempted processes go to
        // the back of the runqueue. Models real scheduler barging at CV wake-ups.
        const cur = S.slicePid != null ? S.procs[S.slicePid] : null;
        const isRun = (q) => q && (q.state === 'ready' || q.state === 'running');
        if (cur && isRun(cur) && S.sliceUsed < C.quantum) {
          S.sliceUsed += 1;
          return cur;
        }
        if (cur && isRun(cur)) cur.enqueueSeq = ++S.runqSeq;
        const sorted = r.slice().sort((a, b) => a.enqueueSeq - b.enqueueSeq || a.id - b.id);
        const next = sorted[0];
        S.slicePid = next.id;
        S.sliceUsed = 1;
        return next;
      }
      if (C.pol === 'starve') {
        const vic = C.victim % S.procs.length;
        const others = r.filter((p) => p.id !== vic);
        if (others.length) {
          for (let k = 0; k < S.procs.length; k++) {
            const id = (S.rrCursor + k) % S.procs.length;
            const found = others.find((p) => p.id === id);
            if (found) { S.rrCursor = (id + 1) % S.procs.length; return found; }
          }
        }
        return r.find((p) => p.id === vic) || r[0];
      }
      if (C.pol === 'pattern') {
        const pat = this._parsePattern();
        if (pat) {
          for (let k = 0; k < pat.length; k++) {
            const idx = (S.patternIdx + k) % pat.length;
            const p = r.find((q) => q.id === pat[idx]);
            if (p) { S.patternIdx = (idx + 1) % pat.length; return p; }
          }
        }
      }
      const n = S.procs.length;
      for (let k = 0; k < n; k++) {
        const id = (S.rrCursor + k) % n;
        const p = r.find((q) => q.id === id);
        if (p) { S.rrCursor = (id + 1) % n; return p; }
      }
      return r[0];
    }

    canStep(pid) {
      if (typeof pid === 'number') {
        const p = this.state.procs[pid];
        return !!(p && (p.state === 'ready' || p.state === 'running'));
      }
      if (this.cfg.pol === 'manual') return false;
      return this.runnable().length > 0;
    }

    step(pid) {
      const S = this.state;
      const p = typeof pid === 'number' ? S.procs[pid] : this.chooseRunnable();
      if (!p || (p.state !== 'ready' && p.state !== 'running')) {
        return {
          ok: false,
          reason: p
            ? `${p.name} cannot run while ${p.state}${p.blockedOn ? ' (' + p.blockedDetail + ')' : ''}.`
            : (this.cfg.pol === 'manual'
              ? 'Manual scheduling: click a Ready/Running process (or use the "Next process" selector) to run it.'
              : 'No runnable process (all remaining processes are blocked or completed).'),
        };
      }

      if (this.historyEnabled !== false && !this._batching) {
        this.history.push(this._snapshot());
        if (this.history.length > this.maxHistory) this.history.shift();
        this.redoStack = [];
      }

      S.step += 1;
      S.newFailureThisStep = false;
      S.lastActor = p.id;
      S.procs.forEach((q) => { if (q.state === 'running') q.state = 'ready'; });
      p.lastRunStep = S.step;
      S.stats.execSinceCycle += 1;

      const o = p.prog[p.pc];
      const pcBefore = p.pc;
      const lineText = fmtInsText(S, o);
      const eff = this._exec(p, o, pcBefore);
      if (p.state !== 'blocked' && p.state !== 'completed') p.state = 'running';

      const entry = {
        s: S.step,
        pid: p.id,
        proc: p.name,
        pl: o.pl,
        op: lineText,
        effect: eff.msg,
        warn: !!eff.warn,
        failType: eff.failType || null,
        state: p.state,
        pcBefore,
        pcAfter: p.pc,
        snap: this._miniSnap(),
      };
      S.log.push(entry);
      if (S.log.length > 4000) S.log.shift();

      this._updateAnalysis();
      this._sample();
      return { ok: true, entry, step: S.step };
    }

    _miniSnap() {
      const S = this.state;
      if (this.cfg.problem === 'pc') {
        return {
          empty: S.sems.empty.value,
          full: S.sems.full.value,
          mutex: S.sems.mutex.holders.length ? S.sems.mutex.holders.map((id) => S.procs[id].name).join('+') : String(S.sems.mutex.value),
          count: S.vars.count,
          occ: S.buf.filter((x) => x !== null).length,
          blocked: S.procs.filter((p) => p.state === 'blocked').length,
        };
      }
      return {
        forksHeld: Object.values(S.sems).filter((s) => s.kind === 'fork' && s.holders.length).length,
        meals: S.totalCycles,
        blocked: S.procs.filter((p) => p.state === 'blocked').length,
      };
    }

    _exec(p, o, curIdx) {
      const S = this.state;
      const C = this.cfg;
      let adv = 1;
      let msg = '';
      let warn = false;
      let failType = null;

      const noteFail = (type, text) => {
        warn = true;
        failType = type;
        this._recordFailure(type, p, text);
        return `⚠ ${text}`;
      };

      switch (o.op) {
        case 'work': {
          const total = o.kind === 'backoff' ? (o.fixedTicks || 1) : C.work;
          if (p.workLeft <= 0 || p.workKind !== o.kind) {
            p.workLeft = total;
            p.workKind = o.kind;
          }
          p.workLeft -= 1;
          const tick = total - p.workLeft;
          if (p.workLeft > 0) {
            adv = 0;
            msg = `${o.kind} in progress (${tick}/${total} ticks)`;
          } else {
            p.workLeft = 0;
            p.workKind = null;
            if (o.kind === 'produce') {
              S.seq += 1;
              p.item = S.seq;
              msg = `produced item #${p.item} locally (${tick}/${total})`;
            } else if (o.kind === 'consume') {
              msg = `consumed item ${p.item != null ? '#' + p.item : '(none)'}`;
              p.item = null;
            } else if (o.kind === 'eat') {
              p.cycles += 0; // meal counted on 'done' for uniform cycle accounting
              p.ateLast = true;
              msg = `finished eating meal #${p.cycles + 1} (${tick}/${total} ticks)`;
            } else {
              msg = `${kindWorkLabel(o.kind)} finished (${tick}/${total})`;
            }
          }
          break;
        }

        case 'wait': {
          const s = S.sems[o.sem];
          if (!s) { msg = `unknown semaphore ${o.sem}`; warn = true; break; }
          if (!s.on) {
            if (s.isMutex) {
              if (!s.holders.includes(p.id)) s.holders.push(p.id);
              if (s.holders.length > 1) {
                const names = s.holders.map((id) => S.procs[id].name).join(', ');
                if (s.kind === 'fork') S.stats.forkViolations += 1; else S.stats.mutexViolations += 1;
                msg = `${fmtInsText(S, o)} passes (DISABLED) ` + noteFail(
                  s.kind === 'fork' ? 'fork-race' : 'mutex',
                  `${s.name} mutual exclusion violated: simultaneous holders ${names} (lock/semaphore disabled)`
                );
              } else {
                msg = `${fmtInsText(S, o)} passes (lock DISABLED — unprotected, no exclusion)`;
              }
            } else {
              msg = `wait(${s.name}) passes (semaphore DISABLED — value stays ${s.value}, no blocking)`;
            }
            break;
          }
          if (s.value > 0 && (s.isMutex ? s.holders.length === 0 : true)) {
            s.value -= 1;
            s.waitsPassed += 1;
            if (s.isMutex) s.holders.push(p.id);
            msg = `${fmtInsText(S, o)} → passed; ${s.name}=${s.value}${s.isMutex ? ', owner=' + p.name : ''}`;
          } else {
            if (!s.queue.includes(p.id)) s.queue.push(p.id);
            p.state = 'blocked';
            p.blockedOn = s.name;
            p.blockedDetail = `waiting on ${s.name} (value ${s.value}, queue slot #${s.queue.indexOf(p.id) + 1} of ${s.queue.length})`;
            adv = 0;
            msg = `BLOCKED at ${fmtInsText(S, o)} (${s.name}=${s.value}); wait queue: [${s.queue.map((id) => S.procs[id].name).join(' → ')}]`;
          }
          break;
        }

        case 'signal': {
          const s = S.sems[o.sem];
          if (!s) { msg = `unknown semaphore ${o.sem}`; warn = true; break; }
          if (s.isMutex) {
            const k = s.holders.indexOf(p.id);
            if (k >= 0) s.holders.splice(k, 1);
            else warn = true; // non-owner or redundant unlock attempt
          }
          if (!s.on) {
            msg = `${s.isMutex ? 'unlock' : 'signal'}(${s.name}) skipped (semaphore DISABLED)`;
            break;
          }
          s.signals += 1;
          if (s.isMutex && s.holders.length > 0) {
            // Other incumbents who entered while the lock was disabled are still inside their CS.
            // Defer handing the lock to a queued waiter until the last incumbent leaves, so a mutex
            // never gains an extra concurrent owner during post-re-enablement drain.
            s.value = 0;
            msg = `unlock(${s.name}) by ${p.name} — ${s.name} still held inside CS by ${s.holders.map((id) => S.procs[id].name).join(', ')} (draining overlap from disabled-lock period); waiter handoff deferred`;
          } else if (s.queue.length > 0) {
            const idx = this._pickQueueIndex(s);
            const wid = s.queue.splice(idx, 1)[0];
            const w = S.procs[wid];
            w.state = 'ready';
            w.blockedOn = null;
            w.blockedDetail = null;
            w.pc = (w.pc + 1) % w.prog.length;
            w.enqueueSeq = ++S.runqSeq;
            s.waitsPassed += 1;
            S.stats.wakes += 1;
            if (s.isMutex) s.holders.push(w.id);
            msg = `${s.isMutex ? 'unlock' : 'signal'}(${s.name}) → wakes ${w.name} by direct handoff (${s.name} stays ${s.value})`;
          } else {
            s.value += 1;
            if (s.isMutex && s.value > 1) {
              s.value = 1;
              msg = `unlock(${s.name}) — lock already free (owner mismatch/redundant unlock), value=1`;
            } else {
              msg = `${s.isMutex ? 'unlock' : 'signal'}(${s.name}) → ${s.name}=${s.value}`;
            }
          }
          break;
        }

        case 'try': {
          const s = S.sems[o.sem];
          if (!s) { msg = `unknown ${o.sem}`; warn = true; break; }
          if (!s.on) {
            if (s.isMutex) {
              if (!s.holders.includes(p.id)) s.holders.push(p.id);
              if (s.holders.length > 1) {
                S.stats.forkViolations += 1;
                msg = `trylock(${s.name}) "succeeds" (DISABLED) ` + noteFail('fork-race', `fork ${s.name} simultaneously "held" by ${s.holders.map((id) => S.procs[id].name).join(', ')} (fork locks disabled)`);
                break;
              }
            }
            msg = `trylock(${s.name}) passes WITHOUT protection (fork locks DISABLED)`;
            break;
          }
          if (s.value > 0 && s.holders.length === 0) {
            s.value = 0;
            s.waitsPassed += 1;
            s.holders.push(p.id);
            msg = `trylock(${s.name}) → ACQUIRED immediately without blocking`;
          } else {
            s.tryFails += 1;
            S.stats.tryFails += 1;
            p.pc = o.fail != null ? o.fail : (curIdx + 1) % p.prog.length;
            adv = 0;
            msg = `trylock(${s.name}) → BUSY (held by ${s.holders.map((id) => S.procs[id].name).join(', ') || '—'}); does NOT block, jumps to back-off`;
          }
          break;
        }

        case 'ld': {
          const k = o.key;
          p.t[k] = S.vars[k];
          p.ver[k] = S.varVer[k];
          msg = `read ${k}=${S.vars[k]} into local register tmp_${k}`;
          break;
        }

        case 'add': {
          const k = o.key;
          p.t[k] = (p.t[k] || 0) + o.delta;
          msg = `local compute: tmp_${k} = ${p.t[k]} (memory ${k} still ${S.vars[k]})`;
          break;
        }

        case 'st': {
          const k = o.key;
          const before = S.vars[k];
          const stale = p.ver[k] !== S.varVer[k];
          let val = (p.t[k] || 0);
          if (o.modN) val = ((val % C.N) + C.N) % C.N;
          S.vars[k] = val;
          S.varVer[k] += 1;
          msg = `write ${k} ← ${val} (memory was ${before})`;
          if (stale) {
            S.stats.lostStores += 1;
            msg += ' ' + noteFail('lost', `lost update on ${k}: ${p.name} computed from an old snapshot, but ${k} is now ${before}; writing ${val} overwrites another process's update`);
          }
          break;
        }

        case 'put': {
          const idx = ((p.t.in || 0) % C.N + C.N) % C.N;
          const prevItem = S.buf[idx];
          const occBefore = S.buf.filter((x) => x !== null).length;
          S.buf[idx] = p.item != null ? p.item : ++S.seq;
          S.stats.producedItems += 1;
          if (prevItem !== null) {
            S.stats.overwrites += 1;
            S.stats.overwrittenItems += 1;
            if (occBefore >= C.N) {
              S.stats.overflows += 1;
              msg = `buf[${idx}] ← #${S.buf[idx]} (slot ALREADY OCCUPIED) ` + noteFail('overflow', `buffer OVERFLOW: ${p.name} wrote into full buffer (occupancy ${occBefore}/${C.N}); unread item #${prevItem} in slot ${idx} destroyed`);
            } else {
              msg = `buf[${idx}] ← #${S.buf[idx]} (slot collision) ` + noteFail('overwrite', `slot ${idx} collision: ${p.name} overwrote unread item #${prevItem} (unprotected index/CS — mutex disabled or raced)`);
            }
          } else {
            msg = `put item #${S.buf[idx]} into slot ${idx} (occupancy ${occBefore} → ${occBefore + 1}/${C.N})`;
          }
          break;
        }

        case 'get': {
          const idx = ((p.t.out || 0) % C.N + C.N) % C.N;
          const it = S.buf[idx];
          if (it === null) {
            S.stats.underflows += 1;
            p.item = null;
            msg = `buf[${idx}] empty ` + noteFail('underflow', `buffer UNDERFLOW: ${p.name} read empty slot ${idx} (no item to take)`);
          } else {
            S.buf[idx] = null;
            S.stats.removedItems += 1;
            p.item = it;
            msg = `take item #${it} from slot ${idx} (now empty; occupancy ${S.buf.filter((x) => x !== null).length}/${C.N})`;
          }
          break;
        }

        case 'tryboth': {
          const L = o.left, R = o.right;
          const sTable = S.sems.table;
          if (p.ticket == null) {
            S.ticketSeq += 1;
            p.ticket = S.ticketSeq;
            p.hungrySince = S.step;
            S.bothQueue.push({ pid: p.id, ticket: p.ticket, since: S.step });
          }
          S.bothQueue = S.bothQueue.filter((e) => S.procs[e.pid].state !== 'completed');
          const bothFree = S.sems[L].holders.length === 0 && S.sems[R].holders.length === 0;
          let turnAllowed = true;
          if (C.fairness === 'fifo') {
            // Strict FIFO ticket lock: only the head of the request queue may proceed.
            // Woken waiters KEEP their ticket, so nobody can barge ahead of them.
            turnAllowed = S.bothQueue.length > 0 && S.bothQueue[0].pid === p.id;
          } else if (C.fairness === 'aging') {
            // Aging: longest continuously-hungry philosopher first (priority = wait time).
            let headEntry = S.bothQueue[0];
            for (const e of S.bothQueue) {
              const he = S.procs[e.pid];
              if (!headEntry || (he.hungrySince < S.procs[headEntry.pid].hungrySince) ||
                  (he.hungrySince === S.procs[headEntry.pid].hungrySince && e.ticket < headEntry.ticket)) {
                headEntry = e;
              }
            }
            turnAllowed = !!headEntry && headEntry.pid === p.id;
          }

          if (bothFree && turnAllowed) {
            [L, R].forEach((fn) => {
              const fs = S.sems[fn];
              if (!fs.holders.includes(p.id)) fs.holders.push(p.id);
              fs.value = 0;
              fs.waitsPassed += 1;
            });
            S.bothQueue = S.bothQueue.filter((e) => e.pid !== p.id);
            S.cvBlocked = S.cvBlocked.filter((id) => id !== p.id);
            p.ticket = null;
            p.hungrySince = null;
            adv = 1;
            msg = `BOTH ${L} and ${R} free & turn granted → acquired BOTH atomically while holding table_mutex`;
          } else {
            // Atomic pthread_cond_wait: release table mutex and sleep in one indivisible step.
            if (sTable) {
              const k = sTable.holders.indexOf(p.id);
              if (k >= 0) sTable.holders.splice(k, 1);
              this._releaseSemNoLog(sTable);
            }
            if (!S.cvBlocked.includes(p.id)) S.cvBlocked.push(p.id);
            S.stats.condWaits += 1;
            p.state = 'blocked';
            p.blockedOn = 'cv:both';
            const why = !turnAllowed
              ? `FIFO request ticket #${p.ticket} waits behind ticket #${S.bothQueue[0] ? S.bothQueue[0].ticket : '?'}`
              : `forks not both free (${L}: ${S.sems[L].holders.length ? S.sems[L].holders.map((h) => S.procs[h].name).join(',') : 'free'}; ${R}: ${S.sems[R].holders.length ? S.sems[R].holders.map((h) => S.procs[h].name).join(',') : 'free'})`;
            p.blockedDetail = `cond_wait on both_cv: ${why}`;
            // On CV wakeup resume at tlock (index of first wait on table) to re-lock & re-check predicate.
            p.pc = this._findOpIndex(p, 'table', 'wait');
            adv = 0;
            msg = `cannot take both (${why}) → cond_wait atomically RELEASES table_mutex and sleeps on CV (releases hold-and-wait!)`;
          }
          break;
        }

        case 'relboth': {
          [o.left, o.right].forEach((fn) => {
            const fs = S.sems[fn];
            const k = fs.holders.indexOf(p.id);
            if (k >= 0) fs.holders.splice(k, 1);
            fs.value = fs.holders.length ? 0 : 1;
            fs.signals += 1;
          });
          msg = `released ${o.left} & ${o.right}`;
          if (S.cvBlocked.length) {
            let toWake;
            if (C.fairness === 'fifo' || C.fairness === 'aging') {
              let bestPos = 0, bestTicket = Infinity;
              S.cvBlocked.forEach((pid, pos) => {
                const t = S.procs[pid].ticket == null ? Infinity : S.procs[pid].ticket;
                if (t < bestTicket || (t === bestTicket && S.cvBlocked[bestPos] > pid)) {
                  bestTicket = t; bestPos = pos;
                }
              });
              toWake = [S.cvBlocked[bestPos]];
            } else {
              toWake = S.cvBlocked.slice();
            }
            // Under FIFO/aging wake ALL sleepers so no one can miss a broadcast; each
            // re-locks table_mutex and re-checks its turn, keeping its original ticket.
            // Under fairness=none use configured notify (all or one).
            if (C.fairness === 'fifo' || C.fairness === 'aging') toWake = S.cvBlocked.slice();
            toWake.forEach((pid) => {
              const w = S.procs[pid];
              if (w.state === 'blocked' && w.blockedOn === 'cv:both') {
                w.state = 'ready';
                w.blockedOn = null;
                w.blockedDetail = null;
                w.enqueueSeq = ++S.runqSeq;
                S.stats.wakes += 1;
              }
            });
            S.cvBlocked = S.cvBlocked.filter((id) => !toWake.includes(id));
            msg += `; cond notify wakes [${toWake.map((id) => S.procs[id].name).join(', ')}]`;
          }
          break;
        }

        case 'done': {
          p.cycles += 1;
          p.cyclesAtLastDone = p.cycles; // marker updated below with totalCycles
          p.lastDoneStep = S.step;
          S.totalCycles += 1;
          p.cyclesAtLastDone = S.totalCycles;
          S.lastCycleStep = S.step;
          S.stats.execSinceCycle = 0;
          msg = `cycle #${p.cycles} COMPLETED (${p.role === 'philosopher' ? 'meal' : p.role === 'producer' ? 'produce' : 'consume'} cycle; total cycles across processes = ${S.totalCycles})`;
          if (C.maxCycles > 0 && p.cycles >= C.maxCycles) {
            p.state = 'completed';
            p.completedStep = S.step;
            adv = 0;
            p.pc = p.prog.length - 1;
            msg += ` → state COMPLETED (reached maxCycles = ${C.maxCycles})`;
          }
          if (S.live) {
            S.live = false;
            msg += ' (livelock broken: cycle progress resumed!)';
          }
          break;
        }

        case 'jmp': {
          p.pc = o.goto;
          adv = 0;
          msg = `retry loop jump back to first fork acquisition`;
          break;
        }

        default:
          msg = `unknown instruction ${o.op}`;
          warn = true;
      }

      if (adv) {
        p.pc = curIdx + 1;
        if (p.pc >= p.prog.length) p.pc = 0;
      }
      return { msg, warn, failType };
    }

    _findOpIndex(p, semName, opKind) {
      const i = p.prog.findIndex((x) => x.sem === semName && (!opKind || x.op === opKind));
      return i >= 0 ? i : 0;
    }

    _pickQueueIndex(s) {
      const wp = this.cfg.wakePolicy;
      if (wp === 'lifo') return s.queue.length - 1;
      if (wp === 'random') return Math.floor(this._rand() * s.queue.length) % s.queue.length;
      return 0;
    }

    _releaseSemNoLog(s) {
      const st = this.state;
      s.signals += 1;
      if (s.queue.length > 0) {
        const wid = s.queue.shift();
        const w = st.procs[wid];
        w.state = 'ready';
        w.blockedOn = null;
        w.blockedDetail = null;
        w.pc = (w.pc + 1) % w.prog.length;
        w.enqueueSeq = ++st.runqSeq;
        s.waitsPassed += 1;
        if (s.isMutex) s.holders.push(w.id);
      } else {
        s.value = s.isMutex ? 1 : s.value + 1;
      }
    }

    _recordFailure(type, p, text) {
      const S = this.state;
      const cat = CATEGORY_OF[type] || 'race';
      S.failCounts[type] = (S.failCounts[type] || 0) + 1;
      S.categories[cat] = (S.categories[cat] || 0) + 1;
      if (S.firstByCategory[cat] == null) S.firstByCategory[cat] = S.step;
      if (S.firstByType[type] == null) S.firstByType[type] = S.step;
      const f = {
        step: S.step,
        type,
        category: cat,
        proc: p ? p.name : 'system',
        message: text,
        cause: this._explainCause(type),
        remedy: REMEDIES[type] || '',
      };
      S.failLog.push(f);
      if (S.failLog.length > 500) S.failLog.shift();
      if (!S.firstFailure) S.firstFailure = f;
      S.newFailureThisStep = true;
    }

    _explainCause(type) {
      switch (type) {
        case 'lost': return 'A shared variable update (read → compute → write) was interleaved with another process\'s update; both used the same old snapshot, so the later store erased the earlier one.';
        case 'mutex': case 'fork-race': return 'Mutual exclusion is disabled (or a lock is bypassed), so two processes hold/enter the exclusive resource simultaneously.';
        case 'overwrite': return 'Two producers used the same slot index snapshot (unprotected in pointer / CS) or wrote into an occupied slot, losing an unread item.';
        case 'overflow': return 'The empty counting semaphore is disabled or bypassed, so a producer writes when physical occupancy already equals capacity N.';
        case 'underflow': return 'The full counting semaphore is disabled or bypassed, so a consumer reads when there is no item in the target slot.';
        case 'dead': return 'A closed set of processes is permanently blocked: every resource/semaphore token they wait for can only be released by a member of that same blocked set (Coffman conditions satisfied).';
        case 'starve': return 'The system as a whole keeps completing cycles, but this process is repeatedly overtaken — by an unfair CPU scheduler, LIFO queue discipline, or overlapping neighbours.';
        case 'live': return 'Processes are runnable and executing instructions continuously, yet none completes a cycle: symmetric try/release/back-off sequences repeat without progress.';
        default: return 'Synchronization failure.';
      }
    }

    _updateAnalysis() {
      const S = this.state;
      const C = this.cfg;
      const procs = S.procs;
      const byId = (id) => procs[id];

      Object.values(S.sems).forEach((s) => {
        if (s.isMutex && s.on) {
          if (s.holders.length > 0) s.value = 0;
          else if (s.value < 1) s.value = 1;
        }
      });

      // 1. Wait-for graph: precise edges to lock holders; for counting semaphores edges to
      //    processes able to signal that semaphore who are not themselves blocked on it.
      const wfg = {};
      procs.forEach((p) => {
        if (p.state !== 'blocked') return;
        const outs = new Set();
        if (p.blockedOn === 'cv:both') {
          procs.forEach((q) => {
            if (q.id === p.id || q.state === 'completed') return;
            const holdsFork = Object.values(S.sems).some((s) => s.kind === 'fork' && s.holders.includes(q.id));
            if (holdsFork) outs.add(q.id);
          });
        } else {
          const s = S.sems[p.blockedOn];
          if (s) {
            if (s.isMutex && s.holders.length > 0) {
              s.holders.forEach((h) => { if (h !== p.id) outs.add(h); });
            } else {
              procs.forEach((q) => {
                if (q.id === p.id || q.state === 'completed') return;
                if (q.state === 'blocked' && q.blockedOn === s.name) return;
                if (q.prog.some((x) => x.op === 'signal' && x.sem === s.name)) outs.add(q.id);
              });
            }
          }
        }
        wfg[p.id] = Array.from(outs).sort((a, b) => a - b);
      });
      S.wfg = wfg;

      // 2. Maximal permanently-blocked set D by greatest fixed point.
      let D = new Set(procs.filter((p) => p.state === 'blocked').map((p) => p.id));
      let changed = true;
      while (changed) {
        changed = false;
        for (const pid of Array.from(D)) {
          const p = byId(pid);
          let escapable = false;
          if (p.blockedOn === 'cv:both') {
            const holderOutside = Object.values(S.sems).some((s) =>
              s.kind === 'fork' && s.holders.some((h) => !D.has(h) && byId(h).state !== 'completed')
            );
            const allForksFree = Object.values(S.sems).filter((s) => s.kind === 'fork').every((s) => s.holders.length === 0);
            if (holderOutside || allForksFree) escapable = true;
          } else {
            const s = S.sems[p.blockedOn];
            if (s) {
              if (!s.on || s.value > 0) escapable = true;
              if (s.holders.some((h) => !D.has(h) && byId(h).state !== 'completed')) escapable = true;
              const activeOutsideSignaler = procs.some((q) =>
                !D.has(q.id) && (q.state === 'ready' || q.state === 'running') &&
                q.prog.some((x) => x.op === 'signal' && x.sem === s.name)
              );
              if (activeOutsideSignaler) escapable = true;
            }
          }
          if (escapable) { D.delete(pid); changed = true; }
        }
      }

      const nonCompleted = procs.filter((p) => p.state !== 'completed');
      const runnableNow = this.runnable();
      const allNonCompletedStuck = nonCompleted.length > 0 && runnableNow.length === 0 && nonCompleted.every((p) => D.has(p.id));
      const cycleInD = findCycle(wfg, (id) => D.has(id));

      // Expected quota/resource exhaustion (NOT a protocol bug):
      // e.g. Q=0 (or all consumers completed their quota) and producers block on empty after N items (posttest Q4).
      const activeConsumers = procs.some((p) => p.role === 'consumer' && p.state !== 'completed');
      const activeProducers = procs.some((p) => p.role === 'producer' && p.state !== 'completed');
      const expectedFullBlock = C.problem === 'pc' && allNonCompletedStuck &&
        S.procs.every((p) => p.state !== 'blocked' || p.blockedOn === 'empty') &&
        S.procs.some((p) => p.state === 'blocked' && p.blockedOn === 'empty') &&
        (!activeConsumers || (C.fullEnabled && S.sems.full.value === C.N));
      const expectedEmptyBlock = C.problem === 'pc' && allNonCompletedStuck &&
        S.procs.every((p) => p.state !== 'blocked' || p.blockedOn === 'full') &&
        S.procs.some((p) => p.state === 'blocked' && p.blockedOn === 'full') &&
        !activeProducers;

      const circularDeadlock = D.size >= 2 && cycleInD != null;
      const stallDeadlock = allNonCompletedStuck && !expectedFullBlock && !expectedEmptyBlock;
      const deadlock = circularDeadlock || stallDeadlock;

      S.systemStall = (expectedFullBlock || expectedEmptyBlock) ? {
        kind: expectedFullBlock ? 'buffer-full-no-consumer' : 'buffer-empty-no-producer',
        message: expectedFullBlock
          ? `All producers are blocked on empty after filling the buffer (empty = ${S.sems.empty.value}, full = ${S.sems.full.value}). Expected blocking: no active consumer will free a slot (handout posttest Q4).`
          : `All consumers are blocked on full after producers finished (full = ${S.sems.full.value}, empty = ${S.sems.empty.value}). No active producer remains to supply items.`,
      } : null;

      S.stalledIds = Array.from(D).sort((a, b) => a - b);
      S.isDeadlock = deadlock;
      S.deadlockKind = circularDeadlock ? 'circular' : (stallDeadlock ? 'no-progress-stall' : null);
      S.deadlockCycle = deadlock
        ? (cycleInD || findCycle(wfg, (id) => S.stalledIds.includes(id)))
        : null;

      if (deadlock) {
        const detail = S.stalledIds.map((id) => {
          const p = byId(id);
          const held = Object.values(S.sems).filter((s) => s.holders.includes(id)).map((s) => s.name);
          return `${p.name} (holds ${held.join(', ') || 'nothing'}; waits for ${p.blockedOn === 'cv:both' ? 'both forks' : p.blockedOn})`;
        });
        const isNewEpisode = !S.deadlockInfo;
        const firstStep = isNewEpisode ? S.step : S.deadlockInfo.firstStep;
        S.deadlockInfo = {
          firstStep,
          currentStep: S.step,
          kind: S.deadlockKind,
          processes: S.stalledIds.map((id) => byId(id).name),
          cycle: S.deadlockCycle ? S.deadlockCycle.map((id) => byId(id).name) : null,
          detail,
        };
        if (S.firstDeadlockStep == null) S.firstDeadlockStep = S.step;
        if (isNewEpisode) {
          const cycTxt = S.deadlockCycle
            ? `Circular wait chain: ${S.deadlockCycle.map((id) => byId(id).name).join(' → ')} → ${byId(S.deadlockCycle[0]).name}.`
            : `No runnable process remains: ${S.stalledIds.map((id) => byId(id).name).join(', ')} are all permanently blocked (no cycle, but no signal can ever arrive).`;
          this._recordFailure('dead', null, `DEADLOCK first detected at step ${S.step} — ${detail.join('; ')}. ${cycTxt}`);
        }
      } else if (S.deadlockInfo) {
        S.deadlockHistory.push(Object.assign({}, S.deadlockInfo, { resolvedStep: S.step }));
        if (S.deadlockHistory.length > 30) S.deadlockHistory.shift();
        S.deadlockInfo = null;
        S.lastRecovery = { type: 'deadlock', step: S.step, message: `Deadlock that began at step ${S.deadlockHistory[S.deadlockHistory.length - 1].firstStep} was resolved at step ${S.step} (live configuration/scheduler change freed the processes).` };
      }

      // 3. Starvation: system completes >= threshold cycles without this process completing one.
      const n = procs.length;
      const starveThreshold = C.starveAfter > 0 ? C.starveAfter : Math.max(20, 4 * Math.max(2, Math.min(n, 12)));
      const windowSteps = Math.max(60, 8 * C.work * n);
      const recentProgress = S.step - S.lastCycleStep <= windowSteps;
      S.starvationOngoing = {};
      procs.forEach((p) => {
        if (p.state === 'completed') return;
        const missed = S.totalCycles - p.cyclesAtLastDone;
        const starvedNow = missed >= starveThreshold && recentProgress && !(S.isDeadlock && D.has(p.id));
        if (starvedNow) {
          S.starvationOngoing[p.id] = true;
          if (!S.starved[p.id] || S.starved[p.id].recoveredStep != null) {
            const st = p.state === 'blocked' ? `blocked (${p.blockedDetail || p.blockedOn})` : `runnable but not scheduled (last ran at step ${p.lastRunStep})`;
            const rec = { firstStep: S.step, missed, state: p.state };
            S.starved[p.id] = rec;
            this._recordFailure('starve', p, `STARVATION of ${p.name} (first detected step ${S.step}): ${missed} cycles completed by other processes while ${p.name} finished none; ${p.name} is currently ${st}. ${this._starvationCause(p)}`);
          }
        } else if (S.starved[p.id] && S.starved[p.id].recoveredStep == null && p.lastDoneStep === S.step) {
          S.starved[p.id].recoveredStep = S.step;
          S.starved[p.id].missedAtRecovery = missed;
        }
      });

      // 4. Livelock: processes runnable and executing, no cycle completed for window.
      const liveWindow = C.liveAfter > 0 ? C.liveAfter : Math.max(100, 12 * n * (C.work + 1));
      const stepsSinceCycle = S.step - S.lastCycleStep;
      if (!S.isDeadlock && runnableNow.length > 0 && stepsSinceCycle >= liveWindow) {
        if (!S.live) {
          S.livelockInfo = { firstStep: S.step, window: stepsSinceCycle, tryFails: S.stats.tryFails };
          this._recordFailure('live', null, `LIVELOCK first detected at step ${S.step}: ${runnableNow.length} process(es) are actively executing instructions (${S.stats.execSinceCycle} steps executed since last completed cycle) but NO process completed a cycle in the last ${stepsSinceCycle} steps. Symmetric acquire/release/back-off loops repeat.`);
          S.liveLatched = true;
        }
        S.live = true;
      } else {
        S.live = false;
      }

      // 5. Coffman conditions (state-derived).
      const anyMultiHolder = Object.values(S.sems).some((s) => s.isMutex && s.holders.length > 1);
      const exclusiveLocksExist = C.problem === 'pc'
        ? true // critical sections exist conceptually; ME holds when no simultaneous CS holders
        : true;
      const me = exclusiveLocksExist && !anyMultiHolder;
      const hw = procs.some((p) => {
        if (p.state !== 'blocked' || p.blockedOn === 'cv:both') return false;
        return Object.values(S.sems).some((s) => s.isMutex && s.holders.includes(p.id));
      });
      const np = !(C.problem === 'dp' && C.strategy === 'try-lock');
      const cw = findCycle(wfg, (id) => byId(id).state === 'blocked') != null;
      S.coffman = { me, hw, np, cw, allFour: me && hw && np && cw };
    }

    _starvationCause(p) {
      const C = this.cfg;
      if (C.pol === 'starve' && p.id === C.victim % this.state.procs.length) {
        return `Adversarial scheduler never selects ${p.name} while another runnable process exists. Remedy: switch Scheduler to Round-robin or Longest-waiting (aging) — applies immediately.`;
      }
      if (C.pol === 'timeslice' && C.wakePolicy !== 'lifo' && !(C.problem === 'dp' && C.strategy === 'both-or-neither' && C.fairness !== 'none')) {
        if (C.problem === 'dp' && C.strategy === 'both-or-neither') {
          return `Runqueue barging: woken processes join the back of the ready queue while running neighbours finish a full time quantum and re-acquire forks first. Remedy: set Fork fairness to FIFO or Aging (applies live).`;
        }
      }
      if (C.wakePolicy === 'lifo') {
        return `LIFO wake-up lets newer arrivals overtake ${p.name} in semaphore queues. Remedy: switch Wake-up order to FIFO.`;
      }
      if (C.problem === 'dp' && C.strategy === 'both-or-neither' && C.fairness === 'none') {
        return `Under 'both or neither' with no request fairness, neighbours can repeatedly grab both forks whenever a gap appears. Remedy: set Fork fairness to FIFO or Aging.`;
      }
      if (p.state === 'blocked') {
        return `${p.name} is sleeping on ${p.blockedDetail || p.blockedOn} while peers keep completing cycles. Remedy: FIFO wake-ups / fair semaphore queue discipline.`;
      }
      return `${p.name} remains runnable but keeps losing CPU contention. Remedy: round-robin or longest-waiting scheduling.`;
    }

    _sample() {
      const S = this.state;
      S.historySample.push({
        step: S.step,
        occ: S.buf.filter((x) => x !== null).length,
        count: S.vars.count,
        empty: S.sems.empty ? S.sems.empty.value : null,
        full: S.sems.full ? S.sems.full.value : null,
        cycles: S.procs.map((p) => p.cycles),
        total: S.totalCycles,
      });
      if (S.historySample.length > 600) S.historySample.shift();
    }

    _snapshot() {
      const S = this.state;
      const shallow = Object.assign({}, S, { log: [], historySample: [], failLog: [] });
      return {
        body: JSON.stringify(shallow),
        log: S.log.slice(),
        hs: S.historySample.slice(),
        fails: S.failLog.slice(),
      };
    }

    _restore(snap) {
      const st = JSON.parse(snap.body);
      st.log = snap.log.slice();
      st.historySample = snap.hs.slice();
      st.failLog = snap.fails.slice();
      this.state = st;
      this.cfg = st.cfg;
    }

    pushHistoryCheckpoint() {
      if (this.historyEnabled === false) return;
      this.history.push(this._snapshot());
      if (this.history.length > this.maxHistory) this.history.shift();
      this.redoStack = [];
    }

    canUndo() { return this.history.length > 0; }
    canRedo() { return this.redoStack.length > 0; }

    undo() {
      if (!this.history.length) return false;
      this.redoStack.push(this._snapshot());
      this._restore(this.history.pop());
      return true;
    }

    redo() {
      if (!this.redoStack.length) return false;
      this.history.push(this._snapshot());
      this._restore(this.redoStack.pop());
      return true;
    }

    run(maxSteps, opts) {
      const o = opts || {};
      let executed = 0;
      const startStep = this.state.step;
      const startFails = this.state.failLog.length;
      if (o.recordHistory !== false && this.historyEnabled !== false) this.pushHistoryCheckpoint();
      const prevBatch = this._batching;
      this._batching = true;
      try {
        while (executed < maxSteps) {
          if (o.targetStep != null && this.state.step >= o.targetStep) break;
          const p = o.pidFn ? o.pidFn(this.state) : undefined;
          if (this.cfg.pol === 'manual' && p == null && !o.pidFn) break;
          const r = this.step(p);
          if (!r.ok) break;
          executed += 1;
          if (o.stopOnFailure && this.state.failLog.length > startFails) break;
          if (o.stopOnDeadlock && this.state.isDeadlock) break;
          if (o.stopOnStarvation && Object.keys(this.state.starvationOngoing).length > 0) break;
          if (o.stopOnLive && this.state.live) break;
          if (this.cfg.maxCycles > 0 && this.state.procs.every((q) => q.state === 'completed')) break;
        }
      } finally {
        this._batching = prevBatch;
      }
      return {
        executed,
        fromStep: startStep,
        toStep: this.state.step,
        newFailures: this.state.failLog.length - startFails,
        deadlock: this.state.isDeadlock,
        live: this.state.live,
        starving: Object.keys(this.state.starvationOngoing),
        completedAll: this.state.procs.length > 0 && this.state.procs.every((q) => q.state === 'completed'),
      };
    }

    runUntil(pid, predicate, maxSteps) {
      const limit = maxSteps || 500;
      let n = 0;
      const p = this.state.procs[pid];
      while (n < limit && p && predicate(p, this.state)) {
        const r = this.step(pid);
        if (!r.ok) break;
        n += 1;
      }
      return n;
    }

    invariants() {
      const S = this.state;
      const C = this.cfg;
      const checks = [];
      const add = (id, label, ok, detail) => {
        const sev = ok === 'warn' ? 'warn' : (ok ? 'ok' : 'bad');
        checks.push({ id, label, ok: ok === 'warn' ? 'warn' : !!ok, detail, severity: sev });
      };

      const semList = Object.values(S.sems);
      const neg = semList.filter((s) => s.on && s.value < 0);
      add('sem-nonneg', 'Semaphore values ≥ 0 (handout convention)', neg.length === 0,
        neg.length ? neg.map((s) => `${s.name}=${s.value}`).join(', ') : semList.map((s) => `${s.name}=${s.value}`).join(', '));

      const active = semList.filter((s) => s.on && !s.isMutex);
      const eqBad = active.filter((s) => s.value !== s.init + s.signals - s.waitsPassed);
      add('sem-conservation', 'Counting token balance: value = init + signals − completed waits',
        eqBad.length === 0,
        active.length === 0
          ? 'No enabled counting semaphores (mutexes checked by the exclusive-owner invariant below).'
          : (eqBad.length
            ? eqBad.map((s) => `${s.name}: v=${s.value} vs ${s.init}+${s.signals}-${s.waitsPassed}`).join('; ')
            : `${active.length} enabled counting semaphores satisfy value = init + signals − waitsPassed (${active.map((s) => s.name).join(', ')})`));

      const qTotal = semList.reduce((a, s) => a + s.queue.length, 0) + S.cvBlocked.length;
      const bCount = S.procs.filter((p) => p.state === 'blocked').length;
      add('queue-match', 'Blocked processes ↔ wait queues 1-to-1', qTotal === bCount,
        `queued (incl. CV) = ${qTotal}, processes in Blocked state = ${bCount}`);

      const ownersOk = semList.filter((s) => s.isMutex && s.on).every((s) => s.holders.length <= 1 && (s.holders.length === 0 ? s.value === 1 : s.value === 0));
      add('mutex-owner', 'Exclusive locks: ≤ 1 owner and value consistent', ownersOk,
        ownersOk ? 'Every enabled mutex/fork lock has 0 or 1 holder and matching binary value' :
          semList.filter((s) => s.isMutex && s.on && s.holders.length > 1).map((s) => `${s.name} held by ${s.holders.map((id) => S.procs[id].name).join(',')}`).join('; '));

      if (C.problem === 'pc') {
        const occ = S.buf.filter((x) => x !== null).length;
        add('buf-bounds', `Physical occupancy ∈ [0, N=${C.N}]`, occ >= 0 && occ <= C.N, `physical occupancy = ${occ} slots occupied out of ${C.N}`);

        const insideCS = S.procs.some((p) => {
          if (p.state === 'completed') return false;
          let inside = false;
          for (let k = 0; k < p.pc && k < p.prog.length; k++) {
            const ins0 = p.prog[k];
            if (ins0.op === 'wait' && ins0.sem === 'mutex') inside = true;
            if (ins0.op === 'signal' && ins0.sem === 'mutex') inside = false;
          }
          return inside;
        });
        const countOk = S.vars.count === occ;
        add('count-match', 'count = physical occupancy (outside CS)',
          countOk ? true : (insideCS && C.mutexEnabled ? 'warn' : false),
          countOk
            ? `count = ${S.vars.count} equals physical occupancy ${occ}`
            : `count = ${S.vars.count}, physical occupancy = ${occ}${insideCS && C.mutexEnabled ? ' (a process is mid-update inside the mutex CS — expected transient)' : ' (MISMATCH outside a protected CS — lost update or missing semaphore signal)'}`);

        add('item-ledger', 'Item ledger: initial + placed − removed − overwritten = occupancy',
          S.initialItems + S.stats.producedItems - S.stats.removedItems - S.stats.overwrittenItems === occ,
          `${S.initialItems} initial + ${S.stats.producedItems} placed − ${S.stats.removedItems} removed − ${S.stats.overwrittenItems} overwritten = ${S.initialItems + S.stats.producedItems - S.stats.removedItems - S.stats.overwrittenItems} (occupancy ${occ})`);

        if (C.emptyEnabled && C.fullEnabled && C.mutexEnabled && C.protocol === 'standard') {
          add('pc-safety-theorem', 'Safety theorem: correct PC never overflows or underflows',
            S.stats.overflows === 0 && S.stats.underflows === 0 && S.stats.overwrites === 0,
            `overflows=${S.stats.overflows}, underflows=${S.stats.underflows}, slot collisions=${S.stats.overwrites}`);
        }
      } else {
        const forkShared = Object.values(S.sems).filter((s) => s.kind === 'fork' && s.holders.length > 1);
        add('fork-unique', 'Each fork has at most 1 holder', forkShared.length === 0,
          forkShared.length
            ? forkShared.map((s) => `${s.name} shared by ${s.holders.map((id) => S.procs[id].name).join(' & ')}`).join('; ')
            : `All ${C.n} forks have 0 or 1 holder`);
        const ownAdj = S.procs.every((p) => {
          const held = Object.values(S.sems).filter((s) => s.kind === 'fork' && s.holders.includes(p.id)).map((s) => Number(s.name.slice(4)));
          const L = p.id, R = (p.id + 1) % C.n;
          return held.every((f) => f === L || f === R);
        });
        add('fork-neighbour', 'Philosophers hold only adjacent forks (i or (i+1) mod n)', ownAdj,
          ownAdj ? 'Every held fork belongs to the holder\'s left/right pair' : 'A philosopher holds a non-adjacent fork');
      }
      return checks;
    }

    fairnessIndex() {
      const xs = this.state.procs.map((p) => p.cycles);
      const sum = xs.reduce((a, b) => a + b, 0);
      if (sum === 0) return 1;
      const sq = xs.reduce((a, b) => a + b * b, 0);
      return sq === 0 ? 0 : (sum * sum) / (xs.length * sq);
    }

    checkPrediction(pred) {
      const S = this.state;
      if (!pred || !pred.category) {
        return { status: 'none', label: 'Make a prediction before running', detail: 'Choose the outcome you expect, (optionally) a step number, click Lock prediction, then run.' };
      }
      const TYPE_LABELS = {
        lost: 'lost update on shared variable',
        mutex: 'mutex mutual-exclusion violation',
        'fork-race': 'fork mutual-exclusion violation',
        overwrite: 'slot collision / overwritten item',
        count: 'count mismatch',
        overflow: 'buffer overflow',
        underflow: 'buffer underflow',
        dead: 'deadlock',
        starve: 'starvation',
        live: 'livelock',
      };
      const baseLabel = CATEGORY_LABELS[pred.category] || pred.category;
      const label = pred.type
        ? (TYPE_LABELS[pred.type] || pred.type) + (pred.expect === 'absent' ? ' (predicted ABSENT)' : ` [type: ${pred.type}]`)
        : baseLabel;

      // Typed absent prediction: expect NO failure of this exact type for horizon steps.
      if (pred.type && pred.expect === 'absent') {
        const horizon = pred.horizon || 200;
        const firstOfType = S.firstByType ? S.firstByType[pred.type] : null;
        if (firstOfType != null) {
          return {
            status: 'failed',
            label: '✗ Prediction NOT confirmed',
            detail: `Predicted no "${TYPE_LABELS[pred.type] || pred.type}" failure for ${horizon} steps, but it first occurred at step ${firstOfType}.`,
          };
        }
        if (S.step >= horizon) {
          return {
            status: 'confirmed',
            label: '✓ Prediction confirmed',
            detail: `Zero "${TYPE_LABELS[pred.type] || pred.type}" failures for ${S.step} steps (horizon ${horizon}). Note: other events may still have occurred — inspect the trace.`,
          };
        }
        return { status: 'correct-so-far', label: `✓ Correct so far (${S.step}/${horizon} steps)`, detail: `No "${TYPE_LABELS[pred.type] || pred.type}" failure yet. Keep running to reach the horizon.` };
      }

      if (pred.category === 'none' && !pred.type) {
        const brokenInv = this.invariants().some((c) => c.ok === false && c.severity === 'bad');
        const clean = S.failLog.length === 0 && !brokenInv;
        const horizon = pred.horizon || 400;
        if (!clean) {
          const ff = S.firstFailure;
          return {
            status: 'failed',
            label: '✗ Prediction NOT confirmed',
            detail: `Predicted "${label}", but failure occurred at step ${ff ? ff.step : '?'}: ${ff ? ff.message : 'invariant violation'}`,
          };
        }
        if (S.step >= horizon || (this.cfg.maxCycles > 0 && S.procs.every((p) => p.state === 'completed'))) {
          return { status: 'confirmed', label: '✓ Prediction confirmed', detail: `Zero failures and all safety invariants held for ${S.step} steps (horizon ${horizon}).` };
        }
        return { status: 'correct-so-far', label: `✓ Correct so far (${S.step}/${horizon} steps)`, detail: 'No failure yet. Continue running to reach the verification horizon.' };
      }

      const firstStepOfPred = pred.type
        ? (S.firstByType ? S.firstByType[pred.type] : undefined)
        : S.firstByCategory[pred.category];
      if (firstStepOfPred != null) {
        let detail = `Predicted "${label}" — first observed at step ${firstStepOfPred}.`;
        if (pred.step != null && pred.step > 0) {
          const diff = Math.abs(firstStepOfPred - pred.step);
          detail += diff === 0
            ? ` Your predicted step ${pred.step} matched EXACTLY!`
            : ` You predicted step ${pred.step} (off by ${diff}; actual first occurrence = step ${firstStepOfPred}).`;
        } else if (!pred.type) {
          detail += ` Total events in this category so far: ${S.categories[pred.category]}.`;
        }
        const earlierOther = S.firstFailure && S.firstFailure.step < firstStepOfPred && !pred.type;
        return {
          status: earlierOther ? 'partial' : 'confirmed',
          label: earlierOther ? '~ Predicted failure occurred (another type came first)' : '✓ Prediction confirmed',
          detail: detail + (earlierOther ? ` Note: "${CATEGORY_LABELS[S.firstFailure.category]}" occurred earlier at step ${S.firstFailure.step}.` : ''),
        };
      }

      if (S.firstFailure && !pred.type) {
        return {
          status: 'mismatch',
          label: '✗ Different failure observed',
          detail: `Predicted "${label}", but first observed "${CATEGORY_LABELS[S.firstFailure.category]}" at step ${S.firstFailure.step}.`,
        };
      }
      return {
        status: 'pending',
        label: `Waiting… predicted "${label}"`,
        detail: `No failure observed yet at step ${S.step}. Run more steps, change scheduler, or use manual scheduling to test the specific interleaving.`,
      };
    }
  }

  function buildProgramFor(config, role, index) {
    const c = normalizeConfig(config);
    if (c.problem === 'pc') return role === 'consumer' ? pcConsumerProg(c) : pcProducerProg(c);
    const progs = dpPrograms(c);
    return progs[(index || 0) % c.n];
  }

  /* Group a process's real micro-instruction program into pseudocode lines keyed by pl. */
  function pseudocodeFromProgram(prog, S) {
    const st = S || { cfg: { N: 3 }, sems: {} };
    const lines = [];
    prog.forEach((o, idx) => {
      let line = lines.find((l) => l.pl === o.pl);
      if (!line) {
        line = { pl: o.pl, code: '', ops: [], indices: [], indent: 0 };
        lines.push(line);
      }
      line.ops.push(o.op);
      line.indices.push(idx);
      const txt = o.text || fmtInsText(st, o);
      line.code = line.code ? `${line.code}   [${txt}]` : txt;
    });
    return lines;
  }

  const API = {
    Engine,
    normalizeConfig,
    findCycle,
    CATEGORY_OF,
    CATEGORY_LABELS,
    REMEDIES,
    fmtInsText,
    buildProgramFor,
    pseudocodeFromProgram,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.SyncCore = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
