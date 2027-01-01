# Held-out contract: does the reversed five-minute setting make money on untouched data?

> **Status: SUPERSEDED, never frozen, never run; its code was removed on 2026-12-31 at J's request.** The commands and
> files named below (`fetch-heldout.mjs`, `heldout-run.mjs`, `heldout-power.mjs`, `heldout-dataset.mjs`,
> `heldout-fetcher.mjs`, `test-store.mjs` and their tests) are no longer in the repository; they are in its history at
> commit `3272bc7`. The hand-computed cases of the one-minute delay were kept, in `research/fastsim-delay.test.mjs`.
> This text is kept because `research/DIAGNOSTICS.md` cites its one-minute delay. The decision to
> stop testing this setting is in `research/HOLDOUT_R.md`. What follows is the proposal as it stood:
> **PROPOSED, not frozen, not run.** Authorization level: agent proposal (Claude Code, 2026-12-10), written
> at J's request ("draft the test rules") after `research/RESULTS.md` (commit `6fbfbc3`) labelled one setting
> *confirmed and cost-robust; more than a share of buy-and-hold: yes*. That label justifies writing this contract
> and nothing more (`research/PROTOCOL.md`, "What a result would and would not establish").
> This file becomes **FROZEN** only through the Stage A record at the end, with J's explicit approval, published on
> `main` before any held-out candle is fetched for the run. Until then every rule below may still change, and
> nothing in the held-out range may be fetched, read or simulated, apart from the bundled sample
> (`data/sample.json`, inside window H13), which the app and `npm run test:research` read and simulate on.
> Freezing is not a result. Reviewed once by three independent agents (gaming, statistics, implementability) before
> this version, which responds to their 23 confirmed findings; a second review rechecked it and its ten further
> findings are addressed too. On 2026-12-10 J settled the open decisions ("go with your recommendations": bar 0.05,
> H13 excluded, the unknown exposure accepted as stated) and asked for the code, which is now written (Procedure,
> Stage A step 1). This text and that code together are the candidate for S; J's approval of S by its commit hash
> is still to come.

## The question

**H1.** On Coinbase Exchange minute data from 2025-10-01 onward, which no part of the exploration fetched, read or
simulated, the setting `R-h5-l10-b160-s0` has a positive mean return per 28-day window after modeled costs.

The null is a mean return of zero or less. Simulated cash only: no orders, keys, wallets or real-money path exist or
are added, whatever the outcome.

## The setting under test (fixed; a different setting is a different contract)

`R-h5-l10-b160-s0` from `research/results/exploration.json` at commit `6fbfbc3`, exactly as the exploration ran it:
the app's rule with the forecast reversed (`prediction = anchor × exp(−drift)`, `research/PROTOCOL.md`, family R).

In plain words: every 5 minutes it measures the drift from the observation ten rows back to the latest one (normally
ten minutes), flips its sign, and buys an asset only if that reversed forecast clears the round-trip costs plus a
160 bps buffer. The drift is scaled from the elapsed time to 5 minutes, so at default costs that means a fall of
about 3.4% or more over those ten minutes (more when minutes are missing, since the drift is scaled by the elapsed
time). It sells at the next decision, 5 minutes later. In the exploration it made about 2.4 round trips per 28-day
window in the confirmation set (2023 to 2025; 7 of 24 windows had none) and about 10 in the design set (2020 to
2023), where two volatile windows had 144 and 75.

The pinned object, what gets hashed at freeze (fields as `research/fastsim.mjs` `simulate()` reads them; costs as
`research/settings.mjs` `COSTS.default`):

```json
{"setting":{"horizonMs":300000,"lookback":10,"bufferBps":160,"stopLossBps":0,"holdThrough":false,
 "reversal":true,"btcLed":false,"allocationFraction":0.5,"initialCash":1000},
 "costs":{"feeBps":2,"slippageBps":2,"halfSpreadBps":3}}
```

