# Held-out test of R-h5-l10-b160-s0: chance of passing

> **Measured** by `node research/heldout-r-power.mjs --write` (seed 20261212, 10000 trials per row). The numbers are outputs of a stated model, so what they say about the real test is **Inferred**. This file is an agent's work for J. It changes no rule, window or decision in `research/HOLDOUT_R.md`.

## What this is

The chance that the pass rule of `research/HOLDOUT_R.md` ("Pass rules", 1) says PASSED, if the held-out windows behave like a model built from the setting's 24 confirmation windows (50 to 73) in `research/results/exploration.json`. The table in HOLDOUT_R.md ("How many windows") is plain t-test power, not this rule.

The rule, as `research/heldout-r.mjs` applies it: `research/study.mjs` `confirmationLabel` with k = 1. PASSED needs at least 20 valid windows, a mean of r above 0, `confirmationP(r)` below 0.05 and a mean at feeBps 10 above 0.

Inputs (Measured, from `research/results/exploration.json`): mean of r 0.835% per window, standard deviation 1.456, mean at feeBps 10 0.796%.

## Models

- **normal:** each window's r is drawn from a normal distribution with that mean and standard deviation. Its feeBps 10 return is r minus the measured average fee cost per window (mean of r minus mean at feeBps 10).
- **resample:** windows are drawn with replacement from the 24 measured pairs (r, feeBps 10 return).
- **full size:** returns as measured. **half size:** half the mean of r is taken off both returns of every window.
- Every drawn window is valid. Windows are independent and alike: no regimes, no change in how often the rule trades.

## Result

| Windows | Model | Size | Pass rule (at least 20 valid) | Pass rule, minimum set to the number of windows | Plain one-sided t-test, p < 0.05 |
|--:|---|---|--:|--:|--:|
| 15 | normal | full | 0.0% | 60.1% | 67.9% |
| 15 | normal | half | 0.0% | 21.6% | 27.4% |
| 15 | resample | full | 0.0% | 73.3% | 78.9% |
| 15 | resample | half | 0.0% | 17.4% | 21.4% |
| 24 | normal | full | 81.3% | 81.3% | 85.9% |
| 24 | normal | half | 32.9% | 32.9% | 38.2% |
| 24 | resample | full | 92.7% | 92.7% | 94.8% |
| 24 | resample | half | 31.9% | 31.9% | 36.1% |

Each figure is a share of 10000 trials, so it carries Monte Carlo error: a standard error of sqrt(p(1 - p) / 10000), at most 0.5 points (largest here 0.47 points, pass rule column). A 95% interval is about ±1.0 points, so read the figures to the whole percent (Measured: computed by `renderReport` from the trial count and each figure).

## Reading

- With 24 windows the rule passes 81.3% (normal) or 92.7% (resample) of the time at full size, and 32.9% or 31.9% at half size.
- With 15 windows the rule cannot pass: it needs at least 20 valid windows. The middle column shows what it would give with the minimum lowered to 15; that is not the rule in HOLDOUT_R.md.
- The last column is the kind of figure the table in HOLDOUT_R.md gives. The rule is stricter: its p-value is the larger of a t-test on a score that discounts lag-1 autocorrelation and a resampled test, and it also needs the feeBps 10 mean above 0.
- "Full size" assumes the held-out mean equals the exploration's confirmation mean. That mean belongs to the best setting of a large search, which usually looks better than it is, so the half-size rows are the more cautious reading.

## Table data

The rows above, as the script returned them (`research/heldout-r-power.test.mjs` re-renders this file from it):

```json
{"setting":"R-h5-l10-b160-s0","source":"research/results/exploration.json","seed":20261212,"trials":10000,"minValid":20,"inputs":{"windows":24,"first":50,"last":73,"meanR":0.8349531035883269,"sdR":1.4562015875838064,"meanRFee10":0.796145144652964},"cells":[{"model":"normal","size":"full","n":15,"trials":10000,"rule":0,"ruleAtN":0.6005,"plainT":0.6786},{"model":"normal","size":"half","n":15,"trials":10000,"rule":0,"ruleAtN":0.2165,"plainT":0.2738},{"model":"resample","size":"full","n":15,"trials":10000,"rule":0,"ruleAtN":0.7326,"plainT":0.7891},{"model":"resample","size":"half","n":15,"trials":10000,"rule":0,"ruleAtN":0.1743,"plainT":0.2139},{"model":"normal","size":"full","n":24,"trials":10000,"rule":0.8125,"ruleAtN":0.8125,"plainT":0.8592},{"model":"normal","size":"half","n":24,"trials":10000,"rule":0.329,"ruleAtN":0.329,"plainT":0.3816},{"model":"resample","size":"full","n":24,"trials":10000,"rule":0.9272,"ruleAtN":0.9272,"plainT":0.9476},{"model":"resample","size":"half","n":24,"trials":10000,"rule":0.3187,"ruleAtN":0.3187,"plainT":0.3614}]}
```
