# Exploration results

Written by `node research/study.mjs` together with `exploration.json` (format `paper-trail-exploration-v3`), from which every number below is taken. **This is exploration, not evidence.** It can nominate a setting for a pre-registered held-out test; it cannot establish that any rule makes money. Simulated cash only: no orders, keys or wallets exist. A number labelled Measured was produced by this run; all other text is fixed by `research/PROTOCOL.md`.

## Status: what was run

- Protocol. Measured: `research/PROTOCOL.md`, SHA-256 `4784d11318fe1a872faf49284104384d0de092c51faf02f9a15e7eb20d5b7e46`; state against the commit: committed.
- Code. Measured: commit `0a2a09f53502fd81a65c181783678ccf219d1dc2`; every module that ran is committed at that commit: yes; tracked files modified anywhere in the repository: no; research modules untracked: no; `engine.js` equals the engine at commit `6f6b693`: yes.
- Data. Measured: candle store (research/fetch-candles.mjs); source "Coinbase Exchange public completed one-minute candles (https://api.exchange.coinbase.com)"; complete exchange store: yes; every month of both assets present, whole and holding rows: yes; receipts naming the exchange: 20,300 of 20,300; manifest SHA-256 `bb2385de8cd7d7f2fcd9858b0113b5017e6ff7cda8b14658d3cc7b8b7d7927ea`; 3,022,560 BTC rows and 3,022,560 LINK rows, closes from 2020-01-01T00:01:00.000Z to 2025-09-30T00:00:00.000Z.
- Run. Measured: started 2026-12-10T16:26:15.528Z; wall time 130.1 s; Node v22.23.5; 4 worker threads.
- Search. Measured: 13,200 settings on 50 design windows (50 above the coverage floor), 647,520 simulations at default costs; 24 confirmation windows. Both tests: 10,000 resamples, seed 20261118.
- Earlier record. Measured: none was replaced.
- Deviations from the protocol. Measured: none.

Measured: the modules that ran.

| Module | SHA-256 | State against the commit |
|---|---|---|
| `research/study.mjs` | `3beca09c3273af460281b563ec35a9c7b7fe522b8931d38f0df43819fe0c0568` | committed |
| `research/study-worker.mjs` | `6f39049fc2f1947ee911eb69affdfe46d2f2ab8627d3f53313c324c6e5d99512` | committed |
| `research/report.mjs` | `12f96e8d1b2a602e8f9ee6a758342798f744b02d6611769b333f7be13d64bddc` | committed |
| `research/fastsim.mjs` | `b1bdb9d6f21c52d83036354511b1b51758466b98714cea7cb1a08794bc440e5e` | committed |
| `research/windows.mjs` | `bc18d1386b67faa4214450837766f9b1cda669fbe17705b3f8563b4615aeeca8` | committed |
| `research/settings.mjs` | `0933a34edb760dd2af1a906aacb04d3f98421b69c70e596f0d23f8a2b671350f` | committed |
| `research/stats.mjs` | `1efd57e66c28f4f30fb365b947c79388497fe4aa187998310f815139a3d46ead` | committed |
| `research/dataset.mjs` | `a662e4c80b775554b371eb189dc3425714ab673fffb535bcdba78a69e2a236dd` | committed |
| `research/engine-run.mjs` | `12fc1818f489789ab59da9e81dd9f823f9c64fb521dabc84c980ead3cdd85571` | committed |
| `research/holdthrough-oracle.mjs` | `fef005a9ce178199fe63c0349b394fa58ea496c74b892f7d76ba65b12b1717ff` | committed |
| `engine.js` | `aaed70f6e241435c50108927fa625be6f7dc439cfb0bf4006bdabdabf050ea05` | committed |
| `replay.js` | `4fc4c7106d96e3c3a97464758c65e15d8fbba70c0c9e237e01cb761a259cc38f` | committed |
| `report-card.js` | `f62c313bbf27059875a2921f046706dda7700de226129efa9ca7e692ae36c3d7` | committed |

## Nominees and their labels

Measured: 5 nominees, at most one per family, chosen on the design windows only. With k = 5 a nominee is confirmed only on at least 20 valid confirmation windows, with a mean return above 0 and a confirmation p-value below 0.05 / 5 = 0.0100. Beside each label: more than a share of buy-and-hold, yes or no (r regressed on the comparison account's return b; yes needs at least 20 valid windows, an intercept above 0 and the reading's p-value below the same bar).