The pinned settings hash is SHA-256 over the UTF-8 bytes inside the JSON fence above: from the first `{` through
the LF after the final `}`, excluding the fence lines, with LF line endings and no reserialization. The engine
constants the protocol fixes (`maxQuoteAgeMs`, `maxOutcomeLatenessMs` 30,000, no drawdown or daily-loss limit, no
cash yield) stay fixed.

**The run reads the setting from here and nowhere else.** S's run command (`research/heldout-run.mjs`) reads the
setting and costs from the JSON fence of S's `research/HELDOUT_CONTRACT.md`, recomputes the hash, and refuses to run
unless the hash equals the Stage A record and the fields equal the `R-h5-l10-b160-s0` nominee in
`research/results/exploration.json` (apart from `id`, `family` and `grid`, and with the `simulate()` defaults
`allocationFraction` 0.5 and `initialCash` 1000) and `COSTS.default`. It reads the pinned hash from the checked-out
Stage A record and the publication time from `research/HELDOUT_RESULTS.md`, and writes the hash, the publication
time and the setting it simulated into its result. The other runs are derived from the fence by one change each and
nothing else: costs with `feeBps` 10, costs with `feeBps` 40, the one-minute-delay variant, and `reversal` false
(`P-h5-l10-b160-s0`). The result records each derived setting and its costs.

## Data

- **Source:** Coinbase Exchange public completed one-minute candles for BTC-USD and LINK-USD, the app's and the
  exploration's source, with a receipt per response (URL, receive time, HTTP date, SHA-256 of the raw body, row
  count), as `research/heldout-fetcher.mjs` keeps them. Missing minutes are never filled.
- **Held-out range:** candle buckets from `2025-09-30T00:00:00Z` up to, but not including, `2026-11-25T00:00:00Z`.
  The day `2025-09-30` is the deliberate gap the protocol left. Its buckets serve only as warmup, except its last
  (bucket start 23:59): candles are stamped with their close time, so that bucket's close at `2025-10-01T00:00Z` is
  H0's first scored minute. The run keeps each asset's rows from the 60 minutes before the first scored minute
  (`max(60, 2 × lookback + 10)` with lookback 10) and refuses a window only if an asset has fewer than
  `lookback + 1` = 11 rows in that span (`research/fastsim.mjs` `refusal()`, PROTOCOL.md Reading 1), so only closes
  from `2025-09-30T23:00Z` on are read. No held-out bucket overlaps the exploration, whose last close,
  `2025-09-30T00:00Z`, is the bucket that starts at `2025-09-29T23:59Z`.
- **A separate store and command.** The held-out store is a new directory (`.heldout-data/`, git-ignored), never
  `.research-data/`. It is written by a command whose range is fixed in code to exactly the range above, with no
  option to change it. The held-out code has a data layer of its own, `research/heldout-dataset.mjs` and
  `research/heldout-fetcher.mjs`, which define two frozen ranges, `EXPLORATION` (kept for their tests and test
  stores) and `HELDOUT`, each with its own bounds, store directory and manifest format, so a store of one range is
  refused when read as the other. The exploration's own data layer, `research/dataset.mjs` and
  `research/fetch-candles.mjs`, which the study reads, is untouched: it is not range-aware and refuses every bucket at
  or after `2025-09-30T00:00:00Z`, as its own tests show. The held-out fetch command is `research/fetch-heldout.mjs`
  (`fetchRange(HELDOUT)` of `research/heldout-fetcher.mjs`, which has no command line); it has no range option and
  refuses the exploration store as a directory. Nothing after `2026-11-25T00:00:00Z` is fetched.
