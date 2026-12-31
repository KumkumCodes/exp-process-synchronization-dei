/* eslint-env node, browser */
/*
 * Human-readable pseudocode templates, protocol/strategy metadata, and state labels.
 * `pl` line numbers match the `pl` tags in sim-core.js programs EXACTLY.
 */
(function (root) {
  'use strict';

  const PROTOCOL_LABELS = {
    standard: 'Standard: wait(empty/full) → lock(mutex) → CS → unlock → signal',
    'lock-before-wait': 'Wrong order: lock(mutex) BEFORE wait(empty/full) — order trap',
    'no-signal-full': 'Bug: producer omits signal(full)',
    'no-signal-empty': 'Bug: consumer omits signal(empty)',
  };

  const STRATEGY_LABELS = {
    naive: 'Naive: everyone takes left fork first (deadlock-prone)',
    hier: 'Resource ordering: lower-numbered fork first',
    waiter: 'Waiter / room semaphore (at most n − 1 compete)',
    'both-or-neither': 'Both or neither: atomic fork pair + CV (table mutex)',
    asym: 'Odd/even asymmetric rule (0-based index parity)',
    'try-lock': 'Try-lock + back-off (non-blocking trylock, no hold-and-wait)',
  };

  const SCHEDULER_LABELS = {
    manual: 'Manual — you pick each process',
    rr: 'Round-robin (every micro-step)',
    timeslice: 'OS time-slice runqueue (CPU quantum)',
    random: 'Random runnable process (seeded)',
    longest: 'Longest-waiting first (CPU aging)',
    starve: 'Adversarial — starve chosen victim',
    pattern: 'Custom repeating pattern',
  };

  const STATE_META = {
    running: { label: 'Running', color: '#1f9d55', bg: '#e6f6ec', desc: 'Holds the CPU right now (executed the latest step).' },
    ready: { label: 'Ready', color: '#2b6cb0', bg: '#e6f0fb', desc: 'Runnable — not waiting on any semaphore; waiting for CPU turn.' },
    blocked: { label: 'Blocked', color: '#d97706', bg: '#fef3c7', desc: 'Sleeping on a semaphore or condition-variable wait queue; cannot run until woken.' },
    completed: { label: 'Completed', color: '#64748b', bg: '#e2e8f0', desc: 'Finished its configured maxCycles quota and exited; never runs again.' },
  };

  const CATEGORY_LABELS_UI = {
    none: 'No failure (safe & deadlock-free)',
    race: 'Race condition / mutual-exclusion violation',
    buffer: 'Buffer overflow or underflow',
    deadlock: 'Deadlock (permanent stall / circular wait)',
    starvation: 'Starvation (others progress, one does not)',
    livelock: 'Livelock (running, but zero cycles complete)',
  };

  const TYPE_OPTIONS = [
    { value: '', label: 'Any event in selected category (default)' },
    { value: 'lost', label: 'lost — lost update on shared variable (category: race)' },
    { value: 'mutex', label: 'mutex — buffer mutex mutual-exclusion violation (category: race)' },
    { value: 'overwrite', label: 'overwrite — slot collision / unread item overwritten (category: race)' },
    { value: 'overflow', label: 'overflow — write into full buffer (category: buffer)' },
    { value: 'underflow', label: 'underflow — read from empty slot (category: buffer)' },
    { value: 'fork-race', label: 'fork-race — two philosophers hold same fork (category: race)' },
    { value: 'dead', label: 'dead — deadlock detected (category: deadlock)' },
    { value: 'starve', label: 'starve — starvation detected (category: starvation)' },
    { value: 'live', label: 'live — livelock detected (category: livelock)' },
  ];

  /* PC Producer pseudocode lines keyed by pl 0..12. */
  function pcPseudoProd(cfg) {
    const c = cfg || {};
    const lbpw = c.protocol === 'lock-before-wait';
    const noSF = c.protocol === 'no-signal-full';
    return [
      { pl: 0, code: 'item ← produce_local()', note: 'Outside CS — local work, needs no locks (work ticks)' },
      { pl: 1, code: lbpw ? 'lock(mutex)   // WRONG ORDER' : 'wait(empty)', note: lbpw ? 'Takes mutex BEFORE reserving a free slot — deadlock trap' : 'Reserve a free slot; blocks if empty = 0 (does NOT hold mutex while sleeping)' },
      { pl: 2, code: lbpw ? 'wait(empty)   // mutex already held!' : 'lock(mutex)', note: lbpw ? 'May block on empty while holding mutex (hold-and-wait!)' : 'Enter mutual exclusion critical section' },
      { pl: 3, code: 'tmp_in ← in', note: 'Read shared write-index into local register (micro-op ld in)' },
      { pl: 4, code: 'buf[tmp_in] ← item', note: 'Place item into slot tmp_in (physical occupancy changes here)' },
      { pl: 5, code: 'tmp_in ← tmp_in + 1', note: 'Local arithmetic on register (micro-op add)' },
      { pl: 6, code: 'in ← tmp_in mod N', note: 'Publish new write index modulo capacity N (micro-op st in)' },
      { pl: 7, code: 'tmp_count ← count', note: 'Read shared counter into register' },
      { pl: 8, code: 'tmp_count ← tmp_count + 1', note: 'Increment local snapshot only (memory count unchanged yet!)' },
      { pl: 9, code: 'count ← tmp_count', note: 'Store back count — lost-update site if CS is unprotected' },
      { pl: 10, code: 'unlock(mutex)', note: 'Leave critical section (signal on mutex)' },
      { pl: 11, code: noSF ? '// signal(full) OMITTED — bug!' : 'signal(full)', note: noSF ? 'Consumers are never notified about new items — missing signal bug' : 'Release one item token to consumers; wakes one queued consumer by handoff', missing: noSF },
      { pl: 12, code: '// end produce cycle (loop back)', note: 'Increments producer cycle counter; enters Completed if maxCycles reached' },
    ];
  }

  /* PC Consumer pseudocode lines keyed by pl 0..12. */
  function pcPseudoCons(cfg) {
    const c = cfg || {};
    const lbpw = c.protocol === 'lock-before-wait';
    const noSE = c.protocol === 'no-signal-empty';
    return [
      { pl: 0, code: lbpw ? 'lock(mutex)   // WRONG ORDER' : 'wait(full)', note: lbpw ? 'Takes mutex before checking item availability' : 'Reserve one available item; blocks if full = 0 without holding mutex' },
      { pl: 1, code: lbpw ? 'wait(full)   // mutex already held!' : 'lock(mutex)', note: lbpw ? 'Can sleep on full while holding mutex → producers block on mutex' : 'Enter critical section (only lock holder touches buffer & count)' },
      { pl: 2, code: 'tmp_out ← out', note: 'Read shared read-index into local register (micro-op ld out)' },
      { pl: 3, code: 'item ← buf[tmp_out]; buf[tmp_out] ← ∅', note: 'Remove item from slot tmp_out (physical occupancy drops here)' },
      { pl: 4, code: 'tmp_out ← tmp_out + 1', note: 'Local register increment' },
      { pl: 5, code: 'out ← tmp_out mod N', note: 'Advance read pointer modulo N' },
      { pl: 6, code: 'tmp_count ← count', note: 'Read shared count into local register' },
      { pl: 7, code: 'tmp_count ← tmp_count − 1', note: 'Decrement local snapshot (memory still unchanged)' },
      { pl: 8, code: 'count ← tmp_count', note: 'Store count back — lost-update site if mutex is off' },
      { pl: 9, code: 'unlock(mutex)', note: 'Release critical section BEFORE waking a producer' },
      { pl: 10, code: noSE ? '// signal(empty) OMITTED — bug!' : 'signal(empty)', note: noSE ? 'Free slots never signalled — producers eventually block forever' : 'Return a free-slot token (wakes one waiting producer if any)', missing: noSE },
      { pl: 11, code: 'consume_local(item)', note: 'Use the item outside critical section (work ticks)' },
      { pl: 12, code: '// end consume cycle (loop back)', note: 'Increments consumer cycle counter; enters Completed if maxCycles reached' },
    ];
  }

  /* DP pseudocode for philosopher i (0-based) with n philosophers under strategy st. */
  function dpPseudo(st, i, n) {
    const idx = Number(i) || 0;
    const total = Number(n) || 5;
    const L = 'fork' + idx;
    const R = 'fork' + ((idx + 1) % total);
    if (st === 'hier') {
      const aNum = Math.min(idx, (idx + 1) % total);
      const bNum = Math.max(idx, (idx + 1) % total);
      return [
        { pl: 0, code: 'think()', note: 'Local thinking — holds no forks' },
        { pl: 1, code: `lock(fork${aNum})   // lower fork index`, note: `min(${idx}, ${(idx + 1) % total}) = fork${aNum} — global order breaks circular wait` },
        { pl: 2, code: `lock(fork${bNum})   // higher fork index`, note: `max = fork${bNum}` },
        { pl: 3, code: 'eat()   // holds both forks', note: 'Holds exactly two adjacent forks' },
        { pl: 4, code: `unlock(fork${bNum})`, note: 'Release second-acquired fork' },
        { pl: 5, code: `unlock(fork${aNum})`, note: 'Release first-acquired fork' },
        { pl: 6, code: '// meal complete → think again', note: 'Cycles counter increments here' },
      ];
    }
    if (st === 'asym') {
      const odd = idx % 2 === 1;
      const first = odd ? L : R;
      const second = odd ? R : L;
      return [
        { pl: 0, code: 'think()', note: 'Local thinking — holds no forks' },
        { pl: 1, code: `lock(${first})   // ${odd ? 'odd index → left first' : 'even index → right first'}`, note: '0-based parity convention: odd Ph indices take L=fork i first, even take R=fork (i+1)%n first' },
        { pl: 2, code: `lock(${second})   // second fork`, note: 'Neighbours disagree on first fork — no closed first-request circle' },
        { pl: 3, code: 'eat()', note: 'Holds both adjacent forks' },
        { pl: 4, code: `unlock(${second})`, note: 'Release second fork' },
        { pl: 5, code: `unlock(${first})`, note: 'Release first fork' },
        { pl: 6, code: '// meal complete → think again', note: 'Cycles counter increments here' },
      ];
    }
    if (st === 'waiter') {
      return [
        { pl: 0, code: 'think()', note: 'Think without touching room semaphore' },
        { pl: 1, code: 'wait(room)   // room starts at n − 1', note: `Only ${total - 1} of ${total} philosophers may compete for forks at once` },
        { pl: 2, code: `lock(${L})   // left fork`, note: 'First fork (still takes left first — room semaphore prevents 5-way hold-and-wait circle)' },
        { pl: 3, code: `lock(${R})   // right fork`, note: 'Second fork' },
        { pl: 4, code: 'eat()', note: 'Eat while holding room token + both forks' },
        { pl: 5, code: `signal(${R})`, note: 'Put down right fork' },
        { pl: 6, code: `signal(${L})`, note: 'Put down left fork' },
        { pl: 7, code: 'signal(room)', note: 'Return room token so another hungry philosopher can enter' },
        { pl: 8, code: '// meal complete → think again', note: 'Cycles counter increments here' },
      ];
    }
    if (st === 'both-or-neither') {
      return [
        { pl: 0, code: 'think()', note: 'Think without forks' },
        { pl: 1, code: 'lock(table_mutex)', note: 'Enter monitor-like critical section guarding fork availability checks' },
        { pl: 2, code: `tryBoth(${L}, ${R}) else cond_wait(both_cv, table_mutex)`, note: 'Atomically: if both free (and FIFO/aging turn granted) take BOTH; else RELEASE table_mutex and sleep on CV — never holds one fork while waiting!' },
        { pl: 3, code: 'unlock(table_mutex)', note: 'Release table mutex after acquiring both (re-acquired on CV wakeup to re-check)' },
        { pl: 4, code: 'eat()', note: 'Eat holding both forks (no table mutex held during eating)' },
        { pl: 5, code: 'lock(table_mutex)', note: 'Re-enter critical section to release forks safely' },
        { pl: 6, code: 'relboth(); notify(both_cv)', note: 'Put down both forks and wake CV sleepers so they re-check predicate' },
        { pl: 7, code: 'unlock(table_mutex)', note: 'Release table mutex' },
        { pl: 8, code: '// meal complete → think again', note: 'Cycles counter increments here' },
      ];
    }
    if (st === 'try-lock') {
      return [
        { pl: 0, code: 'think()', note: 'Think without forks' },
        { pl: 1, code: `if !trylock(${L}): goto backoff`, note: 'Non-blocking try: if L busy, NEVER sleeps while holding nothing — jumps straight to back-off' },
        { pl: 2, code: `if !trylock(${R}): goto dropL`, note: 'Non-blocking try on R: failure releases L first (drops hold-and-wait)' },
        { pl: 3, code: 'eat()', note: 'Both trylocks succeeded — eat' },
        { pl: 4, code: `unlock(${R})`, note: 'Release right fork' },
        { pl: 5, code: `unlock(${L})`, note: 'Release left fork' },
        { pl: 6, code: '// meal complete → think', note: 'Normal meal exit — note back-off path jumps around this line' },
        { pl: 7, code: `dropL: unlock(${L})`, note: 'Back-off path: drop already-held left fork so neighbour can progress (no non-preemption)' },
        { pl: 8, code: 'backoff: pause(1); goto try(L)', note: 'Fixed symmetric 1-step pause then immediate retry — under lockstep RR all repeat together = LIVELOCK' },
      ];
    }
    // naive default
    return [
      { pl: 0, code: 'think()', note: 'Think holding no forks' },
      { pl: 1, code: `lock(${L})   // left fork first`, note: `L = fork i = ${L}; everyone requests L first → circular first-request chain` },
      { pl: 2, code: `lock(${R})   // right fork second`, note: `R = fork (i+1) mod n = ${R}; blocks here while holding ${L}` },
      { pl: 3, code: 'eat()', note: 'Eat holding both adjacent forks' },
      { pl: 4, code: `unlock(${R})`, note: 'Put down right fork' },
      { pl: 5, code: `unlock(${L})`, note: 'Put down left fork' },
      { pl: 6, code: '// meal complete → think again', note: 'Cycles counter increments here' },
    ];
  }

  function activityLabel(p, cfg) {
    if (!p) return '—';
    if (p.state === 'completed') return 'exited (quota met)';
    if (p.workKind && p.workLeft > 0) {
      const names = { think: 'thinking', eat: 'eating', produce: 'producing', consume: 'consuming', backoff: 'backing off' };
      return names[p.workKind] || p.workKind;
    }
    if (p.state === 'blocked') {
      if (p.blockedOn === 'cv:both') return 'sleeping on CV (both forks)';
      return 'waiting for ' + (p.blockedOn || 'resource');
    }
    const cur = p.prog[p.pc];
    if (!cur) return 'idle';
    if (cur.op === 'wait' || cur.op === 'try') return (cur.sem && cur.sem.indexOf('fork') === 0) ? 'reaching for ' + cur.sem : 'acquiring ' + cur.sem;
    if (cur.op === 'signal' || cur.op === 'relboth') return 'releasing locks';
    if (cur.op === 'work') return cur.kind === 'eat' ? 'about to eat' : (cur.kind === 'think' ? 'thinking' : cur.kind);
    if (p.role === 'producer') {
      if (p.item != null) return 'carrying item #' + p.item + ' (in CS)';
      return 'producing';
    }
    if (p.role === 'consumer') {
      if (p.item != null) return 'holding item #' + p.item + ' (consuming)';
      return 'consuming';
    }
    return 'thinking';
  }

  function heldResources(S, pid) {
    const out = [];
    Object.values(S.sems).forEach((s) => {
      if (s.holders && s.holders.includes(pid)) out.push(s.name);
    });
    return out;
  }

  const API = {
    PROTOCOL_LABELS,
    STRATEGY_LABELS,
    SCHEDULER_LABELS,
    STATE_META,
    CATEGORY_LABELS_UI,
    TYPE_OPTIONS,
    pcPseudoProd,
    pcPseudoCons,
    dpPseudo,
    activityLabel,
    heldResources,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.SyncContent = API;
})(typeof window !== 'undefined' ? window : globalThis);
