<<<<<<< HEAD
# Process Synchronization Virtual Lab

**Discipline**: Computer Science and Engineering  
**Department**: Computer Science  
**Institution**: Dayalbagh Educational Institute (DLBG)  
**Lab**: Operating Systems Virtual Lab  
**Experiment**: exp-process-synchronization-dei  
**Experiment URL**: https://github.com/virtual-labs/exp-process-synchronization-dei  
**Version**: v1.0.0  

## Overview

This Virtual Lab provides a deterministic, event-driven simulation of classical process synchronization problems. The lab supports two problem families:

- **Bounded‑buffer (Producer–Consumer)**: configurable capacity N, P producers, Q consumers, mutex + `empty`/`full` semaphores, four protocols (`standard`, `lock-before-wait`, `no-signal-full`, `no-signal-empty`), and 11 core presets plus remedy variants.
- **Dining Philosophers**: configurable philosopher count n (3–8, default 5), six strategies (`naive`, `hier`, `waiter`, `both-or-neither`, `asym`, `try-lock`), and 7 core presets plus remedy variants and scripted livelock/recovery scenarios.

All 30 presets (11 PC + 7 DP core + 5 handout-11 PC + 1 handout-11 DP + 5 dp-remedies + 1 posttest) pass the VLab's built-in expectation checker (`Sc.checkExpectations(eng, sc.expect).ok === true`) after `Sc.runScenarioScript` from step 0.

## Learning Objectives (LO1–LO8)

| LO | Description |
|-----|-------------|
| LO1 | Explain why correct solo code fails when interleaved with other processes |
| LO2 | Use a mutex and a semaphore, and say how they differ |
| LO3 | Recognise race conditions, deadlock and starvation in an execution trace, and choose a remedy |
| LO4 | Run a deterministic simulation, interpret state-derived visualisations |
| LO5 | Perform Coffman invariant analysis (me, hw, np, cw) |
| LO6 | Distinguish safety from liveness, and apply remedies |
| LO7 | Execute the pretest/posttest, interpret per-option feedback |
| LO8 | Complete guided table experiments (Handout §11) |

## Available Presets

### Producer–Consumer (PC) — 11 core scenarios
- `pc-ok` — Correct protocol (the remedy)
- `pc-race` — Race condition with mutex disabled
- `pc-s1-race` — Lock‑before‑wait race (pattern manual)
- `pc-s1-serial` — Serial order (P then C, mutex off)
- `pc-buf` — Buffer with unguarded producers/consumers
- `pc-overflow` — Producer overflow (no consumers)
- `pc-underflow` — Consumer underflow (no producers)
- `pc-q4` — Post-test Q4 bench (N=3, Q=0, stops at quota)
- `pc-dead` — Deadlock from lock‑before‑wait
- `pc-order-full-trap` — Pattern‑induced deadlock
- `pc-nosignal-full` — No‑signal deadlock (producers omit signal(full))
- `pc-nosignal-empty` — No‑signal deadlock (consumers omit signal(empty))

### Dining Philosophers (DP) — 7 core scenarios
- `dp-naive` — Naive hold‑and‑wait, circular deadlock at step 15
- `dp-race` — Fork‑race with mutual‑exclusion violation
- `dp-live` — Livelock (try‑lock back‑off loop)
- `dp-live-scripted` — Scripted livelock then recovery
- `dp-starve` — Starvation of one philosopher under `starve` scheduler
- `dp-starve-both-intrinsic` — Intrinsic starvation under `both-or-neither` with `fairness: none`
- `dp-starve-recovery-script` — Scripted starvation then FIFO fairness recovery

### Handout §11 Guided Table Experiments — 6 presets
- `pc-11-2prod` — 2 producers, Q=0, stops at buffer-full
- `pc-overflow` — Overflow basin (no consumers)
- `pc-underflow` — Underflow basin (no producers)
- `pc-q4` — Post-test Q4 bench (N=3, P=1, Q=0, maxCycles=0)
- `pc-order-full-trap` — Pattern P0,P0,P0,C0, initialItems=2
- `dp-left-cycle-free-hier` — 1 DP preset, hier strategy, no circular wait

### Deadlock Remedies & Negative Controls — 5 presets
- `dp-hier` — Resource ordering (hier strategy)
- `dp-waiter` — Waiter strategy (room semaphore)
- `dp-both` — Both‑or‑neither strategy, FIFO fairness
- `dp-asym` — Asymmetric fork‑taking (odd/even rule)
- `dp-waiter-room-off` — Negative control: room disabled, immediate deadlock at step 21

### Post‑test Exploration Benches — 1 preset
- `dp-n2-asym-posttest` — 5 philosophers, hier strategy, random seed 21, 400 steps; live +300 steps with `locksEnabled: true` and `pol: random`

## File Structure

