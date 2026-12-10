# Held-out contract: does the reversed five-minute setting make money on untouched data?

> **Status: PROPOSED, not frozen, not run.** Authorization level: agent proposal (Claude Code, 2026-12-10), written
> at J's request ("draft the test rules") after `research/RESULTS.md` (commit `6fbfbc3`) labelled one setting
> *confirmed and cost-robust; more than a share of buy-and-hold: yes*. That label justifies writing this contract
> and nothing more (`research/PROTOCOL.md`, "What a result would and would not establish").
> This file becomes **FROZEN** only through the Stage A record at the end, with J's explicit approval, published
> before any held-out candle is fetched. Until then nothing in the held-out range may be fetched, read or simulated,
> and every rule below may still change. Freezing is not a result.

## The question

**H1.** On Coinbase Exchange minute data from 2025-10-01 onward, which no part of the exploration fetched, read or
simulated, the setting `R-h5-l10-b160-s0` has a positive mean return per 28-day window after modeled costs.

The null is a mean return of zero or less. Simulated cash only: no orders, keys, wallets or real-money path exist or
are added, whatever the outcome.

## The setting under test (fixed; a different setting is a different contract)

`R-h5-l10-b160-s0` from `research/results/exploration.json` at commit `6fbfbc3`, exactly as the exploration ran it:
the app's rule with the forecast reversed (`prediction = anchor × exp(−drift)`, `research/PROTOCOL.md`, family R).

In plain words: every 5 minutes it measures the drift over the last 10 one-minute observations, flips its sign, and
buys an asset only if that reversed forecast clears the round-trip costs plus a 160 bps buffer. The drift is scaled from 10 minutes to 5, so that means a
fall of roughly 3.5% or more over about ten minutes. It sells at the next decision, 5 minutes later. In the exploration it traded about twice a month.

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

## Data

- **Source:** Coinbase Exchange public completed one-minute candles for BTC-USD and LINK-USD, the app's and the
  exploration's source, with a receipt per response (URL, receive time, HTTP date, SHA-256 of the raw body, row
  count), as `research/fetch-candles.mjs` keeps them. Missing minutes are never filled.
- **Held-out range:** candle buckets from `2025-09-30T00:00:00Z` up to, but not including, `2026-11-25T00:00:00Z`.
  The day `2025-09-30` is the deliberate gap the protocol left; it is read only as warmup before the first scored
  minute (the rule needs 60 minutes, `research/fastsim.mjs` `refusal()`), never scored.
- **A separate store and command.** The held-out store is a new directory (`.heldout-data/`, git-ignored), never
  `.research-data/`. It is written by a command whose range is fixed in code to exactly the range above, with no
  option to change it. `research/fetch-candles.mjs` keeps refusing everything from `2025-09-30T00:00:00Z` on: the
  exploration's guard is not loosened. Nothing after `2026-11-25T00:00:00Z` is fetched.
- **The store must be complete** in the protocol's sense (every month of the range present for both assets and
  fetched from the exchange) or the run is INVALID. No `--allow-incomplete-store` override exists for this run.

## Windows (all of them; nothing is drawn)

Fourteen consecutive 28-day windows, every complete window from `2025-10-01` to `2026-11-25` except one. Window `w`
scores minute closes from `2025-10-01T00:00Z + 28w days` through 23:59 of its 28th day, the same shape as the
exploration's windows. There is no seed and no picker: every window is fixed here, before any held-out data exists in
this environment, so there is no draw to influence.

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
  assets (shared minutes ÷ 40,320), the protocol's own measure. It is also invalid if the app would refuse the run
  for lack of warmup. An invalid window is dropped and listed. **It is never replaced**, and performance is never a
  reason to drop one.
- **At least 12 valid windows are needed**; with fewer the run is INVALID (reported, not repeated with other
  windows).

### Excluded as already seen

- **H13**, because it contains the app's bundled sample (`data/sample.json`, 2026-10-10 10:26 to 2026-10-11 16:25
  UTC), which agents and J have looked at. The sample played no part in choosing this setting (it was chosen on
  2020 to 2023 only), so this exclusion is caution, not a known contamination.
- **Everything before `2025-09-30`**: used by the exploration to choose and confirm the setting.
- **Unknown exposure, stated rather than resolved:** the app shows live and replayed prices, and anyone, J included,
  may have watched BTC or LINK during the held-out range. Nobody can show that no one looked at public prices. What
  *can* be shown is that the setting and every rule here were fixed in public commits before this environment fetched
  any held-out candle (`.research-data/` ends at `2025-09-30T00:00:00Z`; Stage A records that no held-out store
  exists at freeze). J accepts or resolves this in Stage A.

