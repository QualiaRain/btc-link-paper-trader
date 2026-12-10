# How this was built

Paper Trail was built by one operator directing AI coding agents (Claude Code and Codex) over several sessions. This page records who did what, how each change was checked and which mistakes were caught. It also lists what is deliberately not claimed. Every entry links to its evidence so it can be checked, not taken on trust.

**Evidence grades used below:**
- **Measured:** rerun and observed directly.
- **Self-reported:** an agent's own account, not independently rerun.
- **Inferred:** follows from measured facts.

## Operating rules

- **The verifier, not the builder, owns correctness.** Work an agent builds is checked by a different agent or by the operator before it merges: tests rerun, changed tests read for weakened assertions, and results compared against an independent calculation.
- **Every change is a reviewable pull request.** Each PR says what it does, how it was verified and what it does not establish.
- **Honest results over flattering ones.** A rule that loses, or shows no skill, is reported as such.
- **Tests are never skipped, disabled or loosened to get a green check.** When a test is changed, the PR says why.
- **Decide how a strategy will be judged before looking at the data it will be judged on.** See "Not claimed".

## Change history

| PR | Change | Built by | How it was verified |
|---|---|---|---|
| (initial) | $1,000 paper account, replay, live quotes, costs, buy-and-hold benchmark; UTC replay and run history | Agent not recorded in commits | Test suite in repo |
| [#1](https://github.com/QualiaRain/btc-link-paper-trader/pull/1) | Keep imported timing settings | Codex | Regression tests fail on the base and pass after; separate reviewer reran them |
| [#2](https://github.com/QualiaRain/btc-link-paper-trader/pull/2) | Require enough warmup history before a date-range replay | Codex | Regression fails on the base; deterministic sparse fixture; independent review |
| [#3](https://github.com/QualiaRain/btc-link-paper-trader/pull/3) | Stop stale async operations from altering saved snapshots | Codex | Four regressions fail on the base (a snapshot fell from $1,000 to $900); seven ownership cases pass after |
| [#5](https://github.com/QualiaRain/btc-link-paper-trader/pull/5) | Drawdown and daily-loss limits, cheapest-venue fee defaults, optional cash yield | Claude Code | 52 tests; real-browser replays at four cost levels. Retested before merge: 52/52, plus a browser sample replay matching the reported $997.58 |
| [#6](https://github.com/QualiaRain/btc-link-paper-trader/pull/6) | Forecast report card: does the rule call direction better than chance? | Claude Code, with an independent critic agent | 61 tests, including a random-walk control; browser render at desktop and phone width; numbers cross-checked by a separate replay |
| [#7](https://github.com/QualiaRain/btc-link-paper-trader/pull/7) | Faster forecast settling (31-day replay 100 s → 1.5 s) | Claude Code | Full accounts byte-identical before and after on three 31-day runs; two deliberately broken variants fail the new tests |
| [#4](https://github.com/QualiaRain/btc-link-paper-trader/pull/4) | Python backend + TypeScript frontend (requested), run locally with `scripts/run-local.sh` | Claude Code builders; Codex follow-up | Python must match goldens produced by the JavaScript engine; full suite (JS, Python, TypeScript with real Chromium) rerun independently before each push; GitHub CI; fresh-clone rehearsal of the launcher (sample replay matches, saved run survives a restart, unreachable off loopback) |
| [#10](https://github.com/QualiaRain/btc-link-paper-trader/pull/10) | Coverage is part of the answer: sample runs record their coverage block (1,648 of 1,800 minutes, 152 missing, computed from the data, not copied from a README), summaries count observation gaps and invalid frames, and the Run view and History cards in both apps show coverage, fetch receipts and those counts | Claude Code | Goldens regenerated with the repo's own generators and the diff inspected (only coverage/count fields, resulting sample market hashes and regenerated Python fixture timestamps changed); new JS, Python and real-Chromium tests for every field, including the legacy "not recorded" path on the committed browser exports; full `scripts/verify.sh` rerun before pushing |
| (branch `claude/inspiring-knuth-15bl7t`, no PR yet) | Exploration protocol and harness for "can any setting of this rule make money after costs?": 13,200 settings, chosen on 2020 to 2023 and checked once on 2023 to 2025, with a fetcher that refuses the range reserved for a held-out test. **Run once on 2026-12-10 (commit `6fbfbc3`): one of five nominees confirmed (below)**. Then a held-out contract for that one setting ([`research/HELDOUT_CONTRACT.md`](../research/HELDOUT_CONTRACT.md)) and its code: a fixed-range fetcher with its own store, a one-look run command, and a one-minute-delay variant of the simulator. **Proposed, not frozen, not run** | Claude Code builder agents; separate Claude Code verifier agents | Synthetic data and the bundled sample only. The fast simulator matched the unmodified engine in every case the verifiers built; no look-ahead and no leakage from the confirmation windows was found; four rounds of independent attack changed the protocol twice before any data (see "Amendments" in [`research/PROTOCOL.md`](../research/PROTOCOL.md)); 253 research tests (one, a full-size dry run, runs only on request), part of `scripts/verify.sh`; the held-out code reviewed by three more reviewer agents, 19 findings fixed |

## Mistakes caught, and how

1. **A biased verdict, caught by an independent critic before merge (#6).**
   - **What happened:** the first report card asked whether the rule's forecast landed closer to the real price than "no change", and assumed a rule with no skill would win half the time. That assumption is false: a forecast that always predicts some move lands closer less than half the time, even with no skill.
   - **How it was caught:** a separate critic agent fed the engine 40 pure random walks, where no rule can have skill. All 80 grades came out "worse".
   - **The fix:** grade the direction call instead; a rule with no skill scores 50% there. A random-walk control test now fails on the old version (`{"worse":40}`) and passes on the new one. The sample verdict changed from "worse than no change" to "no clear skill".
   - Grade: **Measured.**
2. **A value read mid-update.**
   - **What happened:** a browser check read the account value while the page was still drawing ($996.67 against the expected $997.58).
   - **The fix:** re-reading after the page settled gave $997.58, matching the earlier report. Later checks wait for the page to settle.
   - Grade: **Measured.**
3. **A rewrite parked too early.**
   - **What happened:** the Python/TypeScript rewrite (#4) was closed as "no visible benefit" before the operator mentioned that it had been requested.
   - **The fix:** the PR was reopened the same day and nothing was lost. It was brought up to date and its port verified.
   - **The lesson:** ask who a piece of work is for before judging its value.
4. **Legacy-import gaps, tightened by a second agent (#4).**
   - **What happened:** after the Python port, Codex independently reviewed it and narrowed when old saved runs may omit the new summary fields.
   - **The fix:** omission of risk/interest fields is restricted by the legacy config and neutral-state checks.
     Report-card and later coverage counts have no config-era marker; their all-or-none omission rule does not prove
     a record's age. See [Data coverage](BACKEND_MIGRATION.md#data-coverage) for the current compatibility limit.
   - Grade: **Self-reported** by Codex; CI green on that commit (**Measured**).
5. **Coverage reconciliation caught a root-app snapshot regression (#10).**
   - Opening an old snapshot recalculated omitted gap/invalid-frame counts; exporting it silently added those counts.
   - The correction preserves the saved summary for read-only coverage display and the saved record for export.
     New real-Chromium tests exercise the three unchanged legacy fixtures, reload and export, plus a new sample run
     whose recorded zero counts remain zero. The legacy snapshot assertions failed before the correction.
   - Additional failing checks exposed off-minute sample observations producing impossible coverage and incomplete
     imported coverage crashing the TypeScript formatter. Narrow guards reject invalid sample timestamps and render
     unavailable imported counts as "not recorded". Existing assertions and goldens remain intact.
   - Grade: **Measured** for the regression checks; the independent reviewer also compared the changed goldens and
     existing assertions. These checks establish engineering behavior, not predictive skill.

6. **A test that passed far too often, then a description of the fix that was too kind (research protocol).**
   - **What happened:** the first exploration protocol judged the best of thousands of settings with a resampling test. On simulated returns with nothing to find, it declared a find in up to 61% of studies against a stated 5%. The amended protocol then described the replacement as "up to about twice too lenient".
   - **How it was caught:** both times by an independent verifier agent simulating returns with no skill in them. The measurement that followed showed that whenever windows depend on each other every test passes too often: up to three and a half times its level when each window leans on the one before, and about five to thirteen times at confirmation when good and bad months come in streaks. No simple substitute repaired this on 24 windows, and "confirmed" could mean no more than being invested while prices rose.
   - **The fix:** two amendments, both before any exploration data existed in the environment. The limit ("Dependence between windows") is now stated in the protocol in bold, a reading stands beside every label ("more than a share of buy-and-hold: yes or no"), and the protocol's tables are written from a committed measurement so they cannot drift from it. A further verifier then held the prose against that measurement; it found a wrong unit and three smaller inaccuracies, corrected the same day.
   - **The lesson:** a description of a test is itself a claim and needs its own verifier.
   - Grade: **Measured** on simulated data only (`node research/calibration.mjs`, recorded in `research/calibration.json`; a verifier reproduced it with the committed code and agreed within sampling error with generators of its own). The substitutes that were tried are **Self-reported** (a scratch measurement).
7. **A study that accepted missing data (research harness).**
   - **What happened:** the first build ran on a candle store holding 6 of 69 months and reported nominees with "Deviations: none". After that was fixed, a store whose months were all present but empty still passed.
   - **How it was caught:** verifier agents built damaged stores and ran the study on them.
   - **The fix:** the study refuses a store unless every month is present, holds rows and is vouched for by its request receipts. An override is printed as the first line of the results.
   - Grade: **Measured** (the tests for each refusal fail without the check).

8. **A held-out run that could be repeated, and a test that fetched held-out candles (held-out code).**
   - **What happened:** the first build of the held-out run command could be run a second time after deleting its output folder, accepted an uncommitted (backdated) publication time and a half-filled freeze record, and lost the trace of a fetch made before publication when a month was fetched again. Separately, its refusal tests called the real fetcher with nothing to stop it if a refusal broke: a reviewer's mutation test broke one, and the test fetched real held-out candles into a temporary directory, which the reviewer deleted unopened.
   - **How it was caught:** three independent reviewer agents attacked the code (data boundary, run integrity, numbers), each finding checked by a fourth that tried to refute it; 19 of them were confirmed.
   - **The fix:** the run refuses on any label already on record (in the file or anywhere in the history), on uncommitted record or publication lines, on an unfrozen or incomplete record, and on files hidden from git; the held-out fetch keeps an append-only attempt log that the run checks; the record now holds every derived run in full, the deviations and the evidence grade; the tests run with the network blocked. The accidental fetch is recorded in the contract for J to accept or reject.
   - Grade: **Measured** for the fixes (a test for each); **Self-reported** for what the reviewer did with the fetched files.

## What the results say

- **Bundled sample, about 30 hours of real Coinbase minute data, default 7-minute trend rule:**
  - The paper account ended at $997.58 (−0.24%) after 34 fills.
  - Buying and holding half BTC and half LINK ended at $1,021.14.
  - Grade: **Measured.**
- **Forecast skill:** direction was called right in 116 of 235 BTC forecasts (49%) and 117 of 221 LINK forecasts (53%). Neither differs from a coin flip. This much data can only detect an edge larger than about ±6–7 points. Grade: **Measured.**
- **Exploration study, Coinbase minute candles 2020-01 to 2025-09, 13,200 settings chosen on 2020 to 2023 and checked once on 2023 to 2025** ([`research/RESULTS.md`](../research/RESULTS.md)):
  - The app's default rule lost on average 64% of the account per 28-day window and never had a winning window.
  - Of five nominees, four were not confirmed, the app's own rule (best-tuned) among them. One, `R-h5-l10-b160-s0` (the rule with its forecast reversed: buy after a fall of about 3.4% in ten minutes, sell five minutes later), was confirmed and cost-robust, with more than a share of buy-and-hold: mean +0.835% per 28-day window over 24 confirmation windows, confirmation p 0.005 against 0.01.
  - Holding half BTC and half LINK averaged +5.46% per window over the same windows and did not pass the same test (p 0.10).
  - Grade: **Measured.** Exploration, not evidence: the protocol measured that its tests pass several times more often than their stated level when good and bad months come in streaks, and the modeled costs are flat while this rule trades only in sharp falls. It justifies one held-out test of that setting, which has not been run.
- **Costs:** a typical 7-minute BTC move in the sample is about 3 basis points, while one round trip costs about 14 at the default costs. This rule cannot clear its costs at this horizon whatever its accuracy. Grade: **Measured** (independent critic); the conclusion is **Inferred**.

## Not claimed

- **No trading edge.** One 30-hour window proves nothing either way, and repeatedly tuning settings on the same data would overfit them. The exploration study's one confirmed setting is a reason for a held-out test, not a finding; the held-out contract and its code are written, and it has not been frozen or run. Even its best label would justify only a forward paper test, never real money.
- **No held-out result.** No candle from 2025-09-30 on has been fetched, read or simulated by the research code. See [research/README.md](../research/README.md).
- **Paper fills are not real fills.** Replay bid/ask is modeled from candle closes with an assumed spread. Latency, queue position, market impact, taxes and funding are not modeled.
- **Live mode is unexercised end to end.** Live polling was tested only with fixtures. The only requests to the live exchange so far were the research fetcher's, for historical candles.
- **The Python/TypeScript version is local only.** It has no hosting, authentication or rate limits, listens on 127.0.0.1, and must not be exposed until those are added.
- **No real money, exchange keys or order endpoints exist anywhere in the code.**

## Reproduce

```sh
npm test                        # JavaScript engine, report card, settle, history and settings tests
npm run test:research           # research harness: simulator vs the engine, fetch guard, statistics, study, held-out code (synthetic data only)
node research/heldout-power.mjs # the held-out contract's power and false-pass tables (exploration returns and simulated returns only)
python3 -m http.server 8080     # then open http://127.0.0.1:8080 and run the included sample
```

For the Python/TypeScript branch, `scripts/verify.sh` runs everything: JS tests, JS-generated goldens, Python parity and API tests, and TypeScript with real-Chromium UI tests.
