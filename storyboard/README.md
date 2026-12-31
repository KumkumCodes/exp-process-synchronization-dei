# Storyboard — Process Synchronization Virtual Lab

## User journey

1. **Aim / Introduction (`index.html`)** — why concurrent programs fail, learning objectives, eight-stage lab roadmap.
2. **Theory (`theory.html`)** — intuition from everyday analogies; interleaving and read-modify-write; critical sections; mutex vs counting semaphore; bounded-buffer protocol and broken variants; dining philosophers protocols; Coffman conditions; starvation, livelock, fairness; equations, pseudocode, assumptions and limitations.
3. **Pretest (`pretest.html`)** — 7 pre-test MCQs from the theory handout (everyday situations, no prior technical knowledge assumed).
4. **Procedure (`procedure.html`)** — step-by-step operating instructions and reproducible scenario table (controls, seeds, expected observation, remedy, result table template).
5. **Simulation (`simulation.html` → `simulation/index.html`)** — deterministic engine (`js/sim-core.js`), presets (`js/scenarios.js`), content/pseudocode (`js/content.js`), charts (`js/charts.js`), UI (`js/app.js`).
6. **Analysis (`analysis.html`)** — how to interpret traces, invariants, Coffman badges, fairness indices, and results tables for every scenario family.
7. **Applications (`applications.html`)** — OS kernels, databases, print spoolers, bounded queues, thread pools, resource-allocation graphs.
8. **Exercises (`exercises.html`)** — parameter explorations, interleaving puzzles, and Think-and-Explain S1–S3 with worked solutions.
9. **Assessment (`posttest.html`)** — 10 post-test MCQs from the theory handout with per-option explanations and difficulty tags.
10. **References (`references.html`)** and auto-added **Contributors** and **Feedback** (VLab build integration).