```
exp-process-synchronization-dei/
├── experiment/
│   ├── aim.md → aim.html (8 learning objectives)
│   ├── theory.md → theory.html (Intuition, equations, pseudocode, 11 assumptions/limitations)
│   ├── procedure.md → procedure.html (usage guide, tab map, loadScenario behaviour)
│   ├── analysis.md → analysis.html (safety vs liveness, Coffman checks, Jain J)
│   ├── exercises.md → exercises.html (verbatim S1–S3 prompts, simulator challenges)
│   ├── pretest.json → pretest.html (7 verbatim Qs, keys b,c,a,b,c,a,b)
│   ├── posttest.json → posttest.html (10 verbatim Qs, keys b,b,a,c,b,c,b,c,b,b)
│   ├── references.md → references.html
│   ├── simulation/
│   │   ├── js/
│   │   │   ├── sim-core.js (engine)
│   │   │   ├── scenarios.js (30 presets, GROUPS, runScenarioScript, checkExpectations)
│   │   │   ├── content.js (protocol/strategy definitions, TYPE_OPTIONS, pseudocode)
│   │   │   ├── charts.js (pcOccupancyChart, cyclesHistoryChart, fairnessBarChart)
│   │   │   └── app.js (UI controller, event wiring, prediction API)
│   │   └── index.html (VLab simulation wrapper)
│   └── experiment-descriptor.json (VLab descriptor, additionalProperties:false)
├── .gitignore (node_modules/, package.json, package-lock.json, plugins/, DS_Store, lab-dist/)
├── README.md (this file)
└── storyboard/ (custom user journey diagrams; placeholder READMEs to be replaced)
```

## Verified Run / Test Commands

```bash
# From vlabtemplate root:
cd ph3-lab-mgmt
npm run build-exp-sync   # generates <exp>/build/; validates descriptor, Eslint, assessment

# Run the official validator (from ph3-lab-mgmt/validation):
node validate.js -f ../exp-process-synchronization-dei/experiment/pretest.json \
                     -f ../exp-process-synchronization-dei/experiment/posttest.json

# Check all 30 preset expectations pass (built‑in, no extra step needed):
# — after loading any preset, the #scenario-expect checklist shows ✓ on all non-optional items

# Validate markdown (zero dollar signs, marked-parseable):
cd ph3-lab-mgmt && npx marked --version  # ensure marked is available
```

## Build Integration

The `ph3-lab-mgmt/package.json` includes:

```json
{
  "scripts": {
    "build-exp-sync": "node main.js build --validateEslint --validateExpdesc --disablePlugin --env=testing --src=../exp-process-synchronization-dei",
    "build-lab-local": "node scripts/build-local-lab.js"
  }
}
```

Running `npm run build-exp-sync` from `ph3-lab-mgmt/` produces:

- `<exp>/build/index.html` — Aim page
- `<exp>/build/theory.html` — Theory handout
- `<exp>/build/procedure.html` — Usage guide
- `<exp>/build/analysis.html` — Safety vs liveness
- `<exp>/build/exercises.html` — Exercises
- `<exp>/build/pretest.html` — Pre-test
- `<exp>/build/posttest.html` — Post-test
- `<exp>/build/simulation.html` — Wrapper with `<iframe class="responsive-iframe" id="fraDisabled" src="simulation/index.html">`
- `<exp>/build/feedback.html` — Feedback form
- `<exp>/build/contributors.html` — Contributor credits
- `<exp>/lab-dist/` — Self‑contained deployment directory

See `ph3-lab-mgmt/scripts/build-local-lab.js` for the full build‑local logic (reads & validates root `lab-descriptor.json`, maps `short-name: process-synchronization` → `../exp-process-synchronization-dei`, spawns a fresh `main.js build` child, stages only into `<exp>/lab-dist/`).

## Custom Storyboard (placeholder)

The `storyboard/` directory contains user‑journey diagrams and markdown notes that were scaffolded during early development. These are **placeholder files** — they claim the existence of `.mm` (mind‑map) and `.png` files that are not provided. Before submission, replace each file with a concise description of the corresponding journey step, or remove the placeholder markdown lines that say “Delete this line before submission.”

- `storyboard/README.md` — overall storyboard overview (keep/improve)
- `storyboard/storyboard/README.md` — scene‑by‑scene narrative
- `storyboard/mindmap/README.md` — mind‑map overview (no `.mm` file claimed)
- `storyboard/flowchart/README.md` — flowchart overview (no `.png` file claimed)
- `pedagogy/images/README.md` — image reference list (no `.png`/`.mm` files claimed)
=======
# exp-process-synchronization-dei

This a complete end to end virtual lab designed for the students who are willing to learn and play with concepts.
>>>>>>> fd0c4fcf83c36bb9133d13e467c4b98289dd564c
