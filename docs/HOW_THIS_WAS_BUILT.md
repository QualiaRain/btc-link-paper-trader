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
| [#8](https://github.com/QualiaRain/btc-link-paper-trader/pull/8) | This page, linked from the README: the operating rules, the change history, the mistakes caught and what the results say | Claude Code | No code changed. Opened as a draft for the owner to read and correct |
| [#4](https://github.com/QualiaRain/btc-link-paper-trader/pull/4) | Python backend + TypeScript frontend (requested), run locally with `scripts/run-local.sh` | Claude Code builders; Codex follow-up | Python must match goldens produced by the JavaScript engine; full suite (JS, Python, TypeScript with real Chromium) rerun independently before each push; GitHub CI; fresh-clone rehearsal of the launcher (sample replay matches, saved run survives a restart, unreachable off loopback) |
| [#10](https://github.com/QualiaRain/btc-link-paper-trader/pull/10) | Coverage is part of the answer: sample runs record their coverage block (1,648 of 1,800 minutes, 152 missing, computed from the data, not copied from a README), summaries count observation gaps and invalid frames, and the Run view and History cards in both apps show coverage, fetch receipts and those counts | Claude Code | Goldens regenerated with the repo's own generators and the diff inspected (only coverage/count fields, resulting sample market hashes and regenerated Python fixture timestamps changed); new JS, Python and real-Chromium tests for every field, including the legacy "not recorded" path on the committed browser exports; full `scripts/verify.sh` rerun before pushing |
| [#11](https://github.com/QualiaRain/btc-link-paper-trader/pull/11) | Research harness and a protocol fixed before any data: search 13,200 settings of the rule on 2020 to 2025 Coinbase candles, choosing on design windows and checking on confirmation windows | Claude Code, with verifier agents | Verifier rounds are recorded in the protocol's amendments (**Self-reported**). Merged 16 seconds after the PR was opened, while CI was still running, on a head its own commit called work in progress, with one research test disclosed as failing. CI then failed for an unrelated reason: GitHub's runner image had moved to Ubuntu 26.04, where the browser tests could not install Chromium (**Measured**, GitHub API) |
| [#12](https://github.com/QualiaRain/btc-link-paper-trader/pull/12) | Harness brought to protocol Amendments 2 and 3; research tests added to `scripts/verify.sh`; CI runner pinned to Ubuntu 24.04 | Claude Code | CI green on the pinned runner, including the research tests (**Measured**, GitHub API) |
| [#13](https://github.com/QualiaRain/btc-link-paper-trader/pull/13) | Record of the study run (`research/RESULTS.md`, `research/results/exploration.json`) | Claude Code | CI green. On 2026-12-12 the store was downloaded again and the study rerun at `0a2a09f`. Every candle month's hash and every result matched (**Measured**). A second run on another branch is disclosed in `research/README.md` |
| [#14](https://github.com/QualiaRain/btc-link-paper-trader/pull/14) | Two corrections to documents: the count of live fetch scenarios (25, not 24), and the cost claim, now limited to moves of the size seen in the bundled sample | Claude Code | The scenario file and its golden were counted and `research/sample-cost-hurdle.mjs` was rerun (**Measured**). No code changed |
| [#16](https://github.com/QualiaRain/btc-link-paper-trader/pull/16) | The exploration run disclosed where the documents still said no study had been run: its two headline results in both READMEs, the first of them also in the app's method note, a second run that is in no file on `main`, the reproduction of 2026-12-12, and a count of the store's zero-volume rows (`research/zero-volume-rows.mjs`, its test and its output) | Claude Code builder; reviewer agents found defects before the merge, each fixed | Every figure was taken from the committed record, and the second run's record was compared with it (**Measured**). `scripts/verify.sh` passed on the branch (**Measured**) |
| [#19](https://github.com/QualiaRain/btc-link-paper-trader/pull/19) | A 14-window held-out contract for `R-h5-l10-b160-s0` ([`research/HELDOUT_CONTRACT.md`](../research/HELDOUT_CONTRACT.md)) and its code: a fixed-range held-out fetch with its own store and data layer (`research/heldout-dataset.mjs`, `research/heldout-fetcher.mjs`), a one-look run command, a one-minute-delay variant of the simulator. All of this code but the delay variant was removed in #23. **Superseded, never frozen or run:** J chose PR #15's 24-window draft on 2026-12-11. The exploration data layer and study are unchanged | Claude Code builder; three rounds of reviewer agents (23, 10 and 19 confirmed findings, all fixed) | Synthetic markets and stores only; the held-out run command has never run on real data. A reviewer's mutation test fetched held-out candles once by accident (see the README) |
| [#15](https://github.com/QualiaRain/btc-link-paper-trader/pull/15) | Decision record: the 24-window held-out test of `R-h5-l10-b160-s0` is stopped ([`research/HOLDOUT_R.md`](../research/HOLDOUT_R.md)). Its draft rules and code stay in the PR's history | J decided; Claude Code wrote it up | Documents only; the test was never run |
| [#17](https://github.com/QualiaRain/btc-link-paper-trader/pull/17) | Diagnostics of `R-h5-l10-b160-s0` after the exploration run ([`research/DIAGNOSTICS.md`](../research/DIAGNOSTICS.md)), with their scripts (`research/diagnostics/`) and records: delay, spreads, fees, decision-grid phase, concentration, and the same trades at Binance closes. Made on data already seen, before the held-out test was stopped. The study, the protocol and the label are unchanged | Claude Code builder; reviewer agents and Codex found defects, each fixed with a test | The run first reproduced the recorded returns of 73 windows exactly (**Measured**, 2026-12-12). The records were not made again after the later script fixes, because the candle store is not in the repository; `research/diagnostics/records.test.mjs` lists the files changed since and why no recorded number depends on them (**Inferred**; comparisons on synthetic markets **Measured**). `scripts/verify.sh` at this PR's final head, with outside network access cut off (**Measured**, 2026-12-31): every suite gave `main`'s results, and the research suite has 67 more tests than `main`. The counts are in the PR |
| [#20](https://github.com/QualiaRain/btc-link-paper-trader/pull/20) | Tests only. `research/heldout.test.mjs` kept its own process and the commands it spawns away from outside hosts, but not the worker threads that `research/test-store.mjs` starts, and a spawned command could pass the dead proxy when the caller's `NO_PROXY` named the host. Both are closed the way `research/heldout-data.test.mjs` already does it. Each gap needed the code under test to break first; no request is known to have gone out. The three files named here were removed with the 14-window code in #23 | Claude Code builder; a separate reviewer agent re-derived both gaps and found two more conditions (how the worker is started, a caller's `NODE_OPTIONS`), each fixed with a test, then passed the rework | Both gaps were reproduced first, the worker one end to end in a copy whose worker had lost its stub: its requests for a reserved month went for the exchange before the fix and for the dead proxy after (**Measured**, 2026-12-31, outside network access cut off throughout). Three tests added; twenty-two ways of breaking the guard each fail one of them (**Measured**). `scripts/verify.sh` gave `main`'s results with three more research tests (**Measured**). The counts and the limits are in the PR |
| [#22](https://github.com/QualiaRain/btc-link-paper-trader/pull/22) | An offline scorecard for forecasts on one-dollar binary contracts (`research/contract-scorecard.mjs`), with a section in the README. It reads one local snapshot and fetches nothing | Codex | Four tests on synthetic rows by the builder; merged without a separate check. Checked after the merge in #24 |
| [#23](https://github.com/QualiaRain/btc-link-paper-trader/pull/23) | The 14-window contract's code is removed at J's request ("remove the old 14-window test code"): its fetch, run and power commands, their data layer, `research/test-store.mjs` and the two test files. The contract text stays, marked superseded, and the one-minute-delay tests moved unchanged to `research/fastsim-delay.test.mjs` | J decided; Claude Code did it | Research and app suites rerun with outside network cut off. Checked after the merge in #24, which added a test for what only the removed tests had covered |
| [#24](https://github.com/QualiaRain/btc-link-paper-trader/pull/24) | A check of #22 and #23 after they merged, with what it found fixed. Seven research commands did nothing and exited 0 when reached through a symbolic link. Most of the scorecard's checks had no test, and its `accuracy` can be read as skill, so it now prints the share of trades that won beside the share that had to win. The removal in #23 had taken with it the only default tests that ran the simulator against the engine far into a long market. Four merged pull requests had no row here, and several statements in the documents had gone stale | Claude Code builder; three separate reviewer agents found the defects and a fourth checked the fixes | Every finding was reproduced before its fix, with outside network access cut off (**Measured**, 2026-12-31). The counts and the limits are in the PR |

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

## What the results say

- **Bundled sample, about 30 hours of real Coinbase minute data, default 7-minute trend rule:**
  - The paper account ended at $997.58 (−0.24%) after 34 fills.
  - Buying and holding half BTC and half LINK ended at $1,021.14.
  - Grade: **Measured.**
- **Forecast skill:** direction was called right in 116 of 235 BTC forecasts (49%) and 117 of 221 LINK forecasts (53%). Neither differs from a coin flip. This much data can only detect an edge larger than about ±6–7 points. Grade: **Measured.**
- **Exploration study, 2020 to 2025 Coinbase minute data ([research/RESULTS.md](../research/RESULTS.md)):** the app's default setting ran on 73 of the 74 28-day windows (window 0 lacks warmup) and lost on every one of them, −64.2% per window on average, with about 3,200 fills per window. That almost all of this loss is costs is **Inferred** from the fill count; the study record has no run without costs. One reversed-forecast setting, `R-h5-l10-b160-s0`, was labelled "confirmed and cost-robust" at the default costs (+0.835% per window, p 0.0050 against 0.0100). It was not significant at 40 bps fees (+0.25%, p 0.12). This is exploration, which justifies writing a held-out test and nothing more. Grade: **Measured** (independently reproduced on 2026-12-12) for every number here; the cost attribution is **Inferred**.
- **Costs:** in this sample, the mean 7-minute BTC move is 3.3 basis points and the median 2.4, while one round trip costs 14 at the default costs. In this sample, on moves of that size the rule cannot clear its costs at this horizon whatever its accuracy, assuming right and wrong calls move about the same distance. Over 2020 to 2025 the moves were larger. The median 7-minute move was 8.7 basis points for BTC and 17.8 for LINK, over 74 windows ([research/RESULTS.md](../research/RESULTS.md), "Cost hurdle"). There, LINK's typical 7-minute move exceeds the round trip, so the cost argument does not hold for LINK outside this sample. BTC's is still below it. Grade: **Measured** (sample figures: independent critic, and `node research/sample-cost-hurdle.mjs` reproduces both; 2020 to 2025 figures: `costHurdle` in `research/results/exploration.json`, recorded on main in commit 91e6823); the conclusion is **Inferred**.

## Not claimed

- **No trading edge.** One 30-hour window proves nothing either way, and repeatedly tuning settings on the same data would overfit them. A held-out test of `R-h5-l10-b160-s0`, the one setting labelled "confirmed and cost-robust", was drafted in [PR #15](https://github.com/QualiaRain/btc-link-paper-trader/pull/15) and stopped by J on 2026-12-30, before it was frozen or run. The reasons are in [`research/HOLDOUT_R.md`](../research/HOLDOUT_R.md). So there is no evidence from new data about this setting, for or against.
- **Paper fills are not real fills.** Replay bid/ask is modeled from candle closes with an assumed spread. Latency, queue position, market impact, taxes and funding are not modeled.
- **Live mode from the cloud is unexercised.** The research downloads have since reached Coinbase's candle endpoint from a cloud session, but live polling has still been tested only with fixtures, not end to end.
- **The Python/TypeScript version is local only.** It has no hosting, authentication or rate limits, listens on 127.0.0.1, and must not be exposed until those are added.
- **No real money, exchange keys or order endpoints exist anywhere in the code.**

## Reproduce

```sh
npm test                        # JavaScript engine, report card, settle, history and settings tests
python3 -m http.server 8080     # then open http://127.0.0.1:8080 and run the included sample
```

`scripts/verify.sh` runs everything: the JavaScript tests, the research tests, the JavaScript-generated goldens, the Python parity and API tests, and TypeScript with real-Chromium UI tests.
