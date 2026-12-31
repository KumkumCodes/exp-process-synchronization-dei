# References

The theory, worked traces, exercise sheets, and question bank of this experiment follow the Dayalbagh Educational Institute (DEI) course handout on process synchronization. The sources below are grouped into primary course material, seminal research papers, standard textbooks, language and system documentation, verification tools, and a topic index that points each experiment concept to its printed source and `theory.md` section.

---

## 1. Primary course sources and experiment artefacts

1. **Course handout:** *Process Synchronization: Problem 4 — Producer–Consumer and Dining Philosophers*, Dayalbagh Educational Institute (DEI), Department of Computer Science / Operating Systems Virtual Lab. Contains theory §1–§11 and Summary, worked traces, S1–S3 Think and Explain exercises, 7 pre-test and 10 post-test multiple-choice questions, and the Answer Key; reproduced verbatim in `theory.md`, `pretest.json`, `posttest.json`, and `exercises.md` of this experiment. All handout conventions — notably `value(S) ≥ 0` with an explicit wait queue, the `count++` read–modify–write decomposition, the order trap, the four Dining Philosophers remedies, and the three critical-section requirements — originate here.
2. **Reference simulation:** `sync-lab.html`, the interactive bounded-buffer and dining-philosophers HTML reference provided for this lab. It served as the behavioural and user-interface reference; this VLab experiment re-implements the engine cleanly within the VLab task structure with state-derived deterministic micro-step simulation and no authored iframes.
3. **Virtual Labs Phase-3 experiment development process:** [ph3-exp-dev-process](https://github.com/virtual-labs/ph3-exp-dev-process) — experiment authoring workflow, pedagogical structure, and review process.
4. **VLab build and lab management:** [ph3-lab-mgmt](https://github.com/virtual-labs/ph3-lab-mgmt) — build tooling, renderer, and experiment packaging used by this lab.
5. **Virtual Labs portal and initiative:** [www.vlab.co.in](https://www.vlab.co.in/) and [About Us](https://www.vlab.co.in/about-us) — National Mission on Education through Information and Communication Technology (NMEICT), Ministry of Education, Government of India.

---

## 2. Seminal papers

- Edsger W. Dijkstra (1965). "Solution of a problem in concurrent programming control". *Communications of the ACM*, 8(9), 569. [doi:10.1145/365559.365617](https://doi.org/10.1145/365559.365617). The first correct solution to mutual exclusion for `n` asynchronous processes.
- Edsger W. Dijkstra (1968). "Cooperating sequential processes". In F. Genuys (ed.), *Programming Languages*, Academic Press, 43–112. Originally Technical Report EWD-123, Technological University Eindhoven (1965); available through the [EWD manuscript archive](https://www.cs.utexas.edu/users/EWD/). Introduces semaphores (`wait`/`signal`), the critical-section problem, the producer–consumer buffer, and the dining philosophers.
- Edsger W. Dijkstra (1971). "Hierarchical ordering of sequential processes". *Acta Informatica*, 1(2), 115–138. [doi:10.1007/BF00289519](https://doi.org/10.1007/BF00289519). Resource-ordering discipline to prevent circular wait; foundation of the `hier` strategy and lock hierarchies.
- E. G. Coffman, Jr., M. J. Elphick, and A. Shoshani (1971). "System deadlocks". *ACM Computing Surveys*, 3(2), 67–78. [doi:10.1145/356586.356588](https://doi.org/10.1145/356586.356588). The four necessary conditions for deadlock (mutual exclusion, hold and wait, no preemption, circular wait) and prevention/avoidance/detection framework.
- Per Brinch Hansen (1973). *Operating System Principles*. Prentice-Hall. Formal treatment of critical sections, semaphores, and monitors in operating-system design.
- C. A. R. Hoare (1974). "Monitors: An operating system structuring concept". *Communications of the ACM*, 17(10), 549–557. [doi:10.1145/355620.361161](https://doi.org/10.1145/355620.361161). The monitor abstraction and condition variables underlying structured producer–consumer and `both-or-neither` solutions.
- Per Brinch Hansen (1975). "The programming language Concurrent Pascal". *IEEE Transactions on Software Engineering*, SE-1(2), 199–207. [doi:10.1109/TSE.1975.6312839](https://doi.org/10.1109/TSE.1975.6312839). Language-level monitors and processes for concurrent programming.
- Leslie Lamport (1978). "Time, clocks, and the ordering of events in a distributed system". *Communications of the ACM*, 21(7), 558–565. [doi:10.1145/359545.359563](https://doi.org/10.1145/359545.359563). Happens-before relation, logical clocks, and distributed event ordering.
- Glenn Ricart and Ashok K. Agrawala (1981). "An optimal algorithm for mutual exclusion in computer networks". *Communications of the ACM*, 24(1), 9–17. [doi:10.1145/358527.358537](https://doi.org/10.1145/358527.358537). Permission-based distributed mutual exclusion using logical timestamps.
- K. Mani Chandy and Jayadev Misra (1984). "The drinking philosophers problem". *ACM Transactions on Programming Languages and Systems (TOPLAS)*, 6(4), 632–646. [doi:10.1145/1780.1804](https://doi.org/10.1145/1780.1804). Generalized distributed resource allocation with clean/dirty resource tokens; deadlock-free and starvation-free without global ordering.
- K. Mani Chandy, Jayadev Misra, and Laura M. Haas (1983). "Distributed deadlock detection". *ACM Transactions on Computer Systems*, 1(2), 143–164. Probe-based distributed deadlock detection; the distributed counterpart of wait-for graph cycle detection.
- Joseph Y. Halpern and Yoav Moses (1990). "Knowledge and common knowledge in a distributed environment". *Journal of the ACM*, 37(3), 549–587. [doi:10.1145/79147.79161](https://doi.org/10.1145/79147.79161). Formal foundations for coordinated action and agreement in distributed systems.
- Maurice Herlihy and Nir Shavit (2008). *The Art of Multiprocessor Programming*. Morgan Kaufmann; 2nd edition (2020). Modern mutexes, semaphores, condition variables, atomic primitives, and non-blocking algorithms.
- Raj Jain, Dah-Ming Chiu, and William R. Hawe (1984). "A quantitative measure of fairness and discrimination for resource allocation in shared computer systems". Digital Equipment Corporation Research Report TR-301, September 1984. Defines the fairness index `J = (∑ xᵢ)² / (k · ∑ xᵢ²)` displayed by the simulator.

---

## 3. Standard textbooks and monographs

- Abraham Silberschatz, Peter Baer Galvin, and Greg Gagne, *Operating System Concepts*, 10th edition, Wiley, 2018. Chapters on processes and threads, synchronization, deadlocks, and memory/storage management; also the classic 9th edition (2012).
- Andrew S. Tanenbaum and Herbert Bos, *Modern Operating Systems*, 4th edition, Pearson, 2015. Process synchronization, semaphores, monitors, message passing, and deadlock handling.
- William Stallings, *Operating Systems: Internals and Design Principles*, 9th edition, Pearson, 2018. Concurrency, mutual exclusion, semaphores, monitors, and deadlock detection/avoidance.
- Remzi H. Arpaci-Dusseau and Andrea C. Arpaci-Dusseau, *Operating Systems: Three Easy Pieces* (OSTEP), Arpaci-Dusseau Books; freely available at [pages.cs.wisc.edu/~remzi/OSTEP](https://pages.cs.wisc.edu/~remzi/OSTEP/). Especially the concurrency chapters on threads, locks, condition variables, semaphores, concurrency bugs, and deadlock.
- Maurice J. Bach, *The Design of the UNIX Operating System*, Prentice-Hall, 1986. Kernel locking, the buffer cache, sleep/wakeup, and pipes in classic UNIX.
- W. Richard Stevens and Stephen A. Rago, *Advanced Programming in the UNIX Environment*, 3rd edition, Addison-Wesley, 2013. POSIX threads, mutexes, condition variables, semaphores, and pipes.
- Michael Kerrisk, *The Linux Programming Interface*, No Starch Press, 2010. Pipes and FIFOs, POSIX semaphores, futexes, and system-level synchronization.
- Robert Love, *Linux Kernel Development*, 3rd edition, Addison-Wesley, 2010. Kernel mutexes, spinlocks, semaphores, completion variables, and wait queues.
- Brian W. Kernighan and Dennis M. Ritchie, *The C Programming Language*, 2nd edition, Prentice Hall, 1988. Reference for the C-style pseudocode used in the course handout.
- Edsger W. Dijkstra, *Selected Writings on Computing: A Personal Perspective*, Springer-Verlag, 1982; and the [EWD manuscript archive](https://www.cs.utexas.edu/users/EWD/).

---

## 4. POSIX, language, and system documentation

- The Open Group Base Specifications (POSIX.1): [pubs.opengroup.org/onlinepubs/9699919799](https://pubs.opengroup.org/onlinepubs/9699919799/) — `pthread_mutex_lock`, `pthread_mutex_unlock`, `pthread_cond_wait`, `sem_wait`, `sem_post`, `pipe`, `read`, `write`.
- Linux man pages (man7.org): [`pipe(7)`](https://man7.org/linux/man-pages/man7/pipe.7.html), [`sem_overview(7)`](https://man7.org/linux/man-pages/man7/sem_overview.7.html), [`futex(7)`](https://man7.org/linux/man-pages/man7/futex.7.html).
- Java SE 17 API documentation: [docs.oracle.com/en/java/javase/17/docs/api](https://docs.oracle.com/en/java/javase/17/docs/api/) — `java.util.concurrent.Semaphore`, `java.util.concurrent.locks.ReentrantLock`, `ArrayBlockingQueue`, `ThreadPoolExecutor`.
- Rust standard library: [`std::sync::Mutex`](https://doc.rust-lang.org/std/sync/struct.Mutex.html) and [The Rust Programming Language](https://doc.rust-lang.org/book/).
- Go [`sync` package](https://pkg.go.dev/sync) and the Go language specification for buffered channels and `select`.
- C++ reference documentation for `std::mutex`, `std::condition_variable`, and C++20 `std::counting_semaphore`.

---

## 5. Formal verification and systematic testing

- Gerard J. Holzmann, *The Spin Model Checker: Primer and Reference Manual*, Addison-Wesley, 2004; project site [spinroot.com](https://spinroot.com/). Explicit-state model checking of Promela models with LTL safety and liveness properties.
- Leslie Lamport, *Specifying Systems: The TLA+ Language and Tools for Hardware and Software Engineers*, Addison-Wesley, 2002; resources at [lamport.azurewebsites.net/tla/tla.html](https://lamport.azurewebsites.net/tla/tla.html). Specification and model checking of concurrent and distributed algorithms.
- Madan Musuvathi, Shaz Qadeer, Thomas Ball, Gérard Basler, Piramanayagam Arumuga Nainar, and I-tom Chen, "Finding and Reproducing Heisenbugs in Concurrent Programs", *Proceedings of the 8th USENIX Symposium on Operating Systems Design and Implementation (OSDI '08)*, 2008. CHESS systematic schedule exploration for concurrency bug detection.
- Cormac Flanagan and Patrice Godefroid, "Dynamic partial-order reduction for model checking software", *Proceedings of the 13th ACM SIGSOFT International Symposium on Foundations of Software Engineering (FSE 2005)*. Reduces redundant interleavings by treating independent micro-steps as equivalent — the formal reason behind the simulator's warning that 100 successful runs cannot establish correctness (Post-test Q10).

---

## 6. Topic-to-source index

| Experiment topic | Primary printed source | Supporting paper / tool | `theory.md` section and presets |
|---|---|---|---|
| Race condition and `count++` read–modify–write (S1) | Handout §2; OSTEP "Concurrency Bugs"; Silberschatz Ch. 5 | Dijkstra (1968); CHESS (OSDI '08) | §2, §6 worked trace; `pc-s1-race`, `pc-s1-serial`, `pc-race` |
| Mutex ownership vs. semaphore signalling (Post-test Q3) | Handout §4–§5; Stevens & Rago; Kerrisk | Dijkstra (1968); Hoare (1974) | §4–§5; `pc-race`, `pc-s1-serial` |
| Non-negative `value(S)` vs. negative-waiter convention (Post-test Q2) | Handout §5; Tanenbaum & Bos | Dijkstra (1968) | §5, "Documented assumptions" §1; `pc-q4` |
| Bounded buffer `in`, `out`, `count`, modulo `N` wrap (Post-test Q4) | Handout §6; Silberschatz Ch. 5; OSTEP "Condition Variables" | Hoare (1974); Brinch Hansen (1973) | §6; `pc-ok`, `pc-q4`, `pc-overflow`, `pc-underflow`, `pc-buf` |
| Lock-before-wait order trap (Post-test Q5) | Handout §6 "The order trap"; OSTEP "Deadlock" | Coffman et al. (1971) | §6, §8; `pc-dead`, `pc-order-full-trap` |
| Missing `signal` and non-circular stall | Handout §6; Kerrisk (`pipe(7)`) | — | §6 broken protocols, §8 stall distinction; `pc-nosignal-full`, `pc-nosignal-empty` |
| Naive dining philosophers and Coffman's four conditions | Handout §7–§8; Stallings Ch. 8 | Dijkstra (1968); Coffman, Elphick & Shoshani (1971) | §7–§8; `dp-naive`, `dp-race` |
| `hier` resource ordering and `Ph4` first fork (Post-test Q7) | Handout §8 Remedies; Silberschatz Ch. 8 | Dijkstra (1971) | §8; `dp-hier`, `dp-left-cycle-free-hier`, `dp-n2-asym-posttest` |
| `waiter` room semaphore `n − 1` (Post-test Q9) | Handout §8 Remedies | Dijkstra (1965); Coffman et al. (1971) | §8; `dp-waiter`, `dp-waiter-room-off` |
| `both-or-neither`, condition variables, hold-and-wait (Post-test Q6) | Handout §8 Remedies; OSTEP "Condition Variables" | Hoare (1974); Brinch Hansen (1975) | §8; `dp-both`, `dp-starve-both-intrinsic`, `dp-starve-recovery-script` |
| `asym` odd/even asymmetry | Handout §8 Remedies | Dijkstra (1971) | §8 pseudocode and parity note; `dp-asym` |
| `try-lock`, backoff, and livelock | Handout §9–§10; Herlihy & Shavit | Brinch Hansen (1973) | §9–§10; `dp-live`, `dp-live-scripted` |
| Wait-for graph (`S.wfg`) and deadlock detection | Handout §8 detection algorithm; Silberschatz Ch. 8 | Chandy, Misra & Haas (1983) | §8; `pc-dead`, `dp-naive`, `dp-waiter-room-off` |
| Starvation vs. deadlock vs. livelock (Post-test Q8) | Handout §9–§10; Stallings Ch. 8 | Lamport (1978) | §9–§10; `pc-starve`, `pc-lifo-starve`, `dp-starve` |
| Jain's fairness index `J` | Simulator numeric readout; DEC TR-301 | Jain, Chiu & Hawe (1984) | §1 "Jain's fairness index"; all run readouts |
| Distributed mutex, distributed deadlock, distributed dining | — (beyond handout scope) | Lamport (1978); Ricart & Agrawala (1981); Chandy, Misra & Haas (1983); Chandy & Misra (1984); Halpern & Moses (1990) | Extension reading; see `applications.md` §6 |
| Testing 100 clean runs is not a proof (Post-test Q10) | Handout §1, §11; S1 serial interleaving | Holzmann (2004); Lamport (2002); Musuvathi et al. (2008) | §1, §8 "Documented assumptions" §9; `pc-s1-serial`, all presets |
| Direct handoff, futex wait queues, LIFO barging | Kerrisk, *The Linux Programming Interface*; Love, *Linux Kernel Development* | [`futex(7)`](https://man7.org/linux/man-pages/man7/futex.7.html); Solaris turnstile priority-inheritance documentation | §3 "Direct handoff vs. barging", "Documented assumptions" §2; `pc-lifo-starve` |
| Bounded pipes, socket buffers, and flow control | Stevens & Rago, *APUE*; Kerrisk, *TLPI*; Bach, *The Design of the UNIX Operating System* | [`pipe(7)`](https://man7.org/linux/man-pages/man7/pipe.7.html); TCP specification RFC 9293 | `applications.md` §2.1–§2.2; `pc-q4` |
| Java, Go, C++, and Rust concurrency APIs | Java SE 17 API docs; Go `sync`; [`std::sync::Mutex`](https://doc.rust-lang.org/std/sync/struct.Mutex.html); [The Rust Programming Language](https://doc.rust-lang.org/book/) | Herlihy & Shavit (2008) | `applications.md` §7.1–§7.5 |
| Priority inversion and priority inheritance | OSTEP "Locks" / real-time scheduling chapters; Love, *Linux Kernel Development* | Mars Pathfinder (1997) VxWorks priority-inheritance case study (NASA/JPL mission reports) | `applications.md` §5.1; `pc-race` |

---

## 7. Reading notes and citation conventions

- **Order of study.** Begin with the DEI handout in `theory.md` §1–§11 for the exact definitions and notation used by the question bank, then consult Silberschatz or OSTEP for the broader operating-systems context, and finally use the seminal papers (Dijkstra 1965/1968/1971, Coffman et al. 1971, Hoare 1974) for the original proofs and terminology.
- **Semaphore convention.** The handout and this simulator require `value(S) ≥ 0` and represent blocked processes explicitly in `Q(S)`. Several textbooks cited above use the negative-value convention in which `−value(S)` equals the number of waiters. These are equivalent models; translate readouts by `|Q(S)|` when comparing with a textbook trace.
- **Links.** Persistent Digital Object Identifier (`https://doi.org/...`) links are given where the DOI is established; entries without a DOI cite the printed venue directly. Online documentation links point to canonical publisher, standards-body, or project pages.
- **Suggested citation for this experiment:** Dayalbagh Educational Institute, *Process Synchronization: Bounded Buffer and Dining Philosophers*, Virtual Labs (NMEICT, Ministry of Education), experiment `exp-process-synchronization-dei`.

---

## 8. Attribution and licensing

The DEI course handout material reproduced in `theory.md`, `pretest.json`, `posttest.json`, and `exercises.md` is credited to the Subject Matter Expert and developers listed in `contributors.md` and to Dayalbagh Educational Institute. This experiment is distributed under the **GNU Affero General Public License, Version 3**, as stated in `LICENSE` at the experiment root. Third-party books, papers, and web documentation cited above remain the property of their respective authors and publishers and are linked for further study; they are not covered by this experiment's license.
