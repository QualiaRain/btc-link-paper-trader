# Research: can any setting of this rule make money after costs?

**Status: the exploration study has been run once, on Coinbase candles from 2020-01 to 2025-09 (`RESULTS.md`,
commit `6fbfbc3`).** One setting of five nominees, `R-h5-l10-b160-s0` (the app's rule with its forecast reversed,
buying after a sharp fall), was labelled *confirmed and cost-robust; more than a share of buy-and-hold: yes*. That
is exploration, not evidence: it justifies one held-out test of that setting and nothing more. The held-out test's
rules (`HELDOUT_CONTRACT.md`) and code are written; it has not been frozen or run, and no candle from 2025-09-30 on
has been fetched.

Simulated cash only. Nothing here places, models or prepares a real order.

## What is here

| File | What it is |
|---|---|
| [`PROTOCOL.md`](PROTOCOL.md) | The rules, fixed before any data: which candles, which 13,200 settings, how a setting is chosen on 2020 to 2023 and checked once on 2023 to 2025, and what a result would and would not establish. Amended twice, both times before any data; every change is listed with its reason at the end |
| `fetch-candles.mjs`, `dataset.mjs` | Downloads Coinbase one-minute candles for BTC-USD and LINK-USD into `.research-data/` (ignored by git), keeping a receipt for every response. Refuses anything from `2025-09-30T00:00Z` on, with no override: that range is reserved for a held-out test |
| `fastsim.mjs`, `engine-run.mjs`, `holdthrough-oracle.mjs` | A fast simulator for the search, and the runners that replay every nominee through the app's own `engine.js` |
| `stats.mjs`, `calibration.mjs`, `calibration.json` | The protocol's statistics, and the measurement of how often each test passes when there is nothing to find (the tables in the protocol are written from `calibration.json`) |
| `study.mjs`, `study-worker.mjs`, `settings.mjs`, `windows.mjs`, `report.mjs` | The study command. It writes `research/RESULTS.md` and `research/results/exploration.json` |
| [`HELDOUT_CONTRACT.md`](HELDOUT_CONTRACT.md) | The held-out test of that one setting on fourteen fixed 28-day windows from 2025-10-01: the rules, the labels, how strong the test is, and the two-stage freeze. Proposed, not frozen |
| `fetch-heldout.mjs`, `heldout-run.mjs`, `heldout-power.mjs` | The held-out fetch (fixed range, its own store `.heldout-data/`), the one-look run command that writes `HELDOUT_RESULTS.md` and `heldout/result.json`, and the power and false-pass simulation quoted in the contract |
| `sample-cost-hurdle.mjs` | A descriptive look at the bundled sample only (below) |
| `*.test.mjs`, `synthetic.mjs`, `test-store.mjs` | The harness's own tests (`npm run test:research`, also run by `scripts/verify.sh`), with a synthetic market and an honest candle store written through the fetcher from answers a test supplies. Tests only |

## Run it

Node 22 or later, from the repository root, on a machine that can reach `api.exchange.coinbase.com`.

```sh
node research/fetch-candles.mjs    # once; about 20,300 requests. Stop and restart at will: finished months are kept
node research/study.mjs            # a minute or two on four cores
```

- Each asset is fetched as a stream of its own, with at least 250 ms between that stream's requests: 10,150
  requests per asset, both streams at once. Expect roughly one to two hours, depending on how fast the exchange
  answers. That figure is an estimate from the request count: the fetcher has only ever talked to local test
  servers.
- Behind a proxy, Node's built-in `fetch` needs `NODE_USE_ENV_PROXY=1`, and a proxy that inspects TLS needs its
  certificate authority as well, for example `NODE_EXTRA_CA_CERTS=/path/to/proxy-ca.pem`. Never turn TLS
  verification off for this.
- `study.mjs` refuses to run unless every month from 2020-01 to 2025-09 is present for both assets, every month's
  receipts vouch for it, and the code is committed. Each problem it lists ends with what repairs it, each refusal
  names the option that overrides it, and an override is printed as the first line of the results. Keep the store
  directory (`.research-data`) for the candle store alone: a file in it that the fetcher did not write is listed as
  a problem.
- The study looks at the confirmation windows once. A second run does not replace an earlier record unless
  `--overwrite` is given, and then the report says so.
- Read `RESULTS.md` from the top. It says what was run, lists every deviation, and labels each nominee as
  **not confirmed**, **confirmed at default costs** or **confirmed and cost-robust**, with **more than a share of
  buy-and-hold: yes or no** beside it.

## The held-out test

Only after J approves the contract's specification commit and it and the freeze record are published on `main`
(`HELDOUT_CONTRACT.md`, Procedure), and the publication time is saved as the first two lines of
`HELDOUT_RESULTS.md`:

```sh
node research/fetch-heldout.mjs    # the held-out range only, into .heldout-data/; 4,072 requests
node research/heldout-run.mjs      # once, ever: it refuses a second run and records INVALID for a cut-short one
```

