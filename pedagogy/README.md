# Pedagogy — Process Synchronization

| Field | Value |
| :--- | :--- |
| Discipline | Computer Science and Engineering / Operating Systems |
| Lab | Operating Systems Virtual Lab (Dayalbagh Educational Institute) |
| Experiment | Process Synchronization: Bounded Buffer and Dining Philosophers |
| Institute | Dayalbagh Educational Institute (`DLBG`) |

## 1. Focus Area
Reinforce theoretical concepts through guided exploration, prediction-before-execution, and reproducible interleaving experiments on process synchronization protocols.

## 2. Learning Objectives

| Sr. No | Learning Objective | Cognitive Level | Action Verb |
| :---: | :--- | :--- | :--- |
| LO1 | Explain why individually correct programs fail under concurrent interleavings | Understand | Explain |
| LO2 | Distinguish a mutex (ownership, binary exclusion) from a counting semaphore (tokens, handoff) | Understand / Analyse | Differentiate |
| LO3 | Trace `wait`/`signal` and `lock`/`unlock` on semaphores, queues, and buffer slots | Apply | Trace |
| LO4 | Identify race conditions, overflow/underflow, deadlock, starvation, and livelock in an execution trace | Analyse | Identify |
| LO5 | Apply Coffman's four conditions and choose remedies that break specific conditions | Apply / Evaluate | Apply |
| LO6 | Compare fairness mechanisms (FIFO wake-up, round-robin, aging) and measure their effect quantitatively | Evaluate | Compare |

## 3. Instructional Strategy
- **Strategy:** Problem-based and simulation-based learning using the eight-stage sequence Introduction → Intuition → Theory → Experiment → Analysis → Applications → Exercises → Assessment.
- **Method:** Predict → Run (deterministic seed or manual schedule) → Observe invariants and trace → Verify remedy.
- **Assessment:** VLab native Quiz v2 pretest (7 everyday-analogy MCQs) and posttest (10 conceptual MCQs) with per-option explanations, plus guided Think-and-Explain exercises and in-simulator prediction verdicts.

## 4. Simulator Interactions Mapped to Objectives

| Interaction | Objectives |
| :--- | :--- |
| Toggle mutex, `empty`, `full` semaphores and fork locks independently | LO2, LO4 |
| Select protocols (standard, lock-before-wait, missing signal; naive, hierarchy, waiter, both-or-neither, odd/even, try-lock) | LO3, LO5 |
| Play / Pause / Single-step / Back / Reset and speed control | LO3 |
| Round-robin, random (seeded), aging (longest-waiting), adversarial, custom pattern, and click-to-run manual scheduling | LO1, LO6 |
| Lock-in prediction before execution and inspect automatic verification verdict | LO4, LO5 |
| Inspect live invariant checks, Coffman badges, wait-for graph, shared-resource table, and live charts | LO3, LO4, LO6 |
| Save runs to the results notebook and export CSV/JSON trace | LO4, LO6 |
