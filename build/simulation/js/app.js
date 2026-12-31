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
