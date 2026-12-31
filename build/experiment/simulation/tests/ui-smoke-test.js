/* eslint-env node */
/* eslint no-unused-vars: off */
;(async () => {
  const fs = require('fs');
  const path = require('path');
  const { JSDOM } = require(require.resolve('jsdom', {
    paths: [path.resolve(__dirname, '../../../../ph3-lab-mgmt')]
  }));

  // Create JSDOM with outside-only runScripts
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    runScripts: 'outside-only',
    resources: 'usable'
  });
  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;

  // Stub URL methods
  global.window.URL = global.window.URL || {};
  global.window.URL.createObjectURL = global.window.URL.createObjectURL || function() { return 'blob:http://test'; };
  global.window.URL.revokeObjectURL = global.window.URL.revokeObjectURL || function() {};
  global.window.revokeObjectURL = global.window.revokeObjectURL || global.window.URL.revokeObjectURL;

  // Get HTML path from command line argument
  const htmlPath = process.argv[2] || path.resolve(__dirname, '..', 'build', 'simulation', 'index.html');
  console.log('HTML path:', htmlPath);

  // Load the HTML and check script srcs
  const htmlFile = path.resolve(htmlPath);
  const htmlContent = fs.readFileSync(htmlFile, 'utf8');

  // Verify script srcs in the expected order
  const expectedScriptOrder = ['sim-core.js', 'scenarios.js', 'content.js', 'charts.js', 'app.js'];
  const foundScripts = [];
  const scriptRegex = /<script\s+src="([^"]+)"[^>]*>/g;
  let match;
  while ((match = scriptRegex.exec(htmlContent)) !== null) {
    foundScripts.push(path.basename(match[1]));
  }
  console.log('Scripts found in HTML:', foundScripts);

  let allPresent = true;
  expectedScriptOrder.forEach(expected => {
    if (!foundScripts.includes(expected)) {
      console.error(`Missing script: ${expected}`);
      allPresent = false;
    }
  });
  console.log(allPresent ? 'All expected scripts present' : 'Some scripts missing');

  // Check for key IDs in the HTML
  const keyIds = [
    'tab-pc', 'tab-dp', 'btn-guide', 'btn-dark',
    'scenario-select', 'scenario-badge',
    'btn-run-script', 'btn-remedy', 'btn-remedy-run',
    'btn-fill-pred', 'pred-type', 'pred-cat', 'pred-step',
    'pred-horizon', 'chk-pred-absent', 'btn-pred-lock',
    'pred-lock-badge', 'pred-verdict',
    ' chk-mutex', ' chk-empty', ' chk-full',
    ' chk-fork-locks', ' chk-room', ' chk-table-mutex',
    'sel-pol', 'num-quantum', 'sel-victim', 'inp-pattern',
    'sel-wake', 'sel-fairness', 'num-work', 'num-maxCycles',
    'num-seed', 'rng-speed', 'speed-label',
    'chk-pause-fail',
    'btn-play', 'btn-pause', 'btn-step', 'btn-step-10',
    'btn-next-event', 'btn-reset', 'btn-undo', 'btn-redo',
    'rng-speed', 'alert-deadlock', 'alert-livelock',
    'alert-starvation', 'alert-system-stall',
    'first-failure', 'diagram-step-pill',
    'procs-tbody', 'sems-tbody', 'inv-list',
    'trace-count-label', 'trace-fails-only',
    'chart-a', 'chart-b', 'trace-text-filter',
    'sel-manual-proc', 'btn-manual-run',
    'wrap-quantum', 'wrap-victim', 'wrap-pattern',
    'pred-cat', 'pred-type', 'pred-step', 'pred-horizon',
    'chk-pred-absent', 'btn-pred-lock', 'pred-lock-badge',
    'pred-verdict', 'status-none', 'pred-verdict',
    'status-pending', 'status-confirmed', 'status-failed',
    'status-none', 'lock-badge', 'unlocked', 'locked',
    'sel-main-proc', 'pseudoPid'
  ];

  let foundKeyIds = 0;
  keyIds.forEach(id => {
    const idRegex = new RegExp(`id=["']${id}["']`, 'i');
    if (idRegex.test(htmlContent)) {
      foundKeyIds++;
    }
  });
  console.log(`Found ${foundKeyIds} of ${keyIds.length} key IDs in HTML`);

  // Load the 5 JS files in the correct order using path.resolve(htmlPath, '..', 'js', file)
  const jsFilenames = ['sim-core.js', 'scenarios.js', 'content.js', 'charts.js', 'app.js'];
  jsFilenames.forEach(file => {
    const fullPath = path.resolve(htmlPath, '..', 'js', file);
    try {
      const code = fs.readFileSync(fullPath, 'utf8');
      global.window.eval(code);
      console.log(`Loaded ${file} from ${fullPath}`);
    } catch (e) {
      console.error(`Failed to load ${file} from ${fullPath}:`, e.message);
    }
  });

  // Wait for SyncApp to be available
  const maxWait = 5000;
  const startTime = Date.now();
  while (!(global.window.SyncApp && global.window.SyncApp.eng)) {
    if (Date.now() - startTime > maxWait) {
      console.error('Timeout waiting for SyncApp');
      process.exit(1);
    }
    await new Promise(resolve => setImmediate(resolve));
  }

  // Test: pause playback via SyncApp
  if (global.window.SyncApp) {
    global.window.SyncApp.pause();
    console.log('SyncApp.pause() called successfully');
  }

  // Check that we can access the engine
  if (global.window.SyncApp && global.window.SyncApp.eng) {
    const eng = global.window.SyncApp.eng;
    console.log('Engine accessible:', eng !== null);
    console.log('Engine state step:', eng.state ? eng.state.step : 'null');
  }

  // Check that scenarios are loaded
  if (global.window.SyncScenarios) {
    console.log('SyncScenarios loaded, scenarios count:', global.window.SyncScenarios.SCENARIOS ? global.window.SyncScenarios.SCENARIOS.length : 'unknown');
  }

  // Done
  console.log('UI smoke test complete');
  process.exit(0);
})();