- **The store must be complete** or the run is INVALID: for both assets, every month from 2025-09 to 2026-11 has a
  manifest entry stored for exactly that month clipped to [`2025-09-30T00:00Z`, `2026-11-25T00:00Z`), holds at least
  one row, and has receipts from the exchange covering it (the checks of `research/heldout-dataset.mjs`
  `monthShortfall`, with these bounds in place of the exploration's). No `--allow-incomplete-store` override exists for this run.
- **Fetched once.** Fetch attempts and retries are allowed only before the run command starts, and every attempt's
  receipts are kept: besides each month's receipts file (replaced when a month is fetched again), the held-out fetch
  appends every answer and every failed attempt to an attempt log in the store (`attempts/<run start>-<pid>.jsonl`,
  never rewritten), so an earlier fetch leaves a trace a later one cannot remove. The run command records the
  SHA-256 of the store's manifest and of every attempt log before it computes any return and reads only that store.
  Every bound receipt and every logged answer must have a `receivedAt` and an HTTP `Date` later than the publication
  time saved after Stage A (Procedure, step 3). Failed attempts, retried requests, months with empty answers or
  without their last candle, and a store with no attempt log are recorded as deviations; they decide nothing.

## Windows (all of them; nothing is drawn)

Fourteen consecutive 28-day windows: every complete window from `2025-10-01` to `2026-11-25` except one. Window `w`
scores minute closes from `2025-10-01T00:00Z + 28w days` through 23:59 of its 28th day, the same shape as the
exploration's windows. There is no seed and no picker, and the list cannot be extended under this contract: a
longer test is a new contract on data after `2026-11-25`.

| Window | First day | Last minute | Used |
|---|---|---|---|
| H0 | 2025-10-01 | 2025-10-28 23:59 | yes |
| H1 | 2025-10-29 | 2025-11-25 23:59 | yes |
| H2 | 2025-11-26 | 2025-12-23 23:59 | yes |
| H3 | 2025-12-24 | 2026-01-20 23:59 | yes |
| H4 | 2026-01-21 | 2026-02-17 23:59 | yes |
| H5 | 2026-02-18 | 2026-03-17 23:59 | yes |
| H6 | 2026-03-18 | 2026-04-14 23:59 | yes |
| H7 | 2026-04-15 | 2026-05-12 23:59 | yes |
| H8 | 2026-05-13 | 2026-06-09 23:59 | yes |
| H9 | 2026-06-10 | 2026-07-07 23:59 | yes |
| H10 | 2026-07-08 | 2026-08-04 23:59 | yes |
| H11 | 2026-08-05 | 2026-09-01 23:59 | yes |
| H12 | 2026-09-02 | 2026-09-29 23:59 | yes |
| H13 | 2026-09-30 | 2026-10-27 23:59 | **no: excluded as already seen** |
| H14 | 2026-10-28 | 2026-11-24 23:59 | yes |

- **Each window is one independent run from $1,000**, scored from the first to the last minute observed for both
  assets, exactly as the exploration ran its windows (`research/windows.mjs` `prepareWindow`, PROTOCOL.md
  "Windows").
- **Coverage floor:** a window is invalid if fewer than 90% of its expected minutes are observed for **both**
  assets (shared minutes ÷ 40,320), the protocol's own measure. It is also invalid if the run is refused for lack
  of warmup (above). An invalid window is listed and **never replaced**, and performance is never a reason to drop
  one.
- **Layout:** every series this contract passes to `research/stats.mjs` is a 15-slot array in window order H0 to
  H14. H13 and every invalid window hold NaN in their own slot and pair with nothing (PROTOCOL.md Reading 7), so
  H12 and H14 are never an adjacent pair. "Dropped" in this file always means NaN in its slot, never removed.
- **At least 12 valid windows are needed**; with fewer the run is INVALID.

### Excluded as already seen

- **H13**, because it contains the app's bundled sample (`data/sample.json`, 2026-10-10 10:26 to 2026-10-11 16:25
  UTC), which agents and J have looked at, and on which the research tests (`research/fastsim.test.mjs` among
  others) simulate random settings of family R. This setting was not chosen on it, but its family has been run on
  it.
