# Exploration protocol: can any setting of this rule make money after costs?

> **Status: FIXED before any exploration data was retrieved; amended twice, also before any data.** The first
> version is commit `5a82208` (2026-11-18). Amendment 1 (commit `6c9c9f2`) and Amendment 2, both 2026-11-19,
> correct defects that independent verifiers found; every change is listed with its reason under "Amendments" at
> the end. At each of these commits the only market data in the working tree is the bundled 30-hour sample: no
> exploration candle has been fetched, so no rule in this file was written or changed with knowledge of the data
> it will be applied to.
> Authorization level: agent proposal (Claude Code), written in answer to J's request "make me money". This is
> **exploration, not evidence**. It can nominate a candidate for a pre-registered held-out test; it cannot
> establish that any rule makes money, and nothing here is frozen as an evaluation contract.

## Why this exists

`docs/HOW_THIS_WAS_BUILT.md` records that on the bundled sample the default seven-minute rule lost money and that
a typical seven-minute move was far smaller than one round trip of costs. The open draft evaluation contract
([PR 9](https://github.com/QualiaRain/btc-link-paper-trader/pull/9)) asks a different question: whether the default
rule calls *direction* better than chance on held-out windows. Neither answers the money question: **is there any
setting of the app's rule, or any small change to the rule, whose return after modeled costs is positive on data
it was not chosen on?**

Answering that needs a search over settings, and a search needs data that a held-out test will never draw from.
This protocol fixes the data, the settings searched, the selection rule and the confirmation rule before the data
exists in this environment, so the result cannot be shaped by having seen it.

## Data boundary (the held-out range is not touched)

- Source: Coinbase Exchange public completed one-minute candles for BTC-USD and LINK-USD, the app's own source.
- **Exploration range: candle buckets starting from `2020-01-01T00:00:00Z` up to, but not including,
  `2025-09-30T00:00:00Z`.** `research/fetch-candles.mjs` refuses any request reaching `2025-09-30T00:00:00Z` or
  later, with no override flag.
- The draft contract's eligible range is `2025-10-01` to `2026-10-01`. Nothing in that range, and nothing after it,
  is fetched, read or simulated by this exploration. The one-day gap before it is deliberate.
- **Consequence for any future contract:** once this study is run, every UTC day from `2020-01-01` to `2025-09-29`
  has been used to choose settings and must be listed under "Excluded as already seen" if a contract's eligible
  range ever reaches back that far.
- Each response keeps a receipt (URL, receive time, HTTP date, SHA-256 of the raw body, row count). Missing minutes
  are never filled. Raw data stays out of the repository (`.research-data/`, ignored); `research/results/` records
  per-month row counts, coverage, receipt counts and a SHA-256 of each month's stored series and receipts so a
  re-fetch can be compared.
- **The study runs only on a complete store:** every month from 2020-01 to 2025-09 present and complete for both
  assets, fetched from the exchange. A month that holds no row for an asset is not complete. "Fetched from the
  exchange" is read from the store's own records (its source label and the request receipts bound to each month);
  that catches accidents and cannot prove where a file came from. Anything else is refused unless an explicit
  option is given, and that option is recorded as a deviation at the top of the results.

## Windows

- 74 consecutive windows of 28 whole UTC days, window `k` covering minute closes from
  `2020-01-01T00:00Z + 28k days` through 23:59 of its last day (the same shape the draft contract's picker emits).
- **Design set: windows 0 to 49** (`2020-01-01` to `2023-11-01`). All searching and selection happens here.
- **Confirmation set: windows 50 to 73** (`2023-11-01` to `2025-09-03`). Looked at once, with the nominees fixed.
- Each window is one independent run from $1,000, exactly as the app's date-range replay would run it: warmup before
  the scored start, the comparison account bought at the first scored minute, positions closed on the last.
- The app refuses a range whose exact boundary minute is missing for either asset. Exploration instead scores from
  the first to the last minute of the window observed for **both** assets (stated as a deviation from the app).
- A window is **invalid for every setting** if fewer than 90% of its minutes are observed for both assets, and
  **invalid for one setting** if the app would have refused the run for lack of causal warmup. Invalid windows are
  dropped from that setting's statistics and listed in the results.
- Window 0 has no earlier data inside the exploration range, so the app's warmup rule refuses it for every setting
  of families P, H, R and X: those families have at most 49 design windows, and "all 74 windows" below means at
  most 73 for them.

## Simulation

The reference is the unmodified engine at commit `6f6b693` (`engine.js`, frames built as `replay.js` builds them).
Fixed for every run: `initialCash` 1000, `allocationFraction` 0.5, `maxQuoteAgeMs` 60000, `maxOutcomeLatenessMs`
30000, `maxDrawdownBps` 0, `dailyLossBps` 0, `cashYieldBps` 0, replay mode. **Costs: `feeBps` 2, `slippageBps` 2,
assumed half-spread 3 bps** (the README's cheapest-venue assumption, about 14 bps per round trip).

The search runs on `research/fastsim.mjs`, a purpose-built simulator. Its answer sheet is the engine itself:
`research/fastsim.test.mjs` runs random settings through both on the bundled sample and on synthetic series with
gaps, and requires final value, comparison value, fills, fees and forecast counts to agree (1e-9 relative for
floats, exact for counts). Every nominee is additionally rerun window by window through an engine before it is
reported: families P, R, X and L through the unmodified engine (R, X and L by feeding it the history their rule
reads), hold-through nominees through `research/holdthrough-oracle.mjs`, which is the same engine with only its
scheduled-decision branch replaced. The record states which reference each nominee was checked against, and the
SHA-256 of every module that ran, including whether `engine.js` still equals the one at `6f6b693`.

## Settings searched

| Family | What it is | Available in the app today | Settings |
|---|---|---|---|
| **P** | The app's rule. `horizonMs` in {1, 5, 7, 15, 60, 420, 1440} minutes (every horizon the app accepts) × `lookbackIntervals` in {1, 2, 3, 5, 7, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240} × `bufferBps` in {0, 5, 10, 20, 40, 80, 160, 320} × `stopLossBps` in {0, 100, 300, 1000}, `model` trend | Yes, typed into Config | 3,360 |
| **H** | P with *hold-through*: at a scheduled decision a held asset whose test again says buy is kept instead of sold and rebought | No (engine change) | 3,360 |
| **R** | P with the forecast reversed: the predicted drift is negated, so the rule buys after a fall | No (engine change) | 3,360 |
| **X** | P for the five horizons up to 60 minutes {1, 5, 7, 15, 60}, with LINK's forecast taken from BTC's drift (BTC unchanged) | No (engine change) | 2,400 |
| **L** | Long lookback: the drift is measured over a time span in {4h, 8h, 12h, 1d, 2d, 3d, 5d, 7d, 14d, 28d} instead of at most 240 observations × horizon in {60, 420, 1440} minutes × buffer in {0, 20, 80, 320} × stop in {0, 300, 1000} × hold-through {off, on} | No (engine change) | 720 |

13,200 settings in all. The same-price model is not searched: it never buys, so it is the cash line (0%).

Exact definitions of the four hypothetical changes, so they cannot drift after the data is seen:

- **Hold-through (H, and L when on).** At a scheduled decision compute each asset's forecast and buy test exactly
  as the engine does. Let `E` be the account's net liquidation value at that frame before any trade. First sell
  every held asset whose test says cash. Then, in the order BTC, LINK: a held asset whose test says buy is left
  untouched; an unheld asset whose test says buy is bought with `min(allocationFraction × E, available cash)`.
  Stop losses, the "no same-frame reentry" rule and the final close are unchanged. A decision the engine skips
  (insufficient history, or a horizon extending past the session end) sells that asset if held, which is the
  position the engine would be in.
- **Reversal (R).** `prediction = anchor × exp(−drift)`, with `drift` computed and clipped exactly as the engine
  computes it. Nothing else changes.
- **BTC-led (X).** LINK's `drift` is BTC's drift at the same frame (from BTC's own history); LINK's anchor and
  quotes stay LINK's. If BTC's forecast is unavailable, LINK's decision is skipped.
- **Long lookback (L).** `past` is the latest observation of that asset at or before `frame.time − span`, provided
  it is at most 60 minutes older than that; otherwise the decision is skipped as insufficient history.
  `drift = clip(log(last/past) × horizonMs / elapsed, ±0.03)` with the actual elapsed time, as in the engine.
  History may reach back before the window's first scored minute, inside the exploration range only.

Families H, R, X and L are evaluated to inform a decision J has not made (whether any rule change is worth
building). Their results are reported; nothing from them is added to the app by this work without J's call.

### Readings (how each sentence above is applied where it could be read two ways)

1. *Warmup.* A window is run as if the app replayed `[first shared minute, last shared minute]`: each asset keeps
   rows from `max(60, 2 × lookback + 10)` minutes before the first shared minute, and the run is refused unless
   each asset has `lookback + 1` rows at or before it. Family L has no such refusal; a decision without a usable
   `past` is skipped.
2. *Session end.* The session ends at the window's last shared minute. When the window's nominal last minute is
   missing for an asset, that end is earlier, and decisions whose horizon would pass it are skipped as the engine
   skips them. No price is involved; only decisions within one horizon of the end are affected.
3. *Hold-through.* `E` is read after that frame's stop-loss sales and before the decision's own sells. "Held" means
   quantity above zero at that point. A kept position is never resized and keeps its original fee-inclusive cost
   basis for the stop loss. A same-frame stop-out is a skipped decision, as in the engine. "Available cash" is the
   cash on hand at that asset's buy.
4. *BTC-led.* "BTC's forecast is unavailable" means BTC's drift cannot be computed from BTC's history. A BTC
   stop-out on that frame does not skip LINK. The app's warmup refusal still applies to each asset's own series.
5. *Long lookback.* "At most 60 minutes older" includes exactly 60 minutes.
6. *Neighbours* (used in Nomination) are the up to four settings one grid step away on exactly one of the two axes
   (lookback or span, and buffer), same horizon, stop and switches. They count whether or not they are eligible.
7. *Invalid windows.* A window that is invalid for a setting (low coverage, which is invalid for every setting, or
   refused for that setting) enters none of that setting's counts, means, standard deviations or scores, and it
   keeps its place in the window order: the windows either side of it are not an adjacent pair for the
   autocorrelation. For the search-adjusted p-value every one of the 50 design windows can be drawn in a resample,
   valid or not, and a drawn window adds nothing to a setting it is invalid for. For the confirmation p-value the
   resamples draw from the nominee's valid confirmation windows only.
8. *Comparison account.* `b` is defined on every window above the coverage floor. The buy-and-hold reading uses
   the windows valid for the nominee; the comparison account's own row uses every confirmation window above the
   floor and the same `k`.
9. *Descriptive figures.* The autocorrelation at lag `j` pairs valid windows exactly `j` places apart and divides
   by the same sum of squared deviations as lag 1; it is reported as computed, not floored. The halves of the
   confirmation set are windows 50 to 61 and 62 to 73. "The third in which `b` was lowest" is the `floor(n / 3)`
   of the nominee's `n` valid confirmation windows with the smallest `b`, ties to the earlier window.

## Measures

For setting `c` and window `w`: `r(c,w)` = net return of the paper account in percent (final net liquidation value
over $1,000, after every modeled cost), `b(w)` = the comparison account's return (half BTC, half LINK, bought once
and held, same costs). Cash returns 0.

- **Eligible:** the setting has at least 40 valid design windows and places at least one fill in at least half of
  them. A setting that never trades cannot be selected for returning exactly zero.
- **Score:** `T(c) = mean(r) / (sd(r) / sqrt(n)) × sqrt((1 − a) / (1 + a))` over its valid design windows, where
  `a` is the lag-1 autocorrelation of `r` in window order (sum of products of deviations over adjacent valid
  windows, divided by the sum of squared deviations), floored at 0. The second factor shrinks the score of a
  setting whose good and bad windows come in runs, because such windows are not independent observations.
  `T` is 0 when `sd` is 0.
- **Search-adjusted p-value:** resample the design windows with replacement 10,000 times (seed fixed in code, the
  same resampled windows for every setting). In each resample compute, for every eligible setting,
  `(mean*(c) − mean(c)) / (sd*(c) / sqrt(m*(c)))`, where `mean*`, `sd*` and `m*` are taken over the resampled
  windows valid for that setting (settings with fewer than two such windows or `sd*` of 0 are skipped in that
  resample), and take the maximum. The p-value is the share of resamples whose maximum is at least the observed
  maximum `T`. Reported per family and for all families pooled. It answers: how often would the best of this many
  settings look this good if none had a positive mean?

## Nomination (design set only)

Per family, take eligible settings in descending `T`, ties in the order the family's grid is enumerated. Settings
whose design returns are identical window for window count once, represented by the first of them. The first of
the ten highest-scoring distinct settings that has `mean(r) > 0` and whose neighbours have a median `T` above 0 is
that family's nominee. If none of the ten qualifies, the family nominates nothing. At most five nominees. The
search-adjusted p-values are reported with them, not used as a gate.

## Confirmation (one look at windows 50 to 73)

Each nominee is run once on the confirmation windows, at each cost level. With `k` nominees, compute on its valid
confirmation windows the score `T` exactly as defined above, and two one-sided p-values for it: Student's t with
`n − 1` degrees of freedom, and the share of 10,000 resamples of those windows (seed fixed in code) whose
studentized statistic `(mean* − mean) / (sd* / sqrt(n))` is at least `T`. The confirmation p-value is the larger
of the two.

- **Confirmed at default costs:** at least 20 valid confirmation windows, `mean(r) > 0`, and confirmation
  p-value `< 0.05 / k`.
- **Confirmed and cost-robust:** additionally `mean(r) > 0` when rerun with `feeBps` 10 (about 30 bps per round
  trip), following the README's warning that a result surviving only at the cheapest venue's costs is fragile.
- Otherwise **not confirmed**.

**More than a share of buy-and-hold: yes or no.** Stated beside the label of every nominee, wherever the label is
printed. A long-only rule gains whenever the two assets rise, so a mean above zero can be nothing more than time
spent invested. Fit `r = intercept + slope × b` by least squares over the nominee's valid confirmation windows.
The reading's p-value is the larger of the fit's one-sided p-value for `intercept > 0` (Student's t, `n − 2`
degrees of freedom) and the confirmation p-value defined above computed on the series `r − slope × b`. *Yes*
needs at least 20 valid windows, `intercept > 0` and that p-value `< 0.05 / k`; anything else is *no*. *No* means
the nominee's return on these windows cannot be told apart from holding the fraction `slope` of the comparison
account.

Reported alongside, not pass/fail: the comparison account's own returns `b` on the confirmation windows put
through the same confirmation calculation (did simply holding pass?); the intercept and slope with their standard
errors; the share of windows with `r > 0`; the worst window; the skewness of `r` and its autocorrelation at lags 1
to 4; the mean of `r` in each half of the confirmation set and over the third of windows in which `b` was lowest;
average fills and fees per window; the app's two-sided direction sign test on the nominee's forecasts pooled over
its confirmation windows; and the rerun at `feeBps` 40.

## What the tests can and cannot do (measured on simulated data, before any real data)

Every figure in this section describes the tests, not a rule and not a market. The figures are measured by
`node research/calibration.mjs` on simulated returns and recorded in `research/calibration.json`. The two tables
below are written from that file by the same command, and a test fails if they differ from it.

**How often each test passes when there is nothing to find.** In every row but the last, every true mean (for the
last column, every true intercept) is exactly zero. A cell near its column's level, 5% for the two search columns
and 1% for the other two, means the test is as strict as it claims. A lower cell means it is stricter than that. A
higher cell means it passes that many times too often.

<!-- calibration:sizes:start -->
| Simulated window returns | Search, one family (3,360 settings) | Search, all families pooled (13,200 settings) | Confirmation (24 windows) | Buy-and-hold reading (24 windows) |
|---|--:|--:|--:|--:|
| Level the test claims | 5% | 5% | 1% | 1% |
| Independent, bell-shaped | 3.8 ± 0.4 | 3.5 ± 0.6 | 0.58 ± 0.05 | 0.86 ± 0.07 |
| Independent, left-skewed (skewness -0.95) | 2.6 ± 0.4 | 2.6 ± 0.6 | 1.23 ± 0.08 | 1.51 ± 0.09 |
| Independent, left-skewed (skewness -1.75) | 2.8 ± 0.4 | 1.8 ± 0.5 | 1.59 ± 0.09 | 1.94 ± 0.10 |
| Independent, right-skewed (skewness +0.95) | 2.4 ± 0.3 | 1.6 ± 0.4 | 0.34 ± 0.04 | 0.40 ± 0.04 |
| Independent, half the windows without a trade | 0.2 ± 0.1 | 0.1 ± 0.1 | 0.60 ± 0.05 | 0.69 ± 0.06 |
| In runs (lag-1 autocorrelation 0.2), bell-shaped | 15.4 ± 0.8 | 17.5 ± 1.3 | 1.47 ± 0.08 | 1.75 ± 0.09 |
| In runs (0.2), left-skewed (-0.95) | 15.3 ± 0.8 | 18.4 ± 1.4 | 2.15 ± 0.10 | 2.71 ± 0.11 |
| In runs (0.2), left-skewed (-1.75) | 14.1 ± 0.8 | 13.4 ± 1.2 | 2.80 ± 0.12 | 3.29 ± 0.13 |
| Regimes (lag-1 autocorrelation 0.2), stretches of 4 windows on average | 35.6 ± 1.1 | 54.0 ± 1.8 | 2.45 ± 0.11 | 2.73 ± 0.12 |
| Regimes (0.2), stretches of 8 windows on average | 78.8 ± 0.9 | 95.0 ± 0.8 | 4.91 ± 0.15 | 4.75 ± 0.15 |
| A rising market (bell-shaped, no timing value, 40% invested) | – | – | 19.45 ± 0.28 | 1.08 ± 0.07 |

Each cell is the percentage of simulated studies (search columns) or nominees (the other two) that pass, ± its
standard error. Search: 2,000 at 3,360 settings (400 resamples each) and 800 at 13,200 settings (400 resamples each)
per row; a study passes when its search-adjusted p-value is below 0.05, every setting eligible and every setting with
all 50 windows valid (in the study window 0 is refused for every setting of families P, H, R and X, which have at
most 49). Families X (2,400 settings) and L (720 settings) are not measured at their own widths. The 3,360 settings
are the first of the 13,200, and both draw the same resampled windows, as in the study. The wider column has fewer
studies only because each costs about four times as much. The protocol's study uses 10,000 resamples. Confirmation
and reading: 20,000 nominees per row, one setting over 24 windows each, 10,000 resamples, k = 5; the confirmation
test passes with at least 20 valid windows, a mean above 0 and a p-value below 0.01, the reading when it says yes.

Rows. Skewed returns are a shifted lognormal with mean 0 and standard deviation 1. Without a trade: exactly half of
the windows return exactly 0 (in the search, the same windows for a cluster). In runs: a first-order autoregression
whose returns have lag-1 autocorrelation 0.2. Regimes: a good or a bad state, kept from one window to the next with
probability 0.75 and 0.875 (stretches of 4 and 8 windows on average), moves the mean by plus or minus 0.63 and 0.52
standard deviations, plus normal noise: mean exactly 0, lag-1 autocorrelation 0.2 as in the runs, autocorrelation at
lag 2 of 0.10 and 0.15 against 0.04 in the runs. The buy-and-hold reading tests r = 0.4 b + e, with e the row's
returns rescaled to a standard deviation of 3% and b the comparison account, drawn independently for every window
(and of e) from a normal distribution with mean 6% and standard deviation 15%. In the last row the confirmation test
is applied to that r as it is; a dash: does not apply (the protocol defines that row for the two 24-window tests
only). That row's reading cell simulates the same r as the first row's (bell-shaped e, the same b) on other simulated
nominees: the two cells are two samples of one rate, and differ only by sampling error.

The lag-1 autocorrelation of the 24 windows the confirmation test saw averaged -0.041 for independent bell-shaped
returns, 0.126, 0.125 and 0.126 in the runs rows and 0.122 and 0.096 in the regimes rows. Written by
`node research/calibration.mjs --write` from `research/calibration.json`, which holds every count.
<!-- calibration:sizes:end -->

The search columns simulate the grid as clusters of 25 near-identical settings over 50 windows; how alike the real
grid's settings are cannot be known before the data. For the last column each row's returns, scaled to a standard
deviation of 3%, are added to 40% of a comparison account that gains 6% a window with a standard deviation of
15%. The last row is that same simulated rule with bell-shaped returns, and there the confirmation test is applied
to its returns as they are: it has no timing value, only time spent invested in a rising market.

Read row by row:

- **Independent windows** (the first five rows). The confirmation test and the buy-and-hold reading stay within
  about twice their level whatever the shape of the returns. The search-adjusted p-value is near its level for one
  family and several times too strict for all families pooled.
- **Runs** (the next three rows: each window leans toward the one before it). Every test passes too often, the
  search-adjusted p-value by the widest margin.
- **Regimes** (the two rows after those: good and bad stretches lasting several windows, with the same lag-1
  autocorrelation as the runs). Every test fails. These are the rows to read before trusting any label.
- **A rising market** (the last row). The confirmation test does what it says, since the mean really is above
  zero, and it says so in a large share of samples. The buy-and-hold reading stays near its level. That is why the
  reading stands beside every label.

Limits that no test on these windows can remove:

- **Rare large losses.** A rule that gains a little in most windows and loses a lot in one window out of twenty
  looks excellent in every sample that happens to contain no such loss; with 24 windows that is about three samples
  in ten. The worst window and the skewness are reported so this shape can be seen, but an unseen loss cannot be.
- **Regimes.** When good and bad windows come in stretches lasting several windows, 24 or 50 windows hold only a
  handful of independent stretches, and a sample that happens to hold few bad ones looks excellent. Substitutes
  were measured (a t-test on means of blocks of three, four or six windows, and a long-run variance with four
  lags) and none brought the confirmation test back to its level on 24 windows. So the limit is stated instead:
  **every label in this protocol assumes that a setting's good and bad windows do not come in stretches longer
  than about one window, and for these two assets that cannot be assumed.** The lag-1 autocorrelation of 24
  windows does not reveal such stretches, which is why lags 1 to 4, the two halves and the lowest third are
  reported beside it.
- **Low power.** The table below shows how often a real mean is found. "Not confirmed" does not show that a
  smaller positive mean is absent.

**How often a real mean is found.** One setting has the true mean shown, in standard deviations of its own window
returns; every other setting has none.

<!-- calibration:power:start -->
| True mean of one setting (standard deviations per window) | Search, one family (3,360 settings): p < 0.05 | … and that setting scored best | Search, all families pooled (13,200 settings): p < 0.05 | … and that setting scored best | Confirmation (24 windows): passes at 0.01 |
|---|--:|--:|--:|--:|--:|
| 0.25 | 3.6 ± 0.8 | 1.4 ± 0.5 | 4.0 ± 1.4 | 1.0 ± 0.7 | 9.0 ± 0.4 |
| 0.5 | 25.0 ± 1.9 | 23.0 ± 1.9 | 15.5 ± 2.6 | 12.5 ± 2.3 | 39.7 ± 0.7 |
| 0.75 | 80.4 ± 1.8 | 80.0 ± 1.8 | 63.0 ± 3.4 | 61.5 ± 3.4 | 80.3 ± 0.6 |
| 1 | 99.0 ± 0.4 | 99.0 ± 0.4 | 99.5 ± 0.5 | 99.5 ± 0.5 | 96.9 ± 0.2 |

Each cell is a percentage ± its standard error. Independent bell-shaped returns: the first row's own simulated
studies and nominees, with the mean added to every window of one setting (in the search, the eighth setting of the
first cluster). Search: 500 at 3,360 settings (400 resamples each) and 200 at 13,200 settings (400 resamples each)
per mean; "scored best" also needs that setting to hold the highest score, so that the search would point at it.
Confirmation: 5,000 nominees per mean, passing as in the table above.
<!-- calibration:power:end -->

A mean of 0.75 standard deviations per 28-day window is, over 13 windows a year, a yearly return of about 2.7
times its yearly standard deviation.

## Always reported, whatever the outcome

- The default setting (seven-minute horizon, seven lookback, 10 bps buffer, no stop) on all 74 windows.
- Per family: how many settings were eligible, how many had a positive design mean, how many distinct return
  vectors the ten considered settings held, the best `T` with its skewness, autocorrelation and number of valid
  windows, and its search-adjusted p-value.
- For every nominee: its label with the buy-and-hold reading beside it, and the comparison account's own row.
- The cost hurdle for every supported horizon: median absolute log move over the horizon against the round trip.
- Coverage: minutes expected, observed and missing per asset and shared, per window; invalid windows; receipts.
- Every deviation from this file, with its reason, and the Readings above, in `research/RESULTS.md`, which the
  study command writes together with `research/results/exploration.json`. A second run does not silently replace
  an earlier record.

## What a result would and would not establish

A confirmed nominee means only that one setting, chosen on 2020 to 2023, also had a positive mean modeled return on
2023 to 2025 at these cost assumptions. If the buy-and-hold reading beside it is *no*, that return cannot be told
apart from holding a share of the two assets while they rose, and it justifies nothing further. If the reading is
*yes*, it would justify writing a held-out contract for that setting and nothing more: not a trading edge, not
executable fills, not future profit. Both carry the limits measured above. They pass too often when good and bad
windows come in regimes, so a pass is a reason to test on untouched data and never a finding by itself. Replay
quotes are candle closes with an assumed spread; latency, queue position, market impact, taxes and funding are not
modeled, and the fee assumption is one venue's published rate, not a measured cost. If nothing is confirmed, that
finding is bounded the same way: none of the settings searched was confirmed on these windows at these costs,
which does not show that no rule could be. Either outcome is reported with the same prominence.

Simulated cash only. No orders, keys, wallets or real-money path exist or are added.

## Amendments

**Amendment 1, 2026-11-19, before any exploration data was retrieved.** The first version (commit `5a82208`) was
built and then attacked by independent verifier agents on synthetic data only. Their findings, and what changed:

| Change | Reason |
|---|---|
| Family X has 2,400 settings (five horizons) and the total is 13,200; the first version said 1,920 and 12,720 | The table's own text ("horizons up to 60 minutes") includes the 60-minute horizon; its count did not. The text is kept and the counts corrected |
| The score is multiplied by the autocorrelation factor | With no skill and window returns in runs (lag-1 autocorrelation 0.2), the search-adjusted p-value fell below 0.05 in about 18% of simulated studies without this factor and 10% with it |
| The search-adjusted p-value re-studentizes inside each resample; the first version divided by the full-sample `sd` | A verifier measured the first version's p `< 0.05` in up to 61% of no-skill studies (and in as few as 1% when returns were right-skewed), depending on search width and skew. It was a flaw in the statistic, not in its code |
| Eligibility requires at least 40 valid design windows | A setting with a handful of valid windows can own the maximum score by chance |
| Identical return vectors count once in nomination; ties follow grid order | The "ten highest-scoring settings" often held only a few distinct rules, as few as two of ten (settings differing in a stop or buffer that never binds) |
| The confirmation p-value is the larger of a t-test and a studentized resample, both on the adjusted score, and needs at least 20 valid windows; the first version used the t-test alone | The t-test alone passed 2% to 7% of no-skill nominees at a 1% level when returns were left-skewed or in runs |
| The study refuses an incomplete or non-exchange candle store | A verifier ran the first build on a store holding 6 of 69 months; it reported nominees and "Deviations: none" |
| Hold-through nominees are rerun through the patched engine; module hashes are recorded | The first build reported them with no engine comparison, and the record did not identify the code that produced it |
| "Readings", the window-0 note and the "What the two tests can and cannot do" section are new text | The builders had to choose between readings in each of these places; the choices are now part of the protocol instead of living only in code |

The data boundary, the windows, the design and confirmation sets, the simulation settings, the cost levels, the
four rule-change definitions and the three confirmation labels are unchanged.

**Amendment 2, 2026-11-19, before any exploration data was retrieved.** The code was brought to Amendment 1 and
attacked again by independent verifier agents, on synthetic data only. The code held; the protocol's own
description of its tests did not. Their findings, and what changed:

| Change | Reason |
|---|---|
| Reading 7 says what an invalid window does: it keeps its place, pairs with nothing, and can still be drawn in a search resample | The earlier sentence ("dropped before any statistic is computed") could also be read as removing the window, and a verifier showed on synthetic prices that the two readings can nominate different settings. The reading already in the code is kept, on the principle that windows 56 days apart are not consecutive; no real window had been seen |
| A month that holds no row is not complete, and "fetched from the exchange" is read from the receipts as well as the label | A verifier's store with 66 of 69 months empty ran as a complete store with "Deviations: none", and an edited source label passed although every receipt in the same store named another host |
| New: "More than a share of buy-and-hold: yes or no" beside every label, and the comparison account's own row | "Confirmed" tests a mean above zero, which a long-only rule meets by being invested while the two assets rise (the last row of the first table). Before this amendment the regression was reported without a reading, leaving the interpretation to be made after the result was known |
| New descriptive figures: autocorrelation at lags 1 to 4, the two halves, the lowest third (Readings 8 and 9) | A verifier measured that the lag-1 autocorrelation of 24 windows averages 0.06 to 0.08 under regimes that make the confirmation test pass five to thirteen times too often, so it cannot warn of them |
| The section on what the tests can do is rewritten. Its tables are written from a committed measurement, the search test is quoted at the widths the study uses (3,360 and 13,200), regimes and a rising market have rows, and the power figures are a table | A verifier found the earlier table quoted the search test at 300 settings, a width no family has: its "in runs" figure of 10% was measured at 17% for 3,360 settings and about 20% for 13,200, while on independent returns the pooled test passed about ten times too rarely. Five cells were off by more than their sampling error, "up to about twice too lenient" ignored regimes, and "roughly half a standard deviation" overstated what the tests can find |
| "Regimes" is a third stated limit, with the sentence that every label assumes no stretch longer than about one window | Same finding. The verifier tried block means and a long-run variance and none restored the level, so the limit is disclosed and not patched |
| The closing sentence about "not confirmed" is now conditional | The report printed it as fixed text in every run, also beside nominees labelled confirmed |

The data boundary, the windows, the design and confirmation sets, the simulation settings, the cost levels, the
settings searched, the four rule-change definitions, the score, both p-values, the nomination rule and the three
confirmation labels are unchanged.
