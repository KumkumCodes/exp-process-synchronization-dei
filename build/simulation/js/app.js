/* eslint-env browser */
/* global SyncCore, SyncScenarios, SyncContent, SyncCharts */
/*
 * UI controller for the Process Synchronization Virtual Lab.
 * Classic script (no ES modules, no fetch): works on file:// and inside VLab iframes.
 * All views derive strictly from engine state (window.SyncApp exposes pure test helpers).
 */
(function () {
  'use strict';

  const Core = window.SyncCore;
  const Sc = window.SyncScenarios;
  const C = window.SyncContent;
  const Charts = window.SyncCharts;

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function str(v, fallback) {
    if (v === undefined || v === null || v === '') return fallback === undefined ? '—' : String(fallback);
    return String(v);
  }

  const PASTEL = {
    running: '#d1fae5',
    ready: '#dbeafe',
    blocked: '#fef3c7',
    completed: '#e2e8f0',
  };
  const BORDER = {
    running: '#1f9d55',
    ready: '#2b6cb0',
    blocked: '#d97706',
    completed: '#64748b',
  };

  let eng = null;
  let currentScenario = null;
  let selectedManualPid = 0;
  let pseudoPid = 0;
  let playTimer = null;
  let playing = false;
  let renderQueued = false;
  let notebook = [];
  let lastTraceKey = '';
  let prediction = { locked: false, pred: null, verdict: null };

  const api = {
    get eng() { return eng; },
    get prediction() { return prediction; },
    get notebook() { return notebook; },
    get playing() { return playing; },
  };
  window.SyncApp = api;

  function setStatus(msg, isError) {
    const el = $('status-msg');
    if (!el) return;
    el.textContent = str(msg, '');
    el.classList.toggle('error', !!isError);
  }

  function csvCell(v) {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
    return lines.join('\r\n');
  }

  /* ───────────────────────── Exports ───────────────────────── */

  function showExport(title, content, filename) {
    api.lastExport = { title, content, filename };
    $('export-title').textContent = title;
    $('export-text').value = content;
    $('export-modal').hidden = false;

    // Automatic file download when browser supports Blob URLs (not in jsdom / restricted file://).
    try {
      if (typeof Blob !== 'undefined' && window.URL && typeof window.URL.createObjectURL === 'function') {
        const blob = new Blob([content], { type: filename.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => { try { window.URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
      }
    } catch (err) {
      // Text modal fallback always works.
    }
  }

  function matchingTraceEntries() {
    const S = eng.state;
    const procSel = $('trace-proc-filter').value || 'all';
    const txt = String($('trace-text-filter').value || '').trim().toLowerCase();
    const failsOnly = !!$('trace-fails-only').checked;
    return S.log.filter((e) => {
      if (procSel !== 'all' && String(e.pid) !== String(procSel)) return false;
      if (failsOnly) {
        const bad = e.warn || e.failType || e.state === 'blocked' || /BLOCKED|overflow|UNDERFLOW|DEADLOCK|STARVATION|LIVELOCK|violated|collision/i.test(e.effect);
        if (!bad) return false;
      }
      if (txt) {
        const hay = (e.proc + ' ' + e.op + ' ' + e.effect + ' pl' + e.pl + ' ' + (e.failType || '')).toLowerCase();
        if (hay.indexOf(txt) === -1) return false;
      }
      return true;
    });
  }

  function traceCsv() {
    const isPc = eng.cfg.problem === 'pc';
    const headers = isPc
      ? ['step', 'process', 'pl', 'instruction', 'effect', 'empty', 'full', 'mutex', 'count', 'occupancy', 'blocked_count', 'state_after']
      : ['step', 'process', 'pl', 'instruction', 'effect', 'forks_held', 'total_meals', 'blocked_count', 'state_after'];
    const rows = matchingTraceEntries().map((e) => isPc
      ? [e.s, e.proc, e.pl, e.op, e.effect, e.snap.empty, e.snap.full, e.snap.mutex, e.snap.count, e.snap.occ, e.snap.blocked, e.state]
      : [e.s, e.proc, e.pl, e.op, e.effect, e.snap.forksHeld, e.snap.meals, e.snap.blocked, e.state]);
    return toCsv(headers, rows);
  }

  function notebookSummary() {
    const S = eng.state;
    if (eng.cfg.problem === 'pc') {
      const occ = S.buf.filter((x) => x !== null).length;
      const b = S.procs.filter((p) => p.state === 'blocked').length;
      return `occ=${occ}/${eng.cfg.N}, count=${S.vars.count}, empty=${S.sems.empty.value}, full=${S.sems.full.value}, in=${S.vars.in}, out=${S.vars.out}, blocked=${b}, failures=${S.failLog.length}, deadlock=${S.isDeadlock}`;
    }
    const b = S.procs.filter((p) => p.state === 'blocked').length;
    const starvedIds = Object.keys(S.starvationOngoing).map((id) => S.procs[Number(id)].name);
    return `meals=[${S.procs.map((p) => p.cycles).join(',')}] (total ${S.totalCycles}), blocked=${b}, Jain=${eng.fairnessIndex().toFixed(3)}, deadlock=${S.isDeadlock}, live=${S.live}, starvedNow=[${starvedIds.join(',')}], forksHeld=${Object.values(S.sems).filter((s) => s.kind === 'fork' && s.holders.length).length}`;
  }

  function notebookCsv() {
    const rows = notebook.map((r) => [r.idx, r.step, r.scenario, r.summary, r.verdict, r.note]);
    return toCsv(['entry', 'step', 'scenario', 'state_summary', 'prediction_verdict', 'observation_note'], rows);
  }

  function compactStateJson() {
    const S = eng.state;
    const copy = Object.assign({}, S, { log: S.log.slice(-100), failLog: S.failLog.slice(-100) });
    return JSON.stringify({ exportedAtStep: S.step, config: eng.cfg, state: copy }, null, 2);
  }

  api.traceCsv = traceCsv;
  api.notebookCsv = notebookCsv;
  api.compactStateJson = compactStateJson;

  /* ───────────────────────── Playback & stepping ───────────────────────── */

  function updateTransportButtons() {
    $('btn-play').disabled = playing;
    $('btn-pause').disabled = !playing;
    $('btn-undo').disabled = !eng.canUndo();
    $('btn-redo').disabled = !eng.canRedo();
  }

  function pausePlayback() {
    playing = false;
    if (playTimer !== null) {
      clearTimeout(playTimer);
      playTimer = null;
    }
    updateTransportButtons();
  }

  function stepOnce() {
    pausePlayback();
    let r;
    if (eng.cfg.pol === 'manual') {
      r = eng.step(selectedManualPid);
    } else {
      r = eng.step();
    }
    if (!r.ok) {
      setStatus(r.reason || 'Cannot step now.', true);
    } else {
      setStatus(`Step ${r.entry.s}: ${r.entry.proc} executed "${r.entry.op}" → ${r.entry.effect}`);
    }
    renderNow();
    return r;
  }

  function runProcessOnce(pid) {
    pausePlayback();
    const p = eng.procs[pid];
    if (!p) return { ok: false };
    selectedManualPid = pid;
    $('sel-manual-proc').value = String(pid);
    const r = eng.step(pid);
    if (!r.ok) {
      setStatus(`${p.name}: ${r.reason}`, true);
    } else {
      pseudoPid = pid;
      setStatus(`Manual run: ${p.name} executed step ${r.entry.s} ("${r.entry.op}") → ${r.entry.effect}`);
    }
    renderNow();
    return r;
  }

  function runManualMultiple(k) {
    pausePlayback();
    const pid = selectedManualPid;
    const p = eng.procs[pid];
    if (!p) return { executed: 0 };
    const out = eng.run(Math.max(1, Math.min(500, Number(k) || 1)), { pidFn: () => pid, recordHistory: true });
    pseudoPid = pid;
    if (out.executed === 0) {
      setStatus(`${p.name} could not run: state = ${p.state}${p.blockedDetail ? ' (' + p.blockedDetail + ')' : ''}. No steps executed.`, true);
    } else {
      setStatus(`Ran ${p.name} for ${out.executed} micro-step(s) (requested ${k}); now ${p.state}, step = ${eng.state.step}${out.executed < k ? ' — stopped early because process blocked or completed' : ''}.`);
    }
    renderNow();
    return out;
  }

  function tickPlay() {
    if (!playing) return;
    const delay = Math.max(1, Number($('rng-speed').value) || 60);
    const stepsPerTick = delay <= 20 ? Math.max(1, Math.round(20 / delay)) : 1;
    const beforeFails = eng.state.failLog.length;
    let res;
    if (eng.cfg.pol === 'manual') {
      res = eng.run(stepsPerTick, { pidFn: () => selectedManualPid, recordHistory: true });
    } else {
      res = eng.run(stepsPerTick, { recordHistory: true });
    }
    const pauseOnFail = $('chk-pause-fail').checked && (eng.state.failLog.length > beforeFails || eng.state.newFailureThisStep);

    if ((res.executed === 0) || res.completedAll || pauseOnFail) {
      pausePlayback();
      if (pauseOnFail) setStatus(`Playback paused at step ${eng.state.step}: new failure detected (Pause-on-failure enabled).`, true);
      else if (res.completedAll) setStatus(`Playback paused at step ${eng.state.step}: all processes reached Completed state.`);
      else setStatus(`Playback paused at step ${eng.state.step}: no runnable process can advance (deadlock, expected blocking, or manual target blocked).`, eng.state.isDeadlock);
    } else {
      scheduleRenderWhilePlaying();
    }
    updateTransportButtons();
    updateHeaderQuickBits();
    updateAlertStrip();
    updatePredictionView();

    if (playing) playTimer = setTimeout(tickPlay, Math.max(4, delay));
  }

  function startPlayback() {
    if (playing) return;
    playing = true;
    setStatus(`Playing (scheduler: ${C.SCHEDULER_LABELS[eng.cfg.pol] || eng.cfg.pol}). Press Pause or Space to stop.`);
    updateTransportButtons();
    playTimer = setTimeout(tickPlay, 30);
  }

  function runManualSteps(count) {
    pausePlayback();
    if (eng.cfg.pol === 'manual') {
      eng.run(count, { pidFn: () => selectedManualPid, recordHistory: true });
    } else {
      eng.run(count, { recordHistory: true });
    }
    renderNow();
  }

  function stepToNextEvent() {
    pausePlayback();
    const startStep = eng.state.step;
    const startFails = eng.state.failLog.length;
    const beforeDead = eng.state.deadlockHistory.length + (eng.state.isDeadlock ? 1 : 0);
    eng.pushHistoryCheckpoint();
    let executed = 0;
    const maxSteps = 500;
    const limit = eng.cfg.pol === 'manual' ? maxSteps : maxSteps;
    while (executed < limit) {
      let r;
      if (eng.cfg.pol === 'manual') {
        r = eng.step(selectedManualPid);
      } else {
        r = eng.step();
      }
      if (!r.ok) break;
      executed += 1;
      const S = eng.state;
      const deadNow = S.deadlockHistory.length + (S.isDeadlock ? 1 : 0);
      if (S.failLog.length > startFails || (S.isDeadlock && deadNow !== beforeDead) || S.newFailureThisStep) break;
      if (S.cfg.maxCycles > 0 && S.procs.every((p) => p.state === 'completed')) break;
    }
    // If we stopped with 0 executed and no failure (e.g. already deadlocked), report clearly.
    if (executed === 0) {
      setStatus(`No process can advance from step ${startStep} (${eng.state.isDeadlock ? 'deadlock active' : 'manual target blocked/completed or no runnable processes'}).`, true);
    } else {
      const lastFail = eng.state.failLog[eng.state.failLog.length - 1];
      setStatus(lastFail && eng.state.failLog.length > startFails
        ? `Advanced ${executed} step(s) to step ${eng.state.step}; event logged: [${lastFail.type}] at step ${lastFail.step} — ${lastFail.message}`
        : `Advanced ${executed} micro-step(s) from ${startStep} to step ${eng.state.step} without a new failure event.`);
    }
    renderNow();
  }

  function undoStep() {
    pausePlayback();
    if (eng.undo()) {
      syncFormFromCfg();
      setStatus(`Undo → back to step ${eng.state.step} (state restored exactly).`);
    } else {
      setStatus('Nothing to undo (history is empty or was reset).', true);
    }
    renderNow();
  }

  function redoStep() {
    pausePlayback();
    if (eng.redo()) {
      syncFormFromCfg();
      setStatus(`Redo → forward to step ${eng.state.step}.`);
    } else {
      setStatus('Nothing to redo.', true);
    }
    renderNow();
  }

  function resetSim() {
    pausePlayback();
    const keepPol = eng.cfg;
    eng.reset(keepPol);
    eng.maxHistory = 200;
    clampPids();
    syncFormFromCfg();
    setStatus(`Reset to step 0 with current configuration (${scenarioLabel()}). Locked predictions stay locked so you can test a different schedule.`);
    renderNow();
  }

  function scenarioLabel() {
    return currentScenario ? currentScenario.title : 'Custom configuration';
  }

  function clampPids() {
    const n = eng.procs.length;
    if (!n) { selectedManualPid = 0; pseudoPid = 0; return; }
    if (selectedManualPid < 0 || selectedManualPid >= n) selectedManualPid = 0;
    if (pseudoPid < 0 || pseudoPid >= n) pseudoPid = 0;
  }

  /* ───────────────────────── Config / form sync ───────────────────────── */

  function applyLivePatch(patch, msgPrefix) {
    eng.pushHistoryCheckpoint();
    eng.updateLive(patch);
    syncFormFromCfg();
    if (msgPrefix) setStatus(`${msgPrefix} (live update — state kept, step stays ${eng.state.step}).`);
    renderNow();
  }

  function applyStructuralFromForm() {
    pausePlayback();
    const isPc = eng.cfg.problem === 'pc';
    const next = Object.assign({}, eng.cfg);
    if (isPc) {
      next.N = Number($('param-N').value);
      next.initialItems = Number($('param-initialItems').value);
      next.P = Number($('param-P').value);
      next.Q = Number($('param-Q').value);
      next.protocol = $('param-protocol').value;
      next.strategy = eng.cfg.strategy;
    } else {
      next.n = Number($('param-n').value);
      next.strategy = $('param-strategy').value;
    }
    // Never allow P + Q < 1 silently surprising user — explain normalization.
    if (isPc && (Number(next.P) + Number(next.Q) < 1)) {
      next.P = 1;
      setStatus('P + Q must be ≥ 1; set Producers P to 1 so at least one process exists.');
    }
    eng.reset(next);
    eng.maxHistory = 200;
    selectedManualPid = 0;
    pseudoPid = 0;
    clampPids();
    syncFormFromCfg();
    $('param-dirty').hidden = true;
    setStatus(`Applied structural parameters and reset to step 0 (${eng.cfg.problem === 'pc' ? `N=${eng.cfg.N}, P=${eng.cfg.P}, Q=${eng.cfg.Q}, initial=${eng.cfg.initialItems}, protocol=${eng.cfg.protocol}` : `n=${eng.cfg.n}, strategy=${eng.cfg.strategy}`}).`);
    renderNow();
  }

  function switchProblem(prob, forceDefault) {
    pausePlayback();
    const target = prob === 'dp' ? 'dp' : 'pc';
    if (eng.cfg.problem === target && !forceDefault) {
      updateProblemTabs();
      return;
    }
    let key;
    if (target === 'pc') key = 'pc-ok';
    else key = 'dp-naive';
    loadScenario(key);
  }

  function loadScenario(key) {
    pausePlayback();
    const sc = Sc.getScenario(key);
    currentScenario = sc;
    eng.reset(Object.assign({}, sc.config));
    eng.maxHistory = 200;
    selectedManualPid = 0;
    pseudoPid = 0;
    clampPids();

    $('scenario-select').value = sc.key;
    $('scenario-badge').textContent = sc.shortTitle || sc.title;
    updateProblemTabs();

    // Load scenario's suggested prediction into the form UNLOCKED (user locks before running).
    clearPrediction(true);
    if (sc.predict) populatePredictionForm(sc.predict);
    updatePredictionView();

    syncFormFromCfg();
    renderScenarioInfo();
    renderManualOptions();
    setStatus(`Loaded scenario "${sc.title}" (${sc.docxRef || 'guided preset'}). Predict and Lock prediction, then run or step.`);
    renderNow();
    return eng;
  }

  function updateProblemTabs() {
    const isPc = eng.cfg.problem === 'pc';
    $('tab-pc').classList.toggle('active', isPc);
    $('tab-pc').setAttribute('aria-selected', isPc ? 'true' : 'false');
    $('tab-dp').classList.toggle('active', !isPc);
    $('tab-dp').setAttribute('aria-selected', !isPc ? 'true' : 'false');
    $('pc-params').hidden = !isPc;
    $('dp-params').hidden = isPc;
    $('pc-locks').hidden = !isPc;
    $('dp-locks').hidden = isPc;
    $('pc-svg').hidden = !isPc;
    $('dp-svg').hidden = isPc;
    $('diagram-title').textContent = isPc ? 'Bounded buffer — circular queue, actors & semaphores' : 'Dining philosophers — table, forks, states & wait-for graph';
  }

  function syncFormFromCfg() {
    const cfg = eng.cfg;
    if (cfg.problem === 'pc') {
      $('param-N').value = cfg.N;
      $('param-initialItems').value = cfg.initialItems;
      $('param-P').value = cfg.P;
      $('param-Q').value = cfg.Q;
      $('param-protocol').value = cfg.protocol;
      $('chk-mutex').checked = cfg.mutexEnabled;
      $('chk-empty').checked = cfg.emptyEnabled;
      $('chk-full').checked = cfg.fullEnabled;
    } else {
      $('param-n').value = cfg.n;
      $('param-strategy').value = cfg.strategy;
      $('chk-fork-locks').checked = cfg.locksEnabled;
      $('chk-room').checked = cfg.roomEnabled;
      $('chk-table-mutex').checked = cfg.mutexEnabled;
      $('chk-room').disabled = cfg.strategy !== 'waiter';
      $('wrap-chk-room').style.opacity = cfg.strategy !== 'waiter' ? '0.6' : '1';
      $('chk-table-mutex').disabled = cfg.strategy !== 'both-or-neither';
      $('wrap-chk-table').style.opacity = cfg.strategy !== 'both-or-neither' ? '0.6' : '1';
    }
    $('sel-fairness').disabled = !(cfg.problem === 'dp' && cfg.strategy === 'both-or-neither');
    $('sel-pol').value = cfg.pol;
    $('num-quantum').value = cfg.quantum;
    $('wrap-quantum').hidden = cfg.pol !== 'timeslice';
    populateVictimOptions();
    $('sel-victim').value = String(cfg.victim);
    $('wrap-victim').hidden = cfg.pol !== 'starve';
    $('inp-pattern').value = cfg.pattern;
    $('wrap-pattern').hidden = cfg.pol !== 'pattern';
    $('sel-wake').value = cfg.wakePolicy;
    $('sel-fairness').value = cfg.fairness;
    $('num-work').value = cfg.work;
    $('num-maxCycles').value = cfg.maxCycles;
    $('num-seed').value = cfg.seed;

    $('mutex-off-warn').hidden = !(cfg.problem === 'pc' && !cfg.mutexEnabled);
    $('param-dirty').hidden = true;
    updateRemedyButtonLabel();
  }

  function populateVictimOptions() {
    const sel = $('sel-victim');
    const cur = String(eng.cfg.victim);
    sel.innerHTML = eng.procs.map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.role)})</option>`).join('');
    if (eng.procs.some((p) => String(p.id) === cur)) sel.value = cur;
  }

  function updateRemedyButtonLabel() {
    const btn = $('btn-remedy');
    if (!currentScenario) { btn.textContent = 'Apply live remedy'; return; }
    if (currentScenario.remedyReset) {
      btn.textContent = 'Apply remedy (reloads program)';
      btn.title = 'This remedy changes code template or process count, so it applies the parameter change and resets to step 0.';
    } else {
      btn.textContent = 'Apply live remedy';
      btn.title = 'Applies remedy parameters LIVE via engine updateLive without resetting state.';
    }
  }

  function applyRemedy(andRun) {
    pausePlayback();
    const sc = currentScenario || Sc.getScenario('pc-ok');
    if (sc.remedyPatch) {
      eng.pushHistoryCheckpoint();
      eng.updateLive(sc.remedyPatch);
      syncFormFromCfg();
      if (andRun) {
        eng.run(300, { recordHistory: false });
        setStatus(`Applied live remedy ${JSON.stringify(sc.remedyPatch)} and ran up to 300 more steps (now at step ${eng.state.step}). ${sc.remedy}`);
      } else {
        setStatus(`Applied live remedy ${JSON.stringify(sc.remedyPatch)} at step ${eng.state.step} (no reset). ${sc.remedy}`);
      }
    } else if (sc.remedyReset) {
      const next = Object.assign({}, eng.cfg, sc.remedyReset);
      eng.reset(next);
      eng.maxHistory = 200;
      selectedManualPid = 0;
      pseudoPid = 0;
      syncFormFromCfg();
      if (andRun) {
        eng.run(300, { recordHistory: true });
        setStatus(`Remedy reloads clean initial state (${JSON.stringify(sc.remedyReset)}) and ran up to 300 steps (now step ${eng.state.step}). ${sc.remedy}`);
      } else {
        setStatus(`Remedy applied from clean state at step 0 (${JSON.stringify(sc.remedyReset)}). ${sc.remedy}`);
      }
    }
    renderNow();
  }

  function runScenarioSequence() {
    pausePlayback();
    const sc = currentScenario;
    if (!sc) return;
    eng.pushHistoryCheckpoint();
    Sc.runScenarioScript(eng, sc, { recordHistory: false });
    syncFormFromCfg();
    const S = eng.state;
    setStatus(`Preset sequence finished at step ${S.step}: failures=${S.failLog.length}, first failure=${S.firstFailure ? 'step ' + S.firstFailure.step + ' (' + S.firstFailure.type + ')' : 'none'}, deadlock=${S.isDeadlock}${S.isDeadlock && S.firstDeadlockStep != null ? ' (first at step ' + S.firstDeadlockStep + ')' : ''}, total cycles=${S.totalCycles}.`);
    renderNow();
  }

  /* ───────────────────────── Prediction ───────────────────────── */

  function populatePredictionForm(p) {
    $('pred-cat').value = p.category || 'none';
    $('pred-type').value = p.type || '';
    $('pred-step').value = p.step != null ? p.step : '';
    $('pred-horizon').value = p.horizon || 400;
    $('chk-pred-absent').checked = p.expect === 'absent';
    $('chk-pred-absent').disabled = !p.type;
  }

  function readPredictionForm() {
    const type = $('pred-type').value || '';
    const cat = type ? (Core.CATEGORY_OF[type] || $('pred-cat').value) : $('pred-cat').value;
    const stepRaw = $('pred-step').value.trim();
    const horizon = Math.max(10, Number($('pred-horizon').value) || 400);
    const pred = { category: cat, horizon };
    if (stepRaw) pred.step = Math.max(1, Number(stepRaw) || 1);
    if (type) pred.type = type;
    if (type && $('chk-pred-absent').checked) pred.expect = 'absent';
    return pred;
  }

  function lockPrediction(explicitPred) {
    const pred = explicitPred || readPredictionForm();
    prediction.locked = true;
    prediction.pred = pred;
    populatePredictionForm(pred);
    ['pred-cat', 'pred-type', 'pred-step', 'pred-horizon', 'chk-pred-absent'].forEach((id) => { $(id).disabled = true; });
    $('btn-pred-lock').disabled = true;
    $('btn-pred-run').disabled = false;
    $('pred-lock-badge').textContent = '🔒 Locked';
    $('pred-lock-badge').classList.remove('unlocked');
    $('pred-lock-badge').classList.add('locked');
    updatePredictionView();
    setStatus(`Prediction locked at step ${eng.state.step}: ${prediction.verdict.label}. Run or step to test it.`);
  }

  function clearPrediction(silent) {
    prediction.locked = false;
    prediction.pred = null;
    prediction.verdict = null;
    ['pred-cat', 'pred-type', 'pred-step', 'pred-horizon'].forEach((id) => { $(id).disabled = false; });
    $('chk-pred-absent').disabled = !$('pred-type').value;
    $('btn-pred-lock').disabled = false;
    $('btn-pred-run').disabled = true;
    $('pred-lock-badge').textContent = 'Unlocked';
    $('pred-lock-badge').classList.remove('locked');
    $('pred-lock-badge').classList.add('unlocked');
    if (!silent) {
      updatePredictionView();
      setStatus('Prediction cleared. Choose a new prediction before executing.');
    }
  }

  function updatePredictionView() {
    const box = $('pred-verdict');
    if (!prediction.locked) {
      // Show unlocked preview so learner sees what the form currently expresses.
      const previewPred = readPredictionForm();
      const pv = Core.Engine.prototype.checkPrediction
        ? eng.checkPrediction(previewPred)
        : { status: 'none', label: '', detail: '' };
      box.className = 'pred-verdict status-none';
      box.setAttribute('data-status', 'unlocked-preview');
      box.innerHTML = `<strong>Not locked yet (preview):</strong> ${esc(pv.label)} — ${esc(pv.detail)} Click <b>Lock prediction</b> before executing to record your prediction.`;
      return;
    }
    const v = eng.checkPrediction(prediction.pred);
    prediction.verdict = v;
    box.setAttribute('data-status', v.status);
    box.className = 'pred-verdict status-' + v.status;
    box.innerHTML = `<strong>${esc(v.label)}</strong> <span>(at step ${eng.state.step})</span><br><span>${esc(v.detail)}</span>`;
  }

  function runUntilVerdict() {
    pausePlayback();
    if (!prediction.locked || !prediction.pred) {
      setStatus('Lock a prediction first (predict before executing), then click Run until verdict.', true);
      return { executed: 0, verdict: null, step: eng.state.step };
    }
    const maxHorizon = prediction.pred.horizon || 400;
    const maxTotal = Math.min(6000, Math.max(1500, maxHorizon * 3));
    eng.pushHistoryCheckpoint();
    let executed = 0;
    let v = eng.checkPrediction(prediction.pred);

    const doneStatuses = { confirmed: true, failed: true, mismatch: true };
    while (executed < maxTotal) {
      v = eng.checkPrediction(prediction.pred);
      if (doneStatuses[v.status]) break;
      let out;
      if (eng.cfg.pol === 'manual') {
        out = eng.run(20, { pidFn: () => selectedManualPid, recordHistory: false });
      } else {
        out = eng.run(20, { recordHistory: false });
      }
      if (!out.executed) break;
      executed += out.executed;
      if (eng.cfg.maxCycles > 0 && out.completedAll) break;
    }
    updatePredictionView();
    syncFormFromCfg();
    const fin = prediction.verdict;
    setStatus(`Run until verdict finished after ${executed} executed micro-step(s) (now step ${eng.state.step}). Verdict: ${fin ? fin.label + ' — ' + fin.detail : 'no verdict'}`);
    renderNow();
    return { executed, verdict: fin, step: eng.state.step };
  }

  /* ───────────────────────── Rendering ───────────────────────── */

  function scheduleRenderWhilePlaying() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(() => {
      renderQueued = false;
      if (playing || renderQueued) renderNow();
    }, 70);
  }

  function updateHeaderQuickBits() {
    $('diagram-step-pill').textContent = 'step ' + eng.state.step;
    if (currentScenario) $('scenario-badge').textContent = currentScenario.shortTitle || currentScenario.title;
  }

  function renderNow() {
    clampPids();
    updateProblemTabs();
    updateHeaderQuickBits();
    updateTransportButtons();
    renderScenarioExpect();
    updateAlertStrip();
    updatePredictionView();
    renderDiagrams();
    renderSemsTable();
    renderCoffmanAndWfg();
    renderInvariants();
    renderProcsTable();
    renderSharedAndMetrics();
    renderPseudocode();
    renderCharts();
    renderTrace();
    renderNotebook();
    renderManualSelectState();
  }

  function renderScenarioInfo() {
    const box = $('scenario-info');
    if (!currentScenario) { box.innerHTML = ''; return; }
    const sc = currentScenario;
    box.innerHTML = `
      <div class="docx-ref">${esc(sc.docxRef || 'Guided preset')}</div>
      <p><b>${esc(sc.title)}</b></p>
      <p><b>What to observe:</b> ${esc(sc.observe)}</p>
      <p><b>Remedy:</b> ${esc(sc.remedy)}</p>`;
  }

  function renderScenarioExpect() {
    const box = $('scenario-expect');
    if (!currentScenario || !currentScenario.expect || !currentScenario.expect.length) {
      box.innerHTML = '<div class="hint">Load a preset to see its live verification checklist.</div>';
      return;
    }
    const res = Sc.checkExpectations(eng, currentScenario.expect);
    // Items whose target step hasn't been reached yet display as "pending (in progress)" rather than failure red.
    box.innerHTML = res.results.map((r) => `<div class="expect-item ${r.ok ? 'ok' : 'pending'}" data-ok="${r.ok}">${r.ok ? '✓' : '○'} ${esc(r.text)}</div>`).join('');
  }

  function renderManualSelectState() {
    const sel = $('sel-manual-proc');
    sel.value = String(selectedManualPid);
  }

  function renderManualOptions() {
    const sel = $('sel-manual-proc');
    sel.innerHTML = eng.procs.map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.role)})</option>`).join('');
    clampPids();
    sel.value = String(selectedManualPid);
    // Trace filter options also depend on process set.
    const tf = $('trace-proc-filter');
    const prevTf = tf.value || 'all';
    tf.innerHTML = '<option value="all">All processes</option>' + eng.procs.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    if (prevTf === 'all' || eng.procs.some((p) => String(p.id) === prevTf)) tf.value = prevTf;
    else tf.value = 'all';
    lastTraceKey = '';
  }

  function updateAlertStrip() {
    const S = eng.state;
    const parts = [];
    const nameOf = (id) => (S.procs[id] ? S.procs[id].name : 'P' + id);

    if (S.isDeadlock && S.deadlockInfo) {
      const di = S.deadlockInfo;
      const cycTxt = di.cycle ? `Cycle: ${di.cycle.map(esc).join(' → ')} → ${esc(di.cycle[0])}.` : 'No closed cycle (non-circular permanent stall — nobody outside can signal them).';
      const kindTxt = S.deadlockKind === 'circular' ? 'Circular-wait deadlock' : 'Permanent no-progress stall deadlock';
      parts.push(`<div class="alert bad" id="alert-deadlock"><span class="alert-title">⛔ ${esc(kindTxt)} — active (episode began at step ${di.firstStep}; first deadlock ever at step ${str(S.firstDeadlockStep, di.firstStep)})</span>
        Stalled set: ${esc(di.detail.join('; '))}. ${cycTxt}<br>
        Coffman now: me=${S.coffman.me}, hw=${S.coffman.hw}, np=${S.coffman.np}, cw=${S.coffman.cw}.<br>
        <b>Remedy:</b> ${esc(Core.REMEDIES.dead)}</div>`);
    }

    if (S.live && S.livelockInfo) {
      parts.push(`<div class="alert bad" id="alert-livelock"><span class="alert-title">🔁 LIVELOCK active (first detected step ${S.livelockInfo.firstStep})</span>
        ${S.procs.filter((p) => p.state === 'ready' || p.state === 'running').length} process(es) keep executing instructions (${S.stats.execSinceCycle} micro-steps since last completed cycle), but NO cycle has completed in ${S.step - S.lastCycleStep} steps. Processes are busy, not blocked — contrast with deadlock!<br>
        <b>Remedy:</b> ${esc(Core.REMEDIES.live)}</div>`);
    }

    const starvIds = Object.keys(S.starvationOngoing).map(Number).filter((id) => S.procs[id]);
    if (starvIds.length) {
      const desc = starvIds.map((id) => {
        const rec = S.starved[id] || {};
        return `${nameOf(id)} (starved since step ${str(rec.firstStep, S.step)}, peers finished ${S.totalCycles - (S.procs[id].cyclesAtLastDone || 0)} cycles while it finished none)`;
      });
      parts.push(`<div class="alert warn" id="alert-starvation"><span class="alert-title">⚠ STARVATION ongoing — others progress, these processes do not</span>
        ${esc(desc.join('; '))}. No deadlock here (system total cycles = ${S.totalCycles} and rising).<br>
        <b>Remedy:</b> ${esc(Core.REMEDIES.starve)}</div>`);
    }

    if (S.systemStall) {
      parts.push(`<div class="alert info" id="alert-system-stall"><span class="alert-title">ℹ Expected capacity blocking — NOT a protocol deadlock</span>
        ${esc(S.systemStall.message)} (<code>isDeadlock = ${S.isDeadlock}</code>). Add the missing producer/consumer role (structural parameter) to let work continue.</div>`);
    }

    if (S.lastRecovery && S.step - S.lastRecovery.step < 120) {
      parts.push(`<div class="alert ok"><span class="alert-title">✓ Recovery observed</span>${esc(S.lastRecovery.message)}</div>`);
    }

    if (S.firstFailure) {
      const ff = S.firstFailure;
      parts.push(`<div class="alert ${S.isDeadlock || S.live ? 'info' : 'warn'}" id="alert-first-failure"><span class="alert-title">First failure event: step ${ff.step} — type "${esc(ff.type)}" (category: ${esc(ff.category)})</span>
        <b>What happened:</b> ${esc(ff.message)}<br>
        <b>Cause:</b> ${esc(ff.cause)}<br>
        <b>Remedy:</b> ${esc(ff.remedy)}</div>`);
    }

    $('alert-strip').innerHTML = parts.join('');
  }

  function renderDiagrams() {
    if (eng.cfg.problem === 'pc') renderPcSvg();
    else renderDpSvg();
    renderCycleChainAndLegend();
  }

  function renderCycleChainAndLegend() {
    const S = eng.state;
    $('diagram-legend').innerHTML = [
      ['#1f9d55', 'Running (holds CPU)'],
      ['#2b6cb0', 'Ready (runnable)'],
      ['#d97706', 'Blocked (semaphore/CV queue)'],
      ['#64748b', 'Completed (quota met)'],
      ['#dc2626', 'Deadlock cycle / violation outline'],
      ['#ea580c', 'Starved outline'],
    ].map(([c, t]) => `<span><span class="swatch" style="background:${c}"></span>${esc(t)}</span>`).join('') +
      '<span>Click a process card/node/row to run that exact process 1 micro-step.</span>';

    const cc = $('cycle-chain');
    const lines = [];
    if (S.deadlockCycle && S.deadlockCycle.length) {
      lines.push(`<div class="cycle-chain bad">Deadlock wait chain: ${S.deadlockCycle.map((id) => esc(S.procs[id].name)).join(' → ')} → ${esc(S.procs[S.deadlockCycle[0]].name)}</div>`);
    } else if (S.stalledIds && S.stalledIds.length && S.isDeadlock) {
      lines.push(`<div class="cycle-chain bad">Permanently stalled set (no cycle): ${S.stalledIds.map((id) => esc(S.procs[id].name)).join(', ')}</div>`);
    }
    if (S.cvBlocked && S.cvBlocked.length) {
      lines.push(`<div class="hint">Condition variable <code>both_cv</code> sleepers: ${S.cvBlocked.map((id) => esc(S.procs[id].name)).join(', ')} (${S.cvBlocked.length})</div>`);
    }
    if (eng.cfg.problem === 'dp' && eng.cfg.strategy === 'both-or-neither' && S.bothQueue && S.bothQueue.length) {
      lines.push(`<div class="hint">Both-or-neither ticket queue: ${S.bothQueue.map((e) => `${esc(S.procs[e.pid].name)}(#${e.ticket})`).join(' → ')}</div>`);
    }
    cc.className = lines.some((l) => l.indexOf('bad') !== -1) ? 'cycle-chain bad' : 'cycle-chain';
    cc.innerHTML = lines.join('');
  }

  function semBadgeMode(s) {
    return s.on
      ? `<span class="badge running" style="background:#e6f6ec;color:#166534">ON</span>`
      : `<span class="badge" style="background:#fee2e2;color:#991b1b">DISABLED</span>`;
  }

  function renderPcSvg() {
    const S = eng.state;
    const N = eng.cfg.N, P = eng.cfg.P, Q = eng.cfg.Q;
    const pitch = 52, slotW = 44, slotH = 48;
    const W = Math.max(780, 370 + N * pitch);
    const maxRows = Math.max(P, Q, 1);
    const rowGap = maxRows > 4 ? 40 : 46;
    const cardH = maxRows > 4 ? 33 : 39;
    const H = Math.max(365, 100 + maxRows * rowGap + 35);
    const bx0 = Math.round((W - N * pitch) / 2);
    const by = 165;

    const inCycle = new Set(S.deadlockCycle || []);
    const inStarv = new Set(Object.keys(S.starvationOngoing).map(Number));
    const nameList = (ids, max) => {
      if (!ids || !ids.length) return '—';
      const names = ids.map((id) => S.procs[id].name);
      return names.length > max ? names.slice(0, max).join(', ') + ` +${names.length - max}` : names.join(', ');
    };

    let out = `<defs>
      <marker id="pc-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 9 5 L 0 9 z" fill="#64748b"/></marker>
      <marker id="pc-arr-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 9 5 L 0 9 z" fill="#dc2626"/></marker>
    </defs>`;

    // Data flow arrows: producers → buffer → consumers.
    const cyMid = by + slotH / 2;
    out += `<line x1="156" y1="${cyMid}" x2="${bx0 - 8}" y2="${cyMid}" stroke="#94a3b8" stroke-width="2" marker-end="url(#pc-arr)"/>`;
    out += `<line x1="${bx0 + N * pitch - 4}" y1="${cyMid}" x2="${W - 162}" y2="${cyMid}" stroke="#94a3b8" stroke-width="2" marker-end="url(#pc-arr)"/>`;

    // Top semaphore boxes.
    const semBoxes = [
      { key: 'empty', x: Math.round(W / 2 - 282), w: 178, label: 'empty (counting)' },
      { key: 'full', x: Math.round(W / 2 - 89), w: 178, label: 'full (counting)' },
      { key: 'mutex', x: Math.round(W / 2 + 104), w: 178, label: 'mutex (binary lock)' },
    ];
    // Connectors from sem queue/holders to actor cards (draw behind cards).
    const actorPos = (p) => {
      if (p.role === 'producer') {
        return { x: 12, cx: 12 + 68, cy: 74 + p.id * rowGap + cardH / 2, rightX: 12 + 138 };
      }
      const cIdx = p.id - P;
      return { x: W - 150, cx: W - 150 + 69, cy: 74 + cIdx * rowGap + cardH / 2, rightX: W - 150 };
    };

    semBoxes.forEach((b) => {
      const s = S.sems[b.key];
      const boxCy = 14 + 56;
      s.holders.forEach((hid) => {
        const ap = actorPos(S.procs[hid]);
        out += `<path d="M ${b.x + b.w / 2} ${boxCy} L ${ap.cx} ${ap.cy}" stroke="${inCycle.has(hid) ? '#dc2626' : '#7c3aed'}" stroke-width="${inCycle.has(hid) ? 2.5 : 1.4}" opacity="0.6" fill="none"/>`;
      });
      s.queue.forEach((qid) => {
        const ap = actorPos(S.procs[qid]);
        out += `<path d="M ${b.x + b.w / 2} ${boxCy} L ${ap.cx} ${ap.cy}" stroke="${inCycle.has(qid) ? '#dc2626' : '#d97706'}" stroke-width="1.2" stroke-dasharray="3,3" opacity="0.55" fill="none"/>`;
      });
    });

    semBoxes.forEach((b) => {
      const s = S.sems[b.key];
      const holderTxt = s.holders.length ? nameList(s.holders, 2) : 'free';
      out += `<g class="sem-box" data-sem="${b.key}">
        <title>${esc(b.label)}: value=${s.value}, init=${s.init}, ${s.on ? 'ENABLED' : 'DISABLED'}, holders=${holderTxt}, wait queue=[${nameList(s.queue, 20)}]</title>
        <rect x="${b.x}" y="12" width="${b.w}" height="62" rx="7" fill="${s.on ? '#ffffff' : '#fee2e2'}" stroke="${s.holders.length > 1 ? '#dc2626' : s.on ? '#64748b' : '#dc2626'}" stroke-width="${s.holders.length > 1 ? 2.6 : 1.4}"/>
        <text x="${b.x + 8}" y="29" font-size="11" font-weight="bold" fill="#1f2933">${esc(b.label)}</text>
        <text x="${b.x + 8}" y="48" font-size="12" font-weight="bold" fill="${s.value === 0 && s.on ? '#b45309' : '#1d4ed8'}">val=${s.value} (init ${s.init})</text>
        <rect x="${b.x + b.w - 62}" y="37" width="54" height="16" rx="4" fill="${s.on ? '#dcfce7' : '#fecaca'}"/>
        <text x="${b.x + b.w - 35}" y="49" text-anchor="middle" font-size="9.5" font-weight="bold" fill="${s.on ? '#166534' : '#991b1b'}">${s.on ? 'ENABLED' : 'OFF'}</text>
        <text x="${b.x + 8}" y="66" font-size="9.5" fill="#334155">${s.isMutex ? 'own: ' + esc(holderTxt) : 'q: ' + esc(nameList(s.queue, 3))} (${s.queue.length})</text>
      </g>`;
    });

    // Actors helper
    const drawActor = (p, x, y) => {
      const w = 138;
      const isCyc = (S.isDeadlock && S.stalledIds.includes(p.id)) || inCycle.has(p.id);
      const stroke = isCyc ? '#dc2626' : (inStarv.has(p.id) ? '#ea580c' : BORDER[p.state]);
      const sw = isCyc || inStarv.has(p.id) ? 3 : 1.8;
      const act = C.activityLabel(p, eng.cfg);
      const sub = act.length > 22 ? act.slice(0, 21) + '…' : act;
      return `<g class="proc-node" data-pid="${p.id}" transform="translate(${x},${y})">
        <title>${esc(p.name)} — state: ${p.state}; activity: ${esc(act)}; cycles: ${p.cycles}${p.blockedDetail ? '; ' + esc(p.blockedDetail) : ''}. Click to run 1 step of ${esc(p.name)}.</title>
        <rect x="0" y="0" width="${w}" height="${cardH}" rx="7" fill="${PASTEL[p.state]}" stroke="${stroke}" stroke-width="${sw}"/>
        <text x="8" y="16" font-size="11.5" font-weight="bold" fill="#0f172a">${esc(p.name)}</text>
        <text x="${w - 7}" y="16" text-anchor="end" font-size="9.5" font-weight="bold" fill="#1e293b">${esc(p.state.toUpperCase())}</text>
        <text x="8" y="${cardH - 6}" font-size="9.5" fill="#334155">${esc(sub)} · cyc ${p.cycles}</text>
      </g>`;
    };

    for (let i = 0; i < P; i++) out += drawActor(S.procs[i], 12, 74 + i * rowGap);
    for (let j = 0; j < Q; j++) out += drawActor(S.procs[P + j], W - 150, 74 + j * rowGap);

    out += `<text x="80" y="62" text-anchor="middle" font-size="11" font-weight="bold" fill="currentColor">Producers (P=${P})</text>`;
    out += `<text x="${W - 80}" y="62" text-anchor="middle" font-size="11" font-weight="bold" fill="currentColor">Consumers (Q=${Q})</text>`;

    // Buffer slots
    const occ = S.buf.filter((x) => x !== null).length;
    const mismatch = S.vars.count !== occ;
    out += `<rect x="${bx0 - 10}" y="${by - 12}" width="${N * pitch + 20}" height="${slotH + 62}" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.2"/>`;
    for (let i = 0; i < N; i++) {
      const x = bx0 + i * pitch;
      const item = S.buf[i];
      out += `<g class="buf-slot" data-slot="${i}">
        <title>Slot ${i}: ${item !== null ? 'item #' + item : 'empty'}${S.vars.in === i ? ' [in pointer]' : ''}${S.vars.out === i ? ' [out pointer]' : ''}</title>
        <rect x="${x}" y="${by}" width="${slotW}" height="${slotH}" rx="5" fill="${item !== null ? '#bfdbfe' : '#ffffff'}" stroke="${item !== null ? '#2563eb' : '#94a3b8'}" stroke-width="1.5"/>
        ${item !== null ? `<text x="${x + slotW / 2}" y="${by + 27}" text-anchor="middle" font-size="13" font-weight="bold" fill="#1e3a8a">#${item}</text>` : `<text x="${x + slotW / 2}" y="${by + 27}" text-anchor="middle" font-size="11" fill="#94a3b8">∅</text>`}
        <text x="${x + slotW / 2}" y="${by + slotH + 14}" text-anchor="middle" font-size="10" fill="#475569">slot ${i}</text>
      </g>`;
    }
    // in and out pointers
    const inX = bx0 + S.vars.in * pitch + slotW / 2;
    const outX = bx0 + S.vars.out * pitch + slotW / 2;
    out += `<g><title>in write pointer = ${S.vars.in}</title><polygon points="${inX - 6},${by - 14} ${inX + 6},${by - 14} ${inX},${by - 3}" fill="#1d4ed8"/><text x="${inX}" y="${by - 20}" text-anchor="middle" font-size="11" font-weight="bold" fill="#1d4ed8">in=${S.vars.in}</text></g>`;
    out += `<g><title>out read pointer = ${S.vars.out}</title><polygon points="${outX - 6},${by + slotH + 34} ${outX + 6},${by + slotH + 34} ${outX},${by + slotH + 23}" fill="#c2410c"/><text x="${outX}" y="${by + slotH + 46}" text-anchor="middle" font-size="11" font-weight="bold" fill="#c2410c">out=${S.vars.out}</text></g>`;

    const statY = by + slotH + 66;
    out += `<text x="${W / 2}" y="${statY}" text-anchor="middle" font-size="12.5" font-weight="bold" fill="${mismatch ? '#dc2626' : '#166534'}">Physical occupancy = ${occ}/${N}  |  shared count = ${S.vars.count} ${mismatch ? '⚠ MISMATCH' : '✓ match'}</text>`;
    out += `<text x="${W / 2}" y="${statY + 18}" text-anchor="middle" font-size="11" fill="#475569">Dashed lines = semaphore wait queues · solid purple lines = mutex/fork holders · shaded lines under slots = pointers</text>`;

    // Legend color inside svg needs currentColor text — set SVG text fill explicitly for bottom labels.
    out = out.replace('fill="currentColor">Producers', 'fill="#334155">Producers').replace('fill="currentColor">Consumers', 'fill="#334155">Consumers');

    const svg = $('pc-svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out;
  }

  function renderDpSvg() {
    const S = eng.state;
    const n = eng.cfg.n;
    const W = 640, H = 580;
    const cx = 320, cy = 292;
    const rPhil = 214, rFork = 140;
    const inCycle = new Set(S.deadlockCycle || []);
    const inStarv = new Set(Object.keys(S.starvationOngoing).map(Number));

    const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const pos = (r, a) => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });

    let out = `<defs>
      <marker id="dp-arr-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#dc2626"/></marker>
    </defs>`;

    out += `<circle cx="${cx}" cy="${cy}" r="${rPhil}" fill="none" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3,5"/>`;
    out += `<circle cx="${cx}" cy="${cy}" r="112" fill="#f3e3c6" stroke="#c4a265" stroke-width="3"/>`;
    out += `<circle cx="${cx}" cy="${cy}" r="72" fill="#faf3e4" stroke="#d6bc8c" stroke-width="1.5"/>`;
    out += `<text x="${cx}" y="${cy - 8}" text-anchor="middle" font-size="14" font-weight="bold" fill="#5c4320">Dining Table</text>`;
    out += `<text x="${cx}" y="${cy + 11}" text-anchor="middle" font-size="11" fill="#6b5230">n = ${n} philosophers, ${n} forks</text>`;
    out += `<text x="${cx}" y="${cy + 29}" text-anchor="middle" font-size="11" font-weight="bold" fill="#7c2d12">Total meals: ${S.totalCycles}</text>`;

    // WFG edges (draw on top of table, under nodes).
    Object.keys(S.wfg || {}).forEach((uStr) => {
      const u = Number(uStr);
      (S.wfg[u] || []).forEach((v) => {
        if (!S.procs[u] || !S.procs[v]) return;
        const a1 = pos(40, angle(u)), a2 = pos(40, angle(v));
        // Route chords with slight curve through table interior so cycle arrows are easy to trace.
        const mx = (cx + (a1.x + a2.x) / 2) / 2, my = (cy + (a1.y + a2.y) / 2) / 2;
        out += `<path d="M ${a1.x.toFixed(1)} ${a1.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${a2.x.toFixed(1)} ${a2.y.toFixed(1)}" fill="none" stroke="#dc2626" stroke-width="2" opacity="0.85" marker-end="url(#dp-arr-red)"><title>Wait-for edge: ${esc(S.procs[u].name)} waits on ${esc(S.procs[v].name)}</title></path>`;
      });
    });

    // L_i = fork i and R_i = fork (i+1)%n  ⇒  fork f is shared by Ph f (as L) and Ph (f−1+n)%n (as R).
    // So fork f sits on the circle halfway between angle(f) and angle(f−1), i.e. angle(f) − π/n.
    for (let f = 0; f < n; f++) {
      const midA = angle(f) - Math.PI / n;
      const fp = pos(rFork, midA);
      const sem = S.sems['fork' + f];
      const holders = sem.holders || [];
      const deg = (midA * 180) / Math.PI + 90;
      const shared = holders.length > 1;
      const fillCol = holders.length ? '#fde68a' : '#e2e8f0';
      const strokeCol = shared ? '#dc2626' : (holders.length ? BORDER[S.procs[holders[0]].state] : '#64748b');
      const ownerTxt = holders.length ? holders.map((id) => S.procs[id].name).join('+') : 'free';
      // Connector from fork to each holder.
      holders.forEach((hid) => {
        const hp = pos(rPhil - 28, angle(hid));
        out += `<line x1="${fp.x.toFixed(1)}" y1="${fp.y.toFixed(1)}" x2="${hp.x.toFixed(1)}" y2="${hp.y.toFixed(1)}" stroke="${shared ? '#dc2626' : '#b45309'}" stroke-width="${shared ? 3 : 1.8}" stroke-dasharray="${sem.on ? '' : '4,3'}"/>`;
      });
      out += `<g class="fork-node" data-fork="${f}">
        <title>fork${f} — ${sem.on ? 'lock ENABLED' : 'lock DISABLED'}; value=${sem.value}; holder(s): ${esc(ownerTxt)}; waiting: ${esc(sem.queue.map((id) => S.procs[id].name).join(', ') || 'none')}. L of Ph${f} (L_i = fork i) and R of Ph${(f + n - 1) % n} (R_i = fork (i+1) mod n).</title>
        <g transform="translate(${fp.x.toFixed(1)},${fp.y.toFixed(1)}) rotate(${deg.toFixed(1)})">
          <rect x="-9" y="-24" width="18" height="48" rx="5" fill="${fillCol}" stroke="${strokeCol}" stroke-width="${shared ? 3 : 1.8}"/>
        </g>
        <rect x="${(fp.x - 25).toFixed(1)}" y="${(fp.y + 26).toFixed(1)}" width="50" height="15" rx="3" fill="#ffffff" opacity="0.92"/>
        <text x="${fp.x.toFixed(1)}" y="${(fp.y + 37).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="bold" fill="${shared ? '#dc2626' : '#1f2933'}">${shared ? 'SHARED!' : esc(ownerTxt)}${sem.on ? '' : ' (off)'}</text>
        <text x="${fp.x.toFixed(1)}" y="${(fp.y - 28).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="bold" fill="#5c4320">fork${f}</text>
      </g>`;
    }

    // Philosophers
    for (let i = 0; i < n; i++) {
      const p = S.procs[i];
      const pp = pos(rPhil, angle(i));
      const held = Object.values(S.sems).filter((s) => s.kind === 'fork' && s.holders.includes(i)).length;
      const isCyc = (S.isDeadlock && S.stalledIds.includes(i)) || inCycle.has(i);
      const stroke = isCyc ? '#dc2626' : (inStarv.has(i) ? '#ea580c' : BORDER[p.state]);
      const sw = isCyc || inStarv.has(i) ? 4 : 2;
      const act = C.activityLabel(p, eng.cfg);
      const shortAct = act.length > 20 ? act.slice(0, 19) + '…' : act;
      out += `<g class="proc-node dp-node" data-pid="${i}">
        <title>${esc(p.name)} — ${p.state} (${esc(act)}); forks held = ${held}; meals = ${p.cycles}${p.blockedDetail ? '; ' + esc(p.blockedDetail) : ''}${p.ticket != null ? '; ticket #' + p.ticket : ''}. Click to run 1 step of ${esc(p.name)}.</title>
        <circle cx="${pp.x.toFixed(1)}" cy="${pp.y.toFixed(1)}" r="28" fill="${PASTEL[p.state]}" stroke="${stroke}" stroke-width="${sw}"/>
        <text x="${pp.x.toFixed(1)}" y="${(pp.y - 2).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="bold" fill="#0f172a">Ph${i}</text>
        <text x="${pp.x.toFixed(1)}" y="${(pp.y + 13).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="bold" fill="#334155">${held} fork${held === 1 ? '' : 's'}</text>
        <rect x="${(pp.x - 46).toFixed(1)}" y="${(pp.y + 33).toFixed(1)}" width="92" height="28" rx="4" fill="#ffffff" opacity="0.92"/>
        <text x="${pp.x.toFixed(1)}" y="${(pp.y + 44).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="bold" fill="${BORDER[p.state]}">${p.state.toUpperCase()}</text>
        <text x="${pp.x.toFixed(1)}" y="${(pp.y + 56).toFixed(1)}" text-anchor="middle" font-size="8.8" fill="#1e293b">${esc(shortAct)}</text>
      </g>`;
    }

    out += `<text x="${cx}" y="24" text-anchor="middle" font-size="12" font-weight="bold" fill="#334155">Red arrows inside table = wait-for graph (blocked → blocker); thick red rings = deadlock members</text>`;
    out += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#475569">Engine convention (0-based): L_i = fork i, R_i = fork (i+1) mod n. Fork f lies between seats Ph f and Ph (f−1+n) mod n.</text>`;

    $('dp-svg').innerHTML = out;
  }

  function renderSemsTable() {
    const S = eng.state;
    const rows = Object.values(S.sems).map((s) => {
      const holders = s.holders.length ? s.holders.map((id) => S.procs[id].name).join(', ') : '—';
      const queue = s.queue.length ? s.queue.map((id) => S.procs[id].name).join(' → ') : '<span class="hint">empty</span>';
      return `<tr class="${s.holders.length > 1 ? 'tr-bad' : (!s.on ? 'tr-warn' : '')}" data-sem-row="${esc(s.name)}">
        <td><code>${esc(s.name)}</code><span class="sub-text">${s.isMutex ? (s.kind === 'fork' ? 'fork binary lock' : 'mutex') : 'counting sem.'}</span></td>
        <td><b>${s.value}</b></td>
        <td>${s.init}</td>
        <td>${semBadgeMode(s)}</td>
        <td>${esc(holders)}</td>
        <td>${queue}</td>
        <td class="mini-code">${s.signals} / ${s.waitsPassed}</td>
      </tr>`;
    });
    if (eng.cfg.problem === 'dp' && eng.cfg.strategy === 'both-or-neither') {
      const cvNames = S.cvBlocked.length ? S.cvBlocked.map((id) => S.procs[id].name).join(' → ') : '<span class="hint">empty</span>';
      rows.push(`<tr class="${S.cvBlocked.length ? 'tr-warn' : ''}" data-sem-row="cv">
        <td><code>both_cv</code><span class="sub-text">condition variable</span></td>
        <td><b>${S.cvBlocked.length}</b> <span class="sub-text">sleepers</span></td>
        <td>—</td>
        <td><span class="badge ready">CV</span></td>
        <td>— (cond_wait releases table)</td>
        <td>${cvNames}</td>
        <td class="mini-code">condWaits: ${S.stats.condWaits}</td>
      </tr>`);
    }
    $('sems-tbody').innerHTML = rows.join('');
  }

  function renderCoffmanAndWfg() {
    const cf = eng.state.coffman;
    const item = (key, name, val, tip) => `<div class="coffman-item ${val ? 'holds' : ''}" title="${esc(tip)}"><b>${esc(key)}: ${name} = ${val}</b>${val ? 'condition PRESENT (amber)' : 'condition absent (green)'}</div>`;
    $('coffman-badges').innerHTML =
      item('me', 'Mutual exclusion', cf.me, 'true = locks exclude each other; false = some lock is held by multiple processes simultaneously.') +
      item('hw', 'Hold and wait', cf.hw, 'true = some process holds a lock while blocked waiting on another; false = no such process (or blocked only on cond_wait CV which released table mutex).') +
      item('np', 'No preemption', cf.np, 'true = resources cannot be taken away by force (try-lock back-off releases voluntarily → false).') +
      item('cw', 'Circular wait', cf.cw, 'true = directed cycle exists in the wait-for graph among blocked processes.') +
      `<div class="coffman-all ${cf.allFour ? 'all-four' : ''}">me ∧ hw ∧ np ∧ cw = <b>${cf.allFour}</b> ${cf.allFour ? '→ ALL FOUR HOLD (circular deadlock conditions satisfied)' : '→ Coffman 4-way conjunction false'}</div>`;

    const S = eng.state;
    const edges = [];
    Object.keys(S.wfg).sort((a, b) => Number(a) - Number(b)).forEach((u) => {
      (S.wfg[u] || []).forEach((v) => {
        const onTxt = S.procs[Number(u)].blockedOn === 'cv:both' ? 'cv' : S.procs[Number(u)].blockedOn;
        edges.push(`${esc(S.procs[Number(u)].name)} → ${esc(S.procs[v].name)} <span class="hint">(${esc(onTxt)})</span>`);
      });
    });
    $('wfg-list').innerHTML = edges.length ? edges.join('<br>') : '<span class="hint">No edges (no blocked processes).</span>';
  }

  function renderInvariants() {
    const inv = eng.invariants();
    $('inv-list').innerHTML = inv.map((c) => {
      const icon = c.severity === 'ok' ? '✓' : c.severity === 'warn' ? '△' : '✗';
      return `<li class="sev-${esc(c.severity)}" data-inv="${esc(c.id)}"><span class="inv-label">${icon} ${esc(c.label)}</span><br><span>${esc(c.detail)}</span></li>`;
    }).join('');
  }

  function heldText(p) {
    const held = C.heldResources(eng.state, p.id);
    return held.length ? held.join(', ') : '—';
  }

  function renderProcsTable() {
    const S = eng.state;
    const isPc = eng.cfg.problem === 'pc';
    const P = eng.cfg.P;
    $('procs-thead').innerHTML = isPc
      ? '<tr><th>Process</th><th>State</th><th>Activity</th><th>Next micro-op (pc)</th><th>Held locks / Blocked on</th><th>Local registers</th><th>Item</th><th>Cycles</th></tr>'
      : '<tr><th>Philosopher</th><th>State</th><th>Activity</th><th>Next micro-op (pc)</th><th>Held forks / Blocked on</th><th>Ticket / Hungry</th><th>Cycles (meals)</th></tr>';

    $('procs-tbody').innerHTML = S.procs.map((p) => {
      const nextOp = p.state === 'completed' ? '— (exited)' : (p.prog[p.pc] ? Core.fmtInsText(S, p.prog[p.pc]) : '—');
      const blockedTxt = p.state === 'blocked' ? `<span class="sub-text" style="color:#b45309;font-weight:600">${esc(p.blockedDetail || p.blockedOn)}</span>` : '';
      const hb = `<div>${esc(heldText(p))}</div>${blockedTxt}`;
      const regs = isPc
        ? Object.keys(p.t).map((k) => `tmp_${esc(k)}=${p.t[k]}`).join(' ') || '<span class="hint">—</span>'
        : (p.workLeft > 0 ? `${esc(p.workKind)} ${p.workLeft} left` : '<span class="hint">—</span>');
      const selCls = p.id === selectedManualPid ? ' row-selected' : '';
      const meta = C.STATE_META[p.state] || C.STATE_META.ready;
      const stBadge = `<span class="badge ${esc(p.state)}" title="${esc(meta.desc)}">${esc(meta.label)}</span>`;
      const row = isPc
        ? `<td><b>${esc(p.name)}</b><span class="sub-text">${esc(p.role)}</span></td><td>${stBadge}</td><td>${esc(C.activityLabel(p, eng.cfg))}</td><td class="mini-code">${esc(nextOp)}<span class="sub-text">pc=${p.pc}, pl=${eng.currentPl(p)}</span></td><td>${hb}</td><td class="mini-code">${regs}</td><td>${p.item != null ? '#' + p.item : '—'}</td><td><b>${p.cycles}</b></td>`
        : `<td><b>${esc(p.name)}</b></td><td>${stBadge}</td><td>${esc(C.activityLabel(p, eng.cfg))}</td><td class="mini-code">${esc(nextOp)}<span class="sub-text">pc=${p.pc}, pl=${eng.currentPl(p)}</span></td><td>${hb}</td><td class="mini-code">${p.ticket != null ? '#' + p.ticket : '—'}${p.hungrySince != null ? ' (hungry@' + p.hungrySince + ')' : ''}</td><td><b>${p.cycles}</b></td>`;
      return `<tr data-pid="${p.id}" class="${selCls.trim()}" title="Click to run 1 step of ${esc(p.name)}">${row}</tr>`;
    }).join('');
  }

  function renderSharedAndMetrics() {
    const S = eng.state;
    const isPc = eng.cfg.problem === 'pc';
    if (isPc) {
      const occ = S.buf.filter((x) => x !== null).length;
      $('shared-summary').innerHTML = S.buf.map((it, i) =>
        `<span class="shared-chip" title="Buffer slot ${i}: ${it !== null ? 'item #' + it : 'empty'}${S.vars.in === i ? ' (in points here)' : ''}${S.vars.out === i ? ' (out points here)' : ''}">[${i}] ${it !== null ? '#' + it : '∅'}${S.vars.in === i ? ' ◀in' : ''}${S.vars.out === i ? ' ◀out' : ''}</span>`
      ).join('');
      $('shared-thead').innerHTML = '<tr><th>Shared variable / state</th><th>Value</th><th>Version / writes</th><th>Consistency &amp; meaning</th></tr>';
      const srows = [
        ['in (write index)', S.vars.in, S.varVer.in, `Next slot producer writes into (mod ${eng.cfg.N})`],
        ['out (read index)', S.vars.out, S.varVer.out, `Next slot consumer reads from (mod ${eng.cfg.N})`],
        ['count (shared counter)', S.vars.count, S.varVer.count, S.vars.count === occ ? 'Equals physical occupancy ✓' : (S.vars.count === occ ? '' : `Differs from occupancy ${occ}${S.vars.count > occ ? ' (count higher)' : ' (count lower)'}`)],
        ['Physical occupancy', occ, '—', `Non-empty slots in buf[0..${eng.cfg.N - 1}] (must stay in 0..${eng.cfg.N})`],
        ['Items produced / removed / overwritten', `${S.stats.producedItems} / ${S.stats.removedItems} / ${S.stats.overwrittenItems}`, '—', `Ledger: ${S.initialItems} initial + ${S.stats.producedItems} placed − ${S.stats.removedItems} removed − ${S.stats.overwrittenItems} overwritten = ${S.initialItems + S.stats.producedItems - S.stats.removedItems - S.stats.overwrittenItems}`],
      ];
      $('shared-tbody').innerHTML = srows.map((r) => `<tr><td><code>${esc(r[0])}</code></td><td><b>${esc(r[1])}</b></td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('');

      const tiles = [
        [S.step, 'Step'], [occ, `Occupancy / ${eng.cfg.N}`], [S.vars.count, 'Shared count'],
        [S.sems.empty.value, 'empty'], [S.sems.full.value, 'full'], [S.sems.mutex.value, 'mutex value'],
        [S.totalCycles, 'Total cycles done'], [eng.fairnessIndex().toFixed(3), 'Jain fairness J'],
        [S.stats.overflows, 'Overflows'], [S.stats.underflows, 'Underflows'],
        [S.stats.lostStores, 'Lost stores'], [S.stats.mutexViolations, 'Mutex violations'],
        [S.stats.wakes, 'Semaphore wakes'], [S.failLog.length, 'Failures logged'],
      ];
      $('numeric-readouts').innerHTML = tiles.map(([v, l]) => `<div class="metric-tile"><div class="m-val">${esc(v)}</div><div class="m-lbl">${esc(l)}</div></div>`).join('');
    } else {
      const n = eng.cfg.n;
      $('shared-summary').innerHTML = [
        `<span class="shared-chip">Strategy: ${esc(eng.cfg.strategy)}</span>`,
        `<span class="shared-chip">Fork fairness: ${esc(eng.cfg.fairness)}</span>`,
        `<span class="shared-chip">Fork locks: ${eng.cfg.locksEnabled ? 'ENABLED' : 'DISABLED'}</span>`,
        `<span class="shared-chip">Total meals: ${S.totalCycles}</span>`,
      ].join('');
      $('shared-thead').innerHTML = '<tr><th>Fork</th><th>Ownership state</th><th>Holder(s)</th><th>Used as L by / as R by</th><th>Wait queue</th></tr>';
      const frows = [];
      for (let f = 0; f < n; f++) {
        const s = S.sems['fork' + f];
        const own = s.holders.length > 1 ? `<b style="color:#dc2626">SHARED (${s.holders.length} holders!)</b>` : (s.holders.length ? `Held by ${esc(S.procs[s.holders[0]].name)}` : 'Free');
        frows.push(`<tr class="${s.holders.length > 1 ? 'tr-bad' : ''}">
          <td><code>fork${f}</code></td>
          <td>${own} ${semBadgeMode(s)}</td>
          <td>${s.holders.length ? esc(s.holders.map((id) => S.procs[id].name).join(' + ')) : '—'}</td>
          <td class="mini-code">L of Ph${f} · R of Ph${(f + n - 1) % n}</td>
          <td>${s.queue.length ? esc(s.queue.map((id) => S.procs[id].name).join(' → ')) : '—'}</td>
        </tr>`);
      }
      $('shared-tbody').innerHTML = frows.join('');

      const meals = S.procs.map((p) => p.cycles);
      const minM = Math.min.apply(null, meals), maxM = Math.max.apply(null, meals);
      const heldForks = Object.values(S.sems).filter((s) => s.kind === 'fork' && s.holders.length).length;
      const tiles = [
        [S.step, 'Step'], [S.totalCycles, 'Total meals'], [minM, 'Min meals'],
        [maxM, 'Max meals'], [eng.fairnessIndex().toFixed(3), "Jain's fairness J"], [heldForks, `Forks held (/${n})`],
        [S.stats.tryFails, 'trylock fails'], [S.stats.condWaits, 'cond_waits'],
        [S.stats.wakes, 'Wake-ups'], [S.stats.forkViolations, 'Fork sharing events'],
        [Object.keys(S.starvationOngoing).length, 'Starved now'], [S.failLog.length, 'Failures logged'],
      ];
      $('numeric-readouts').innerHTML = tiles.map(([v, l]) => `<div class="metric-tile"><div class="m-val">${esc(v)}</div><div class="m-lbl">${esc(l)}</div></div>`).join('');
    }
  }

  function renderPseudocode() {
    const S = eng.state;
    const isPc = eng.cfg.problem === 'pc';
    const p = S.procs[pseudoPid] || S.procs[0];
    if (!p) return;
    pseudoPid = p.id;

    // Tabs
    let tabsHtml = '';
    if (isPc) {
      const prodActive = p.role === 'producer';
      tabsHtml += `<button type="button" class="${prodActive ? 'active' : ''}" data-role-tab="prod">Producer</button>`;
      tabsHtml += `<button type="button" class="${!prodActive ? 'active' : ''}" data-role-tab="cons">Consumer</button>`;
    } else {
      for (let i = 0; i < eng.cfg.n; i++) {
        tabsHtml += `<button type="button" class="${i === p.id ? 'active' : ''}" data-ph-tab="${i}">Ph${i}</button>`;
      }
    }
    $('pseudo-tabs').innerHTML = tabsHtml;

    const lines = isPc
      ? (p.role === 'consumer' ? C.pcPseudoCons(eng.cfg) : C.pcPseudoProd(eng.cfg))
      : C.dpPseudo(eng.cfg.strategy, p.id, eng.cfg.n);

    const curPl = eng.currentPl(p);
    const grouped = Core.pseudocodeFromProgram(p.prog, S);
    const groupedByPl = {};
    grouped.forEach((g) => { groupedByPl[g.pl] = g; });
    // Merge canonical lines with any program pl values not in canonical template.
    const mergedMap = {};
    lines.forEach((l) => { mergedMap[l.pl] = l; });
    grouped.forEach((g) => {
      if (!mergedMap[g.pl]) mergedMap[g.pl] = { pl: g.pl, code: g.code, note: 'Engine instruction line' };
    });
    const ordered = Object.keys(mergedMap).map(Number).sort((a, b) => a - b).map((pl) => mergedMap[pl]);

    const showMicro = $('chk-microops').checked;
    $('pseudo-focus').innerHTML = `Showing <b>${esc(p.name)}</b> program (${esc(p.role)}, strategy/protocol: <code>${esc(isPc ? eng.cfg.protocol : eng.cfg.strategy)}</code>) — at <code>pc=${p.pc}</code>, pseudocode line <b>pl=${curPl === -1 ? 'completed' : curPl}</b>. ${isPc ? 'Use tabs or click a process row to switch producer/consumer.' : 'Philosopher fork names update per selected philosopher.'}`;

    $('pseudo-tbody').innerHTML = ordered.map((l) => {
      const active = l.pl === curPl ? 'pl-active active' : '';
      const missing = l.missing ? 'pl-missing' : '';
      const others = S.procs.filter((q) => q.id !== p.id && q.role === p.role && eng.currentPl(q) === l.pl).map((q) => q.name);
      const othersHtml = others.length ? `<span class="sub-text">Also at this line: <b>${esc(others.join(', '))}</b></span>` : '';
      const micro = groupedByPl[l.pl] ? groupedByPl[l.pl].code : '(no engine instructions on this line in current protocol)';
      const microHtml = (showMicro || l.missing) ? `<span class="pseudo-micro">${esc(l.missing ? 'Engine skips this line entirely (omitted from program):' : micro)}</span>` : '';
      return `<tr class="${active} ${missing}" data-pl="${l.pl}">
        <td class="pl-col">${l.pl}</td>
        <td><span class="no-strike">${esc(l.code)}</span><span class="pseudo-note">${esc(l.note)}</span>${microHtml}${othersHtml}</td>
      </tr>`;
    }).join('');
  }

  function renderCharts() {
    if (eng.cfg.problem === 'pc') {
      $('chart-a').innerHTML = Charts.pcOccupancyChart(eng.state.historySample, eng.cfg.N, { width: 540, height: 230 });
      $('chart-b').innerHTML = Charts.cyclesHistoryChart(eng.state.historySample, eng.procs, { width: 540, height: 210 });
    } else {
      $('chart-a').innerHTML = Charts.cyclesHistoryChart(eng.state.historySample, eng.procs, { width: 540, height: 210 });
      $('chart-b').innerHTML = Charts.fairnessBarChart(eng.procs, eng.fairnessIndex());
    }
  }

  function renderTrace() {
    const S = eng.state;
    const isPc = eng.cfg.problem === 'pc';
    const key = [isPc ? 'pc' : 'dp', S.step, S.log.length, $('trace-proc-filter').value, $('trace-text-filter').value, $('trace-fails-only').checked].join('|');
    if (key === lastTraceKey) return;
    lastTraceKey = key;

    $('trace-thead').innerHTML = isPc
      ? '<tr><th>Step</th><th>Proc</th><th>pl</th><th>Instruction</th><th>Effect</th><th>empty</th><th>full</th><th>mutex</th><th>count</th><th>occ</th><th>State</th></tr>'
      : '<tr><th>Step</th><th>Proc</th><th>pl</th><th>Instruction</th><th>Effect</th><th>Forks held</th><th>Total meals</th><th>Blocked #</th><th>State</th></tr>';

    const all = matchingTraceEntries();
    const slice = all.slice(-250);
    $('trace-tbody').innerHTML = slice.map((e) => {
      const cls = e.failType ? (e.failType === 'dead' || e.failType === 'live' ? 'tr-dead' : 'tr-bad') : (e.warn ? 'tr-bad' : (e.state === 'blocked' ? 'tr-warn' : ''));
      const mid = isPc
        ? `<td>${e.snap.empty}</td><td>${e.snap.full}</td><td>${esc(e.snap.mutex)}</td><td>${e.snap.count}</td><td>${e.snap.occ}</td>`
        : `<td>${e.snap.forksHeld}</td><td>${e.snap.meals}</td><td>${e.snap.blocked}</td>`;
      return `<tr class="${cls}" data-step="${e.s}" data-pid="${e.pid}"><td>${e.s}</td><td><b>${esc(e.proc)}</b></td><td>${e.pl}</td><td class="mini-code">${esc(e.op)}</td><td class="effect-cell">${esc(e.effect)}</td>${mid}<td><span class="badge ${esc(e.state)}">${esc(e.state)}</span></td></tr>`;
    }).join('');

    $('trace-count-label').textContent = all.length
      ? `Showing last ${slice.length} of ${all.length} matching entries (engine buffer: ${S.log.length} entries; trace capped at 4000)`
      : (S.log.length ? 'No entries match the current filter' : 'No steps executed yet — trace is empty');

    const wrap = $('trace-wrap');
    wrap.scrollTop = wrap.scrollHeight;
  }

  function renderNotebook() {
    $('obs-tbody').innerHTML = notebook.map((r) => `<tr>
      <td>${r.idx}</td><td>${r.step}</td><td>${esc(r.scenario)}</td><td class="mini-code">${esc(r.summary)}</td><td>${esc(r.verdict)}</td><td>${esc(r.note)}</td>
      <td><button type="button" data-obs-del="${r.idx}" title="Delete this observation">Delete</button></td>
    </tr>`).join('');
  }

  function addObservation(noteText) {
    const S = eng.state;
    const vText = prediction.verdict ? `${prediction.verdict.label}: ${prediction.verdict.detail}` : 'No locked prediction';
    const item = {
      idx: notebook.length ? notebook[notebook.length - 1].idx + 1 : 1,
      step: S.step,
      scenario: `${scenarioLabel()} [${eng.cfg.problem === 'pc' ? 'PC' : 'DP'}]`,
      summary: notebookSummary(),
      verdict: vText,
      note: noteText && String(noteText).trim() ? String(noteText).trim() : '(recorded state snapshot — add a note in #obs-note for context)',
    };
    notebook.push(item);
    renderNotebook();
    setStatus(`Recorded observation #${item.idx} at step ${S.step}.`);
    return item;
  }

  /* ───────────────────────── Init & event wiring ───────────────────────── */

  function populateSelects() {
    // Scenario select with optgroups
    const groups = Sc.GROUPS.map((g) => {
      const items = Sc.SCENARIOS.filter((s) => s.group === g.key);
      if (!items.length) return '';
      return `<optgroup label="${esc(g.label)}">${items.map((s) => `<option value="${esc(s.key)}">${esc(s.title)}</option>`).join('')}</optgroup>`;
    }).join('');
    $('scenario-select').innerHTML = groups;

    $('param-protocol').innerHTML = Object.keys(C.PROTOCOL_LABELS).map((k) => `<option value="${esc(k)}">${esc(C.PROTOCOL_LABELS[k])}</option>`).join('');
    $('param-strategy').innerHTML = Object.keys(C.STRATEGY_LABELS).map((k) => `<option value="${esc(k)}">${esc(C.STRATEGY_LABELS[k])}</option>`).join('');
    $('sel-pol').innerHTML = Object.keys(C.SCHEDULER_LABELS).map((k) => `<option value="${esc(k)}">${esc(C.SCHEDULER_LABELS[k])}</option>`).join('');
    $('pred-cat').innerHTML = Object.keys(Core.CATEGORY_LABELS).map((k) => `<option value="${esc(k)}">${esc(Core.CATEGORY_LABELS[k])}</option>`).join('');
    $('pred-type').innerHTML = C.TYPE_OPTIONS.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
  }

  function markParamDirty() {
    if (!eng) return;
    $('param-dirty').hidden = false;
  }

  function wireEvents() {
    $('tab-pc').addEventListener('click', () => switchProblem('pc'));
    $('tab-dp').addEventListener('click', () => switchProblem('dp'));

    $('btn-dark').addEventListener('click', () => {
      const dark = document.body.classList.toggle('dark');
      $('btn-dark').textContent = dark ? 'Light' : 'Dark';
      try { window.localStorage.setItem('sync-lab-dark', dark ? '1' : '0'); } catch (e) { /* file:// or jsdom */ }
    });

    $('btn-guide').addEventListener('click', () => { $('guide-panel').hidden = !$('guide-panel').hidden; });
    $('btn-guide-close').addEventListener('click', () => { $('guide-panel').hidden = true; });

    // Scenario controls
    $('btn-load-scenario').addEventListener('click', () => loadScenario($('scenario-select').value));
    $('scenario-select').addEventListener('change', () => loadScenario($('scenario-select').value));
    $('btn-run-script').addEventListener('click', runScenarioSequence);
    $('btn-remedy').addEventListener('click', () => applyRemedy(false));
    $('btn-remedy-run').addEventListener('click', () => applyRemedy(true));
    $('btn-fill-pred').addEventListener('click', () => {
      const p = currentScenario && currentScenario.predict ? currentScenario.predict : { category: 'none', horizon: 400 };
      clearPrediction(true);
      lockPrediction(Object.assign({}, p));
      renderNow();
    });

    // Structural parameters
    ['param-N', 'param-initialItems', 'param-P', 'param-Q', 'param-n', 'param-protocol', 'param-strategy'].forEach((id) => {
      $(id).addEventListener('change', markParamDirty);
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyStructuralFromForm(); } });
    });
    $('btn-apply-params').addEventListener('click', applyStructuralFromForm);

    // Live protection toggles
    const liveChk = (id, key) => {
      $(id).addEventListener('change', () => {
        const on = $(id).checked;
        applyLivePatch({ [key]: on }, `${key} set to ${on}`);
      });
    };
    liveChk('chk-mutex', 'mutexEnabled');
    liveChk('chk-empty', 'emptyEnabled');
    liveChk('chk-full', 'fullEnabled');
    liveChk('chk-fork-locks', 'locksEnabled');
    liveChk('chk-room', 'roomEnabled');
    liveChk('chk-table-mutex', 'mutexEnabled');

    // Live scheduler & fairness
    $('sel-pol').addEventListener('change', () => applyLivePatch({ pol: $('sel-pol').value }, `Scheduler → ${$('sel-pol').value}`));
    $('num-quantum').addEventListener('change', () => applyLivePatch({ quantum: Number($('num-quantum').value) }, `Quantum → ${$('num-quantum').value}`));
    $('sel-victim').addEventListener('change', () => applyLivePatch({ victim: Number($('sel-victim').value) }, `Starve victim → ${eng.procs[Number($('sel-victim').value)] ? eng.procs[Number($('sel-victim').value)].name : $('sel-victim').value}`));
    $('inp-pattern').addEventListener('change', () => applyLivePatch({ pattern: $('inp-pattern').value }, 'Pattern updated'));
    $('sel-wake').addEventListener('change', () => applyLivePatch({ wakePolicy: $('sel-wake').value }, `Wake order → ${$('sel-wake').value}`));
    $('sel-fairness').addEventListener('change', () => applyLivePatch({ fairness: $('sel-fairness').value }, `Fork fairness → ${$('sel-fairness').value}`));
    $('num-work').addEventListener('change', () => applyLivePatch({ work: Number($('num-work').value) }, `Work ticks → ${$('num-work').value}`));
    $('num-maxCycles').addEventListener('change', () => applyLivePatch({ maxCycles: Number($('num-maxCycles').value) }, `Max cycles → ${$('num-maxCycles').value} (note: already Completed processes stay Completed until Reset)`));
    $('num-seed').addEventListener('change', () => applyLivePatch({ seed: Number($('num-seed').value) }, `Seed → ${$('num-seed').value}`));

    // Transport
    $('btn-play').addEventListener('click', startPlayback);
    $('btn-pause').addEventListener('click', () => { pausePlayback(); setStatus(`Paused at step ${eng.state.step}.`); renderNow(); });
    $('btn-step').addEventListener('click', stepOnce);
    $('btn-step-10').addEventListener('click', () => runManualSteps(10));
    $('btn-next-event').addEventListener('click', stepToNextEvent);
    $('btn-reset').addEventListener('click', resetSim);
    $('btn-undo').addEventListener('click', undoStep);
    $('btn-redo').addEventListener('click', redoStep);

    $('rng-speed').addEventListener('input', () => {
      const ms = Number($('rng-speed').value) || 60;
      $('speed-label').textContent = `${ms} ms / step (~${Math.round(1000 / ms)} steps/s)`;
    });
    $('rng-speed').addEventListener('change', () => {
      const ms = Number($('rng-speed').value) || 60;
      $('speed-label').textContent = `${ms} ms / step (~${Math.round(1000 / ms)} steps/s)`;
    });

    // Manual scheduling
    $('sel-manual-proc').addEventListener('change', () => {
      selectedManualPid = Number($('sel-manual-proc').value);
      pseudoPid = selectedManualPid;
      renderNow();
    });
    $('btn-manual-run').addEventListener('click', () => runProcessOnce(selectedManualPid));
    $('btn-manual-k-run').addEventListener('click', () => runManualMultiple(Number($('num-manual-k').value) || 1));

    // Prediction
    $('pred-type').addEventListener('change', () => {
      const t = $('pred-type').value;
      if (t) {
        $('pred-cat').value = Core.CATEGORY_OF[t] || $('pred-cat').value;
        $('chk-pred-absent').disabled = false;
      } else {
        $('chk-pred-absent').checked = false;
        $('chk-pred-absent').disabled = true;
      }
      updatePredictionView();
    });
    ['pred-cat', 'pred-step', 'pred-horizon', 'chk-pred-absent'].forEach((id) => {
      $(id).addEventListener('change', () => { if (!prediction.locked) updatePredictionView(); });
    });
    $('btn-pred-lock').addEventListener('click', () => { lockPrediction(); renderNow(); });
    $('btn-pred-clear').addEventListener('click', () => { clearPrediction(false); renderNow(); });
    $('btn-pred-run').addEventListener('click', runUntilVerdict);

    // Pseudocode tabs & micro-ops
    $('pseudo-tabs').addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-role-tab')) {
        const role = t.getAttribute('data-role-tab') === 'cons' ? 'consumer' : 'producer';
        const found = eng.procs.find((p) => p.role === role);
        if (found) pseudoPid = found.id;
      } else if (t.hasAttribute('data-ph-tab')) {
        pseudoPid = Number(t.getAttribute('data-ph-tab'));
      }
      renderPseudocode();
    });
    $('chk-microops').addEventListener('change', renderPseudocode);

    // Process table row click → run that process exactly once
    $('procs-tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-pid]');
      if (!tr) return;
      runProcessOnce(Number(tr.getAttribute('data-pid')));
    });

    // SVG node click → run that process exactly once (event delegation on both SVGs)
    const svgClick = (e) => {
      const g = e.target.closest('[data-pid]');
      if (!g) return;
      runProcessOnce(Number(g.getAttribute('data-pid')));
    };
    $('pc-svg').addEventListener('click', svgClick);
    $('dp-svg').addEventListener('click', svgClick);

    // Trace filters & exports
    ['trace-proc-filter', 'trace-text-filter', 'trace-fails-only'].forEach((id) => {
      $(id).addEventListener('input', renderTrace);
      $(id).addEventListener('change', renderTrace);
    });
    $('btn-trace-csv').addEventListener('click', () => {
      const csv = traceCsv();
      const lines = csv.split('\r\n').length - 1;
      showExport(`Execution trace CSV (${lines} data rows)`, csv, `sync-trace-step-${eng.state.step}.csv`);
    });
    $('btn-state-json').addEventListener('click', () => {
      showExport(`Engine state snapshot at step ${eng.state.step} (JSON)`, compactStateJson(), `sync-state-step-${eng.state.step}.json`);
    });
    $('btn-log-json').addEventListener('click', () => {
      const payload = JSON.stringify({ exportedAtStep: eng.state.step, config: eng.cfg, entries: eng.state.log }, null, 2);
      showExport(`Full engine log buffer JSON (${eng.state.log.length} entries)`, payload, `sync-full-log-step-${eng.state.step}.json`);
    });
    $('btn-export-close').addEventListener('click', () => { $('export-modal').hidden = true; });
    $('export-modal').addEventListener('click', (e) => { if (e.target === $('export-modal')) $('export-modal').hidden = true; });

    // Notebook
    $('btn-obs-add').addEventListener('click', () => { addObservation($('obs-note').value); $('obs-note').value = ''; });
    $('btn-obs-csv').addEventListener('click', () => {
      showExport(`Observation notebook CSV (${notebook.length} entries)`, notebookCsv(), `sync-observations-step-${eng.state.step}.csv`);
    });
    $('btn-obs-clear').addEventListener('click', () => { notebook = []; renderNotebook(); setStatus('Observation notebook cleared.'); });
    $('obs-tbody').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-obs-del]');
      if (!b) return;
      const idx = Number(b.getAttribute('data-obs-del'));
      notebook = notebook.filter((r) => r.idx !== idx);
      renderNotebook();
      setStatus(`Deleted notebook entry #${idx}.`);
    });

    // Keyboard shortcuts — never hijack typing in inputs, selects, textareas, or buttons.
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      const tag = t && t.tagName ? t.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' || (t && t.isContentEditable)) return;
      if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        if (playing) { pausePlayback(); setStatus(`Paused at step ${eng.state.step}.`); renderNow(); } else startPlayback();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepOnce();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        undoStep();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetSim();
      }
    });
  }

  api.loadScenario = loadScenario;
  api.switchProblem = switchProblem;
  api.stepOnce = stepOnce;
  api.runProcessOnce = runProcessOnce;
  api.runManualSteps = runManualSteps;
  api.stepToNextEvent = stepToNextEvent;
  api.undo = undoStep;
  api.redo = redoStep;
  api.reset = resetSim;
  api.pause = pausePlayback;
  api.play = startPlayback;
  api.applyLivePatch = applyLivePatch;
  api.applyRemedy = applyRemedy;
  api.lockPrediction = lockPrediction;
  api.clearPrediction = clearPrediction;
  api.runUntilVerdict = runUntilVerdict;
  api.addObservation = addObservation;
  api.render = renderNow;

  function init() {
    try {
      let savedDark = false;
      try { savedDark = window.localStorage.getItem('sync-lab-dark') === '1'; } catch (e) { savedDark = false; }
      if (savedDark) {
        document.body.classList.add('dark');
        $('btn-dark').textContent = 'Light';
      }

      populateSelects();
      wireEvents();
      eng = new Core.Engine(Sc.getScenario('pc-ok').config);
      eng.maxHistory = 200;
      loadScenario('pc-ok');
    } catch (err) {
      const el = $('status-msg');
      if (el) { el.textContent = 'Initialization error: ' + (err && err.message ? err.message : String(err)); el.classList.add('error'); }
      throw err;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
