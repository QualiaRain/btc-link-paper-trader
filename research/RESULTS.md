# Exploration results

Written by `node research/study.mjs` together with `exploration.json` (format `paper-trail-exploration-v3`), from which every number below is taken. **This is exploration, not evidence.** It can nominate a setting for a pre-registered held-out test; it cannot establish that any rule makes money. Simulated cash only: no orders, keys or wallets exist. A number labelled Measured was produced by this run; all other text is fixed by `research/PROTOCOL.md`.

## Status: what was run

- Protocol. Measured: `research/PROTOCOL.md`, SHA-256 `c34ab60690a945b25280202dba61e988dc183f6c4eecdf9e0a832d9803e96797`; state against the commit: committed.
- Code. Measured: commit `61e6be10d1c245645bedf947702f5bc63157b7ac`; every module that ran is committed at that commit: yes; tracked files modified anywhere in the repository: no; research modules untracked: no; `engine.js` equals the engine at commit `6f6b693`: yes.
- Calibration. Measured: `research/calibration.json`, SHA-256 `f217fe05980492506f19fa7212ca142dc261916c2a3f11a803803976ee3b2fc3`, says the protocol's two tables were measured with `research/stats.mjs` SHA-256 `a3e219d6dfb4150f9617306830b0815cb828cb1e408922185744518c5e15d063`; the `research/stats.mjs` that ran has SHA-256 `a3e219d6dfb4150f9617306830b0815cb828cb1e408922185744518c5e15d063`; the same: yes.
- Data. Measured: candle store (research/fetch-candles.mjs); source "Coinbase Exchange public completed one-minute candles (https://api.exchange.coinbase.com)"; complete exchange store: yes (read from the store's own records, its source label and the origin each receipt names, which cannot prove where a file came from); manifest SHA-256 `9e362b7c22c0ec18c95062d193e4a9cb13b43f43d7f0590130823eab9db5d0c5`; 3,022,560 BTC rows and 3,022,560 LINK rows, closes from 2020-01-01T00:01:00.000Z to 2025-09-30T00:00:00.000Z.
- Run. Measured: started 2026-12-10T17:29:17.078Z; wall time 80.7 s; Node v22.23.5; 4 worker threads.
- Search. Measured: 13,200 settings on 50 design windows (50 above the coverage floor), 647,520 simulations at default costs; 24 confirmation windows. Both tests: 10,000 resamples, seed 20261118.
- Earlier record. Measured: none was replaced. Only the two output paths are checked for an earlier record (`exploration.json` in the output directory, and the report): a record written to any other path is not seen.
- Deviations from the protocol. Measured: none.

Measured: the modules that ran.

| Module | SHA-256 | State against the commit |
|---|---|---|
| `research/study.mjs` | `9abf26c18c8236efab70899eafb86f8df105dc5028bf217e6aecd846b0514070` | committed |
| `research/study-worker.mjs` | `68d52e25ac0d0571e62b87e03320c5b32f8497deff49540522358237840edbca` | committed |
| `research/report.mjs` | `e0dbbc4b759729ccd4eaf2243f56afcbd59a4d26d8aab84e6f7d2175f38c1080` | committed |
| `research/fastsim.mjs` | `cccc28d1f34f1f4e2256060f7982acd878b0043a1cf28094f2106a1a543b53e8` | committed |
| `research/windows.mjs` | `25828ac41788d178c06ba8c2a685a9a094fe0914bd6a74679d596c86f6917a4e` | committed |
| `research/settings.mjs` | `0933a34edb760dd2af1a906aacb04d3f98421b69c70e596f0d23f8a2b671350f` | committed |
| `research/stats.mjs` | `a3e219d6dfb4150f9617306830b0815cb828cb1e408922185744518c5e15d063` | committed |
| `research/dataset.mjs` | `f64699bf51526de212a5fd4375581a9a6c8af62e92a9ecd5b3db739abf61efcc` | committed |
| `research/engine-run.mjs` | `0030b2355de58ad8c0307ce3cf1f460607bc29b3ee612284bb2d54a8c53ac351` | committed |
| `research/holdthrough-oracle.mjs` | `fef005a9ce178199fe63c0349b394fa58ea496c74b892f7d76ba65b12b1717ff` | committed |
| `engine.js` | `aaed70f6e241435c50108927fa625be6f7dc439cfb0bf4006bdabdabf050ea05` | committed |
| `replay.js` | `4fc4c7106d96e3c3a97464758c65e15d8fbba70c0c9e237e01cb761a259cc38f` | committed |
| `report-card.js` | `f62c313bbf27059875a2921f046706dda7700de226129efa9ca7e692ae36c3d7` | committed |

## Nominees and their labels

Measured: 5 nominees, at most one per family, chosen on the design windows only. With k = 5 a nominee is confirmed only on at least 20 valid confirmation windows, with a mean return above 0 and a confirmation p-value below 0.05 / 5 = 0.0100. Beside each label stands its buy-and-hold reading: "yes" needs at least 20 valid windows, an intercept above 0 and a reading p-value below the same 0.0100; anything else is "no".

- **P-h1440-l30-b40-s0** (the app's rule; 1440-minute horizon; lookback 30 observations; buffer 40 bps; no stop loss): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return -0.553% per window over 24 valid confirmation windows, confirmation p-value 0.5804 against 0.0100, mean return at feeBps 10 -2.822%; buy-and-hold fit intercept -3.116%, slope 0.469, reading p-value 0.9551. In plain words: on these windows at these costs this setting was not confirmed, because its mean return is not above 0, and its confirmation p-value is not below 0.0100; and its buy-and-hold reading is no, because the fit's intercept is not above 0, and the reading's p-value 0.9551 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.469.
- **H-h1440-l30-b40-s0** (the app's rule with hold-through (a rule change, not in the app); 1440-minute horizon; lookback 30 observations; buffer 40 bps; no stop loss): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return +0.388% per window over 24 valid confirmation windows, confirmation p-value 0.4435 against 0.0100, mean return at feeBps 10 -0.959%; buy-and-hold fit intercept -2.195%, slope 0.473, reading p-value 0.8789. In plain words: on these windows at these costs this setting was not confirmed, because its confirmation p-value is not below 0.0100; and its buy-and-hold reading is no, because the fit's intercept is not above 0, and the reading's p-value 0.8789 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.473.
- **R-h5-l10-b160-s0** (the app's rule with the forecast reversed (a rule change, not in the app); 5-minute horizon; lookback 10 observations; buffer 160 bps; no stop loss): **CONFIRMED AND COST-ROBUST; more than a share of buy-and-hold: yes**. Measured: mean return +0.835% per window over 24 valid confirmation windows, confirmation p-value 0.0050 against 0.0100, mean return at feeBps 10 +0.796%; buy-and-hold fit intercept +0.860%, slope -0.005, reading p-value 0.0068. In plain words: at default costs it had at least 20 valid confirmation windows, a mean return above 0 and a confirmation p-value below 0.0100; rerun with feeBps 10 its mean return stayed above 0; and its return is more than a share of buy-and-hold: on 24 valid windows the fit's intercept is above 0 and the reading's p-value 0.0068 is below 0.0100.
- **X-h1-l2-b80-s0** (the app's rule with LINK's forecast taken from BTC's drift (a rule change, not in the app); 1-minute horizon; lookback 2 observations; buffer 80 bps; no stop loss): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return -0.100% per window over 24 valid confirmation windows, confirmation p-value 0.8102 against 0.0100, mean return at feeBps 10 -0.142%; buy-and-hold fit intercept -0.147%, slope 0.009, reading p-value 0.9286. In plain words: on these windows at these costs this setting was not confirmed, because its mean return is not above 0, and its confirmation p-value is not below 0.0100; and its buy-and-hold reading is no, because the fit's intercept is not above 0, and the reading's p-value 0.9286 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.009.
- **L-h1440-span40320-b0-s300-hold1** (long lookback (a rule change, not in the app); 1440-minute horizon; drift measured over 28 days; buffer 0 bps; stop loss 300 bps; hold-through on): **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: mean return +3.270% per window over 24 valid confirmation windows, confirmation p-value 0.1279 against 0.0100, mean return at feeBps 10 +4.094%; buy-and-hold fit intercept +0.495%, slope 0.508, reading p-value 0.4059. In plain words: on these windows at these costs this setting was not confirmed, because its confirmation p-value is not below 0.0100; and its buy-and-hold reading is no, because the reading's p-value 0.4059 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.508.

The comparison account's own row: half BTC, half LINK, bought once and held, same costs, put through the same confirmation calculation on every confirmation window above the coverage floor (Reading 8). Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +5.462% | 16.437 | 1.30 | 0.34 | 0.22 | 0.1029 | 0.0870 | 0.1029 | 58.3% | -21.610% (window 66) |
| feeBps 10 | 24 | +5.294% | 16.411 | 1.26 | 0.34 | 0.22 | 0.1095 | 0.0940 | 0.1095 | 58.3% | -21.736% (window 66) |
| feeBps 40 | 24 | +4.664% | 16.312 | 1.12 | 0.34 | 0.22 | 0.1371 | 0.1219 | 0.1371 | 58.3% | -22.204% (window 66) |

Measured: simply holding did not pass the test a nominee is confirmed by, on these windows and with the nominees' bar: at least 20 valid windows: yes (24); mean above 0: yes (+5.462%); confirmation p below 0.05 / 5 = 0.0100: no (0.1029).

What a label means, and no more:

- A confirmed nominee whose buy-and-hold reading is no had a return that cannot be told apart from holding a share of the two assets over the same windows; it justifies nothing further.
- A confirmed nominee whose buy-and-hold reading is yes would justify writing a held-out contract for that setting and nothing more.
- "Not confirmed" says only that on these windows at these costs the setting was not confirmed. It does not show that a smaller positive mean is absent.
- Every label assumes that a setting's windows are independent of one another (last section). Either outcome is reported with the same prominence.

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

- The search-adjusted p-value answers: how often would the best of this many settings look this good if none had a positive mean? It is reported with the nominees, not used as a gate. How often it passes when no setting has a positive mean is the first table of `research/PROTOCOL.md`, "What the tests can and cannot do (measured on simulated data, before any real data)", measured there at the width of one family of P, H or R and of all families pooled; families X and L have no column of their own.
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

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: no; confirmation p below 0.05 / 5 = 0.0100: no (0.5804); mean above 0 at feeBps 10: no (-2.822%). Only the default row and the feeBps 10 mean decide the label, and the buy-and-hold reading below stands beside it; the other p-values are reported, not used.

More than a share of buy-and-hold. Measured at default costs: r = intercept + slope × b fitted by least squares over 24 valid windows: intercept -3.116% (standard error 1.756; one-sided p-value for intercept > 0, Student's t with n − 2 degrees of freedom: 0.9551), slope 0.469 (standard error 0.103); the confirmation p-value of the series r − slope × b: 0.9503; the reading's p-value, the larger of the two: 0.9551, against 0.05 / 5 = 0.0100. At least 20 valid windows: yes; intercept above 0: no; p-value below 0.0100: no. Reading: **no**. In plain words: its buy-and-hold reading is no, because the fit's intercept is not above 0, and the reading's p-value 0.9551 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.469. Reported, not used: the reading at feeBps 10 is no (p 0.9975), at feeBps 40 no (p 1.0000).

The shape of the returns (Reading 9): descriptive figures, not tests. Measured at default costs: the autocorrelation of r at lags 1 to 4: 0.17, -0.23, -0.04, -0.01; the mean of r in the first half of the confirmation windows, windows 50 to 61: +1.711% over 12 valid windows, and in the second half, windows 62 to 73: -2.817% over 12 valid windows; the mean of r over the 8 valid windows in which b was lowest (windows 66, 67, 58, 59, 55, 52, 68, 71, lowest b first): -7.851%, where b averaged -11.504%.

Reported alongside, not pass/fail. Measured at default costs: comparison account mean +5.462%; average fills per window 54.6; average fees per window $5.52. Direction sign test, two-sided, forecasts pooled over the windows: BTC 308 hits, 340 misses, 0 flat, hit rate 47.5%, p 0.2233; LINK 332 hits, 313 misses, 3 flat, hit rate 51.5%, p 0.4785. Confirmation windows refused for this setting: none.

### H-h1440-l30-b40-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family H; 49 valid windows; mean return +5.310%, sd 15.159; t 2.45, lag-1 autocorrelation 0.18, so T 2.03; skewness -0.01; share of windows above 0 65.3%; average fills per window 27.8. Neighbours' T: `H-h1440-l20-b40-s0` 0.39, `H-h1440-l30-b20-s0` 2.02, `H-h1440-l30-b80-s0` 2.01, `H-h1440-l45-b40-s0` 0.71; median 1.36. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.7463, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +0.388% | 11.359 | 0.14 | 0.34 | 0.15 | 0.4435 | 0.4351 | 0.4435 | 54.2% | -20.995% (window 67) |
| feeBps 10 | 24 | -0.959% | 11.390 | -0.35 | 0.35 | 0.15 | 0.6366 | 0.6202 | 0.6366 | 54.2% | -23.442% (window 67) |
| feeBps 40 | 24 | -4.878% | 10.504 | -2.01 | 0.28 | 0.12 | 0.9720 | 0.9673 | 0.9720 | 33.3% | -24.228% (window 67) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: yes; confirmation p below 0.05 / 5 = 0.0100: no (0.4435); mean above 0 at feeBps 10: no (-0.959%). Only the default row and the feeBps 10 mean decide the label, and the buy-and-hold reading below stands beside it; the other p-values are reported, not used.

More than a share of buy-and-hold. Measured at default costs: r = intercept + slope × b fitted by least squares over 24 valid windows: intercept -2.195% (standard error 1.826; one-sided p-value for intercept > 0, Student's t with n − 2 degrees of freedom: 0.8789), slope 0.473 (standard error 0.107); the confirmation p-value of the series r − slope × b: 0.8765; the reading's p-value, the larger of the two: 0.8789, against 0.05 / 5 = 0.0100. At least 20 valid windows: yes; intercept above 0: no; p-value below 0.0100: no. Reading: **no**. In plain words: its buy-and-hold reading is no, because the fit's intercept is not above 0, and the reading's p-value 0.8789 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.473. Reported, not used: the reading at feeBps 10 is no (p 0.9646), at feeBps 40 no (p 0.9997).

The shape of the returns (Reading 9): descriptive figures, not tests. Measured at default costs: the autocorrelation of r at lags 1 to 4: 0.15, -0.22, -0.03, 0.00; the mean of r in the first half of the confirmation windows, windows 50 to 61: +2.705% over 12 valid windows, and in the second half, windows 62 to 73: -1.930% over 12 valid windows; the mean of r over the 8 valid windows in which b was lowest (windows 66, 67, 58, 59, 55, 52, 68, 71, lowest b first): -6.929%, where b averaged -11.504%.

Reported alongside, not pass/fail. Measured at default costs: comparison account mean +5.462%; average fills per window 29.2; average fees per window $2.94. Direction sign test, two-sided, forecasts pooled over the windows: BTC 308 hits, 340 misses, 0 flat, hit rate 47.5%, p 0.2233; LINK 332 hits, 313 misses, 3 flat, hit rate 51.5%, p 0.4785. Confirmation windows refused for this setting: none.

### R-h5-l10-b160-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family R; 49 valid windows; mean return +1.809%, sd 3.246; t 3.90, lag-1 autocorrelation 0.04, so T 3.76; skewness 1.58; share of windows above 0 61.2%; average fills per window 20.0. Neighbours' T: `R-h5-l7-b160-s0` 2.60, `R-h5-l10-b80-s0` 0.50, `R-h5-l10-b320-s0` 0.00, `R-h5-l15-b160-s0` 3.48; median 1.55. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.2457, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +0.835% | 1.456 | 2.81 | 1.56 | -0.18 | 0.0050 | 0.0003 | 0.0050 | 58.3% | -1.416% (window 57) |
| feeBps 10 | 24 | +0.796% | 1.471 | 2.65 | 1.41 | -0.21 | 0.0071 | 0.0007 | 0.0071 | 50.0% | -1.573% (window 57) |
| feeBps 40 | 24 | +0.249% | 1.019 | 1.20 | 0.86 | -0.05 | 0.1219 | 0.1029 | 0.1219 | 29.2% | -2.156% (window 57) |

Label: **CONFIRMED AND COST-ROBUST; more than a share of buy-and-hold: yes**. Measured: at least 20 valid windows: yes (24); mean above 0: yes; confirmation p below 0.05 / 5 = 0.0100: yes (0.0050); mean above 0 at feeBps 10: yes (+0.796%). Only the default row and the feeBps 10 mean decide the label, and the buy-and-hold reading below stands beside it; the other p-values are reported, not used.

More than a share of buy-and-hold. Measured at default costs: r = intercept + slope × b fitted by least squares over 24 valid windows: intercept +0.860% (standard error 0.321; one-sided p-value for intercept > 0, Student's t with n − 2 degrees of freedom: 0.0068), slope -0.005 (standard error 0.019); the confirmation p-value of the series r − slope × b: 0.0041; the reading's p-value, the larger of the two: 0.0068, against 0.05 / 5 = 0.0100. At least 20 valid windows: yes; intercept above 0: yes; p-value below 0.0100: yes. Reading: **yes**. In plain words: its return is more than a share of buy-and-hold: on 24 valid windows the fit's intercept is above 0 and the reading's p-value 0.0068 is below 0.0100. Reported, not used: the reading at feeBps 10 is yes (p 0.0065), at feeBps 40 no (p 0.1358).

The shape of the returns (Reading 9): descriptive figures, not tests. Measured at default costs: the autocorrelation of r at lags 1 to 4: -0.18, -0.11, -0.14, -0.12; the mean of r in the first half of the confirmation windows, windows 50 to 61: +0.875% over 12 valid windows, and in the second half, windows 62 to 73: +0.795% over 12 valid windows; the mean of r over the 8 valid windows in which b was lowest (windows 66, 67, 58, 59, 55, 52, 68, 71, lowest b first): +1.198%, where b averaged -11.504%.

Reported alongside, not pass/fail. Measured at default costs: comparison account mean +5.462%; average fills per window 4.8; average fees per window $0.49. Direction sign test, two-sided, forecasts pooled over the windows: BTC 98,669 hits, 94,742 misses, 101 flat, hit rate 51.0%, p < 0.0001; LINK 95,692 hits, 93,393 misses, 4,427 flat, hit rate 50.6%, p < 0.0001. Confirmation windows refused for this setting: none.

### X-h1-l2-b80-s0

Design windows, default costs. Measured: rank 1 among the ten considered of family X; 49 valid windows; mean return +0.817%, sd 5.001; t 1.14, lag-1 autocorrelation -0.06, so T 1.14; skewness 4.76; share of windows above 0 26.5%; average fills per window 24.7. Neighbours' T: `X-h1-l1-b80-s0` 1.00, `X-h1-l2-b40-s0` -0.99, `X-h1-l2-b160-s0` 0.96, `X-h1-l3-b80-s0` 0.82; median 0.89. Eligible settings with identical design returns, which it stands for: `X-h1-l2-b80-s1000`. Search-adjusted p of the best T: family 0.9655, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | -0.100% | 0.523 | -0.81 | -1.63 | 0.15 | 0.7865 | 0.8102 | 0.8102 | 8.3% | -2.023% (window 59) |
| feeBps 10 | 24 | -0.142% | 0.394 | -1.53 | -3.28 | 0.14 | 0.9302 | 0.9788 | 0.9788 | 0.0% | -1.775% (window 59) |
| feeBps 40 | 24 | +0.000% | 0.000 | 0.00 | 0.00 | 0.00 | 1.0000 | 1.0000 | 1.0000 | 0.0% | +0.000% (window 50) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: no; confirmation p below 0.05 / 5 = 0.0100: no (0.8102); mean above 0 at feeBps 10: no (-0.142%). Only the default row and the feeBps 10 mean decide the label, and the buy-and-hold reading below stands beside it; the other p-values are reported, not used.

More than a share of buy-and-hold. Measured at default costs: r = intercept + slope × b fitted by least squares over 24 valid windows: intercept -0.147% (standard error 0.111; one-sided p-value for intercept > 0, Student's t with n − 2 degrees of freedom: 0.9002), slope 0.009 (standard error 0.007); the confirmation p-value of the series r − slope × b: 0.9286; the reading's p-value, the larger of the two: 0.9286, against 0.05 / 5 = 0.0100. At least 20 valid windows: yes; intercept above 0: no; p-value below 0.0100: no. Reading: **no**. In plain words: its buy-and-hold reading is no, because the fit's intercept is not above 0, and the reading's p-value 0.9286 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.009. Reported, not used: the reading at feeBps 10 is no (p 0.9961), at feeBps 40 no (p 1.0000).

The shape of the returns (Reading 9): descriptive figures, not tests. Measured at default costs: the autocorrelation of r at lags 1 to 4: 0.15, 0.24, -0.01, -0.11; the mean of r in the first half of the confirmation windows, windows 50 to 61: -0.311% over 12 valid windows, and in the second half, windows 62 to 73: +0.111% over 12 valid windows; the mean of r over the 8 valid windows in which b was lowest (windows 66, 67, 58, 59, 55, 52, 68, 71, lowest b first): -0.278%, where b averaged -11.504%.

Reported alongside, not pass/fail. Measured at default costs: comparison account mean +5.462%; average fills per window 2.2; average fees per window $0.22. Direction sign test, two-sided, forecasts pooled over the windows: BTC 477,723 hits, 485,222 misses, 4,711 flat, hit rate 49.6%, p < 0.0001; LINK 470,618 hits, 463,235 misses, 33,803 flat, hit rate 50.4%, p < 0.0001. Confirmation windows refused for this setting: none.

### L-h1440-span40320-b0-s300-hold1

Design windows, default costs. Measured: rank 1 among the ten considered of family L; 50 valid windows; mean return +4.717%, sd 14.213; t 2.35, lag-1 autocorrelation 0.00, so T 2.34; skewness 0.89; share of windows above 0 46.0%; average fills per window 10.4. Neighbours' T: `L-h1440-span20160-b0-s300-hold1` 1.88, `L-h1440-span40320-b20-s300-hold1` 1.87; median 1.88. Eligible settings with identical design returns, which it stands for: none. Search-adjusted p of the best T: family 0.4653, all families 0.4531 (reported, not a gate).

Confirmation windows. Measured:

| Cost level | Valid windows | Mean return | sd | T | Skewness | Lag-1 autocorrelation | p (Student t) | p (resample) | Confirmation p (larger of the two) | Share of windows above 0 | Worst window |
|---|---|---|---|---|---|---|---|---|---|---|---|
| default (feeBps 2) | 24 | +3.270% | 11.675 | 1.17 | 0.64 | 0.16 | 0.1279 | 0.1078 | 0.1279 | 50.0% | -15.288% (window 65) |
| feeBps 10 | 24 | +4.094% | 10.733 | 1.58 | 0.89 | 0.16 | 0.0636 | 0.0394 | 0.0636 | 50.0% | -10.585% (window 70) |
| feeBps 40 | 24 | -1.247% | 4.423 | -1.37 | -0.31 | 0.01 | 0.9074 | 0.9229 | 0.9229 | 16.7% | -12.270% (window 73) |

Label: **NOT CONFIRMED; more than a share of buy-and-hold: no**. Measured: at least 20 valid windows: yes (24); mean above 0: yes; confirmation p below 0.05 / 5 = 0.0100: no (0.1279); mean above 0 at feeBps 10: yes (+4.094%). Only the default row and the feeBps 10 mean decide the label, and the buy-and-hold reading below stands beside it; the other p-values are reported, not used.

More than a share of buy-and-hold. Measured at default costs: r = intercept + slope × b fitted by least squares over 24 valid windows: intercept +0.495% (standard error 1.799; one-sided p-value for intercept > 0, Student's t with n − 2 degrees of freedom: 0.3928), slope 0.508 (standard error 0.106); the confirmation p-value of the series r − slope × b: 0.4059; the reading's p-value, the larger of the two: 0.4059, against 0.05 / 5 = 0.0100. At least 20 valid windows: yes; intercept above 0: yes; p-value below 0.0100: no. Reading: **no**. In plain words: its buy-and-hold reading is no, because the reading's p-value 0.4059 is not below 0.0100. In the protocol's words, "*No* means the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison account." Here the slope is 0.508. Reported, not used: the reading at feeBps 10 is no (p 0.1644), at feeBps 40 no (p 0.8563).

The shape of the returns (Reading 9): descriptive figures, not tests. Measured at default costs: the autocorrelation of r at lags 1 to 4: 0.16, -0.36, -0.17, -0.01; the mean of r in the first half of the confirmation windows, windows 50 to 61: +3.160% over 12 valid windows, and in the second half, windows 62 to 73: +3.380% over 12 valid windows; the mean of r over the 8 valid windows in which b was lowest (windows 66, 67, 58, 59, 55, 52, 68, 71, lowest b first): -2.698%, where b averaged -11.504%.

Reported alongside, not pass/fail. Measured at default costs: comparison account mean +5.462%; average fills per window 9.8; average fees per window $0.96. Direction sign test, two-sided, forecasts pooled over the windows: BTC 319 hits, 329 misses, 0 flat, hit rate 49.2%, p 0.7237; LINK 310 hits, 338 misses, 0 flat, hit rate 47.8%, p 0.2888. Confirmation windows refused for this setting: none.

Every window's return, fills and fees are in `exploration.json` under `nominees`.

## Engine check

Every nominee is rerun window by window through an engine before it is reported; a disagreement stops the study and nothing is written. Tolerance: 1e-9 relative on the final value, fills equal. Measured: `engine.js` (SHA-256 `aaed70f6e241435c50108927fa625be6f7dc439cfb0bf4006bdabdabf050ea05`) equals the engine at commit `6f6b693`: yes.

| Nominee | Reference it was checked against | Windows compared | Windows refused by both | Largest relative difference in final value | Fills equal |
|---|---|---|---|---|---|
| `P-h1440-l30-b40-s0` | unmodified engine | 73 | 1 | 0.0e+0 | yes |
| `H-h1440-l30-b40-s0` | engine with its scheduled-decision branch replaced (hold-through oracle) | 73 | 1 | 0.0e+0 | yes |
| `R-h5-l10-b160-s0` | unmodified engine fed the history the rule reads | 73 | 1 | 0.0e+0 | yes |
| `X-h1-l2-b80-s0` | unmodified engine fed the history the rule reads | 73 | 1 | 0.0e+0 | yes |
| `L-h1440-span40320-b0-s300-hold1` | engine with its scheduled-decision branch replaced (hold-through oracle), fed the history the rule reads | 74 | 0 | 0.0e+0 | yes |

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

Measured: receipts, one per stored exchange response: BTC 10,150 receipts in 69 files, LINK 10,150 receipts in 69 files.

Measured, from the store's own records: months with an exchange answer that held no row: BTC none; LINK none. Months whose last wanted minute did not come back: BTC none; LINK none. Months that hold no row: BTC none; LINK none.

"Fetched from the exchange" is read from the store's own records: the source label in its manifest and the origin each receipt names. That catches accidents and cannot prove where a file came from.

Measured, per month, with the first 16 characters of each SHA-256 (the stored series, then its receipts file); the complete values are in `exploration.json` under `data`:

| Month | BTC rows | BTC receipts | BTC series | BTC receipts file | LINK rows | LINK receipts | LINK series | LINK receipts file |
|---|---|---|---|---|---|---|---|---|
| 2020-01 | 44,640 | 150 | `03f958a67e0e765c` | `ea78da4aeeac3b00` | 44,640 | 150 | `96cb6e104cbe6449` | `c100d0d1b6501370` |
| 2020-02 | 41,760 | 140 | `c959fbca9c53367f` | `5eb34aa77627c232` | 41,760 | 140 | `b9d14f9c06c748e4` | `4a6c23f74f4efc31` |
| 2020-03 | 44,640 | 150 | `307242cb9275c9e7` | `84a85795e840fbf3` | 44,640 | 150 | `ab4e07b5a09d9bd3` | `5d3728ec6dc7307b` |
| 2020-04 | 43,200 | 145 | `e3406c72c5b25380` | `a55272bf04c752fe` | 43,200 | 145 | `efacf9296588367b` | `3308c05ba2ca0b51` |
| 2020-05 | 44,640 | 150 | `988e83cf664bb7b6` | `805dab167b8f4699` | 44,640 | 150 | `d955f783eef83235` | `d2e19c32ad5d2ae6` |
| 2020-06 | 43,200 | 145 | `74ab2b00043ad1d9` | `7b14ad5387c32fdc` | 43,200 | 145 | `dadffe430afcb17b` | `be098fe0e4c5b1a9` |
| 2020-07 | 44,640 | 150 | `43643b823a3c8d5d` | `3a22295d2a3ded43` | 44,640 | 150 | `9974e02ee4019ebb` | `de24cac6338bdafa` |
| 2020-08 | 44,640 | 150 | `35a38abb7d058893` | `a280f265ce1e5462` | 44,640 | 150 | `a120e89346b585d1` | `74deb351e473a636` |
| 2020-09 | 43,200 | 145 | `35d4f7a51e3a454d` | `09690fdd2bb4efcd` | 43,200 | 145 | `6da281eecaccdfe0` | `994bc0e808348a4f` |
| 2020-10 | 44,640 | 150 | `c21f3d541a617540` | `bf47891674caee51` | 44,640 | 150 | `9ac1131c29660dd8` | `56d055b18b3e4aaa` |
| 2020-11 | 43,200 | 145 | `8ccb7e147692432a` | `3c882c70032a6265` | 43,200 | 145 | `1735803edd14a193` | `a5a66e57a5dd728a` |
| 2020-12 | 44,640 | 150 | `19ca970645670540` | `ebba48b6cf34eca6` | 44,640 | 150 | `a66c4f7fc22bc636` | `c2e766751f645955` |
| 2021-01 | 44,640 | 150 | `8b239b986ceae351` | `8af9b0cea7e3459e` | 44,640 | 150 | `b8e3fd954612eb9c` | `31cbecd4c6a584ec` |
| 2021-02 | 40,320 | 135 | `1c3f90d5de4b04fb` | `5c199a8a6b3acbe3` | 40,320 | 135 | `e4d147403c85c4c4` | `8505443e3a5cab64` |
| 2021-03 | 44,640 | 150 | `4580f2a0b17240b0` | `1736dbe47d2c247d` | 44,640 | 150 | `6dd7096776dde1a6` | `7e8f2f926be2e1ec` |
| 2021-04 | 43,200 | 145 | `d8ff8872fffa8767` | `c708c60b5f6acfa0` | 43,200 | 145 | `c288658841f60f14` | `d092c33f63c91f01` |
| 2021-05 | 44,640 | 150 | `80031d5a3ed19180` | `2bd8617688552d78` | 44,640 | 150 | `b33fb94856ee2a27` | `730b84b339b5843f` |
| 2021-06 | 43,200 | 145 | `a677e03abb011b69` | `8ab3db00d8bc5e11` | 43,200 | 145 | `87fac7bbba5722e9` | `0477654710b53847` |
| 2021-07 | 44,640 | 150 | `777e31da16f680e1` | `1dad9838e8791100` | 44,640 | 150 | `07af76123a97eb58` | `0743d756c65d1986` |
| 2021-08 | 44,640 | 150 | `2179ed48f467c3d7` | `8477e945594d7a25` | 44,640 | 150 | `208b75078ef76f55` | `98552d1855fcbbdf` |
| 2021-09 | 43,200 | 145 | `9ac2025db9215a06` | `c6b518f05e5260c9` | 43,200 | 145 | `30cbcea16bf2f4f5` | `c2d0aed045911e79` |
| 2021-10 | 44,640 | 150 | `6e93ff7e1d71ed63` | `1d50c8390df59981` | 44,640 | 150 | `88557ae3ecd58a08` | `2df6250ce0c774ff` |
| 2021-11 | 43,200 | 145 | `61a5fa27a0d1fd82` | `b1b1e50996d334eb` | 43,200 | 145 | `d6371c6120e78c0c` | `210aeedc3945f909` |
| 2021-12 | 44,640 | 150 | `4569dd37e2edc8d3` | `c5771ff81603aeda` | 44,640 | 150 | `e2ab53c4d3e60110` | `650f34846fa6e78d` |
| 2022-01 | 44,640 | 150 | `37fb38c39beffc60` | `99db9fc3c4602520` | 44,640 | 150 | `330dfdd81d101486` | `3e2fb9a29f258734` |
| 2022-02 | 40,320 | 135 | `7f7626b1f330fe65` | `c1210eb3a46dedc4` | 40,320 | 135 | `989f7530710d4e4c` | `78511e8d7013c715` |
| 2022-03 | 44,640 | 150 | `09e45af49f3da8c1` | `177e5197f4d7abf3` | 44,640 | 150 | `325b15fe6390e9d3` | `d3d33b78d11f502b` |
| 2022-04 | 43,200 | 145 | `d887c7c19d7afc0e` | `6cf67d1984bb8e74` | 43,200 | 145 | `48e2691b3e41ee72` | `afbfccc00bbf3b72` |
| 2022-05 | 44,640 | 150 | `acc6207640a48fbf` | `e7b829ebc85586f6` | 44,640 | 150 | `f62807f75645e45c` | `483f77737580c76d` |
| 2022-06 | 43,200 | 145 | `25f51a576ebdd5bc` | `322011947d0b30a1` | 43,200 | 145 | `0548377f315832e9` | `d21091ea7e768f81` |
| 2022-07 | 44,640 | 150 | `5768d9ee5d9fc997` | `aba3089f3de96b98` | 44,640 | 150 | `472ee4ec0ab36c9a` | `859ad77d1debfa07` |
| 2022-08 | 44,640 | 150 | `c9acf0bfbbc753e2` | `e421fae14c6d3de3` | 44,640 | 150 | `db0214cb57dd5685` | `f21e529ccf4b9e61` |
| 2022-09 | 43,200 | 145 | `dba9ff2c16aaa4b6` | `d58e216d5379dfc9` | 43,200 | 145 | `0ae50d752cc326c0` | `faa0b51ba675b77b` |
| 2022-10 | 44,640 | 150 | `7fb463f6ca83e402` | `8dd8a2ef852108b3` | 44,640 | 150 | `6c3851a59f573481` | `729b3cc7cfa36d56` |
| 2022-11 | 43,200 | 145 | `3b89665331043da3` | `4b5a1c6f8af40f3a` | 43,200 | 145 | `08e5be52c9c7039c` | `3cef358aaa2b685f` |
| 2022-12 | 44,640 | 150 | `b2758af672b9a7cb` | `b37709006d17cc3b` | 44,640 | 150 | `a8454ff76d0774b0` | `bb85670d6fac4579` |
| 2023-01 | 44,640 | 150 | `4a27840c40b4882c` | `6da43bfa27909bdb` | 44,640 | 150 | `951b636c0f55dcca` | `e5e20cf1715995a2` |
| 2023-02 | 40,320 | 135 | `69317d2d545ec3d4` | `faf4d586bb0c9819` | 40,320 | 135 | `537c1c6dce6fae2a` | `ad2f02ffe3d778a4` |
| 2023-03 | 44,640 | 150 | `274e20d2ce61f452` | `b7fa013c2fff05fa` | 44,640 | 150 | `b8dda58eea5d7887` | `64d0f65e50da382f` |
| 2023-04 | 43,200 | 145 | `0e42c608d9246a90` | `ebdb5507b8b5e5e3` | 43,200 | 145 | `764328efb8740bc2` | `db6dbf168bb472e3` |
| 2023-05 | 44,640 | 150 | `9fd4d514817309dd` | `91ca885cd576147c` | 44,640 | 150 | `5d4f054556ba1d29` | `2b4390ee951e0420` |
| 2023-06 | 43,200 | 145 | `ba67d7519263e68e` | `9a4df03cb1a7488c` | 43,200 | 145 | `9f250d6f81c6f89a` | `ec84561067776bf2` |
| 2023-07 | 44,640 | 150 | `f005c02b6fe095c9` | `4b4f6a5f81b647da` | 44,640 | 150 | `825669bab93eac3a` | `fdcf3469b836f762` |
| 2023-08 | 44,640 | 150 | `c6e75c970ebeee67` | `a63f5ae8bb3ee2da` | 44,640 | 150 | `ffc0c3ea6e07c5b0` | `0f509df45e8de742` |
| 2023-09 | 43,200 | 145 | `0f5f93446a9db879` | `fc74245d322fe1b9` | 43,200 | 145 | `81ca7aa5e530f9bb` | `8c7174f02d0a581f` |
| 2023-10 | 44,640 | 150 | `544bc622bdfe134c` | `1fdb4d9545d13cfb` | 44,640 | 150 | `34ae6638b5249858` | `ab8f7874b4eed5d2` |
| 2023-11 | 43,200 | 145 | `1a0abd742207fe37` | `4a769cd6a0060802` | 43,200 | 145 | `a99c7e0a73972385` | `bd872dc968f74b82` |
| 2023-12 | 44,640 | 150 | `e06537ef23a8c7e6` | `f91a4dac89a6fe84` | 44,640 | 150 | `b67945476219e7a1` | `74adca9962470deb` |
| 2024-01 | 44,640 | 150 | `cf3477e7c7901098` | `3ae8013c8ad7b52c` | 44,640 | 150 | `6426ccab31a62046` | `4f31cf7674ae8fb1` |
| 2024-02 | 41,760 | 140 | `2d7842fa2b8acda5` | `571fdca5ae117041` | 41,760 | 140 | `4d626c3b94b1985a` | `bd7b28c154240147` |
| 2024-03 | 44,640 | 150 | `54ec99141ee2ca76` | `61758a9ca809b451` | 44,640 | 150 | `5435bedf245ff509` | `61e16adffa78679a` |
| 2024-04 | 43,200 | 145 | `bd2075262a47e2cd` | `a2d7ae0464cb8193` | 43,200 | 145 | `25e8ac575bb318df` | `ae1fc1b105f21c4e` |
| 2024-05 | 44,640 | 150 | `3b43381d28a0c008` | `9c9f5b481a1aee42` | 44,640 | 150 | `82d6d11216bb365e` | `eb7ee3056d54f2fb` |
| 2024-06 | 43,200 | 145 | `338ab3d8233241ad` | `072c68c131188955` | 43,200 | 145 | `96b69aea3de225f3` | `5d036960a7b83da8` |
| 2024-07 | 44,640 | 150 | `9c00988caa1d3f40` | `a95a51aac024f880` | 44,640 | 150 | `bb192fea7141e225` | `4610866515e88f9d` |
| 2024-08 | 44,640 | 150 | `7c3f2ebc24fd39b9` | `46e83aa56bcf8786` | 44,640 | 150 | `dd4045b2c693db25` | `ce5c80ff8fda3733` |
| 2024-09 | 43,200 | 145 | `4249a1646d27624e` | `105db4d85249f34c` | 43,200 | 145 | `dbf21afc3075dee0` | `688d3281d8f4171b` |
| 2024-10 | 44,640 | 150 | `66a0578d342ad64e` | `452d427499ef441c` | 44,640 | 150 | `adec594043ff8df8` | `81ae7ffbeb52cdfa` |
| 2024-11 | 43,200 | 145 | `9179bf4e80861543` | `58113725f6de9cd6` | 43,200 | 145 | `9a718de30a3a4650` | `ecea77ffcec3cf3b` |
| 2024-12 | 44,640 | 150 | `fcffe13918bc6c2a` | `e5a46bec927d3136` | 44,640 | 150 | `cc37c20f6d7c7c16` | `6380939ed87cdcab` |
| 2025-01 | 44,640 | 150 | `7ad72a5c05dbfb0a` | `4ed958404a7a508e` | 44,640 | 150 | `4c9ce32c74455e33` | `e1b3419f29cd917d` |
| 2025-02 | 40,320 | 135 | `6c2f7a76c2653ae3` | `16e485ba86a16353` | 40,320 | 135 | `12fda7a66cf6c876` | `f9728d5a3453f293` |
| 2025-03 | 44,640 | 150 | `7828582ccc5fb244` | `87e06c57475efca8` | 44,640 | 150 | `d665c41a1ce3fdec` | `762d890d217f6e4d` |
| 2025-04 | 43,200 | 145 | `a4c02793684b8a10` | `d63068f81687b832` | 43,200 | 145 | `57b9a0329c39e274` | `fcc35bf54f5b4d14` |
| 2025-05 | 44,640 | 150 | `f2df73a699a0d376` | `128f06a275d81f6b` | 44,640 | 150 | `309d1b3ad7585167` | `37bf188294014842` |
| 2025-06 | 43,200 | 145 | `c9fe8890041cc1c1` | `694aac85134b4c71` | 43,200 | 145 | `d8a562cc2be6b8fe` | `1e8961b32360867f` |
| 2025-07 | 44,640 | 150 | `62cbbbd9e78a5385` | `32fa32e75cff2b3b` | 44,640 | 150 | `2550aa49741a2247` | `2a468241318ab0ed` |
| 2025-08 | 44,640 | 150 | `b40a5cf9b336f328` | `f467b577083fd804` | 44,640 | 150 | `5420ae737c812633` | `54f7a218745aeb12` |
| 2025-09 | 41,760 | 140 | `cb72a557a11dda0e` | `bc54c85efb8b7638` | 41,760 | 140 | `2f2c723bf75c0d12` | `f2a40edcdb8b9dfa` |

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
- The best T of a family, and of all families, is the one research/stats.mjs names for the search-adjusted p-value: two scores within 1e-12 of each other (relative to the score, absolute below 1) are a tie, and a tie goes to the earlier setting in grid order. Nomination ranks by T as computed: only exactly equal scores are ties there.
- Confirmation: k is the number of nominees over all families. The feeBps 10 and feeBps 40 reruns use the same windows; their p-values are reported, not used.
- Buy-and-hold reading: b is the comparison account at the same cost level as r ("same costs"), so the feeBps 10 and feeBps 40 reruns each have a reading of their own. They are reported, not used: the reading beside a label is the one at default costs. "At least 20 valid windows" is the protocol's minimum of valid confirmation windows, which a scaled-down run sets to its own.
- The comparison account's own row: b does not depend on the setting, so it is read from the runs of one long-lookback setting, which Reading 1 never refuses. "Did simply holding pass?" is answered by the conditions of "confirmed at default costs": at least the minimum of valid confirmation windows, mean(b) > 0 and a confirmation p-value below 0.05 / k. With no nominee there is no k: the numbers are reported without a bar.
- Descriptive figures are computed on r and b at default costs. A scaled-down run, whose confirmation set is not windows 50 to 73, splits its own confirmation windows into halves by position, and a list of odd length gives its middle window to the first half.
- Direction sign test: the app's two-sided exact sign test (report-card.js) on direction hits against misses, flat forecasts excluded, pooled over the nominee's valid confirmation windows, per asset, at default costs.
- Cost hurdle: at every scored minute of a valid window (design and confirmation) whose minute one horizon later exists for that asset anywhere in its series, the absolute log move over the horizon; the median over those minutes against the round trip 2 x (feeBps + slippageBps + halfSpreadBps).
- Engine check: every nominee is rerun on all its design and confirmation windows above the coverage floor. The final value must agree within 1e-9 relative and the number of fills exactly, and a window refused for the setting must be refused by both. A long-lookback nominee with hold-through runs on the hold-through oracle, fed the history its rule reads.
- The default setting and the cost hurdle read confirmation windows. They are computed after the nominees are fixed and feed no selection.

## Deviations

None.

## What this result would and would not establish

The protocol bounds either outcome as follows:

> A confirmed nominee means only that one setting, chosen on 2020 to 2023, also had a positive mean modeled return on 2023 to 2025 at these cost assumptions. If the buy-and-hold reading beside it is *no*, that return cannot be told apart from holding a share of the two assets while they rose, and it justifies nothing further. If the reading is *yes*, it would justify writing a held-out contract for that setting and nothing more: not a trading edge, not executable fills, not future profit. Both carry the limits measured above. They pass too often when windows are not independent of one another, so a pass is a reason to test on untouched data and never a finding by itself. Replay quotes are candle closes with an assumed spread; latency, queue position, market impact, taxes and funding are not modeled, and the fee assumption is one venue's published rate, not a measured cost. If nothing is confirmed, that finding is bounded the same way: none of the settings searched was confirmed on these windows at these costs, which does not show that no rule could be. Either outcome is reported with the same prominence.
>
> Simulated cash only. No orders, keys, wallets or real-money path exist or are added.

The "limits measured above" in that quotation are the protocol's limits that no test on these windows can remove (`research/PROTOCOL.md`, "What the tests can and cannot do (measured on simulated data, before any real data)"; the measured figures are in its two tables):

- **Rare large losses.** A rule that gains a little in most windows and loses a lot in one window out of twenty looks excellent in every sample that happens to contain no such loss; with 24 windows that is about three samples in ten. The worst window and the skewness are reported so this shape can be seen, but an unseen loss cannot be.
- **Dependence between windows.** The tests keep their stated level only when windows are independent of one another. When each window leans on the one before (runs), or good and bad windows come in stretches lasting several windows (regimes), every test passes more often than its level: by how much, on simulated returns, is in the protocol's first table ("How often each test passes when there is nothing to find"), and the substitutes an independent verifier tried in a scratch measurement did not bring the confirmation test back to its level. So the limit is stated instead: **every label in this protocol assumes that a setting's windows are independent of one another, and for these two assets that cannot be assumed.** The autocorrelations of 24 windows barely show such stretches. Lags 1 to 4, the two halves and the lowest third are reported so that the shape of a nominee's returns can be seen; none of them is a test.
- **Low power.** How often a real mean is found is the protocol's second table ("How often a real mean is found"). "Not confirmed" does not show that a smaller positive mean is absent.

Not one of those limits, from the same section's reading of its first table (A rising market, the last row): A long-only rule gains whenever the two assets rise, so a mean above zero can be nothing more than time spent invested. The last row of the protocol's first table measures a simulated rule with no timing value, only time invested in a rising market: the confirmation test is right to pass it, since its mean really is above zero, and the buy-and-hold reading stays near its level. That is why the reading stands beside every label.

Measured: this run searched 13,200 settings on 50 design windows and ran 5 nominees on 24 confirmation windows; 1 of them was confirmed, each with its buy-and-hold reading beside its label above.
