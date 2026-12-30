# Held-out test: does setting R-h5-l10-b160-s0 make money on data it has never seen?

> **Status: DRAFT, not frozen, not run.** Written 2026-12-10 by Claude Code at J's request ("yes draft the test
> rules"), after the exploration study (`research/RESULTS.md`, merged in PR #13) labelled this one setting
> "confirmed and cost-robust; more than a share of buy-and-hold: yes". That label justifies writing this test and
> nothing more (`research/PROTOCOL.md`, "What a result would and would not establish").
> It becomes **FROZEN** only when J approves this exact text and it is on `main`, together with the code that runs
> it, **before any candle from 2025-09-30 or later is fetched**. Until then no held-out candle may be fetched.

## The one question

Setting **`R-h5-l10-b160-s0`**: family R (the app's trend rule with the forecast reversed, so it buys after a fall),
5-minute horizon, lookback 10, buffer 160 bps, no stop loss. Exactly as `research/PROTOCOL.md` ("Settings searched",
"Reversal (R)") defines it and `research/settings.mjs` builds it. Nothing about it may change. A different setting
is a different test.

**Question:** on 28-day windows the exploration never touched, is its mean return per window above zero, and above
what holding a share of the two coins would give?

## Data

- Coinbase Exchange public one-minute candles for BTC-USD and LINK-USD, the same source and fetcher rules as the
  exploration (receipts kept, nothing filled in). Rows the exchange returns with zero volume are kept as returned,
  as J chose for the exploration on 2026-12-10.
- **Scored range:** consecutive windows of 28 whole UTC days starting `2025-10-01T00:00Z`; window `k` covers
  `2025-10-01 + 28k days` through 23:59 of its 28th day. No random picking: every window in the range is used.
- **Number of windows: N = 24** (the last ends 2027-08-03), so the test can only run from 2027-08-04 01:00 UTC.
  J chose 24 on 2026-12-10 ("go with 24"); see "How many windows" below.
- Warmup (the history the rule reads before its first decision, as the exploration's warmup rule sets it) may come
  from 2025-09-30, the deliberate gap day. It is read, never scored.
- **Already seen inside the range:** the bundled 30-hour sample (`data/sample.json`, 2026-10-10 10:26 to
  2026-10-11 16:25 UTC) lies in window 13. It played no part in choosing this setting, which was chosen on
  2020 to 2023 data alone, so window 13 stays in; this is stated in the result.
- **The app itself can show this range.** Live mode shows current quotes, and the app's date-range replay downloads
  recent candles for these two coins (its form starts on the last 24 hours). Saved runs stay only in the browser that
  made them and can be deleted, so other exposure cannot be fully ruled out. The ban on fetching above covers the
  research code and this setting, not ordinary use of the app. Nothing seen in the app may change this file.
- **An accidental fetch, 2026-12-10, accepted by J.** In a separate line of work on branch
  `claude/inspiring-knuth-15bl7t` (a 14-window contract for the same setting, which J decided on 2026-12-11 will not
  run), a reviewer agent's mutation test reached the exchange and fetched real BTC and LINK candles for months
  2025-09 through at least 2026-06 into a temporary folder. By that agent's own report it listed only file names and
  sizes, opened no candle or receipt, ran no simulation and deleted the folder; that account is recorded in
  `research/HELDOUT_CONTRACT.md` on that branch ("A recorded accidental fetch, 2026-12-10") and is self-reported.
  This test's setting was fixed by the exploration before it, and nothing in this file was changed because of it.
  On 2026-12-11 J accepted this exposure and kept the 2025-10-01 start.

## Simulation (unchanged from the exploration)

Each window is one run from $1,000 as `research/PROTOCOL.md`, "Windows" and "Simulation", define it: same engine
reference, same fixed settings, **default costs `feeBps` 2, `slippageBps` 2, half-spread 3 bps**, reruns at
`feeBps` 10 and 40, the same comparison account `b`. A window is invalid if fewer than 90% of its minutes are
observed for both assets, or if the app would refuse the run for lack of warmup. Every window is also rerun through
the unmodified engine fed the history the rule reads, and must agree as in the exploration's engine check.

## Pass rules (fixed now, one test, so the level is 0.05)

Let `r` be the setting's return per valid window at default costs and `b` the comparison account's.

1. **Label.** With `research/stats.mjs` exactly as at the freeze commit:
   - **PASSED** if at least 20 windows are valid, the mean of `r` is above 0, `confirmationP(r)` is below **0.05**,
     and the mean of `r` at `feeBps` 10 is above 0.
   - **FAILED** otherwise. A shortfall of valid windows is reported as "too few valid windows", not as a pass.
2. **More than a share of buy-and-hold: yes or no**, beside the label: `buyAndHoldReading` with `k = 1`
   (so the bar is 0.05) and `minValidWindows = 20`.
3. **At 40 bps fees: yes or no**, beside the label: "yes" only if the mean of `r` at `feeBps` 40 is above 0 and its
   confirmation p-value is below 0.05. This is the honest question for a small retail account, whose fees are
   closer to this level than to 2 bps. It is reported, not part of the label.

Also reported, not pass/fail: everything the exploration reports for a nominee (`research/PROTOCOL.md`, "Always
reported" and Reading 9), per-window returns, the worst window, fills and fees.

## What a result would and would not mean

- **PASSED, buy-and-hold yes, 40 bps yes:** the strongest result this test can give. Still not proof of future
  profit: fills are modeled at candle closes with an assumed spread, and the regime limit in
  `research/PROTOCOL.md` applies. It would justify paper-trading the setting live, nothing more.
- **PASSED but 40 bps no:** a gain after 40 bps fees was not shown. Not worth trading at those costs on
  this evidence.
- **FAILED:** the exploration's result did not hold on new data. Reported with the same prominence.

## Procedure

1. J approves this text (or changes it). Any change is made before the freeze, never after.
2. Code, tested on synthetic data only: `research/heldout-r.mjs` (tests: `research/heldout-r.test.mjs`). It reads
   and writes held-out candles only through the `HELDOUT_R` range of `research/dataset.mjs`, bucket starts
   `[2025-09-30, 2027-08-04)`, into its own folder `.research-heldout-r/`; the exploration's bounds are unchanged.
   It reuses the exploration's own simulation, statistics and engine check with these 24 windows and one nominee
   (k = 1), so "PASSED" is exactly what that code calls "confirmed and cost-robust".
3. **Freeze:** this file (status line changed to "Status: FROZEN", with J's approval quoted) and the code merged to
   `main`, before any held-out candle is fetched. Merge `main` into the freeze branch first, run the whole test suite,
   and make the status change the last commit. That commit is the **freeze commit**; write its hash in the PR. After
   it, this file is never edited, not even for a typo.
4. Get the frozen code: in a full clone, `git fetch origin`, then `git checkout --detach <freeze commit>`. Files the
   test uses may have changed on `main` since; the frozen ones are the ones that count. Fetch and run on the same
   computer, because the downloaded candles are not in git. Type `run` only after `fetch` has ended without an
   error and its summary shows 24 months for each coin; an interrupted fetch can be started again.
   From 2027-08-04 01:00 UTC (an hour after the last window's last candle): `node research/heldout-r.mjs fetch`,
   then `node research/heldout-r.mjs run`, once. Both refuse earlier, refuse unless this file says FROZEN, and refuse
   while any file the test depends on is uncommitted or modified. `run` checks the store is complete and from the
   exchange, refuses if it has started before, and writes `research/results/holdout-r.json` and
   `research/HOLDOUT_R_RESULTS.md` whatever the result (INVALID, with its cause, if it fails part way).
   If the computer stops during `run`, only `research/results/holdout-r.started.json` is left. That also means INVALID:
   commit that file, and do not run again.
   Commit them on a branch and push at once, whatever they say.
5. Any departure from this file after the freeze makes the run **INVALID**; it is reported as such, never quietly
   repeated. No other setting is tried on these windows.

## How many windows (decided: 24)

More windows means a fairer test but a longer wait. The table gives the
chance that the pass rule above says PASSED, if new windows behave like the 24 confirmation windows of the
exploration. "Full" assumes the same average gain, which is unlikely: the best of a search usually looks better than
it is. "Half" assumes half of it. Each range covers two models, normal returns and resampled ones.

| Windows | Data ends | Test can run | Chance of passing (full / half gain) |
|---|---|---|---|
| 15 | 2026-11-24 | now | 0%: the rule needs 20 valid windows |
| **24 (chosen)** | 2027-08-03 | after 2027-08-04 | 81–93% / 32–33% |

So if the real gain is half the measured one, this test misses it about two times in three. A FAILED does not prove
there is no gain. (Measured by `research/heldout-r-power.mjs` in PR #18, 10,000 trials per figure; an independent
simulation on 2026-12-30 agreed within about 1.5 points. J chose 24 windows when this table showed 68% / 28% and
86% / 40%, which were plain t-test figures and not this rule's.)
