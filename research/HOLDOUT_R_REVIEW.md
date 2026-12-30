# Review request: a held-out test for one trading rule

**For:** someone with trading or statistics experience. **From:** J (the owner), via Claude Code, 2026-12-10, updated 2026-12-30.
**Ask:** read the proposed test rules (`research/HOLDOUT_R.md`, draft PR #15) and say whether they are sound, before
they are frozen. The test will not fetch its data until the rules are frozen. One accidental fetch of part of
the test period happened on 2026-12-10 in a separate line of work; by the agent's own report nothing was opened, and
J accepted it. The rules record it under "Data".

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
  of several windows), the confirmation test passes 2.5 to 4.9 times too often at its 1% level. How often at 5% was
  not measured. That limit is stated, not fixed.

## Result (`research/RESULTS.md`)

One of five nominees passed: **`R-h5-l10-b160-s0`**. This is the trend rule with its forecast reversed (it buys
after a fall), with a 5-minute horizon, a lookback of 10, a 160 bps buffer and no stop.

| | Mean per 28-day window | p |
|---|---|---|
| Default costs | +0.835% (sd 1.46, 24 windows) | 0.005 |
| Fee 10 bps | +0.796% | 0.007 |
| Fee 40 bps | +0.249% | 0.12 (fails) |
| Intercept of r on buy-and-hold | +0.860% (slope −0.005) | 0.007 |

What starts a trade: a fall of roughly 3.4% or more within 10 minutes. So this buys sharp crashes and sells minutes later.

Reasons for doubt. The checks marked † were made after the result was known, on the same 24 windows. They cannot change
the result, but they show how fragile it is. Details: `research/DIAGNOSTICS.md` in draft PR #17.

- **Costs.†** The same trades break even at a fee of about 36 bps per fill. At 40 bps they average −0.09% per window,
  and at 90 bps −1.28%. (The table's 40 bps row lets the rule skip trades that no longer look worth it.) The 2 bps
  default is a Binance.US fee, while the prices are Coinbase's. The README gives Coinbase's entry fee as 90 bps.
- **Few trades.†** 58 trades in 24 windows, 52 of them LINK; 7 windows had none. The best 10 make 90% of the net gain.
- **Timing.†** The rule decides every 5 minutes. Starting that clock 1, 2, 3 or 4 minutes later gives +0.71%, +0.04%,
  +0.42% and +0.75%, against +0.84% as tested.
- **Fills.†** One minute's delay gives +0.78%, two minutes +0.48%. A half-spread of 20 bps gives +0.42% (p 0.05). Real
  spreads during crashes were not measured.
- **The search.** The best of its family had a search-adjusted p of 0.25.
- **Nearby settings, on the 2020 to 2023 windows** (this setting: T 3.76): lookback 15, T 3.48; lookback 7, T 2.60;
  buffer 80 bps, T 0.50. A buffer of 320 bps can never trade, because the forecast is capped at 3%.
- **Zero-volume rows.** Coinbase returned a row for minutes with no trade (2.7% of LINK's minutes). They were kept.

## The proposed test (`research/HOLDOUT_R.md`)

- The same setting and simulation, on 24 consecutive 28-day windows from 2025-10-01, which the study never touched.
  The test runs after 2027-08-04.
- **Pass:** at least 20 valid windows, a mean above 0, a confirmation p below 0.05 (one test), and a mean above 0
  at a fee of 10 bps.
- Reported beside the label: the buy-and-hold reading (yes/no), and whether it also passes at a fee of 40 bps.
- **Chance of passing:** about 81 to 93% if the gain is as large as measured, and about 32% if it is half that.
- Possible additions, not adopted, are listed in draft PR #18 (`research/HOLDOUT_R_AMENDMENTS_PROPOSED.md`).

## Questions for the reviewer

1. Is this worth testing at all, given the costs and the few trades above?
2. Is one test at 0.05 on 24 windows a fair bar? Should it be stricter, given the regimes limit above?
3. Should a pass require the 40 bps result, or real exchange fees, instead of only reporting it?
4. Is a 3 bps half-spread with fills at the close believable for a 5-minute reversal rule on LINK?
5. Is keeping zero-volume minutes acceptable, or should they count as missing?
6. Is there anything else that would make a pass misleading?

Replies can go on PR #15 or to J directly.