- `heldout-run.mjs` refuses, without reading the held-out store, until the freeze record is filled in, the pinned
  setting's hash matches it, the publication lines are saved, the checkout equals the specification commit and
  the store exists. Those refusals write nothing.
- Once it starts, it writes the result whatever it is: **PASSED AND ROBUST**, **PASSED AT DEFAULT COSTS ONLY**,
  **NOT PASSED** or **INVALID**, with the buy-and-hold reading beside it. Even the best label would justify only a
  forward paper test, never real money.
- `node research/heldout-power.mjs` reproduces the contract's power and false-pass tables from exploration returns
  and simulated no-skill returns; it reads no held-out data.

## How to read a result

- **Most likely: nothing confirmed.** That would mean none of the 13,200 settings searched was confirmed on those
  windows at those costs. It would not show that no rule could be.
- **Confirmed, buy-and-hold reading "no".** The setting had a positive mean modeled return, and that return cannot
  be told apart from simply holding part of the two assets while they rose. It justifies nothing further.
- **Confirmed, buy-and-hold reading "yes".** A reason to write a held-out contract for that one setting and test it
  on data nobody has looked at. Not a finding by itself: the protocol measures how often its own tests pass with
  nothing to find, and under plausible conditions (good and bad months coming in streaks) that is several times
  more often than their stated level.
- The study has been run, so every day from 2020-01-01 to 2025-09-29 has been used to choose settings. No later
  contract may draw its test windows from that range.

## What the bundled sample already says about costs

`node research/sample-cost-hurdle.mjs` reads only `data/sample.json` (about 30 hours, already used by every earlier
report). At the default costs one round trip takes 14 basis points. A typical move over the horizon has to be
larger than that before any direction call can pay.

| Horizon | Whole horizons in the sample | BTC mean move | BTC break-even accuracy | LINK mean move | LINK break-even accuracy |
|---|---|---|---|---|---|
| 1 min | 1,799 | 1.2 bps | none (above 100%) | 4.2 bps | none (above 100%) |
| 5 min | 359 | 2.8 bps | none (above 100%) | 9.2 bps | none (above 100%) |
| 7 min (default) | 257 | 3.3 bps | none (above 100%) | 10.9 bps | none (above 100%) |
| 15 min | 119 | 4.8 bps | none (above 100%) | 16.7 bps | 91.9% |
| 60 min | 29 | 9.2 bps | none (above 100%) | 37.3 bps | 68.8% |
| 420 min | 4 | 14.6 bps | 98.0% | 94.0 bps | 57.5% |
| 1,440 min | 1 | 33.2 bps | 71.1% | 56.1 bps | 62.5% |

- In this sample, at the default seven-minute horizon and at every horizon up to an hour for BTC, the typical
  move is smaller than the cost of trading it. No accuracy makes that pay.
- Only the slow horizons leave any room, and the sample holds four and one of those: it says almost nothing
  about them. That is the gap the study is built to fill.
- Grade: **Self-reported** (one agent's run of the script on the bundled sample; the break-even column is a
  yardstick that assumes right and wrong calls move the same distance). 30 hours is one short stretch of one
  month.

## How this was checked

Every number below comes from synthetic prices or the bundled sample.

- The fast simulator agrees with the unmodified `engine.js` and with the patched hold-through engine on every case
  two independent verifier agents built, including their own simulators written from the protocol text.
- Replacing every price after a minute changed nothing decided at or before that minute, and scrambling everything
  after the last design minute left the nominees byte-identical.
- The fetcher's range guard held under attack: odd dates, look-alike hosts, flags, environment variables,
  redirects.
- Independent verification found real defects, all before any data: a selection test that passed far too often
  with nothing to find, a description of the tests that was too optimistic, and a study that accepted an
  incomplete candle store. Each protocol change is recorded with its reason under "Amendments" in the protocol.
- Four rounds of independent verifier agents attacked the harness. The last, on the statistics, the data store and
  the study, found nothing serious; its smaller findings (wording, and tests that let some one-line breakages
  through) were fixed, and each new test was checked to fail on the breakage it targets.
- `npm run test:research` runs the harness's tests in about a minute on four cores; `scripts/verify.sh` runs them
  with the rest of the repository's checks.

- The held-out code (`heldout.test.mjs`) is tested on synthetic markets and stores only: its refusals, the
  15-slot layout, the labels' bars, the one-minute delay against hand-computed answers, one whole run in a
  temporary repository, and INVALID for receipts older than publication, an unfinished earlier run and an
  incomplete store. The exploration's fetcher, loader and study still refuse every bucket from `2025-09-30T00:00Z`.
  Three reviewer agents then attacked that code and 19 findings were confirmed and fixed (the run could be repeated
  after deleting its output, a backdated publication time was accepted, the record left out derived runs). During
  that review a deliberately broken copy of the code fetched real held-out candles into a temporary directory, which
  the reviewer deleted unopened; the contract records it for J, and the tests now run with the network blocked.

The exploration fetch reached the live exchange once, on 2026-12-10: 20,300 requests, every month complete, every
answer dated. The held-out fetch has never run.