- **Everything before `2025-09-30`**: used by the exploration to choose and confirm the setting.
- **Unknown exposure, stated rather than resolved.** The app shows live and replayed prices; its replay accepts any
  completed range of up to 31 days, so held-out windows can be fetched and simulated outside this procedure. Anyone,
  J included, may have watched BTC or LINK during the held-out range, and nobody can show that no one did. The
  drafting agent and any reviewer agents also have training-data exposure to publicly reported market events up to
  their knowledge cutoffs (for this draft, about June 2026, roughly H0 to H8; for example the liquidation crash of
  10 to 11 October 2025 falls in H0). That exposure cannot be removed. It did not touch the setting, which
  `exploration.json` at `6fbfbc3` fixes, and it is why the windows, bar and exclusions here are fixed by mechanical
  rules, not by judgment. A held-out date may be excluded for exposure only if a repository file, commit or saved
  run made before S documents a prior look at it; then the whole window holding it is dropped and S lists it. No
  date may be excluded from recollection or from knowledge of public market events.
- **What can be shown** is only that S and F were published on `main`, at a GitHub-recorded time, before the
  recorded held-out fetch, whose receipts are all later. It cannot show that nobody fetched or simulated held-out
  data by other means.
- **A recorded accidental fetch, 2026-12-10.** While reviewing the code for this contract, a reviewer agent ran the
  tests on a deliberately broken copy of the code (a mutation test, in a scratch directory). The break let one
  refusal test reach the exchange, and it fetched real held-out candles for both assets, months 2025-09 through at
  least 2026-06, into a temporary directory. By its own report the agent listed only file names and sizes, did not
  open any candle or receipt, stopped the process and deleted the directory; no simulation ran on those rows and no
  copy remains (a search of this environment found no held-out store from the exchange). Grade: **Self-reported**
  by that agent; the deletion and the search were checked by the builder. The setting, windows, bar and labels were
  already fixed in commits before it (`8998220` to `9e46bc7`), and nothing was changed because of it. The tests that
  allowed it now run with the network blocked in-process and with a dead proxy for spawned commands, so a broken
  refusal fails its test instead of fetching. J accepts or rejects this exposure in Stage A.

## The test (one hypothesis, one look)

For the setting, at default costs:

- `r` = each valid window's return in percent (`returnPct`), from the code path the exploration used: `simulate()`
  in `research/fastsim.mjs`, laid out as above.
- **Exact check.** Every window above the coverage floor is checked at default costs, and only at default costs,
  against the unmodified engine fed the history the rule reads (`research/engine-run.mjs`; `research/study.mjs`
  `compareExact`): final values must agree within 1e-9 relative, fill counts exactly, and a window refused for the
  setting must be refused by both. Any disagreement makes the run INVALID. The `feeBps` 10, `feeBps` 40,
  one-minute-delay and sign-check runs are not engine-checked.
- **Confirmation p-value:** `confirmationP(r).p` from `research/stats.mjs` on the 15-slot array, with 10,000
  resamples and seed 20261118. It tests the protocol's score T = t × sqrt((1 − a)/(1 + a)), where t is the
  one-sample t statistic of the valid entries and a is their lag-1 autocorrelation in slot order, floored at 0:
  positive autocorrelation lowers T and raises p. p is the larger of the one-sided Student t tail at T (n − 1
  degrees of freedom) and the studentized-resample p-value against T. Neither part uses the plain t. This is
  exactly the exploration's confirmation calculation, with one hypothesis instead of five.
- **Bar: mean of the valid entries above 0 and p < 0.05.** "The bar" below means 0.05 (settled by J on 2026-12-10).
  One pre-registered setting, so no division by a count of nominees. A mean of exactly 0 is not above 0, and a p of
  exactly 0.05 is not below the bar.

### Two robustness checks, fixed now

Each uses the same 15-slot layout and valid windows and is decided by its mean alone (no further p-value):

1. **Higher fee:** rerun with `feeBps` 10 (`COSTS.fee10`, about 30 bps per round trip). Passes if the mean return
   is above 0.
