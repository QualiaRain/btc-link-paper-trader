# Research: can any setting of this rule make money after costs?

**Status: run on 2026-12-10. The record is [`RESULTS.md`](RESULTS.md) and
[`results/exploration.json`](results/exploration.json).** It is exploration, not evidence. One of the 13,200
settings, `R-h5-l10-b160-s0`, was labelled "confirmed and cost-robust", and the app's default setting lost on every
window it ran on. See "Runs and records" below for how the run was recorded, a second run on another branch, an
independent reproduction, and an accidental fetch of candles from the held-out range.

Simulated cash only. Nothing here places, models or prepares a real order.

## What is here

| File | What it is |
|---|---|
| [`PROTOCOL.md`](PROTOCOL.md) | The rules, fixed before any data: which candles, which 13,200 settings, how a setting is chosen on 2020 to 2023 and checked once on 2023 to 2025, and what a result would and would not establish. Amended three times, each time before any data; every change is listed with its reason at the end. Its text calls the evaluation contract of PR 9 an open draft; that pull request closed without merging on 2026-12-09. The protocol is left as written, because the study record names it by its hash |
| `fetch-candles.mjs`, `dataset.mjs` | Downloads Coinbase one-minute candles for BTC-USD and LINK-USD into `.research-data/` (ignored by git), keeping a receipt for every response. Refuses anything from `2025-09-30T00:00Z` on, with no override: that range is reserved for a held-out test |
| `windows.mjs`, `fastsim.mjs`, `engine-run.mjs`, `holdthrough-oracle.mjs` | The protocol's windows and their preparation, a fast simulator for the search, and the runners that replay every nominee through the app's own `engine.js` |
| `stats.mjs`, `calibration.mjs`, `calibration.json` | The protocol's statistics, and the measurement of how often each test passes when there is nothing to find (the tables in the protocol are written from `calibration.json`) |
| `study.mjs`, `study-worker.mjs`, `settings.mjs`, `report.mjs` | The study command. It writes `research/RESULTS.md` and `research/results/exploration.json` |
| `sample-cost-hurdle.mjs` | A descriptive look at the bundled sample only (below) |
| [`HELDOUT_CONTRACT.md`](HELDOUT_CONTRACT.md) | A 14-window held-out contract for `R-h5-l10-b160-s0`. **Superseded, never frozen or run.** Its code was removed on 2026-12-31 and is in the history at commit `3272bc7`. The text is kept because the diagnostics cite its one-minute delay, which `fastsim.mjs` still carries as an option (tests: `fastsim-delay.test.mjs`) |
| [`HOLDOUT_R.md`](HOLDOUT_R.md) | The decision to stop the held-out test of `R-h5-l10-b160-s0`, and why. No such test was run |
| [`DIAGNOSTICS.md`](DIAGNOSTICS.md), `results/diagnostics.json`, `results/cross-venue.json`, `results/stress-crosscheck.json` | Diagnostics of `R-h5-l10-b160-s0` on the exploration windows, made after the study and before the held-out test was stopped: delay, spreads, fees, decision-grid phase, concentration, and the same trades at Binance closes. Data already seen: not evidence of skill, and no change to the record's label |
| `diagnostics/` | The scripts that make them. `run.mjs` needs the complete candle store and never fetches. `cross-venue.mjs` fetches Binance daily files for the trade dates only, none from 2025-09-30 on. `stress-crosscheck.mjs` compares the record with the output of PR #18, which was closed without merging. `render.mjs` writes the report from the records |
| `zero-volume-rows.mjs` | Counts the store's zero-volume rows, read-only; its output is `results/zero-volume-rows.json` (below) |
| `contract-scorecard.mjs` | Not part of this study: an offline scorecard for forecasts on one-dollar binary contracts, described in the [root README](../README.md#binary-contract-forecast-research-offline). It reads one local file and fetches nothing |
| `*.test.mjs`, `diagnostics/*.test.mjs`, `synthetic.mjs` | The harness's own tests, and the scorecard's: `npm run test:research`. `synthetic.mjs` makes the test markets |

## Run it

Node 22 or later, from the repository root, on a machine that can reach `api.exchange.coinbase.com`.

```sh
node research/fetch-candles.mjs    # once; about 20,300 requests. Stop and restart at will: finished months are kept
node research/study.mjs            # about two minutes on four cores
```

- The download pauses at least 250 ms between requests in each of its two streams (BTC and LINK), so up to about
  eight requests a second overall. A full download took about an hour on 2026-12-12.
- Behind a proxy, Node's built-in `fetch` needs `NODE_USE_ENV_PROXY=1`.
- `study.mjs` refuses to run unless every month from 2020-01 to 2025-09 is present for both assets and the code is
  committed. Each refusal names the option that overrides it, and an override is printed as the first line of the
  results.
- The study looks at the confirmation windows once. A second run does not replace an earlier record unless
  `--overwrite` is given, and then the report says so.
- Read `RESULTS.md` from the top. It says what was run, lists every deviation, and labels each nominee as
  **not confirmed**, **confirmed at default costs** or **confirmed and cost-robust**, with **more than a share of
  buy-and-hold: yes or no** beside it.

## How to read a result

- **Most likely: nothing confirmed.** That would mean none of the 13,200 settings searched was confirmed on those
  windows at those costs. It would not show that no rule could be.
- **Confirmed, buy-and-hold reading "no".** The setting had a positive mean modeled return, and that return cannot
  be told apart from simply holding part of the two assets while they rose. It justifies nothing further.
- **Confirmed, buy-and-hold reading "yes".** A reason to write a held-out contract for that one setting and test it
  on data nobody has looked at. Not a finding by itself: the protocol measures how often its own tests pass with
  nothing to find, and under plausible conditions (good and bad months coming in streaks) that is several times
  more often than their stated level.
- The study has now been run, so every day from 2020-01-01 to 2025-09-29 has been used to choose settings. A later
  contract must not draw its test windows from that range.

## Runs and records

- **The recorded run.** Started 2026-12-10T16:26:15Z on commit `0a2a09f` and merged in PR #13 as `RESULTS.md` and
  `results/exploration.json`. The store had every month from 2020-01 to 2025-09 for both assets, with 20,300
  receipts, all from the exchange.
- **A second run, in `main`'s history but not among its files.** Another session ran the study again at 2026-12-10T17:29:17Z on its own version of
  the harness (commit `61e6be1`, with an earlier text of the protocol). That record is commit `6fbfbc3` on branch
  `claude/inspiring-knuth-15bl7t`. Its record says "Deviations: none". It chose the same five nominees and
  reproduced every shared number exactly. It cannot have changed the nominees, which are chosen on the design windows
  alone. Grade: **Measured** (both records compared on 2026-12-12). Commit `6fbfbc3` has been in `main`'s history
  since PR #19 merged (**Measured**: `git merge-base --is-ancestor 6fbfbc3 origin/main`, 2026-12-31), so deleting
  the branch no longer loses it. The files on `main` are the recorded run's.
- **Independent reproduction.** On 2026-12-12 the candle store was downloaded again from the exchange and the study
  was rerun at `0a2a09f`. Every candle month's SHA-256 and every result matched the committed record. Only download
  times, receipt hashes (which cover each response's raw bytes, so a fresh download changes them), timings, and the
  deviations for the non-default data and output paths differed. Grade: **Measured.**
- **One look.** Both later runs recomputed the confirmation windows, the second run on its own version of the code
  and the 2026-12-12 rerun on the same code with candles downloaded again; both matched every shared number, so
  neither changed what was learned, but the protocol meant the confirmation windows to be looked at once, and both
  are recorded here. Later diagnostic runs also recomputed the confirmation windows: the diagnostics of PR #17
  (`diagnostics/`, report in [`DIAGNOSTICS.md`](DIAGNOSTICS.md)), and the amendment and stress scripts of PR #18.
  PR #18 was closed without merging on 2026-12-31, so its scripts are not on `main`. `HOLDOUT_R.md` also reports a
  check by separate code on 2026-12-30 (**Self-reported**). The scripts of both PRs read the record and write only
  their own output files, so none can change the label (**Inferred** from their code).
- **An accidental fetch from the held-out range, 2026-12-10.** Branch `claude/inspiring-knuth-15bl7t` records it at
  commit `cf6f877`, in `research/HELDOUT_CONTRACT.md` ("A recorded accidental fetch, 2026-12-10"). A reviewer
  agent's mutation test reached the exchange. It fetched real BTC and LINK candles for months 2025-09 through at
  least 2026-06 into a temporary folder. By that agent's own account it opened no candle or receipt, ran no
  simulation and deleted the folder. Grade: **Self-reported.** PR #15's draft rules (commit `c637265`) record the
  same event and say J accepted this exposure on 2026-12-11. That too is an agent's account (**Self-reported**).
  So data from 2025-09-30 on is still reserved for a held-out test, but some of it has been fetched once.
- **Other data inside the held-out range.** The bundled sample, `data/sample.json`, runs from 2026-10-10 10:26 to
  2026-10-11 16:25 UTC (**Measured**, its `periodStart` and `periodEnd`). Earlier reports and the cost table below
  used it. Live mode shows current quotes, so anything seen in it also lies in the range (**Inferred**). So the
  range is not wholly unseen. The draft rules of PR #15 (commit `c637265`) said the same.
- **Zero-volume rows.** The exchange returned a row for every minute, including 1,307 BTC rows and 80,696 LINK rows
  with zero volume. Every one of these is flat: open, high, low and close are equal. They were kept as returned,
  which is what the protocol and the code already did. The PR #13 description says J chose this before the run.
  That is an agent's account, with no earlier record in the repository (**Self-reported**). Because a row came back
  for every minute, the 90% coverage floor never excluded a window.
- **Many zero-volume rows still moved.** 56,511 of the 80,696 LINK rows, and 105 of the 1,307 BTC rows, close at a
  different price from the minute before. So the exchange's price changed in a minute with no trade, and a fill
  priced from such a minute had no trade behind its price. Grade: **Measured** for all the counts in this and the
  bullet above (`node research/zero-volume-rows.mjs` on 2026-12-12, output in
  [`results/zero-volume-rows.json`](results/zero-volume-rows.json); all 138 month files match the SHA-256s in
  `results/exploration.json`). [`DIAGNOSTICS.md`](DIAGNOSTICS.md) (section 8) reports that
  none of the 58 confirmation trades of `R-h5-l10-b160-s0` fills on such a row or has one in its lookback, and
  that 1 of its 490 design trades fills on one (**Measured** there).

## What the bundled sample already says about costs

`node research/sample-cost-hurdle.mjs` reads only `data/sample.json` (about 30 hours, already used by every earlier
report). At the default costs one round trip takes 14 basis points. A typical move over the horizon has to be
larger than that before any direction call can pay.

| Horizon | Whole horizons in the sample | BTC mean move | BTC break-even accuracy | LINK mean move | LINK break-even accuracy |
|---|---|---|---|---|---|
| 1 min | 1,799 | 1.2 bps | none (above 100%) | 4.2 bps | none (above 100%) |
| 5 min | 359 | 2.8 bps | none (above 100%) | 9.2 bps | none (above 100%) |
| 7 min (default) | 257 | 3.3 bps | none (above 100%) | 10.9 bps | none (above 100%) |
| 15 min | 119 | 4.8 bps | none (above 100%) | 16.7 bps | 91.9% |
| 60 min | 29 | 9.2 bps | none (above 100%) | 37.3 bps | 68.8% |
| 420 min | 4 | 14.6 bps | 98.0% | 94.0 bps | 57.5% |
| 1,440 min | 1 | 33.2 bps | 71.1% | 56.1 bps | 62.5% |

- In this sample, at the default seven-minute horizon and at every horizon up to an hour for BTC, the typical
  move is smaller than the cost of trading it. No accuracy makes that pay.
- For BTC, only the two slowest horizons leave any room, and the sample holds four and one of those: it says
  almost nothing about them. For LINK the 15 and 60 minute horizons also leave room on paper, at 91.9% and 68.8%
  accuracy. That is the gap the study is built to fill.
- Grade: **Measured** (the script was rerun on the bundled sample on 2026-12-31 and gave every cell of this
  table; the break-even column is a yardstick that assumes right and wrong calls move the same distance). 30 hours is one short stretch of one
  month.

## How this was checked

Every number below comes from synthetic prices or the bundled sample.

- The fast simulator agrees with the unmodified `engine.js` and with the patched hold-through engine on every case
  two independent verifier agents built, including their own simulators written from the protocol text.
- Replacing every price after a minute changed nothing decided at or before that minute, and scrambling everything
  after the last design minute left the nominees byte-identical.
- The fetcher's range guard held under attack: odd dates, look-alike hosts, flags, environment variables,
  redirects.
- Independent verification found real defects, all before any data: a selection test that passed far too often
  with nothing to find, a table describing the tests that was too optimistic, a study that accepted an incomplete
  candle store, and sentences about the tests that their committed measurement did not support. Each is recorded
  with its fix under "Amendments" in the protocol.

What was not checked before the run: the live exchange, and anything about real prices. The run itself then
downloaded every 2020 to 2025 candle and validated it, and the reproduction above did so again.
