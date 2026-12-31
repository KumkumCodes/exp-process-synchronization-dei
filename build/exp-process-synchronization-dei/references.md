# References

1. **Course handout**: *Process Synchronization: Problem 4 — Producer–Consumer and Dining Philosophers*, DEI. Contains theory §1–§11 and Summary, exercises, and the answer key; reproduced verbatim in `theory.md`, `pretest.json`, `posttest.json`, and `exercises.md`.

2. **Reference simulation**: `sync-lab.html`, the interactive bounded-buffer and dining-philosophers HTML reference; this VLab experiment re-implements the engine cleanly within the VLab task structure.

3. **VLab build and lab management**: [ph3-lab-mgmt](https://github.com/virtual-labs/ph3-lab-mgmt) — build tooling, renderer, and experiment packaging.

4. **Virtual Labs portal**: [www.vlab.co.in](https://www.vlab.co.in/) — National Mission on Education through ICT, Ministry of Education, Government of India.

5. **Dijkstra (1968)**. "Cooperating sequential processes". Introduces semaphores, the critical-section problem, the producer–consumer buffer, and the dining philosophers.

> **Note**: The experiment re-implements core concepts from these sources within the VLab deterministic simulation framework; all specific preset behaviours, micro-step tracing, and invariant checks are original to this experiment.