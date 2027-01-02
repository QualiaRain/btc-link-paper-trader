# Paper Trail

A browser-local BTC/LINK paper-trading experiment with configurable rules, historical replay, live public quotes and exportable run history. The default balance is **$1,000 simulated cash**. No wallet, exchange credentials or real orders are involved.

**[Open the app](https://qualiarain.github.io/btc-link-paper-trader/)** · [Source](https://github.com/QualiaRain/btc-link-paper-trader) · [How this was built](docs/HOW_THIS_WAS_BUILT.md)

## Configure and run

Use the **Config**, **Run** and **History** views. These are navigation views, not an authentication or administrative security boundary.

In Config, choose starting cash, forecast horizon, trend or same-price rule, lookback intervals, entry buffer, allocation per asset, stop loss, account drawdown and daily loss limits, fees, slippage and live-session duration. Defaults are $1,000 cash, a seven-minute horizon, seven lookback intervals, a ten-basis-point entry buffer, up to 50% per asset, no stop loss, no account limits, no idle cash yield, two-basis-point fees and two-basis-point slippage per fill, and a three-basis-point assumed replay half-spread. Ten basis points equals 0.10%. In the exploration study on 2020 to 2025 Coinbase minute data, these defaults ran on 73 of the 74 28-day windows (window 0 lacks warmup) and lost money on every one of them, an average of −64% per window, with about 3,200 fills per window. Trading costs most likely explain almost all of that loss; this is inferred from the fill count, since the study record has no run without costs (see [Research](#research-can-any-setting-make-money-after-costs)).

Cost defaults model the cheapest venue verified for a Massachusetts retail account in October 2026: Binance.US spot, which has charged 0% maker / 0.02% taker for all users with no volume tiers since April 22, 2026 ([announcement](https://blog.binance.us/zero-fee-trading/)). The app buys at the ask and sells at the bid, so it uses the 2 bps taker fee. Binance.US books are thin and the app prices fills from Coinbase quotes, so the default replay half-spread is 3 bps rather than 2 as an allowance; it is an assumption, not a measured Binance.US spread. One full round trip costs about 0.14%.

Those defaults are only valid if you can actually trade there: confirm that sign-up works in your state, that LINK/USD is open, and that live spreads are no wider than assumed. Other venues cost far more at entry tiers. Coinbase Advanced's US entry taker fee is 0.90% per fill ([announcement](https://www.coinbase.com/blog/were-lowering-fees-for-many-active-traders-on-coinbase-advanced), effective September 16, 2026), about 1.9% per round trip. A result that only survives at the cheapest venue's costs is fragile, so rerun any promising run at your actual venue's fee.

Settings freeze when the run starts. To change them, save the current run and start another. Settings JSON can be exported and imported before starting; invalid values and unknown configuration fields are rejected before anything is applied.

- **Included sample:** try the bundled real Coinbase minute closes immediately. The first configured lookback intervals provide warmup; scored results begin afterward.
- **UTC date range:** fetch up to 31 days of completed Coinbase minute candles. Inputs are UTC minute-close boundaries. Both BTC and LINK must contain the exact start and end; otherwise the fetch fails without creating a run. Warmup comes before the scored start and does not earn returns or enter accuracy totals. Progress and cancellation are available during retrieval. A range may end at the newest finished minute: for batches that end in the last ten minutes, the app adds the same `client=paper-trail` label as live mode, so it does not get another program's copy with an unfinished price.
- **Live paper account:** poll public Coinbase bid/ask snapshots every ten seconds while this tab is visible. Live duration is configurable, defaulting to 48 hours. Each read also fetches the last 300 finished minutes; a minute counts as finished one second after it ends. If the newest one is more than two minutes old at a decision, the trend rule skips that asset until the next decision and the ledger says so; settlement, stops, limits and the session end go on. A read is refused when the last trade is more than 5 seconds in the future or more than 2 minutes old, so live mode waits if your computer's clock is wrong or a market is quiet. If your computer's clock runs more than a second fast, the app can ask for a minute that has not ended yet and use its unfinished price.

Replay can play slowly, advance to the next decision, or finish in responsive batches. It closes positions with modeled exit costs on the exact final historical frame. Historical duration is the selected scored end minus start; live duration does not shorten a replay. Reload restores the latest saved current snapshot **paused**. Hidden tabs pause active runs. No off-tab or gap trades are invented.

## Rule, costs and comparisons

The trend forecast uses the log-price change over the chosen number of earlier completed observations, scaled by actual elapsed time to the selected horizon and clipped to ±0.03 log return per forecast. Missing minutes are never filled. The same-price rule forecasts the current midpoint.

At each decision, the engine closes existing positions and freezes a new future forecast. It buys only when predicted upside clears spread, both modeled fees, both slippage charges and the entry buffer. Allocation uses the selected fraction of available cash per asset, up to 50%. Accounts are long only, without leverage. The stop loss checks net liquidation value against fee-inclusive position cost at observed frames; zero disables it. A gap can produce a loss larger than the selected threshold. Manual paper trades are labeled and make the result a modified strategy run.

Two optional account limits sit above the rule and always win. The **max drawdown** limit compares net liquidation value with its highest observed value, starting from initial cash; a breach closes positions with modeled exit costs and stops new entries for the rest of the session. The **daily loss** limit compares net liquidation value with the first observed value of the UTC day; a breach closes positions and stops new entries until the next UTC day. Both are checked at observed frames before each decision, so a gap can overshoot them, and zero disables either. While halted, the rule still issues and scores forecasts, and each blocked decision records whether it would have bought. Manual buys are refused during a halt.

Buys use ask plus slippage; sells use bid minus slippage; each pays a fee. All values include hypothetical exit costs. Replay bid/ask is constructed using the configurable **assumed half-spread** on each side of the candle close. It is not archived order-book data. Live spread comes from the public ticker.

The comparison account invests half the initial balance in BTC and half in LINK at the same first quotes and costs, then holds. Idle cash in the paper account earns the configured **idle cash yield**, an annual rate compounded continuously over elapsed time, including unobserved gaps; the default is 0%. The cash comparison line grows at the same rate, and the comparison account holds no cash. A profitable replay does not establish a reliable edge. Repeatedly tuning settings against observed results can overfit them. This is a simple experimental rule, not a trained or validated trading model.

## Saved history and exports

Snapshots save on start, pause, completion, manual orders, archive and export; live runs also save whenever a quote adds ledger entries, and periodically while active. Each run has a stable ID. Saving another snapshot updates that run rather than adding a duplicate. A tab that changed nothing since its last save writes nothing. A run that was changed in another tab is not overwritten: the older tab stops, the newer copy is in History, and you can export the older one. Reloading the older tab opens the newer copy, unless the other tab has already left that run. Starting another run from that tab keeps both copies. **History** lists full or partial status, frozen settings, account value, return, benchmark, drawdown and manual changes.

Open a saved run as a **read-only snapshot**, copy its settings to a separate new run, download its settings or full evidence, or export all saved runs. The current-session pointer is small; full records use IndexedDB. Storage failures are shown explicitly and do not discard the current account. Use Export run to keep a separate copy if browser storage is unavailable or full. Browsers can evict site data, so local storage is not a backup.

Run JSON includes full account/ledger/forecasts, summary, config, quote/source evidence, selected boundaries and hashes. Repeated causal history is compacted into a catalog with exact per-frame references; restoring reconstructs the original observations, including warmup and nonshared source minutes. Records are editable by their owner. Hashes help identify evidence changes; they do not make a record tamper proof or establish executable fills.

## Data and scoring

The included sample contains real shared BTC/LINK completed minute observations from October 10–11, 2026. [Bundled provenance](data/README.md). Date-range replay retrieves the selected public source series and saves fetch evidence/coverage. Sparse shared minutes remain gaps.

New sample and date-range runs record per-asset minute coverage. Complete source datasets include expected/observed/missing counts, missing timestamps and warmup counts; a backend partial range snapshot carries counts only through the revealed frame. Sample coverage describes the bundled window including warmup; range coverage describes the scored window. Both apps show expected, observed and missing minute counts in Run, snapshots and History, together with the number of stored fetch receipts. Live runs have no minute-coverage window. New summaries count `gap` and `invalid_frame` ledger events (`gapEvents` and `invalidFrames`); these are event counts, not missing-minute or missed-poll counts.

Importing or viewing a historical record as a read-only snapshot does not backfill it. Missing minute coverage or summary counts display as "not recorded", while recorded zero counts display as zero. Read-only snapshot exports preserve the saved counts and omissions. Receipt counts describe evidence stored with the record, not proof that every retrieval was captured. Compatibility accepts both summary counts omitted together, but rejects a partial omission or an incorrect stated count.

Public endpoints:

- [Coinbase Exchange ticker](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker): bid/ask, last-trade price and exchange last-trade timestamp.
- [Coinbase Exchange candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles): one-minute candles. Minutes without a trade are left out. Live mode asks for a start and an end that stop at the last finished minute, and adds `client=paper-trail` to the address. Coinbase's servers repeat one answer per address for up to five minutes, to everybody, and other programs ask for the same start and end while that minute is still running. Without the label, live mode gets their old copy, with the newest minute missing or unfinished. The label names the app and says nothing about you.

Local HTTP receipt time is quote availability time. The exchange ticker timestamp belongs to the last trade, not a separately timestamped bid/ask update. Forecasts score against the first qualifying later midpoint with a fixed **30-second maximum observation lateness**; missed targets expire and are excluded from accuracy. Errors are reported per asset. Longer horizons extrapolate a short recent trend and provide no new calibration evidence.

Public snapshots do not establish executable orders. Latency, queue position, market impact, liquidity constraints, taxes and funding are not modeled. Millisecond trading is unsupported. A good historical run or a short live pilot does not prove future profit.

## Python backend and TypeScript client (runs locally)

The same app also exists as a Python backend (replay, forecasts, accounting and the report card behind a versioned `/v1` API) and a TypeScript frontend that calls it. It lives in `backend/`, `web/`, `contract/` and `parity/`, with deterministic parity tests against the JavaScript engine. The Pages app above is not replaced: it still runs on the JavaScript engine. The Python version keeps sessions in server memory until you save or export them; a live session is also saved once when it completes. GitHub Pages cannot host Python, and this version is **local only by design**: it has no login or rate limits, so it listens on 127.0.0.1 and should not be exposed.

With Python 3.11+ and Node.js 22+:

```sh
scripts/run-local.sh
```

Then open `http://127.0.0.1:8000/` (set `PORT` for another port). The first run installs the backend into `.venv` and the web build tools into `web/node_modules`; later runs start in seconds. Saved runs persist in `.paper-trail-data/`. Stop with Ctrl+C. See [docs/BACKEND_MIGRATION.md](docs/BACKEND_MIGRATION.md) for architecture, the API and what remains.

## Research: can any setting make money after costs?

`research/` holds a protocol fixed in advance and the tools to search 13,200 settings of this rule on 2020 to 2025 Coinbase minute data. Settings are chosen on one part of the data and checked on another. Data from 2025-09-30 on is reserved for a held-out test. Some of it was fetched once, by accident, on 2026-12-10; an agent reports that none of it was opened (**Self-reported**, details in [research/README.md](research/README.md)). The bundled sample, from 2026-10-10 to 2026-10-11, also lies in that range (**Measured**, timestamps in `data/sample.json`). So does anything seen in live mode, which shows current quotes (**Inferred**). The reserved range is therefore not wholly unseen, so any later test on it must say so.

The study was run on 2026-12-10, and its record is [research/RESULTS.md](research/RESULTS.md). It is exploration, not evidence:

- **The app's default setting lost on every window it ran on:** it ran on 73 of the 74 windows (window 0 lacks warmup) and averaged −64.2% per 28-day window. Buying and holding half BTC and half LINK averaged +5.7% per window over the same windows. Grade: **Measured.**
- **One setting of the 13,200 was labelled "confirmed and cost-robust":** `R-h5-l10-b160-s0`, which reverses the rule's forecast so that it buys after a sharp fall and sells five minutes later. It averaged +0.835% per window on the 24 confirmation windows at the default costs (p 0.0050 against a bar of 0.0100). At 40 bps fees it averaged +0.25% per window, which is not significant (p 0.12). The other four nominees were not confirmed. Grade: **Measured.**
- That label only justifies writing a held-out test for that one setting. One was drafted, and J stopped it on 2026-12-30 before it was frozen or run ([why](research/HOLDOUT_R.md)). Because these default costs are the cheapest venue's, rerun any promising setting at your own venue's fee (see above).

See [research/README.md](research/README.md) for how the run was recorded and reproduced.

## Binary-contract forecast research (offline)

The companion scorecard evaluates simulated one-dollar binary contracts, including short-horizon BTC prediction contracts. The spot simulator still uses coin quantities and bid/ask exits. Binary contracts settle against a recorded YES/NO receipt. Keep their profit and return measures separate. The scorecard treats every row as a simulated contract; it cannot tell whether one was really traded.

Place a complete private snapshot in `.contract-data/` (ignored by git), then run:

```sh
node research/contract-scorecard.mjs .contract-data/snapshot.json
```

The input is a JSON row array or an object with `rows`. Each row has `ticker`, `issued`, `closes`, `decision`, `outcome`, `settled`, and `receipt`. Times are Unix milliseconds. Decision objects (or JSON strings) include matching `ticker`, `issued`, and `closes`, the `model`, `call` (yes/no), `trade` (boolean), and integer `price` and `fee` in ten-thousandths of a US dollar. The scorecard takes `price` to be what one contract on the called side cost (the NO price for a NO call) and `fee` to be the whole fee for that contract, each from 0 to 10,000; it cannot check either. One row is one contract. A pending row has null outcome, settlement and receipt. A settled row must carry a receipt object (or JSON string) with matching outcome and settlement time.

What is refused, and what is not checked: two rows with the same ticker are refused, also when two models forecast the same contract. An export object is refused when it says it is incomplete (`has_more`, `model_projection.truncated`, or a `model_projection.next_offset`); no other sign of a cut-off export is recognised, and a bare array is taken as complete. The units of the times are not checked, and a receipt is checked for its outcome and time only.

The report distinguishes forecast accuracy from simulated trades, includes skipped calls, pending cost, settled entry costs, fees, payouts, realized net profit and return on settled cost, and the share of settled trades that won (`tradeWinRate`) beside the share that had to win to pay for their cost (`breakEvenWinRate`). It also groups by decision model. A winning traded contract pays $1; a losing contract pays $0. Pending records do not enter accuracy or realized profit. This is a descriptive scorecard, not a validated strategy or account-level return. It checks receipt consistency, but does not independently authenticate the feed.

**`accuracy` is not skill.** Contracts are not priced at even odds, so a forecaster with no skill who always calls the side priced above half a dollar is right most of the time. In a synthetic control where every outcome was drawn at exactly the probability its price implies, that forecaster scored about 73%, and before fees it showed a profit in about half the draws. A forecaster given a real five-point advantage on cheap contracts scored about 32% and showed a profit after a one-cent fee in every draw (**Measured** on synthetic contracts only, by `research/contract-scorecard.test.mjs`). Compare `tradeWinRate` with `breakEvenWinRate` instead: a win pays one dollar, so their difference times the number of settled trades is the realized net. Whether a difference is luck is a question this scorecard does not answer. A test of that would have to assume, among other things, that contracts settle independently, and contracts that settle on the same event do not. Pending rows are left out of accuracy and profit, so both are biased if rows stay pending for a reason tied to their outcome.

The command is offline, reads only its input, and never fetches, places orders, logs in, or invents missing outcomes. Keep private snapshots, URLs, credentials and actual forecast data outside the public repository. Use synthetic fixtures for tests (`npm run test:research`). Because real snapshots stay private, a result from this tool cannot be checked from this repository; only the tool can.

## Local development

The original app needs no build or package installation:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open `http://127.0.0.1:8080`. Serve over HTTP; direct file URLs can block module and data requests. Evidence hashing requires HTTPS or localhost.

With Node.js 22 or later, run `npm test`. `engine.js` handles deterministic accounting/forecasts, `market.js` reads public data, `history.js` manages run evidence and IndexedDB, and `app.js` handles the views. There are no dependencies or order-submission endpoints.