- **P-h1440-l30-b40-s0** (the app's rule; 1440-minute horizon; lookback 30 observations; buffer 40 bps; no stop loss): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return -0.553% per window over 24 valid confirmation windows, confirmation p-value 0.5804 against 0.0100, mean return at feeBps 10 -2.822%; intercept of r on b -3.116%, slope 0.469, the reading's p-value 0.9551. In plain words: on these windows at these costs this setting was not confirmed, because its mean return is not above 0, and its confirmation p-value is not below 0.0100; its return cannot be told apart from holding the fraction 0.469 of the comparison account, because the intercept of r on b is not above 0, and the reading's p-value 0.9551 is not below 0.0100.
- **H-h1440-l30-b40-s0** (the app's rule with hold-through (a rule change, not in the app); 1440-minute horizon; lookback 30 observations; buffer 40 bps; no stop loss): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return +0.388% per window over 24 valid confirmation windows, confirmation p-value 0.4435 against 0.0100, mean return at feeBps 10 -0.959%; intercept of r on b -2.195%, slope 0.473, the reading's p-value 0.8789. In plain words: on these windows at these costs this setting was not confirmed, because its confirmation p-value is not below 0.0100; its return cannot be told apart from holding the fraction 0.473 of the comparison account, because the intercept of r on b is not above 0, and the reading's p-value 0.8789 is not below 0.0100.
- **R-h5-l10-b160-s0** (the app's rule with the forecast reversed (a rule change, not in the app); 5-minute horizon; lookback 10 observations; buffer 160 bps; no stop loss): **CONFIRMED AND COST-ROBUST; more than a share of buy-and-hold: yes**. Measured: mean return +0.835% per window over 24 valid confirmation windows, confirmation p-value 0.0050 against 0.0100, mean return at feeBps 10 +0.796%; intercept of r on b +0.860%, slope -0.005, the reading's p-value 0.0068. In plain words: at default costs it had at least 20 valid confirmation windows, a mean return above 0 and a confirmation p-value below 0.0100; rerun with feeBps 10 its mean return stayed above 0; its return is more than a share of buy-and-hold: over 24 windows the intercept of r on b is +0.860% per window, above 0, with the reading's p-value 0.0068 below 0.0100.
- **X-h1-l2-b80-s0** (the app's rule with LINK's forecast taken from BTC's drift (a rule change, not in the app); 1-minute horizon; lookback 2 observations; buffer 80 bps; no stop loss): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return -0.100% per window over 24 valid confirmation windows, confirmation p-value 0.8102 against 0.0100, mean return at feeBps 10 -0.142%; intercept of r on b -0.147%, slope 0.009, the reading's p-value 0.9286. In plain words: on these windows at these costs this setting was not confirmed, because its mean return is not above 0, and its confirmation p-value is not below 0.0100; its return cannot be told apart from holding the fraction 0.009 of the comparison account, because the intercept of r on b is not above 0, and the reading's p-value 0.9286 is not below 0.0100.
- **L-h1440-span40320-b0-s300-hold1** (long lookback (a rule change, not in the app); 1440-minute horizon; drift measured over 28 days; buffer 0 bps; stop loss 300 bps; hold-through on): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return +3.270% per window over 24 valid confirmation windows, confirmation p-value 0.1279 against 0.0100, mean return at feeBps 10 +4.094%; intercept of r on b +0.495%, slope 0.508, the reading's p-value 0.4059. In plain words: on these windows at these costs this setting was not confirmed, because its confirmation p-value is not below 0.0100; its return cannot be told apart from holding the fraction 0.508 of the comparison account, because the reading's p-value 0.4059 is not below 0.0100.

Measured, the same in one table:

| Nominee | Label and buy-and-hold reading | Valid windows | Mean return | Confirmation p | Bar 0.05 / k | Intercept of r on b | Slope | Reading p |
|---|---|---|---|---|---|---|---|---|
| `P-h1440-l30-b40-s0` | NOT CONFIRMED; more than a share of buy-and-hold: no | 24 | -0.553% | 0.5804 | 0.0100 | -3.116% | 0.469 | 0.9551 |
| `H-h1440-l30-b40-s0` | NOT CONFIRMED; more than a share of buy-and-hold: no | 24 | +0.388% | 0.4435 | 0.0100 | -2.195% | 0.473 | 0.8789 |
| `R-h5-l10-b160-s0` | CONFIRMED AND COST-ROBUST; more than a share of buy-and-hold: yes | 24 | +0.835% | 0.0050 | 0.0100 | +0.860% | -0.005 | 0.0068 |
| `X-h1-l2-b80-s0` | NOT CONFIRMED; more than a share of buy-and-hold: no | 24 | -0.100% | 0.8102 | 0.0100 | -0.147% | 0.009 | 0.9286 |
| `L-h1440-span40320-b0-s300-hold1` | NOT CONFIRMED; more than a share of buy-and-hold: no | 24 | +3.270% | 0.1279 | 0.0100 | +0.495% | 0.508 | 0.4059 |

The comparison account's own row (did simply holding pass?). Measured: mean return +5.462% per window over 24 confirmation windows above the coverage floor, T 1.30, p (Student t) 0.1029, p (resample) 0.0870, confirmation p 0.1029. With k = 5: at least 20 valid windows: yes; mean above 0: yes; confirmation p below 0.0100: no. Simply holding would not meet the conditions of "confirmed at default costs".

What a label means, and no more:

- A confirmed nominee means only that this one setting, chosen on the design windows, also had a positive mean modeled return on the confirmation windows at these cost assumptions. If the buy-and-hold reading beside it is no, that return cannot be told apart from holding a share of the two assets while they rose, and it justifies nothing further. If the reading is yes, it would justify writing a held-out contract for that setting and nothing more.
- "Not confirmed" is bounded the same way: it says that on these windows at these costs the setting was not confirmed. It does not show that a smaller positive mean is absent.
- Either outcome is reported with the same prominence.

## The default setting on all windows

Measured, at default costs: `P-h7-l7-b10-s0` (seven-minute horizon, seven lookback, 10 bps buffer, no stop) ran on 73 of 74 windows.

| Windows | Valid | Mean return | sd | T | Share of windows above 0 | Comparison account mean | Average fills |
|---|---|---|---|---|---|---|---|
| all | 73 | -64.188% | 15.732 | -14.39 | 0.0% | +5.671% | 3158.2 |
| design | 49 | -65.738% | 18.105 | -9.97 | 0.0% | +5.773% | 3360.2 |
| confirmation | 24 | -61.024% | 8.670 | -22.23 | 0.0% | +5.462% | 2745.9 |

Measured: windows on which it did not run: 0 (insufficient warmup). Its return in every window is in the coverage table below.

## Per family

Measured on the design windows at default costs. Eligible means at least 40 valid design windows and a fill in at least half of them. The best T is the highest score among eligible settings; skewness, lag-1 autocorrelation and valid windows are that setting's.

| Family | Settings | Eligible | Positive design mean (among eligible) | Distinct among the ten considered | Best T | Best setting | Skewness | Lag-1 autocorrelation | Valid windows | Search-adjusted p | Nominee |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P | 3,360 | 2,536 | 218 (168) | 10 | 1.70 | `P-h1440-l30-b40-s0` | -0.01 | 0.18 | 49 | 0.8527 | `P-h1440-l30-b40-s0` |
| H | 3,360 | 2,536 | 390 (332) | 10 | 2.03 | `H-h1440-l30-b40-s0` | -0.01 | 0.18 | 49 | 0.7463 | `H-h1440-l30-b40-s0` |
| R | 3,360 | 2,548 | 687 (385) | 10 | 3.76 | `R-h5-l10-b160-s0` | 1.58 | 0.04 | 49 | 0.2457 | `R-h5-l10-b160-s0` |
| X | 2,400 | 1,548 | 146 (40) | 10 | 1.14 | `X-h1-l2-b80-s0` | 4.76 | -0.06 | 49 | 0.9655 | `X-h1-l2-b80-s0` |
| L | 720 | 444 | 201 (199) | 10 | 2.34 | `L-h1440-span40320-b0-s300-hold1` | 0.89 | 0.00 | 50 | 0.4653 | `L-h1440-span40320-b0-s300-hold1` |
| all | 13,200 | 9,612 | 1,642 (1,124) |  | 3.76 | `R-h5-l10-b160-s0` | 1.58 | 0.04 | 49 | 0.4531 |  |

- The search-adjusted p-value answers: how often would the best of this many settings look this good if none had a positive mean? It is reported with the nominees, not used as a gate. How often it passes simulated no-skill data is in `research/PROTOCOL.md`, "What the tests can and cannot do", measured there at the widths the study searches (each family alone, 3,360, 2,400 and 720 settings, and all 13,200 pooled) and written from `research/calibration.json`.
- Settings whose design returns are identical window for window count once. The ten considered are therefore distinct; fewer than ten means the family had fewer distinct eligible settings.
- P (the app's rule). Measured: the 10 considered stand for 10 eligible settings; the ten highest-scoring eligible settings held 10 distinct return vectors before identical ones were counted once; 1 looked at before the walk ended; settings refused for lack of warmup: window 0: 3,360.
- H (the app's rule with hold-through (a rule change, not in the app)). Measured: the 10 considered stand for 10 eligible settings; the ten highest-scoring eligible settings held 10 distinct return vectors before identical ones were counted once; 1 looked at before the walk ended; settings refused for lack of warmup: window 0: 3,360.
- R (the app's rule with the forecast reversed (a rule change, not in the app)). Measured: the 10 considered stand for 10 eligible settings; the ten highest-scoring eligible settings held 10 distinct return vectors before identical ones were counted once; 1 looked at before the walk ended; settings refused for lack of warmup: window 0: 3,360.
- X (the app's rule with LINK's forecast taken from BTC's drift (a rule change, not in the app)). Measured: the 10 considered stand for 14 eligible settings; the ten highest-scoring eligible settings held 7 distinct return vectors before identical ones were counted once; 1 looked at before the walk ended; settings refused for lack of warmup: window 0: 2,400.
- L (long lookback (a rule change, not in the app)). Measured: the 10 considered stand for 10 eligible settings; the ten highest-scoring eligible settings held 10 distinct return vectors before identical ones were counted once; 1 looked at before the walk ended; settings refused for lack of warmup: none.

## Each nominee: design and confirmation numbers

### P-h1440-l30-b40-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family P; 49 valid windows; mean return +4.394%, sd 15.019; t 2.05, lag-1 autocorrelation 0.18, so T 1.70; skewness -0.01; share of windows above 0 65.3%; average fills per window 51.9. Neighbours' T: `P-h1440-l20-b40-s0` 0.06, `P-h1440-l30-b20-s0` 1.67, `P-h1440-l30-b80-s0` 1.69, `P-h1440-l45-b40-s0` 0.35; median 1.01. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.8527, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | -0.553% | 11.088 | -0.21 | 0.23 | 0.17 | 0.5804 | 0.5700 | 0.5804 | 54.2% | -22.077% (window 67) |
| feeBps 10 | 24 | -2.822% | 10.898 | -1.04 | 0.21 | 0.19 | 0.8464 | 0.8401 | 0.8464 | 54.2% | -24.913% (window 67) |
| feeBps 40 | 24 | -9.540% | 9.501 | -3.97 | 0.10 | 0.21 | 0.9997 | 0.9999 | 0.9999 | 12.5% | -27.561% (window 66) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: no; confirmation p below 0.05 / 5 = 0.0100: no (0.5804); mean above 0 at feeBps 10: no (-2.822%). Only the default row and the feeBps 10 mean decide the label; the other p-values are reported, not used.

More than a share of buy-and-hold: **no**. Measured: r = intercept + slope x b fitted over 24 windows: intercept -3.116% (standard error 1.756, one-sided p 0.9551, Student's t with n - 2 degrees of freedom), slope 0.469; the confirmation p-value of r - slope x b 0.9503 (T -1.72, mean -3.116%); the reading's p-value, the larger of the two, 0.9551. At least 20 valid windows: yes; intercept above 0: no; p below 0.05 / 5 = 0.0100: no. In plain words: its return cannot be told apart from holding the fraction 0.469 of the comparison account, because the intercept of r on b is not above 0, and the reading's p-value 0.9551 is not below 0.0100.

Reported alongside, not pass/fail, in the protocol's order. Measured at default costs: (1) the comparison account's own returns b on the confirmation windows put through the same confirmation calculation: mean return +5.462% per window over 24 confirmation windows above the coverage floor, T 1.30, p (Student t) 0.1029, p (resample) 0.0870, confirmation p 0.1029. With k = 5: at least 20 valid windows: yes; mean above 0: yes; confirmation p below 0.0100: no. Simply holding would not meet the conditions of "confirmed at default costs"; (2) the intercept -3.116% (standard error 1.756) and slope 0.469 (standard error 0.103) of r on b over 24 windows; (3) the share of windows with r above 0: 54.2%; (4) the worst window: -22.077% (window 67); (5) the skewness of r 0.23 and its autocorrelation at lags 1 to 4: lag 1 0.17, lag 2 -0.23, lag 3 -0.04, lag 4 -0.01; (6) the mean of r in windows 50 to 61: +1.711% (12 valid windows), in windows 62 to 73: -2.817% (12 valid windows), and over the 8 of 24 valid windows in which b was lowest (windows 52, 55, 58, 59, 66, 67, 68, 71): -7.851%; (7) average fills per window 54.6 and average fees per window $5.52; (8) the app's two-sided direction sign test on the forecasts pooled over the windows: BTC 308 hits, 340 misses, 0 flat, hit rate 47.5%, p 0.2233; LINK 332 hits, 313 misses, 3 flat, hit rate 51.5%, p 0.4785; (9) the rerun at feeBps 40: mean return -9.540% over 24 windows, confirmation p 0.9999 (its row in the table above). The comparison account's mean over this nominee's valid windows is +5.462%. Confirmation windows refused for this setting: none.

### H-h1440-l30-b40-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family H; 49 valid windows; mean return +5.310%, sd 15.159; t 2.45, lag-1 autocorrelation 0.18, so T 2.03; skewness -0.01; share of windows above 0 65.3%; average fills per window 27.8. Neighbours' T: `H-h1440-l20-b40-s0` 0.39, `H-h1440-l30-b20-s0` 2.02, `H-h1440-l30-b80-s0` 2.01, `H-h1440-l45-b40-s0` 0.71; median 1.36. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.7463, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +0.388% | 11.359 | 0.14 | 0.34 | 0.15 | 0.4435 | 0.4351 | 0.4435 | 54.2% | -20.995% (window 67) |
| feeBps 10 | 24 | -0.959% | 11.390 | -0.35 | 0.35 | 0.15 | 0.6366 | 0.6202 | 0.6366 | 54.2% | -23.442% (window 67) |
| feeBps 40 | 24 | -4.878% | 10.504 | -2.01 | 0.28 | 0.12 | 0.9720 | 0.9673 | 0.9720 | 33.3% | -24.228% (window 67) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: yes; confirmation p below 0.05 / 5 = 0.0100: no (0.4435); mean above 0 at feeBps 10: no (-0.959%). Only the default row and the feeBps 10 mean decide the label; the other p-values are reported, not used.

More than a share of buy-and-hold: **no**. Measured: r = intercept + slope x b fitted over 24 windows: intercept -2.195% (standard error 1.826, one-sided p 0.8789, Student's t with n - 2 degrees of freedom), slope 0.473; the confirmation p-value of r - slope x b 0.8765 (T -1.19, mean -2.195%); the reading's p-value, the larger of the two, 0.8789. At least 20 valid windows: yes; intercept above 0: no; p below 0.05 / 5 = 0.0100: no. In plain words: its return cannot be told apart from holding the fraction 0.473 of the comparison account, because the intercept of r on b is not above 0, and the reading's p-value 0.8789 is not below 0.0100.

Reported alongside, not pass/fail, in the protocol's order. Measured at default costs: (1) the comparison account's own returns b on the confirmation windows put through the same confirmation calculation: mean return +5.462% per window over 24 confirmation windows above the coverage floor, T 1.30, p (Student t) 0.1029, p (resample) 0.0870, confirmation p 0.1029. With k = 5: at least 20 valid windows: yes; mean above 0: yes; confirmation p below 0.0100: no. Simply holding would not meet the conditions of "confirmed at default costs"; (2) the intercept -2.195% (standard error 1.826) and slope 0.473 (standard error 0.107) of r on b over 24 windows; (3) the share of windows with r above 0: 54.2%; (4) the worst window: -20.995% (window 67); (5) the skewness of r 0.34 and its autocorrelation at lags 1 to 4: lag 1 0.15, lag 2 -0.22, lag 3 -0.03, lag 4 0.00; (6) the mean of r in windows 50 to 61: +2.705% (12 valid windows), in windows 62 to 73: -1.930% (12 valid windows), and over the 8 of 24 valid windows in which b was lowest (windows 52, 55, 58, 59, 66, 67, 68, 71): -6.929%; (7) average fills per window 29.2 and average fees per window $2.94; (8) the app's two-sided direction sign test on the forecasts pooled over the windows: BTC 308 hits, 340 misses, 0 flat, hit rate 47.5%, p 0.2233; LINK 332 hits, 313 misses, 3 flat, hit rate 51.5%, p 0.4785; (9) the rerun at feeBps 40: mean return -4.878% over 24 windows, confirmation p 0.9720 (its row in the table above). The comparison account's mean over this nominee's valid windows is +5.462%. Confirmation windows refused for this setting: none.

### R-h5-l10-b160-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family R; 49 valid windows; mean return +1.809%, sd 3.246; t 3.90, lag-1 autocorrelation 0.04, so T 3.76; skewness 1.58; share of windows above 0 61.2%; average fills per window 20.0. Neighbours' T: `R-h5-l7-b160-s0` 2.60, `R-h5-l10-b80-s0` 0.50, `R-h5-l10-b320-s0` 0.00, `R-h5-l15-b160-s0` 3.48; median 1.55. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.2457, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +0.835% | 1.456 | 2.81 | 1.56 | -0.18 | 0.0050 | 0.0003 | 0.0050 | 58.3% | -1.416% (window 57) |
| feeBps 10 | 24 | +0.796% | 1.471 | 2.65 | 1.41 | -0.21 | 0.0071 | 0.0007 | 0.0071 | 50.0% | -1.573% (window 57) |
| feeBps 40 | 24 | +0.249% | 1.019 | 1.20 | 0.86 | -0.05 | 0.1219 | 0.1029 | 0.1219 | 29.2% | -2.156% (window 57) |

Label: **CONFIRMED AND COST-ROBUST; more than a share of buy-and-hold: yes**. Measured: at least 20 valid windows: yes (24); mean above 0: yes; confirmation p below 0.05 / 5 = 0.0100: yes (0.0050); mean above 0 at feeBps 10: yes (+0.796%). Only the default row and the feeBps 10 mean decide the label; the other p-values are reported, not used.

More than a share of buy-and-hold: **yes**. Measured: r = intercept + slope x b fitted over 24 windows: intercept +0.860% (standard error 0.321, one-sided p 0.0068, Student's t with n - 2 degrees of freedom), slope -0.005; the confirmation p-value of r - slope x b 0.0041 (T 2.90, mean +0.860%); the reading's p-value, the larger of the two, 0.0068. At least 20 valid windows: yes; intercept above 0: yes; p below 0.05 / 5 = 0.0100: yes. In plain words: its return is more than a share of buy-and-hold: over 24 windows the intercept of r on b is +0.860% per window, above 0, with the reading's p-value 0.0068 below 0.0100.

Reported alongside, not pass/fail, in the protocol's order. Measured at default costs: (1) the comparison account's own returns b on the confirmation windows put through the same confirmation calculation: mean return +5.462% per window over 24 confirmation windows above the coverage floor, T 1.30, p (Student t) 0.1029, p (resample) 0.0870, confirmation p 0.1029. With k = 5: at least 20 valid windows: yes; mean above 0: yes; confirmation p below 0.0100: no. Simply holding would not meet the conditions of "confirmed at default costs"; (2) the intercept +0.860% (standard error 0.321) and slope -0.005 (standard error 0.019) of r on b over 24 windows; (3) the share of windows with r above 0: 58.3%; (4) the worst window: -1.416% (window 57); (5) the skewness of r 1.56 and its autocorrelation at lags 1 to 4: lag 1 -0.18, lag 2 -0.11, lag 3 -0.14, lag 4 -0.12; (6) the mean of r in windows 50 to 61: +0.875% (12 valid windows), in windows 62 to 73: +0.795% (12 valid windows), and over the 8 of 24 valid windows in which b was lowest (windows 52, 55, 58, 59, 66, 67, 68, 71): +1.198%; (7) average fills per window 4.8 and average fees per window $0.49; (8) the app's two-sided direction sign test on the forecasts pooled over the windows: BTC 98,669 hits, 94,742 misses, 101 flat, hit rate 51.0%, p < 0.0001; LINK 95,692 hits, 93,393 misses, 4,427 flat, hit rate 50.6%, p < 0.0001; (9) the rerun at feeBps 40: mean return +0.249% over 24 windows, confirmation p 0.1219 (its row in the table above). The comparison account's mean over this nominee's valid windows is +5.462%. Confirmation windows refused for this setting: none.

### X-h1-l2-b80-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family X; 49 valid windows; mean return +0.817%, sd 5.001; t 1.14, lag-1 autocorrelation -0.06, so T 1.14; skewness 4.76; share of windows above 0 26.5%; average fills per window 24.7. Neighbours' T: `X-h1-l1-b80-s0` 1.00, `X-h1-l2-b40-s0` -0.99, `X-h1-l2-b160-s0` 0.96, `X-h1-l3-b80-s0` 0.82; median 0.89. Eligible settings with identical design returns, which it stands for: `X-h1-l2-b80-s1000`. Search-adjusted p of the best T: family 0.9655, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | -0.100% | 0.523 | -0.81 | -1.63 | 0.15 | 0.7865 | 0.8102 | 0.8102 | 8.3% | -2.023% (window 59) |
| feeBps 10 | 24 | -0.142% | 0.394 | -1.53 | -3.28 | 0.14 | 0.9302 | 0.9788 | 0.9788 | 0.0% | -1.775% (window 59) |
| feeBps 40 | 24 | +0.000% | 0.000 | 0.00 | 0.00 | 0.00 | 1.0000 | 1.0000 | 1.0000 | 0.0% | +0.000% (window 50) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: no; confirmation p below 0.05 / 5 = 0.0100: no (0.8102); mean above 0 at feeBps 10: no (-0.142%). Only the default row and the feeBps 10 mean decide the label; the other p-values are reported, not used.

More than a share of buy-and-hold: **no**. Measured: r = intercept + slope x b fitted over 24 windows: intercept -0.147% (standard error 0.111, one-sided p 0.9002, Student's t with n - 2 degrees of freedom), slope 0.009; the confirmation p-value of r - slope x b 0.9286 (T -1.34, mean -0.147%); the reading's p-value, the larger of the two, 0.9286. At least 20 valid windows: yes; intercept above 0: no; p below 0.05 / 5 = 0.0100: no. In plain words: its return cannot be told apart from holding the fraction 0.009 of the comparison account, because the intercept of r on b is not above 0, and the reading's p-value 0.9286 is not below 0.0100.

Reported alongside, not pass/fail, in the protocol's order. Measured at default costs: (1) the comparison account's own returns b on the confirmation windows put through the same confirmation calculation: mean return +5.462% per window over 24 confirmation windows above the coverage floor, T 1.30, p (Student t) 0.1029, p (resample) 0.0870, confirmation p 0.1029. With k = 5: at least 20 valid windows: yes; mean above 0: yes; confirmation p below 0.0100: no. Simply holding would not meet the conditions of "confirmed at default costs"; (2) the intercept -0.147% (standard error 0.111) and slope 0.009 (standard error 0.007) of r on b over 24 windows; (3) the share of windows with r above 0: 8.3%; (4) the worst window: -2.023% (window 59); (5) the skewness of r -1.63 and its autocorrelation at lags 1 to 4: lag 1 0.15, lag 2 0.24, lag 3 -0.01, lag 4 -0.11; (6) the mean of r in windows 50 to 61: -0.311% (12 valid windows), in windows 62 to 73: +0.111% (12 valid windows), and over the 8 of 24 valid windows in which b was lowest (windows 52, 55, 58, 59, 66, 67, 68, 71): -0.278%; (7) average fills per window 2.2 and average fees per window $0.22; (8) the app's two-sided direction sign test on the forecasts pooled over the windows: BTC 477,723 hits, 485,222 misses, 4,711 flat, hit rate 49.6%, p < 0.0001; LINK 470,618 hits, 463,235 misses, 33,803 flat, hit rate 50.4%, p < 0.0001; (9) the rerun at feeBps 40: mean return +0.000% over 24 windows, confirmation p 1.0000 (its row in the table above). The comparison account's mean over this nominee's valid windows is +5.462%. Confirmation windows refused for this setting: none.

### L-h1440-span40320-b0-s300-hold1

Design windows, default costs. Measured: rank 1 among the ten considered of family L; 50 valid windows; mean return +4.717%, sd 14.213; t 2.35, lag-1 autocorrelation 0.00, so T 2.34; skewness 0.89; share of windows above 0 46.0%; average fills per window 10.4. Neighbours' T: `L-h1440-span20160-b0-s300-hold1` 1.88, `L-h1440-span40320-b20-s300-hold1` 1.87; median 1.88. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.4653, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +3.270% | 11.675 | 1.17 | 0.64 | 0.16 | 0.1279 | 0.1078 | 0.1279 | 50.0% | -15.288% (window 65) |
| feeBps 10 | 24 | +4.094% | 10.733 | 1.58 | 0.89 | 0.16 | 0.0636 | 0.0394 | 0.0636 | 50.0% | -10.585% (window 70) |
| feeBps 40 | 24 | -1.247% | 4.423 | -1.37 | -0.31 | 0.01 | 0.9074 | 0.9229 | 0.9229 | 16.7% | -12.270% (window 73) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: yes; confirmation p below 0.05 / 5 = 0.0100: no (0.1279); mean above 0 at feeBps 10: yes (+4.094%). Only the default row and the feeBps 10 mean decide the label; the other p-values are reported, not used.

More than a share of buy-and-hold: **no**. Measured: r = intercept + slope x b fitted over 24 windows: intercept +0.495% (standard error 1.799, one-sided p 0.3928, Student's t with n - 2 degrees of freedom), slope 0.508; the confirmation p-value of r - slope x b 0.4059 (T 0.28, mean +0.495%); the reading's p-value, the larger of the two, 0.4059. At least 20 valid windows: yes; intercept above 0: yes; p below 0.05 / 5 = 0.0100: no. In plain words: its return cannot be told apart from holding the fraction 0.508 of the comparison account, because the reading's p-value 0.4059 is not below 0.0100.

Reported alongside, not pass/fail, in the protocol's order. Measured at default costs: (1) the comparison account's own returns b on the confirmation windows put through the same confirmation calculation: mean return +5.462% per window over 24 confirmation windows above the coverage floor, T 1.30, p (Student t) 0.1029, p (resample) 0.0870, confirmation p 0.1029. With k = 5: at least 20 valid windows: yes; mean above 0: yes; confirmation p below 0.0100: no. Simply holding would not meet the conditions of "confirmed at default costs"; (2) the intercept +0.495% (standard error 1.799) and slope 0.508 (standard error 0.106) of r on b over 24 windows; (3) the share of windows with r above 0: 50.0%; (4) the worst window: -15.288% (window 65); (5) the skewness of r 0.64 and its autocorrelation at lags 1 to 4: lag 1 0.16, lag 2 -0.36, lag 3 -0.17, lag 4 -0.01; (6) the mean of r in windows 50 to 61: +3.160% (12 valid windows), in windows 62 to 73: +3.380% (12 valid windows), and over the 8 of 24 valid windows in which b was lowest (windows 52, 55, 58, 59, 66, 67, 68, 71): -2.698%; (7) average fills per window 9.8 and average fees per window $0.96; (8) the app's two-sided direction sign test on the forecasts pooled over the windows: BTC 319 hits, 329 misses, 0 flat, hit rate 49.2%, p 0.7237; LINK 310 hits, 338 misses, 0 flat, hit rate 47.8%, p 0.2888; (9) the rerun at feeBps 40: mean return -1.247% over 24 windows, confirmation p 0.9229 (its row in the table above). The comparison account's mean over this nominee's valid windows is +5.462%. Confirmation windows refused for this setting: none.

Every window's return, fills and fees are in `exploration.json` under `nominees`.

## Engine check

Every nominee is rerun window by window through an engine before it is reported; a disagreement stops the study and nothing is written. Tolerance: 1e-9 relative on the final value and on the comparison account's value, fills equal. Measured: `engine.js` (SHA-256 `aaed70f6e241435c50108927fa625be6f7dc439cfb0bf4006bdabdabf050ea05`) equals the engine at commit `6f6b693`: yes.

| Nominee | Reference it was checked against | Windows compared | Windows refused by both | Largest relative difference in final value | Largest relative difference in the comparison account | Fills equal |
|---|---|---|---|---|---|---|
| `P-h1440-l30-b40-s0` | unmodified engine | 73 | 1 | 0.0e+0 | 0.0e+0 | yes |
| `H-h1440-l30-b40-s0` | engine with its scheduled-decision branch replaced (hold-through oracle) | 73 | 1 | 0.0e+0 | 0.0e+0 | yes |
| `R-h5-l10-b160-s0` | unmodified engine fed the history the rule reads | 73 | 1 | 0.0e+0 | 0.0e+0 | yes |
| `X-h1-l2-b80-s0` | unmodified engine fed the history the rule reads | 73 | 1 | 0.0e+0 | 0.0e+0 | yes |
| `L-h1440-span40320-b0-s300-hold1` | engine with its scheduled-decision branch replaced (hold-through oracle), fed the history the rule reads | 74 | 0 | 0.0e+0 | 0.0e+0 | yes |

## Cost hurdle

Measured on the 74 valid windows: the median absolute log move over each horizon, against one round trip of costs: 14 bps at default costs (30 bps at feeBps 10, 90 bps at feeBps 40).

| Horizon (minutes) | BTC median move (bps) | BTC, share of 14 bps | LINK median move (bps) | LINK, share of 14 bps |
|---|---|---|---|---|
| 1 | 3.2 | 23.0% | 6.8 | 48.4% |
| 5 | 7.3 | 52.5% | 14.9 | 106.5% |
| 7 | 8.7 | 62.1% | 17.8 | 126.8% |
| 15 | 12.6 | 89.9% | 26.1 | 186.4% |
| 60 | 24.2 | 173.1% | 51.1 | 364.7% |
| 420 | 66.4 | 474.5% | 140.9 | 1006.7% |
| 1440 | 143.3 | 1023.5% | 285.9 | 2042.0% |

## Coverage, invalid windows and receipts

Measured: 74 windows, 2,983,680 minutes expected. Observed: BTC 2,983,679 (missing 1), LINK 2,983,679 (missing 1), both 2,983,679 (missing 1).

Measured: windows invalid for every setting (fewer than 90.0% of their minutes observed for both assets): none. Windows invalid for some settings only (the app would refuse the run for lack of warmup) are counted per family above and per nominee in its section.

Measured, per window (the last three columns are the default setting):

| Window | Set | First minute | Expected | BTC observed | BTC missing | LINK observed | LINK missing | Both | Both missing | Both, share | Valid | Return | Comparison return | Fills |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | design | 2020-01-01T00:00Z | 40,320 | 40,319 | 1 | 40,319 | 1 | 40,319 | 1 | 100.0% | yes | insufficient warmup |  |  |
| 1 | design | 2020-01-29T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -67.697% | +14.985% | 3,532 |
| 2 | design | 2020-02-26T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -91.657% | -30.501% | 6,010 |
| 3 | design | 2020-03-25T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -80.568% | +25.273% | 4,012 |
| 4 | design | 2020-04-22T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -77.399% | +28.147% | 3,508 |
| 5 | design | 2020-05-20T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -53.523% | -0.197% | 2,074 |
| 6 | design | 2020-06-17T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -51.508% | +48.604% | 2,310 |
| 7 | design | 2020-07-15T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -71.028% | +41.251% | 3,510 |
| 8 | design | 2020-08-12T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -78.312% | -10.439% | 4,134 |
| 9 | design | 2020-09-09T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -67.907% | -10.461% | 3,000 |
| 10 | design | 2020-10-07T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -60.015% | +25.142% | 2,838 |
| 11 | design | 2020-11-04T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -72.535% | +30.950% | 4,356 |
| 12 | design | 2020-12-02T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -78.193% | +16.781% | 3,964 |
| 13 | design | 2020-12-30T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -90.523% | +57.364% | 6,772 |
| 14 | design | 2021-01-27T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -81.817% | +31.056% | 5,632 |
| 15 | design | 2021-02-24T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -86.078% | +7.246% | 5,114 |
| 16 | design | 2021-03-24T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -79.613% | +24.595% | 4,174 |
| 17 | design | 2021-04-21T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -88.735% | -7.594% | 5,570 |
| 18 | design | 2021-05-19T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -87.619% | -24.439% | 6,454 |
| 19 | design | 2021-06-16T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -86.105% | -24.956% | 4,696 |
| 20 | design | 2021-07-14T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -79.311% | +42.204% | 4,262 |
| 21 | design | 2021-08-11T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -78.125% | +8.471% | 3,914 |
| 22 | design | 2021-09-08T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -79.468% | +2.942% | 4,408 |
| 23 | design | 2021-10-06T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -68.673% | +20.477% | 3,594 |
| 24 | design | 2021-11-03T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -66.945% | -15.788% | 3,444 |
| 25 | design | 2021-12-01T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -71.668% | -18.188% | 4,142 |
| 26 | design | 2021-12-29T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -77.546% | -23.241% | 4,128 |
| 27 | design | 2022-01-26T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -73.873% | -3.220% | 3,566 |
| 28 | design | 2022-02-23T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -74.453% | +10.461% | 3,478 |
| 29 | design | 2022-03-23T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -64.008% | -4.954% | 2,386 |
| 30 | design | 2022-04-20T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -78.179% | -36.369% | 3,782 |
| 31 | design | 2022-05-18T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -83.263% | -19.981% | 4,070 |
| 32 | design | 2022-06-15T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -79.716% | -12.236% | 4,356 |
| 33 | design | 2022-07-13T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -73.357% | +33.388% | 3,544 |
| 34 | design | 2022-08-10T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -57.080% | -21.485% | 2,616 |
| 35 | design | 2022-09-07T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -65.628% | +11.928% | 3,228 |
| 36 | design | 2022-10-05T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -42.523% | +0.016% | 1,712 |
| 37 | design | 2022-11-02T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -74.935% | -12.431% | 3,310 |
| 38 | design | 2022-11-30T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -30.166% | -9.003% | 1,032 |
| 39 | design | 2022-12-28T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -43.090% | +24.088% | 1,678 |
| 40 | design | 2023-01-25T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -46.267% | +11.220% | 2,110 |
| 41 | design | 2023-02-22T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -58.932% | +5.946% | 2,660 |
| 42 | design | 2023-03-22T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -40.353% | +11.667% | 1,594 |
| 43 | design | 2023-04-19T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -34.576% | -16.866% | 1,342 |
| 44 | design | 2023-05-17T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -29.846% | -12.411% | 850 |
| 45 | design | 2023-06-14T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -42.317% | +17.444% | 1,688 |
| 46 | design | 2023-07-12T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -34.422% | +8.538% | 1,420 |
| 47 | design | 2023-08-09T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -31.099% | -15.729% | 990 |
| 48 | design | 2023-09-06T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -39.008% | +13.488% | 1,446 |
| 49 | design | 2023-10-04T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -51.489% | +39.712% | 2,240 |
| 50 | confirmation | 2023-11-01T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -65.222% | +18.348% | 3,052 |
| 51 | confirmation | 2023-11-29T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -56.658% | +7.911% | 2,434 |
| 52 | confirmation | 2023-12-27T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -64.297% | -5.996% | 3,046 |
| 53 | confirmation | 2024-01-24T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -54.965% | +32.850% | 2,300 |
| 54 | confirmation | 2024-02-21T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -70.365% | +2.653% | 3,422 |
| 55 | confirmation | 2024-03-20T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -66.779% | -8.472% | 2,848 |
| 56 | confirmation | 2024-04-17T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -54.227% | -3.757% | 2,492 |
| 57 | confirmation | 2024-05-15T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -50.456% | +12.321% | 2,056 |
| 58 | confirmation | 2024-06-12T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -52.702% | -14.228% | 2,272 |
| 59 | confirmation | 2024-07-10T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -61.383% | -12.691% | 2,610 |
| 60 | confirmation | 2024-08-07T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -58.539% | +2.241% | 2,530 |
| 61 | confirmation | 2024-09-04T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -49.660% | +6.177% | 1,914 |
| 62 | confirmation | 2024-10-02T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -49.966% | +13.172% | 1,896 |
| 63 | confirmation | 2024-10-30T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -69.509% | +36.605% | 3,834 |
| 64 | confirmation | 2024-11-27T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -74.966% | +26.786% | 4,278 |
| 65 | confirmation | 2024-12-25T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -72.623% | +6.208% | 3,364 |
| 66 | confirmation | 2025-01-22T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -70.741% | -21.610% | 3,290 |
| 67 | confirmation | 2025-02-19T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -73.850% | -17.926% | 3,806 |
| 68 | confirmation | 2025-03-19T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -66.639% | -5.568% | 2,922 |
| 69 | confirmation | 2025-04-16T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -50.052% | +33.305% | 2,170 |
| 70 | confirmation | 2025-05-14T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -59.384% | -2.798% | 2,364 |
| 71 | confirmation | 2025-06-11T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -47.145% | -5.542% | 1,732 |
| 72 | confirmation | 2025-07-09T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -58.377% | +10.865% | 2,468 |
| 73 | confirmation | 2025-08-06T00:00Z | 40,320 | 40,320 | 0 | 40,320 | 0 | 40,320 | 0 | 100.0% | yes | -66.067% | +20.242% | 2,802 |

Measured: receipts, one per stored exchange response: BTC 10,150 receipts in 69 files, LINK 10,150 receipts in 69 files. Months with an exchange answer that held no row: BTC none; LINK none. Months whose last wanted minute did not come back: BTC none; LINK none.

Measured, per month, with the first 16 characters of each SHA-256 (the stored series, then its receipts file); the complete values are in `exploration.json` under `data`:

| Month | BTC rows | BTC receipts | BTC series | BTC receipts file | LINK rows | LINK receipts | LINK series | LINK receipts file |
|---|---|---|---|---|---|---|---|---|
| 2020-01 | 44,640 | 150 | `03f958a67e0e765c` | `d36d9f11989e4f26` | 44,640 | 150 | `96cb6e104cbe6449` | `a282ee6522afd0ee` |
| 2020-02 | 41,760 | 140 | `c959fbca9c53367f` | `1ed6032a424bcff8` | 41,760 | 140 | `b9d14f9c06c748e4` | `aeb9819dce19b299` |
| 2020-03 | 44,640 | 150 | `307242cb9275c9e7` | `839cb4f0639d519a` | 44,640 | 150 | `ab4e07b5a09d9bd3` | `6dad5f81b764a9dc` |
| 2020-04 | 43,200 | 145 | `e3406c72c5b25380` | `c423c593344d41ab` | 43,200 | 145 | `efacf9296588367b` | `ae89516cf7c7499f` |
| 2020-05 | 44,640 | 150 | `988e83cf664bb7b6` | `852227d9dcc156dd` | 44,640 | 150 | `d955f783eef83235` | `5c759d041df30ac3` |
| 2020-06 | 43,200 | 145 | `74ab2b00043ad1d9` | `1e147c6b28705e12` | 43,200 | 145 | `dadffe430afcb17b` | `abc413a07844b355` |
| 2020-07 | 44,640 | 150 | `43643b823a3c8d5d` | `6b2d795e55f32172` | 44,640 | 150 | `9974e02ee4019ebb` | `4c24a746be6e3d64` |
| 2020-08 | 44,640 | 150 | `35a38abb7d058893` | `89c47f4bea8e03b9` | 44,640 | 150 | `a120e89346b585d1` | `d48910a46c5ec50e` |
| 2020-09 | 43,200 | 145 | `35d4f7a51e3a454d` | `0a41d9bbc93324d3` | 43,200 | 145 | `6da281eecaccdfe0` | `7873e724040a3016` |
| 2020-10 | 44,640 | 150 | `c21f3d541a617540` | `5f497290793c7181` | 44,640 | 150 | `9ac1131c29660dd8` | `b49feba52d11a168` |
| 2020-11 | 43,200 | 145 | `8ccb7e147692432a` | `48a36f1cc5dce7b0` | 43,200 | 145 | `1735803edd14a193` | `73052a4860e333b6` |
| 2020-12 | 44,640 | 150 | `19ca970645670540` | `4281b861d226e441` | 44,640 | 150 | `a66c4f7fc22bc636` | `afd06d522e693ca2` |
| 2021-01 | 44,640 | 150 | `8b239b986ceae351` | `39f45eff1a923c16` | 44,640 | 150 | `b8e3fd954612eb9c` | `7680c68e1fee111e` |
| 2021-02 | 40,320 | 135 | `1c3f90d5de4b04fb` | `24eae42bc4049aa2` | 40,320 | 135 | `e4d147403c85c4c4` | `7e7989ea66ea1e2f` |
| 2021-03 | 44,640 | 150 | `4580f2a0b17240b0` | `3e6a26d5b6c2b98a` | 44,640 | 150 | `6dd7096776dde1a6` | `4b31f3f691aa9b75` |
| 2021-04 | 43,200 | 145 | `d8ff8872fffa8767` | `56f9486e2ab42756` | 43,200 | 145 | `c288658841f60f14` | `79d309319e577ea3` |
| 2021-05 | 44,640 | 150 | `80031d5a3ed19180` | `383be88cea935a90` | 44,640 | 150 | `b33fb94856ee2a27` | `742314926a07e0f2` |
| 2021-06 | 43,200 | 145 | `a677e03abb011b69` | `2aa6514656eff3d2` | 43,200 | 145 | `87fac7bbba5722e9` | `0aecdd793a3d1f07` |
| 2021-07 | 44,640 | 150 | `777e31da16f680e1` | `9cf9a1343c61d843` | 44,640 | 150 | `07af76123a97eb58` | `ab6d9a94e4fb791e` |
| 2021-08 | 44,640 | 150 | `2179ed48f467c3d7` | `1d7a4585d2207003` | 44,640 | 150 | `208b75078ef76f55` | `39ac096b36d02311` |
| 2021-09 | 43,200 | 145 | `9ac2025db9215a06` | `b0ecd79de5864555` | 43,200 | 145 | `30cbcea16bf2f4f5` | `72d24e382bd545e6` |
| 2021-10 | 44,640 | 150 | `6e93ff7e1d71ed63` | `d9a7a79662b7632d` | 44,640 | 150 | `88557ae3ecd58a08` | `214b212d1c8ec44d` |
| 2021-11 | 43,200 | 145 | `61a5fa27a0d1fd82` | `18b246f6dae87b42` | 43,200 | 145 | `d6371c6120e78c0c` | `29968a59a4bb8258` |
| 2021-12 | 44,640 | 150 | `4569dd37e2edc8d3` | `336760940f751fa8` | 44,640 | 150 | `e2ab53c4d3e60110` | `d1c92827213cf8e7` |
| 2022-01 | 44,640 | 150 | `37fb38c39beffc60` | `02ab85cd7fac852b` | 44,640 | 150 | `330dfdd81d101486` | `4cf479dca52f7e66` |
| 2022-02 | 40,320 | 135 | `7f7626b1f330fe65` | `e9e1b75e4955b26b` | 40,320 | 135 | `989f7530710d4e4c` | `2ff4b75f3249e08e` |
| 2022-03 | 44,640 | 150 | `09e45af49f3da8c1` | `c46bc6557e79c74d` | 44,640 | 150 | `325b15fe6390e9d3` | `0dd3282bcc607dff` |
| 2022-04 | 43,200 | 145 | `d887c7c19d7afc0e` | `ec2a16ded4670717` | 43,200 | 145 | `48e2691b3e41ee72` | `ab2659acc5c252d5` |
| 2022-05 | 44,640 | 150 | `acc6207640a48fbf` | `feee94a16e312113` | 44,640 | 150 | `f62807f75645e45c` | `1aae76466499075b` |
| 2022-06 | 43,200 | 145 | `25f51a576ebdd5bc` | `8f05990d26ac16cf` | 43,200 | 145 | `0548377f315832e9` | `ac98eb414519a470` |
| 2022-07 | 44,640 | 150 | `5768d9ee5d9fc997` | `8054fda5707cb3ff` | 44,640 | 150 | `472ee4ec0ab36c9a` | `aaed4c18d71b4125` |
| 2022-08 | 44,640 | 150 | `c9acf0bfbbc753e2` | `6f554d6449bebcb3` | 44,640 | 150 | `db0214cb57dd5685` | `3d1d86e60f6a533c` |
| 2022-09 | 43,200 | 145 | `dba9ff2c16aaa4b6` | `671c720ba7982dca` | 43,200 | 145 | `0ae50d752cc326c0` | `355dc0b3fd33b811` |
| 2022-10 | 44,640 | 150 | `7fb463f6ca83e402` | `cb2e50df1df8e4f9` | 44,640 | 150 | `6c3851a59f573481` | `f283581eccb5d712` |
| 2022-11 | 43,200 | 145 | `3b89665331043da3` | `2e9018802c07b883` | 43,200 | 145 | `08e5be52c9c7039c` | `e78d589284a708d4` |
| 2022-12 | 44,640 | 150 | `b2758af672b9a7cb` | `63741283648bd49f` | 44,640 | 150 | `a8454ff76d0774b0` | `fae79dd2b1888041` |
| 2023-01 | 44,640 | 150 | `4a27840c40b4882c` | `51e8d81df2301f8b` | 44,640 | 150 | `951b636c0f55dcca` | `b8d23ba5dfdc6019` |
| 2023-02 | 40,320 | 135 | `69317d2d545ec3d4` | `dbdee3d4de3db4a7` | 40,320 | 135 | `537c1c6dce6fae2a` | `d0b7e881d69beeb1` |
| 2023-03 | 44,640 | 150 | `274e20d2ce61f452` | `d96756cc980f2d91` | 44,640 | 150 | `b8dda58eea5d7887` | `3790ebb9f15d53c9` |
| 2023-04 | 43,200 | 145 | `0e42c608d9246a90` | `de81eeedef8305fa` | 43,200 | 145 | `764328efb8740bc2` | `5c211e671aa9082f` |
| 2023-05 | 44,640 | 150 | `9fd4d514817309dd` | `ed22af456d0fdcfd` | 44,640 | 150 | `5d4f054556ba1d29` | `5614b22107b8391f` |
| 2023-06 | 43,200 | 145 | `ba67d7519263e68e` | `22289e4639bdb85a` | 43,200 | 145 | `9f250d6f81c6f89a` | `04054824c180acc7` |
| 2023-07 | 44,640 | 150 | `f005c02b6fe095c9` | `b005a355afc347d7` | 44,640 | 150 | `825669bab93eac3a` | `cb622ddfeb86d452` |
| 2023-08 | 44,640 | 150 | `c6e75c970ebeee67` | `b1a9929357530658` | 44,640 | 150 | `ffc0c3ea6e07c5b0` | `6654b4de3f1ce375` |
| 2023-09 | 43,200 | 145 | `0f5f93446a9db879` | `17ba3d654a603655` | 43,200 | 145 | `81ca7aa5e530f9bb` | `7e4038e3e64308a9` |
| 2023-10 | 44,640 | 150 | `544bc622bdfe134c` | `2d22f426b23de07e` | 44,640 | 150 | `34ae6638b5249858` | `7c84ee8dafd45ac4` |
| 2023-11 | 43,200 | 145 | `1a0abd742207fe37` | `078d09929d7e44ed` | 43,200 | 145 | `a99c7e0a73972385` | `995e9169438d1a85` |
| 2023-12 | 44,640 | 150 | `e06537ef23a8c7e6` | `f8fc7e48e3352ad5` | 44,640 | 150 | `b67945476219e7a1` | `7a00fcb8fa423114` |
| 2024-01 | 44,640 | 150 | `cf3477e7c7901098` | `935595f9a0337365` | 44,640 | 150 | `6426ccab31a62046` | `de288c4f0106e3ee` |
| 2024-02 | 41,760 | 140 | `2d7842fa2b8acda5` | `46ba644644545892` | 41,760 | 140 | `4d626c3b94b1985a` | `df8fc866f8d4150b` |
| 2024-03 | 44,640 | 150 | `54ec99141ee2ca76` | `b94a797bc74941c0` | 44,640 | 150 | `5435bedf245ff509` | `023ff6e50b54580d` |
| 2024-04 | 43,200 | 145 | `bd2075262a47e2cd` | `91f61be4693d969c` | 43,200 | 145 | `25e8ac575bb318df` | `6aac408d6a629e58` |
| 2024-05 | 44,640 | 150 | `3b43381d28a0c008` | `9b19548625b9d892` | 44,640 | 150 | `82d6d11216bb365e` | `4df01bfb1f9bcdd1` |
| 2024-06 | 43,200 | 145 | `338ab3d8233241ad` | `16cbb6649ce8a243` | 43,200 | 145 | `96b69aea3de225f3` | `5e72af98e66aea70` |
| 2024-07 | 44,640 | 150 | `9c00988caa1d3f40` | `7e0ae609cad2efa8` | 44,640 | 150 | `bb192fea7141e225` | `9eb615d6d6e1923c` |
| 2024-08 | 44,640 | 150 | `7c3f2ebc24fd39b9` | `5a6bf21ba850f3d0` | 44,640 | 150 | `dd4045b2c693db25` | `2c4cb6d0c38c7178` |
| 2024-09 | 43,200 | 145 | `4249a1646d27624e` | `86bfd129736d3826` | 43,200 | 145 | `dbf21afc3075dee0` | `7ddcdf1e115009a8` |
| 2024-10 | 44,640 | 150 | `66a0578d342ad64e` | `766d821e167283c7` | 44,640 | 150 | `adec594043ff8df8` | `1f6881736848633a` |
| 2024-11 | 43,200 | 145 | `9179bf4e80861543` | `f178e9f33ce1bcad` | 43,200 | 145 | `9a718de30a3a4650` | `371ad10b61f0a1ab` |
| 2024-12 | 44,640 | 150 | `fcffe13918bc6c2a` | `f237fb35afe76eb5` | 44,640 | 150 | `cc37c20f6d7c7c16` | `04111d060319cfdd` |
| 2025-01 | 44,640 | 150 | `7ad72a5c05dbfb0a` | `215d1f2e038b813e` | 44,640 | 150 | `4c9ce32c74455e33` | `5b008dfa464539bf` |
| 2025-02 | 40,320 | 135 | `6c2f7a76c2653ae3` | `2a78cbdb165533a9` | 40,320 | 135 | `12fda7a66cf6c876` | `6898f2f08f476533` |
| 2025-03 | 44,640 | 150 | `7828582ccc5fb244` | `2686cbdb7e2ab108` | 44,640 | 150 | `d665c41a1ce3fdec` | `101ae1442608778f` |
| 2025-04 | 43,200 | 145 | `a4c02793684b8a10` | `7e2ba685b583f59a` | 43,200 | 145 | `57b9a0329c39e274` | `b4246a531dce2269` |
| 2025-05 | 44,640 | 150 | `f2df73a699a0d376` | `9ef5b1c47cc64174` | 44,640 | 150 | `309d1b3ad7585167` | `41bc76c64ea68690` |
| 2025-06 | 43,200 | 145 | `c9fe8890041cc1c1` | `c79c26a0e8335ffb` | 43,200 | 145 | `d8a562cc2be6b8fe` | `788158d7bea677fa` |
| 2025-07 | 44,640 | 150 | `62cbbbd9e78a5385` | `4a643a37f5d3c7f4` | 44,640 | 150 | `2550aa49741a2247` | `1d15180fa2f67a63` |
| 2025-08 | 44,640 | 150 | `b40a5cf9b336f328` | `b93d1c76b89faa75` | 44,640 | 150 | `5420ae737c812633` | `644d7d0c8de53a38` |
| 2025-09 | 41,760 | 140 | `cb72a557a11dda0e` | `076112495ce9e9b3` | 41,760 | 140 | `2f2c723bf75c0d12` | `54f257e85f8463c2` |

## Readings

How each sentence of `research/PROTOCOL.md` is applied where it could be read two ways (its "Readings"):

1. *Warmup.* A window is run as if the app replayed `[first shared minute, last shared minute]`: each asset keeps rows from `max(60, 2 × lookback + 10)` minutes before the first shared minute, and the run is refused unless each asset has `lookback + 1` rows at or before it. Family L has no such refusal; a decision without a usable `past` is skipped.
2. *Session end.* The session ends at the window's last shared minute. When the window's nominal last minute is missing for an asset, that end is earlier, and decisions whose horizon would pass it are skipped as the engine skips them. No price is involved; only decisions within one horizon of the end are affected.
3. *Hold-through.* `E` is read after that frame's stop-loss sales and before the decision's own sells. "Held" means quantity above zero at that point. A kept position is never resized and keeps its original fee-inclusive cost basis for the stop loss. A same-frame stop-out is a skipped decision, as in the engine. "Available cash" is the cash on hand at that asset's buy.
4. *BTC-led.* "BTC's forecast is unavailable" means BTC's drift cannot be computed from BTC's history. A BTC stop-out on that frame does not skip LINK. The app's warmup refusal still applies to each asset's own series.
5. *Long lookback.* "At most 60 minutes older" includes exactly 60 minutes.
6. *Neighbours* (used in Nomination) are the up to four settings one grid step away on exactly one of the two axes (lookback or span, and buffer), same horizon, stop and switches. They count whether or not they are eligible.
7. *Invalid windows.* A window that is invalid for a setting (low coverage, which is invalid for every setting, or refused for that setting) enters none of that setting's counts, means, standard deviations or scores, and it keeps its place in the window order: the windows either side of it are not an adjacent pair for the autocorrelation. For the search-adjusted p-value every one of the 50 design windows can be drawn in a resample, valid or not, and a drawn window adds nothing to a setting it is invalid for. For the confirmation p-value the resamples draw from the nominee's valid confirmation windows only.
8. *Comparison account.* `b` is defined on every window above the coverage floor. The buy-and-hold reading uses the windows valid for the nominee; the comparison account's own row uses every confirmation window above the floor and the same `k`.
9. *Descriptive figures.* The autocorrelation at lag `j` pairs valid windows exactly `j` places apart and divides by the same sum of squared deviations as lag 1; it is reported as computed, not floored. The halves of the confirmation set are windows 50 to 61 and 62 to 73. "The third in which `b` was lowest" is the `floor(n / 3)` of the nominee's `n` valid confirmation windows with the smallest `b`, ties to the earlier window.

Further readings this study had to make. **They are not in the protocol**:

- Eligible: "a fill in at least half of them" is counted as 2 x (valid design windows with at least one buy or sell of the paper account) >= (valid design windows).
- Identical design returns: two eligible settings of a family count once when their returns are equal in every design window and invalid in the same windows, compared as the numbers the simulator returned. They are represented by the first of them in the family's grid order.
- "How many distinct return vectors the ten considered settings held" is reported as three numbers per family: the distinct settings considered (ten, or fewer when the family has fewer distinct eligible settings), the eligible settings those stand for once identical ones are counted in, and the distinct return vectors among the ten highest-scoring eligible settings before identical ones are counted once.
- Neighbours: each neighbour's T is the score of the Measures section over its own valid design windows (0 when sd is 0 or it has fewer than two). The median of two or four values is the mean of the middle two. A setting with no neighbour in the searched grid, possible only when a subset is searched, cannot qualify.
- Statistics follow the conventions of research/stats.mjs: "sd is 0" means no spread beyond rounding, a resampled statistic within 1e-12 of the observed score counts as at least it, both tests use the seed 20261118, and a search-adjusted p-value of 0 means below 1 / resamples. "How many had a positive design mean" counts every searched setting of the family; the count among eligible settings is reported beside it.
- Confirmation: k is the number of nominees over all families. The feeBps 10 and feeBps 40 reruns use the same windows as the default run; their p-values are reported, not used.
- The comparison account's return b on a window does not depend on the setting: it is bought at the window's first shared minute and valued at its last, at default costs. It is taken once per window above the coverage floor from the fast simulator's comparison account (the one research/fastsim.test.mjs checks against the engine), on a run that the warmup rule cannot refuse, so a window refused for a nominee still has its b. The study stops if any nominee's own run of a window gives another b.
- The comparison account's own row: the confirmation p-value and the conditions of "confirmed at default costs" (at least 20 valid windows, mean above 0, p-value below 0.05 / k) applied to b, with k the number of nominees. With no nominee there is no k: the row is reported without saying whether it meets the conditions.
- Buy-and-hold reading: computed by research/stats.mjs buyAndHoldReading on the nominee's default-cost returns and b on the same confirmation windows, with k the number of nominees, the protocol's minimum of valid confirmation windows, and the resamples and seed of the confirmation p-value. A fit that cannot be computed (b without spread, or fewer than two windows) reads "no"; with fewer than three windows the intercept's p-value is taken as 1, and a fit without residual has an intercept p-value of 1 (the convention for a sample without spread).
- Descriptive figures (Reading 9) are computed at default costs on the nominee's returns aligned to the confirmation windows. An autocorrelation with no pair of valid windows that far apart is 0. A half, or the lowest third, without a valid window has no mean (n/a); the lowest third of fewer than three valid windows is empty. b is compared as the number the simulator returned. Scaled-down runs split their confirmation windows into a first half of floor(N / 2) windows and the rest.
- Direction sign test: the app's two-sided exact sign test (report-card.js) on direction hits against misses, flat forecasts excluded, pooled over the nominee's valid confirmation windows, per asset, at default costs.
- Cost hurdle: at every scored minute of a valid window (design and confirmation) whose minute one horizon later exists for that asset anywhere in its series, the absolute log move over the horizon; the median over those minutes against the round trip 2 x (feeBps + slippageBps + halfSpreadBps).
- Engine check: every nominee is rerun on all its design and confirmation windows above the coverage floor. The final value must agree within 1e-9 relative and the number of fills exactly, and a window refused for the setting must be refused by both. A long-lookback nominee with hold-through runs on the hold-through oracle, fed the history its rule reads.
- The default setting, the comparison account's own row and the cost hurdle read confirmation windows. They are computed after the nominees are fixed and feed no selection.
- "Fetched from the exchange" is read as: the manifest carries the exchange's source label, and every receipt bound to a month of the range names a request to https://api.exchange.coinbase.com for that asset's candles. A month holding no receipt is not complete.

## Deviations

None.

## What this result would and would not establish

Limits that no test on these windows can remove (`research/PROTOCOL.md`, "What the tests can and cannot do"; the measured tables these items and the next paragraph refer to are there, written from `research/calibration.json`):

- **Rare large losses.** A rule that gains a little in most windows and loses a lot in one window out of twenty looks excellent in every sample that happens to contain no such loss; with 24 windows that is about three samples in ten. The worst window and the skewness are reported so this shape can be seen, but an unseen loss cannot be.
- **Regimes.** When good and bad windows come in stretches lasting several windows, 24 or 50 windows hold only a handful of independent stretches, and a sample that happens to hold few bad ones looks excellent. Substitutes were measured (a t-test on means of blocks of three, four or six windows, and a long-run variance with four lags) and none brought the confirmation test back to its level on 24 windows. So the limit is stated instead: **every label in this protocol assumes that a setting's good and bad windows do not come in stretches longer than about one window, and for these two assets that cannot be assumed.** The lag-1 autocorrelation of 24 windows does not reveal such stretches, which is why lags 1 to 4, the two halves and the lowest third are reported beside it.
- **Low power.** The table below shows how often a real mean is found. "Not confirmed" does not show that a smaller positive mean is absent.

- A confirmed nominee means only that one setting, chosen on 2020 to 2023, also had a positive mean modeled return on 2023 to 2025 at these cost assumptions. If the buy-and-hold reading beside it is *no*, that return cannot be told apart from holding a share of the two assets while they rose, and it justifies nothing further. If the reading is *yes*, it would justify writing a held-out contract for that setting and nothing more: not a demonstrated trading advantage, not executable fills, not future profit. Both carry the limits measured above. They pass too often when good and bad windows come in regimes, so a pass is a reason to test on untouched data and never a finding by itself. Replay quotes are candle closes with an assumed spread; latency, queue position, market impact, taxes and funding are not modeled, and the fee assumption is one venue's published rate, not a measured cost. If nothing is confirmed, that finding is bounded the same way: none of the settings searched was confirmed on these windows at these costs, which does not show that no rule could be. Either outcome is reported with the same prominence.
- Simulated cash only. No orders, keys, wallets or real-money path exist or are added.

Measured: this run searched 13,200 settings on 50 design windows and ran 5 nominees on 24 confirmation windows.
