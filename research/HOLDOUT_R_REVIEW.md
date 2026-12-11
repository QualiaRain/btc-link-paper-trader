# Review request: a held-out test for one trading rule

**For:** someone with trading or statistics experience. **From:** J (the owner), via Claude Code, 2026-12-10.
**Ask:** read the proposed test rules (`research/HOLDOUT_R.md`, draft PR #15) and say whether they are sound, before
they are frozen. The test will not fetch its data until the rules are frozen. One accidental fetch of part of
the test period happened on 2026-12-10 in a separate line of work; by the agent's own report nothing was opened, and J accepted it. The
rules record it under "Data".

## What this project is

A paper-trading app (simulated cash only) for BTC-USD and LINK-USD on Coinbase one-minute candles. A research
harness asked: can any setting of its simple trend rule, or four variants, make money after costs?

## What was done (`research/PROTOCOL.md`, fixed before any data, amended three times before any data)

- 13,200 settings searched on 50 windows of 28 days (2020-01 to 2023-11). Five nominees, the best of each family.
- The nominees were then checked once on 24 untouched windows (2023-11 to 2025-09), at a level of 0.05 / 5 = 0.01.
  The p-value is the larger of a t-test and a studentized resample, on a score adjusted for lag-1 autocorrelation.
- Costs: fee 2 bps, slippage 2 bps, half-spread 3 bps (about 14 bps per round trip). Fills are modeled at
  candle closes. Reruns at fees of 10 and 40 bps.
- The tests were calibrated on simulated data (tables in the protocol). Under "regimes" (good and bad stretches
  of several windows), the confirmation test passes 2.5 to 4.9 times too often. That limit is stated, not fixed.

## Result (`research/RESULTS.md`)

One of five nominees passed: **`R-h5-l10-b160-s0`**. This is the trend rule with its forecast reversed (it buys
after a fall), with a 5-minute horizon, a lookback of 10, a 160 bps buffer and no stop.

| | Mean per 28-day window | p |
|---|---|---|
| Default costs | +0.835% (sd 1.46, 24 windows) | 0.005 |
| Fee 10 bps | +0.796% | 0.007 |
| Fee 40 bps | +0.249% | 0.12 (fails) |
| Intercept of r on buy-and-hold | +0.860% (slope −0.005) | 0.007 |

Reasons for doubt:
- The family's search-adjusted p was 0.25.
- Nearby settings score much lower (buffer 80 bps: T 0.50; buffer 320 bps: T 0.00).
- The result is weak at fees a small retail account pays.
- Coinbase returned zero-volume rows for minutes with no trade (2.7% of LINK's minutes). These were kept as data.

## The proposed test (`research/HOLDOUT_R.md`)

- The same setting and simulation, on 24 consecutive 28-day windows from 2025-10-01, which the study never touched.
  The test runs after 2027-08-04.
- **Pass:** at least 20 valid windows, a mean above 0, a confirmation p below 0.05 (one test), and a mean above 0
  at a fee of 10 bps.
- Reported beside the label: the buy-and-hold reading (yes/no), and whether it also passes at a fee of 40 bps.

## Questions for the reviewer

1. Is one test at 0.05 on 24 windows a fair bar? Should it be stricter, given the regimes limit above?
2. Should a pass require the 40 bps result, or real exchange fees, instead of only reporting it?
3. Is a 3 bps half-spread with fills at the close believable for a 5-minute reversal rule on LINK?
4. Is keeping zero-volume minutes acceptable, or should they count as missing?
5. Is there anything else that would make a pass misleading?

Replies can go on PR #15 or to J directly.