2. **One-minute delay:** this prices the fact that the minute whose close triggers a trade cannot itself be traded
   at. At decision frame `i` the buy tests are computed exactly as now, from the same data. The decision's trades
   are executed at the fill frame, the first shared minute after frame `i` (the next entry of `prepared.times`,
   whatever the gap): sell every held asset; then set the budget to cash × `allocationFraction`, using the cash
   after those sells (sizing happens at execution, not at decision); then buy BTC and then LINK, all at the fill
   frame's quotes (the same close-based bid and ask, slippage and fee). If the fill frame is the window's last
   frame, or is at or after the next decision frame, the delayed trades are not made: positions stay as they are
   until that frame's own decision or the final close-out, which stays on the window's last frame. Passes if the
   mean return at default costs is above 0. It is `simulate(..., {delayed: true})` in `research/fastsim.mjs`, not an
   engine rule and not engine-checked, and its answer sheet is hand-computed cases in `research/heldout.test.mjs`:
   two consecutive buy decisions (where sizing at the decision frame would give a different answer), a gap that
   makes the fill frame the next decision frame, and a decision on the frame before the last.

### Labels

INVALID is decided first and overrides every other label. Otherwise exactly one of the other three applies.

| Label | When |
|---|---|
| **INVALID** | decided by S's run command itself, on these causes and no others: an earlier run that started (it left `research/heldout/started.json`, readable or not, or its half-written `.tmp`) and did not finish; the store is incomplete, or its manifest or an attempt log differs at the end from the one recorded at the run's start; a bound receipt or logged answer whose `receivedAt` or HTTP `Date` is not later than the saved publication time; fewer than 12 valid windows; a failed exact check; the run stopping with an error before it writes its record (the record is then written with this cause) |
| **PASSED AND ROBUST** | mean above 0, confirmation p below the bar, and both robustness checks pass |
| **PASSED AT DEFAULT COSTS ONLY** | mean above 0 and p below the bar, and at least one robustness check fails; which one is named |
| **NOT PASSED** | the mean is not above 0 or p is not below the bar |

**Refused before the run starts.** The run command first checks, without reading the held-out store's candles or
receipts: that the contract's status is FROZEN and the Stage A record is filled in (approval, scope, S, freeze time,
settings hash); that the fence's hash equals the record's and its fields equal the nominee's; that
`research/HELDOUT_RESULTS.md` starts with the two saved lines (step 3 of Stage A) and the run-by time has not
passed; that the contract and the results file are the committed ones (no uncommitted change), S is an ancestor of
the checked-out commit, the tracked files equal S's outside the contract, the results file and `research/heldout/`,
no tracked file is marked assume-unchanged or skip-worktree, and no untracked file exists (only the committed
`.gitignore` files hide one); that no result is on record (a label in the results file, `research/heldout/`
tracked or anywhere in the history, a label in any earlier version of the results file, or a `result.json`); and
that a held-out store exists in its directory and is not the exploration store.
If any check fails it stops with every reason and writes nothing: the held-out data has not been read, so no run has
happened. A run-by time that has passed means NOT RUN (Stop conditions). Only after these checks does it write
`research/heldout/started.json` and read the store.

Beside every label, wherever it is printed, stands the **buy-and-hold reading**: `buyAndHoldReading(r, b)` in
`research/stats.mjs` (default resamples and seed) with `b` the comparison account's return in the same layout.
It is **more than a share of buy-and-hold: yes** if and only if at least 12 windows are valid for both `r` and `b`,
the intercept is above 0 and the reading's p is below the bar (one setting, so no division); otherwise **no**. This
replaces the protocol's 20-window minimum, which fourteen windows cannot meet. *No* means the setting's held-out
return cannot be told apart from holding the fraction `slope` of the comparison account. The reading does not
change the label.

Every label, the reading and every deviation are reported with the same prominence, in
`research/HELDOUT_RESULTS.md` and in `docs/HOW_THIS_WAS_BUILT.md`, with the evidence grade.

## Reported, not deciding

- Per window: `r`, buy-and-hold return, fills, fees, time in market, maximum drawdown, coverage, and the same at
  `feeBps` 10, `feeBps` 40 and with the one-minute delay.
- The mean with the two best windows removed, and the share of the total gain from the best two. In the
  exploration's confirmation set, removing the two best windows took the mean from +0.835% to about +0.50%.