## The test (one hypothesis, one look)

For the setting, at default costs, on the valid windows:

- `r` = the window's return in percent (`returnPct`), from the same code path the exploration used: `simulate()` in
  `research/fastsim.mjs`, checked window by window against the unmodified engine fed the history the rule reads
  (`research/engine-run.mjs`, the exploration's "exact check"). Final values must agree within 1e-9 relative
  and fill counts exactly, the exploration's own tolerance; any disagreement makes the run INVALID.
- **Confirmation p-value:** `confirmationP(r)` from `research/stats.mjs`, the larger of the one-sided Student t
  p-value and the studentized-resample p-value, 10,000 resamples, seed 20261118. Exactly the exploration's
  confirmation calculation, with one hypothesis instead of five.
- **Bar: p < 0.05.** One pre-registered setting, so no division by a count of nominees.

### Two robustness checks, fixed now

Each is computed on the same valid windows and decided by its mean alone (no further p-value):

1. **Higher fee:** rerun with `feeBps` 10 (`COSTS.fee10`, about 30 bps per round trip). Passes if the mean return
   is above 0.
2. **One-minute delay:** every trade the rule makes at a decision frame is instead priced at the **next shared
   minute's** quotes (same close-based bid and ask, same slippage, fee and sizing rules); the decision itself and
   everything it reads are unchanged, and the final close-out stays on the window's last minute. This prices the
   fact that the minute whose close triggers the buy cannot itself be traded at. Passes if the mean return at
   default costs is above 0. This variant does not exist yet: it is written in S, tested on synthetic data against
   a hand-computed answer, and frozen with everything else.

### Labels

| Label | When |
|---|---|
| **PASSED AND ROBUST** | at least 12 valid windows; mean return above 0; confirmation p below 0.05; both robustness checks pass |
| **PASSED AT DEFAULT COSTS ONLY** | the first three hold and at least one robustness check fails; which one is named |
| **NOT PASSED** | at least 12 valid windows and the mean is not above 0 or p is not below 0.05 |
| **INVALID** | fewer than 12 valid windows, an incomplete store, a failed exact check, or any deviation from this file |

Each label is reported with the same prominence, in `research/HELDOUT_RESULTS.md` and in
`docs/HOW_THIS_WAS_BUILT.md`, with its evidence grade.

## Reported, not deciding

- Per window: `r`, buy-and-hold return, fills, fees, time in market, maximum drawdown, coverage, and the same at
  `feeBps` 10, `feeBps` 40 and with the one-minute delay.
- The mean with the two best windows removed, and the share of the total gain from the best two (the exploration's
  gains were concentrated: without its two best confirmation windows the mean fell from +0.835% to about +0.50%).
- The buy-and-hold reading (`buyAndHoldReading` in `research/stats.mjs`: intercept, slope, p) and the comparison
  account's own row, as in the exploration.
- The same setting without the reversal (`P-h5-l10-b160-s0`), as a sign check: if the effect is reversal after
  sharp falls, the unreversed rule should not also make money.
- The lag-1 autocorrelation of `r`. Every p-value here assumes the windows are independent; the protocol measured
  that tests pass too often when they are not (PROTOCOL.md, "Independent windows").

## How strong this test is (read before freezing)

Measured by `node research/heldout-power.mjs`, which resamples this setting's own exploration window returns (no
held-out data) into 1,000 simulated held-out runs of 14 windows each and applies the decision rule above:

| If the true mean per window is | The test passes about |
|---|---|
| 0 (no effect; confirmation-set shape) | 1.7% of the time |
| +0.835% (what the confirmation set showed), confirmation-set spread | 69% |
| +0.42% (half of that), confirmation-set spread | 16% |
| +0.835%, with the design set's wider spread | 11% |

So a pass would be hard to get by luck, and a fail would say little: if the effect is real but smaller or noisier
than in 2023 to 2025, this test will usually miss it. The exploration's best result also shrank from the design
set (+1.81%) to the confirmation set (+0.835%), the usual sign that a search's winner is partly luck, so a further
shrink is likely.

## Why it might fail even if nothing is wrong with the test

- **Crash-time costs are not modeled.** The rule only trades during sharp falls, when real spreads widen and fills
  slip far more than the flat 2 bps slippage and 3 bps half-spread assumed. At `feeBps` 40 the exploration's mean
  fell from +0.835% to +0.249%.
- **The setting sits on a narrow peak.** Its design-set neighbours with buffers of 80 and 320 bps scored T 0.50
  and 0.00 against its 3.76. A result that depends on one buffer value is fragile.
- **Few trades.** About two round trips a month; several windows have none and score exactly 0.
- Every p-value assumes independent windows (above).

## What each outcome would and would not establish

- **PASSED AND ROBUST** establishes only that this one setting, fixed in advance, had a positive mean modeled
  return on fourteen untouched windows at these cost assumptions, and kept it with a higher fee and a one-minute
  delay. It would justify, at most, a **forward paper test**: the app running this setting in paper mode on live
  data, with its own contract written first. It is not a trading edge, not executable fills, not future profit, and
  never a reason to add a real-money path, which J's rules forbid.
- **PASSED AT DEFAULT COSTS ONLY** says the profit depends on the cost model being right in exactly the conditions
  where it is least likely to be right. It justifies nothing further.
- **NOT PASSED** says the setting was not confirmed on these windows. It does not show the effect is absent (see
  the power table). The search does not resume on held-out data: any other setting needs new untouched data.
- **INVALID** is reported as such and not repeated on other windows.

## Procedure

### Stage A: before any held-out candle is fetched

1. Write and commit, as specification **S**: this file with its open decisions settled; the fixed-range held-out
   fetch command; the run command; the one-minute-delay variant; tests of all three on synthetic data
   (`research/synthetic.mjs`, `research/test-store.mjs`), including a test that the command refuses any range but the
   fixed one and refuses `.research-data/`; and `research/HELDOUT_CONTRACT.md` hashing checked by a test.
   `npm run test:research` and `scripts/verify.sh` pass at S.
2. J approves S explicitly, by its full commit hash, and separately says whether Stage B may run.
3. In a later commit **F**, fill only the Stage A record below and set the status to FROZEN. Push S and F to the
   repository before any held-out fetch; the push is the public timestamp. F never contains its own hash.
4. A reviewer that did not write S checks: the settings hash recomputes from S; S and F are pushed; F changes only
   the record and status; no `.heldout-data/` exists at F's time.

### Stage B: run once

1. Check out S. Fetch the held-out range with S's command; keep every receipt.
2. Run S's run command once. It writes `research/heldout/result.json` and `research/HELDOUT_RESULTS.md`, with the
   label, every reported figure, the code and data hashes, and every deviation.
3. A reviewer that did not write the run code recomputes the label from the saved per-window returns.
4. Commit the result whatever it says, and add it to `docs/HOW_THIS_WAS_BUILT.md` with its evidence grade.

Neither stage is enforced by the repository's tests alone; the record and the commit history are what a reviewer
checks.

## Stop conditions and amendments

- Before freeze: anything here may change, and every change is a commit.
- After freeze: any deviation makes the run INVALID; it is recorded with its reason, not quietly repeated. A
  changed rule, setting, range or label is a new contract, which needs data that neither this run nor the
  exploration has touched (in practice, windows after `2026-11-25`).
- No settings exploration on held-out data, ever.

## Open decisions for J (all must be settled in S)

1. **Windows:** fourteen windows now (recommended), or freeze now and also wait for later windows to complete
   (each extra 28 days adds a window and some power; the table above is for fourteen).
2. **Bar:** p < 0.05 (recommended: one pre-registered hypothesis), or the stricter 0.025 (about 51% instead of 69%
   power at the confirmation-set effect).
3. **H13:** exclude (recommended, caution) or include.
4. **Unknown exposure:** accept as stated above, or name any held-out dates already examined closely so they can be
   excluded.
5. **Authority:** approve S, and separately whether Stage B may run.

## Stage A freeze record (empty until J approves)

```text
Approved by:          J, at <UTC time>, in <reference>
Authorization scope:  <approve S; Stage B authorized: yes/no>
Specification S:      <full commit hash>
Freeze recorded at:   <UTC time; this block is committed later as F>
Pinned settings hash: <sha256 of S's JSON fence bytes, rule above>
Windows:              H0-H12, H14 (H13 excluded as already seen), or as settled in S
Bar:                  confirmation p < <0.05 or as settled>; at least 12 valid windows
Exposure:             <J's acceptance of the stated unknown exposure, or the dates excluded>
Held-out store:       none exists at this time (checked by: <reviewer>)
Publication:          <pushed branch and commit for S and F; push time>
```

## Stage B evidence record (template; kept in research/HELDOUT_RESULTS.md, not here)

```text
Specification S / freeze F: <hashes; Stage A check by whom, when>
Fetch:            <command, start and end time, request count, store manifest SHA-256, receipts location>
Coverage:         <per window: shared minutes, valid or invalid and why>
Run:              <command, code commit, wall time, exact check per window>
Result:           <label; mean, sd, p (Student t, resample, confirmation); robustness means; reported figures>
Independent recomputation: <who, from which saved records, agreement>
Deviations:       <none, or each with reason; any deviation makes the run INVALID>
```