- The comparison account's own row, as in the exploration.
- The same setting without the reversal (`P-h5-l10-b160-s0`), as a sign check: if the effect is reversal after
  sharp falls, the unreversed rule should not also make money.
- Lags 1 to 4 of the autocorrelation of `r` (lag 1 already enters the score above). Every p-value here assumes the
  windows are independent; the protocol measured that tests pass too often when they are not (PROTOCOL.md,
  "Independent windows", and the table below).

## How strong this test is (read before freezing)

Measured by `node research/heldout-power.mjs`: 2,000 simulated held-out runs per line, each 14 scored windows in
the 15-slot layout, decided by the rule above with 10,000 resamples per p-value. No held-out data is read.

**Power**, resampling this setting's own valid exploration windows (24 confirmation, 49 design), shifted to a true
mean:

| If the true mean per window is | Passes at bar 0.05 | at bar 0.025 |
|---|---|---|
| 0, windows independent and shaped like the confirmation set (right-skewed) | 1.5% | 0.6% |
| +0.835% (the confirmation set's mean), confirmation-set shape | 70% | 48% |
| +0.42% (half of that), confirmation-set shape | 17% | 7% |
| +0.835%, the design set's wider shape | 12% | 5% |

**False passes with no skill at all**, the protocol's calibration shapes (`research/calibration.mjs`):

| No-skill window returns | bar 0.05 | bar 0.025 |
|---|---|---|
| Independent, bell-shaped | 3.3% | 1.4% |
| Independent, right-skewed (+0.95) / left-skewed (−0.95) / left-skewed (−1.75) | 2.5% / 4.7% / 6.5% | 1.1% / 2.5% / 3.4% |
| Half the windows without a trade | 4.8% | 2.0% |
| Runs (lag-1 autocorrelation 0.2), bell-shaped / left-skewed (−0.95) / (−1.75) | 5.0% / 7.7% / 9.6% | 2.6% / 4.0% / 6.3% |
| Regimes: good and bad stretches of several windows (measured at `cf6f877`) | 10.2% | 7.2% |
| Regimes: calm windows with small gains, turbulent windows with large losses (measured at `cf6f877`) | 23.3% | 15.1% |

The two regime rows were measured with `research/calibration.mjs` as it stood at commit `cf6f877`. After Amendment 3
the calibration on `main` no longer offers those shapes to `simulatedReturns`, so `node research/heldout-power.mjs`
reproduces every other row of both tables exactly and not those two.

What this means:

- If the windows are independent, a pass is unlikely to come from luck alone: about 1 in 15 at worst (6.5%, strongly
  left-skewed windows). If returns come in regimes, which is plausible for a rule that trades only in sharp falls,
  luck alone passes far more often, up to about 1 in 4 in the calm/turbulent shape. A pass is a reason for the next
  step below, never a finding on its own.
- A fail says little. If the effect is real but smaller or noisier than in 2023 to 2025, this test will usually miss
  it. The exploration's winner also shrank from the design set (+1.81%) to the confirmation set (+0.835%), the usual
  sign that a search's winner is partly luck, so a further shrink is likely.

## Why it might fail even if nothing is wrong with the test

- **Crash-time costs are not modeled.** The rule only trades during sharp falls, when real spreads widen and fills
  slip far more than the flat 2 bps slippage and 3 bps half-spread assumed. At `feeBps` 40 the exploration's
  confirmation mean fell from +0.835% to +0.249%.
- **The result depends on the buffer value.** On the design set its 80 bps buffer neighbour scored T 0.50 against
  its own 3.76. Its 320 bps neighbour scored 0, but that setting can never buy: the engine caps the drift at 3% per
  horizon, so the expected net ratio is at most about 1.029, short of the 1.032 a 320 bps buffer needs, and that 0
  is no evidence either way. Its lookback neighbours scored 2.60 (lookback 7) and 3.48 (lookback 15): the result
  holds across lookbacks but not across buffers.
- **Few trades.** About 2.4 round trips per 28-day window in the confirmation set; several windows have none and
  score exactly 0.
- Every p-value assumes independent windows (above).

## What each outcome would and would not establish

- **PASSED AND ROBUST** establishes only that this one setting, fixed in advance, had a positive mean modeled
  return on its valid held-out windows (at least 12 of the fourteen; any dropped windows listed), subject to the
  unknown exposure stated above, at these cost assumptions, and kept it with a higher fee and a one-minute delay.
  It would justify, at most, a **forward paper test**: the app running this setting in paper mode on live data, with
  its own contract written first. It is not a trading edge, not executable fills, not future profit, and never a
  reason to add a real-money path, which J's rules forbid.
- **PASSED AT DEFAULT COSTS ONLY** says the profit depends on the cost model being right in exactly the conditions
  where it is least likely to be right. It justifies nothing further.
- **NOT PASSED** says the setting was not confirmed on these windows. It does not show the effect is absent (see the
  power table). The search does not resume on held-out data: any other setting needs new untouched data.
- **INVALID** is reported as such, with the label the run computed if it got that far.
- **NOT RUN** (see Stop conditions) is reported as prominently as any label.

## Procedure

### Stage A: before any held-out candle is fetched for the run

1. Write and commit, as specification **S**: this file with its open decisions settled; the fixed-range held-out
   fetch command (`research/fetch-heldout.mjs`); the run command (`research/heldout-run.mjs`, which reads the
   setting from the fence, as above); the one-minute-delay variant (`research/fastsim.mjs`); tests of all three on
   synthetic data (`research/heldout.test.mjs`, with `research/synthetic.mjs` and `research/test-store.mjs`),
   including tests that the command refuses any range but the fixed one and refuses `.research-data/`, that the
   exploration's code still refuses held-out buckets, that the 15-slot layout gives a different p from a compacted
   14-value array on a fixture where they disagree, and that the settings hash recomputes. `npm run test:research`
   and `scripts/verify.sh` pass at S.
2. J approves S explicitly, by its full commit hash. Approving S also authorizes Stage B: J may decline to approve
   S, but cannot approve it with Stage B withheld.
3. In a later commit **F**, fill only the Stage A record below and set the status to FROZEN. Publish S and F on
   `main` (a merged pull request) before any held-out fetch for the run. F cannot contain its own hash or its own
   merge time. After the merge, the step-4 reviewer reads the GitHub-recorded time of the publication (the pull
   request's merge time, or the push event time from the GitHub API), which commit authors cannot set, and saves it,
   with the run-by date (14 days later), as the first lines of `research/HELDOUT_RESULTS.md`, committed on `main`
   before any held-out fetch. A commit date, a branch push or a self-written time is not evidence. The two lines are
   exactly `Publication time (GitHub-recorded): <time>` and `Run by: <time>`, each time in UTC as ISO 8601 ending in
   `Z` (for example `2026-12-20T15:04:05Z`), the second exactly 14 days after the first.
4. A reviewer that did not write S checks: the settings hash recomputes from S; S and F are reachable from `main`
   with the saved publication time; F changes only the record and status; no held-out store exists in this
   environment at F's time.

### Stage B: run once, by the run-by date

1. Check out the commit on `main` that holds F and the saved publication time. Outside
   `research/HELDOUT_CONTRACT.md`, `research/HELDOUT_RESULTS.md` and `research/heldout/` its tracked files must
   equal S's (`git diff --quiet <S> -- . ':!research/HELDOUT_CONTRACT.md' ':!research/HELDOUT_RESULTS.md'
   ':!research/heldout'`), and no untracked file may exist; the run command checks both before it starts. Fetch the
   held-out range with S's command, `node research/fetch-heldout.mjs` from the repository root; keep every attempt's
   receipts (Data, "Fetched once").
2. Run S's run command once, `node research/heldout-run.mjs` from the repository root. It records the store's
   manifest and attempt-log hashes first, then writes `research/heldout/result.json` and
   `research/HELDOUT_RESULTS.md` with the label, the buy-and-hold reading, every reported figure (each derived run's
   return, fills, fees, time in market and drawdown per window), each derived setting and its costs, S and the
   checked-out commit, the settings hash, the store's hashes, every deviation and the evidence grade.
3. A reviewer that did not write the run code recomputes the label and the buy-and-hold reading from the saved
   per-window returns, and checks that the settings hash in the result equals the Stage A record.
4. Commit the result whatever it says, and add it to `docs/HOW_THIS_WAS_BUILT.md` with its evidence grade.

Neither stage is enforced by the repository's tests alone; the record and the commit history are what a reviewer
checks.

## Stop conditions and amendments

- Before freeze: anything here may change, and every change is a commit.
- After freeze, S's run command decides INVALID on the causes in the Labels table and on nothing else. Any other
  irregularity (any other receipt field, a retry, a bug found later) is recorded as a deviation beside the computed
  label; the label stands and is published. A correction cannot make a run valid, or invalid, after the fact.
- **Windows H0 to H14 are never run again** for this setting, under this or any later contract, whatever the
  outcome, INVALID included. Fixing code, changing a rule or rerunning is a new contract on data after
  `2026-11-25`.
- **NOT RUN.** If Stage B has not completed and been committed by the run-by date (at most 14 days after F's
  publication), `research/HELDOUT_RESULTS.md` and `docs/HOW_THIS_WAS_BUILT.md` report the contract as NOT RUN, with
  the reason. Deciding not to run after the freeze counts as NOT RUN: never a silent withdrawal, and this setting
  cannot then be tested on these windows.
- No settings exploration on held-out data, ever.

## Decisions (settled by J on 2026-12-10, "go with your recommendations")

1. **Bar:** p < 0.05: one pre-registered hypothesis, 70% power at the confirmation-set effect. (The alternative was
   0.025: 48% power, roughly half the false passes with independent windows, about a third fewer under regimes.)
2. **H13:** excluded. (Including it would have meant scoring a window on which R-family settings were already
   simulated during testing.)
3. **Exposure:** the unknown exposure is accepted as stated. No repository file, commit or saved run documents a
   prior look at any held-out date, so no window is dropped under the documented-prior-look rule. The accidental
   fetch of 2026-12-10 (Excluded as already seen) happened after this decision and is J's to accept in Stage A.
4. **Still open: approval.** J approves S by its commit hash, which also authorizes the run (Stage A step 2), and
   publication of S and F on `main`.

## Stage A freeze record (empty until J approves)

```text
Approved by:          J, at <UTC time>, in <reference>
Authorization scope:  approve S, which authorizes Stage B
Specification S:      <full commit hash>
Freeze recorded at:   <UTC time; this block is committed later as F>
Pinned settings hash: <sha256 of S's JSON fence bytes, rule above>
Windows:              H0-H12, H14 (H13 excluded as already seen); none dropped under the exposure rule
Bar:                  mean > 0 and confirmation p < 0.05; at least 12 valid windows
Exposure:             accepted as stated by J on 2026-12-10; accidental fetch of 2026-12-10: <J accepts or not>
Held-out store:       none in this environment at F (checked by: <reviewer>)
Publication:          <pull request of S and F; its GitHub-recorded merge time is saved after the merge by the
                      Stage A reviewer in research/HELDOUT_RESULTS.md, not here>
Run by:               14 days after that saved publication time
```

## Stage B evidence record (template; kept in research/HELDOUT_RESULTS.md, not here)

```text
Specification S / freeze F: <hashes; Stage A check by whom, when; publication time>
Fetch:            <command, every attempt with start and end time and request count, receipts location>
Store:            <manifest SHA-256 recorded by the run command before any return; all receipts after publication>
Coverage:         <per window: shared minutes, valid or invalid and why>
Run:              <command, code commit, settings hash, wall time, exact check per window>
Result:           <label; buy-and-hold reading; mean, sd, p (Student t, resample, confirmation); robustness means>
Independent recomputation: <who, from which saved records, agreement>
Deviations:       <none, or each with its reason; only the Labels table's causes make the run INVALID>
```
