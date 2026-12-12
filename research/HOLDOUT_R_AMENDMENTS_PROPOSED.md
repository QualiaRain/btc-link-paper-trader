# Proposed changes to the held-out test of R-h5-l10-b160-s0 (not adopted)

> **Status: a proposal by an agent. Not adopted. Nothing in this file is in force.** J decides whether to adopt any
> item, change it, or stop this line of work (last section). Until J approves a change to `research/HOLDOUT_R.md`
> before the freeze, the test runs exactly as that file says. Written 2026-12-12, adapted from an agent draft of the
> same day. It changes no rule, window or decision.

## How to read the numbers

Every number below is from the exploration's confirmation windows 50 to 73 (data before 2025-09-30). They describe
data already seen. None of them is evidence that the rule works.

- **Measured:** computed by a script committed in this repository; the file is named beside the number.
  - `exploration.json` means `research/results/exploration.json` (written by `research/study.mjs`).
  - `amendment-values.json` means `research/results/holdout-r-amendment-values.json` (written by
    `node research/heldout-r-amendment-values.mjs --data <exploration store> --write`).
  - `stress-values.json` means `research/results/holdout-r-stress-values.json` (written by
    `node research/heldout-r-stress-values.mjs --data <exploration store> --write`). Its simulator,
    `research/fastsim-stress.mjs`, is `research/fastsim.mjs` with opt-in fill options. It is not engine-checked:
    the engine has no delay and no per-minute fill price.
  - Both scripts reproduce the recorded returns of all 24 windows exactly. Their store was fetched again on
    2026-12-12, so its manifest hash differs from the exploration's (the manifest also records receipts and fetch
    times). All 138 candle files match the exploration's byte for byte (`stress-values.json`).
  - A7 compares these outputs with PR #17's diagnostics results, at the commits named there. Every value compared
    is in a committed file. The comparison itself was a one-off check on 2026-12-12, not a committed script.
- **Inferred:** a reading of the numbers, not a computation.

Some checks that agents ran in scratch scripts are not computed by any script this file cites: placebos and a
second venue. They are listed under "Not reproduced here", with no figures. PR #17 commits a second-venue
comparison; A7 says how this file would cite it if PR #17 is merged.

## Why change anything

As drafted, the test asks one question: is the mean return per window above zero under the exploration's fill
model? That model fills at the close of the minute that triggered the trade, with a 3 bps half-spread, a 2 bps fee,
2 bps slippage and no delay. The exploration's result depends on that model (items below). So a PASSED as drafted
would show that closes after sharp falls kept bouncing. It would not show that a trader could have filled at those
closes (Inferred). These items would make the record say how much margin a result has. They are reruns on the same
candles, so none of them can measure the real spread in a crash minute.

## A1. A second tier on the label

Keep the label rule of `research/HOLDOUT_R.md` as it is. Add a tier decided by the mean alone, with no further
p-value:

- **PASSED AND ROBUST TO FILL STRESS:** PASSED, and both checks below have a mean above 0.
- **PASSED AT MODELED FILLS ONLY:** PASSED, and at least one check does not; the record names which.
- **FAILED:** unchanged.

**Check 1: one-minute delay plus a 20 bps half-spread.** Decide at a frame exactly as now. Trade at the next shared
frame, at its close, with a 20 bps half-spread in place of 3. J would need to pick one of two readings: the rule
still decides at 3 bps and only the fills cost 20 (the same trades), or the rule also decides at 20 bps (fewer
trades). Exploration values:

| Run on windows 50 to 73 | Mean per window | p | Grade |
|---|--:|--:|---|
| As recorded | +0.835% | 0.0050 | Measured, `exploration.json` |
| One-minute delay (close of the next shared frame) | +0.776% | 0.0070 | Measured, `stress-values.json` |
| Fill at the next minute's open | +0.798% | 0.0061 | Measured, `stress-values.json` |
| Two-minute delay | +0.478% | 0.0466 | Measured, `stress-values.json` |
| Same trades, fills at a 20 bps half-spread | +0.418% | 0.0501 | Measured, `stress-values.json` |
| Delay, then the same trades filled at a 20 bps half-spread | +0.359% | 0.0691 | Measured, `stress-values.json` |
| Delay, with the rule deciding at a 20 bps half-spread (74 fills) | +0.504% | 0.0306 | Measured, `stress-values.json` |

**Check 2: the phase average.** Rerun each valid window with the five-minute decision grid moved by 1, 2, 3 and 4
minutes, and average the five returns per window. Measured, `amendment-values.json`:

| Grid moved by | 0 min | 1 min | 2 min | 3 min | 4 min | Average of the five |
|---|--:|--:|--:|--:|--:|--:|
| Mean per window | +0.835% | +0.708% | +0.037% | +0.417% | +0.750% | +0.549% |
| p | 0.0050 | 0.0234 | 0.452 | 0.143 | 0.0152 | 0.0306 |

Only the grid the exploration happened to use clears the exploration's 0.01 bar. If the held-out result passes
while the phase average is at or below zero, the pass rests on the grid's timing (Inferred).

**Code it would need:** `research/fastsim-stress.mjs` already computes check 1 for these diagnostics. To adopt it,
the held-out run would have to call it and list it in its MODULES, and the phase loop would go into
`research/heldout-r.mjs`. Check 1 would not be engine-checked. How much the tier lowers the chance of the top label
is not computed here; `research/HOLDOUT_R_POWER.md` gives the chance for PASSED alone.

## A2. Fixed-trade fee lines at 40 and 90 bps (reported only)

The drafted "At 40 bps fees" line reruns the rule at feeBps 40, so the fee changes which trades are taken.
Exploration: +0.249% per window, p 0.1219 (Measured, `exploration.json`). Under those mechanics,
fees of 70 bps and more give no fills at all (Measured, `stress-values.json`), so a 90 bps line of that kind would
always read zero.

Proposal: also report the default-cost trades held fixed and charged 40 and 90 bps per fill: mean, p and net
dollars. Not part of any label. 90 bps is the Coinbase Advanced US entry taker fee in `README.md`.

| Same trades, stressed | Exploration value | Grade |
|---|---|---|
| Fee per fill at which the mean reaches zero | about 36 bps | Measured, `stress-values.json` |
| 40 bps per fill | −0.092% per window (p 0.660) | Measured, `stress-values.json` |
| 90 bps per fill | −1.279% per window (p 0.9998) | Measured, `stress-values.json` |
| Half-spread 3 / 10 / 20 / 30 / 40 bps | +0.835 / +0.663 / +0.418 / +0.174 / −0.068% (p 0.0050 / 0.0116 / 0.0501 / 0.224 / 0.619) | Measured, `stress-values.json` |
| Half-spread = half the minute's high-low range, at least 3 bps | −0.914% (p 0.9992) | Measured, `stress-values.json` |

## A3. Second-venue reporting (reported only)

Report the same trades repriced at a second venue's minute closes, and list the held-out days when Coinbase LINK-USD
traded well above that venue. An agent's scratch comparison on exploration data suggested that such days drive part
of the result. No script this file cites computes it, so no figure is quoted here. PR #17 commits a second-venue
comparison with its script (see A7).

This item would fetch a second venue's held-out data. That widens what is fetched, so it needs its own gate, its own
range and J's approval of the venue before the freeze.

## A4. Episode count (reported only)

Group buys into episodes (same asset, each buy within 60 minutes of that asset's previous buy). Report the number of
episodes, how many were positive, and the share of the net from falls of 6% or more (the deepest fall over the
lookback at an entry of the episode). A floor below which the record prints "too few episodes to read" is J's choice.

| Exploration value | Grade |
|---|---|
| 116 fills (58 round trips); 7 windows with no fill | Measured, `exploration.json` and `amendment-values.json` |
| 58 round trips: 52 LINK, 6 BTC | Measured, `stress-values.json` |
| 25 of 33 episodes positive | Measured, `stress-values.json` |
| Falls of 6% or more: 11 episodes, 74% of the net | Measured, `stress-values.json` |
| Top 10 trades: 90% of the net | Measured, `stress-values.json` |
| Without the two best windows (64, 59): mean +0.499%, p 0.0149 with the two kept as gaps, as Reading 7 treats an invalid window (0.0160 with the other windows joined up) | Measured, `amendment-values.json` |

## A5. Window 13

The bundled sample (`data/sample.json`, 2026-10-10 to 2026-10-11) lies in held-out window 13. `HOLDOUT_R.md` keeps
window 13 in, on the reasoning that the sample played no part in choosing the setting. The earlier 14-window
contract on branch `claude/inspiring-knuth-15bl7t` excluded the window that holds the sample. Options for J: keep
it (as drafted); exclude it, which leaves one window fewer and the same 20-window minimum; or keep it and also report
the result without it. No exploration value applies.

## A6. Corrections to HOLDOUT_R.md before the freeze

These change no rule, window or threshold. They make J's text match what the code does. Each needs J's approval,
since the file is his.

a. **The power table.** "How many windows" calls its figures the "chance of passing" (68% / 28% at 15 windows,
   86% / 40% at 24). They appear to be plain one-sided t-test power, not the pass rule (Inferred; their method is
   not recorded). Proposal: relabel the paragraph and the column "plain one-sided t-test power (not the pass rule)",
   or replace them with the pass-rule figures of `research/HOLDOUT_R_POWER.md`. Either way, say that 15 windows
   could not pass at all: the rule needs at least 20 valid windows (Measured: 0.0% in every 15-window row of
   `research/HOLDOUT_R_POWER.md`).
b. **Procedure step 4 lists only some refusals.** The code now also refuses: code that differs from the freeze
   commit (the newest commit that changed HOLDOUT_R.md); HEAD that is not on main, or rules that differ from main's;
   a shallow clone; a file hidden from `git diff` (assume-unchanged, skip-worktree) or whose bytes are not the blob at
   HEAD; an engine.js other than the one at 6f6b693; results on any branch, local or on origin, or the ref
   `refs/heldout/started`; and an exchange answer dated before notBefore, or a store with a receipt received before
   it (notBefore is the later of 2027-08-04 01:00 UTC and the freeze commit). Proposal: name these in step 4, so the
   frozen text says what the run will refuse (source: `research/heldout-gate.mjs`, header).
   One limit to state there: the freeze commit is the newest commit that changed HOLDOUT_R.md. So any later edit
   to HOLDOUT_R.md, even a typo fix, moves the freeze commit and makes the code at that edit the frozen code
   (Measured: in the test "the code is tied to the freeze commit" in `research/heldout-gate.test.mjs`, a
   stats.mjs change on main is refused, and after one more line is added to HOLDOUT_R.md the same code is allowed
   and that commit becomes the freeze commit). The run record names the freeze
   commit, so this can be audited. Proposal: either step 4 says that HOLDOUT_R.md is not edited after the freeze,
   or the gate pins the freeze commit to the first commit whose status line says FROZEN and refuses any later change
   to the file. Step 1 ("exactly as at the freeze commit") then means one fixed commit.
c. **Commit and push the started marker at once.** Run-once rests on files and history. A run's files are untracked
   until someone commits them. A fresh clone does not hold the ref `refs/heldout/started`, and a run whose files sit
   only on an unpushed computer leaves no trace elsewhere. Proposal: step 4 says to commit
   `research/results/holdout-r.started.json` and push it to main right after `run` starts, then commit and push the
   record and report when it ends, whatever they say.
d. **The restored real-checkout refusal test.** `research/heldout-r.test.mjs`, "the commands refuse today, before
   any request or any file", runs the commands of this checkout with the real clock. Once the clock passes
   2027-08-04 01:00 UTC, or once the rules say FROZEN, its expected message no longer matches and it fails. It is
   kept as it was, unchanged. Proposal: at the freeze, J approves a replacement beside it that gives a fixed clock
   (the file's TODAY) and expects the refusal that a frozen checkout gives a test access ("a test access ... lies
   inside this checkout"), and retires the original then.

## A7. If PR #17 is merged

PR #17 (diagnostics) commits a second-venue comparison with its script, and a fuller fill-stress run with its own
simulator. Outside this item, this file quotes no figure from PR #17. If PR #17 is merged:

- A3 and "Not reproduced here" should cite PR #17's second-venue result (Measured there) in place of "no figure".
- **The two stress implementations agree today.** A check on 2026-12-12, made first by an independent review of
  both pull requests and repeated for this file, compared value by value `stress-values.json` (commit e5fdb3b) and
  `amendment-values.json` (commit 4a0f92b) with PR #17's diagnostics results (`research/results/diagnostics.json`
  on its branch, at its commits 23927f9 and 3392771). Every value both hold for windows 50 to 73 is bit-identical,
  except two. The identical ones: each mean, p-value and fill count of the base, delay, next-open,
  half-spread, range-linked, fixed-fee and rule-fee runs, and the per-window returns and fills of the base run (the
  only run for which both files hold per-window values); the round-trip and top-10 figures; the 33
  episode rows; the five phases and their average; and both p-values without the two best windows. The two others
  differ only in the last digits. The fee per fill at which the mean reaches zero is 36.188386596859345 bps in
  `stress-values.json` and 36.18838659679757 bps in PR #17: the two bisections use different brackets and step
  counts. The deep episodes' share of the net is 0.7402901811371593 in `stress-values.json` and 0.7402901811371592
  in PR #17: the net is summed in a different order. (Measured: every value is in a committed file at the commits
  named.)
- **Do not drop either one as things stand.** The stress output of this proposal covers less than PR #17's
  diagnostics. It has windows 50 to 73 only, five half-spreads (3 to 40 bps), two fixed fees (40 and 90 bps) and
  one break-even (the fee, on the same trades). It has no design windows, no break-even half-spread, no break-even
  under delay, no per-trade list (PR #17's second-venue repricing reads one), and no leave-one-out or zero-volume
  runs. This proposal's phase figures are in `amendment-values.json`, from `research/fastsim.mjs`, not from the
  stress simulator (Measured: the fields of the files named). If both are merged, J could keep both and add a test
  that they agree on synthetic windows (delay, next open, fixed and range-linked half-spreads, fee). Or J could
  port PR #17's extra runs to one of them, regenerate its outputs and every figure here that cites them, and only
  then drop the other.
- `research/dataset.mjs` imports `research/heldout-gate.mjs`, so on a tree with both pull requests PR #17's
  diagnostics module list must include it. Since its commit 3392771, PR #17 works that list out from the import
  graph. On a scratch merge of that commit with PR #18's commit 7441a76, PR #17's module test and the test
  "MODULES is the import graph of research/heldout-r.mjs" in `research/heldout-gate.test.mjs` both pass, and so
  does `npm run test:research` (276 tests: 275 pass, 1 skipped) (Measured on 2026-12-12; the merge is on no
  branch).

## Not reproduced here

Agents ran these in scratch scripts on 2026-12-12. No script this file cites computes them, so nothing below is
quoted as a figure or used in an argument. Each would need a committed script before anyone relies on it.

- Placebos: buying after equally violent up minutes, after random minutes in the same crash episodes, and after any
  drop of the same size.
- A second venue: the same trades repriced at another venue's minute closes. PR #17 commits a script and a result
  for this (see A7).

## The alternative: stop this line

J may decide that waiting until 2027-08-04 for one look is not worth it.

For waiting:

- On windows the search never touched: +0.835% per window, p 0.0050, against a 0.01 bar (Measured,
  `exploration.json`).
- The mean stays positive with a one-minute delay: +0.776%, p 0.0070 (Measured, `stress-values.json`). The same
  rule not reversed loses:
  −0.217%, p 0.814 (Measured, `amendment-values.json`).
- The test costs no money and one command.

Against waiting:

- The fill margin is thin: the same trades break even near 36 bps per fill, and lose 1.279% per window at 90 bps;
  with a range-linked half-spread they lose 0.914% (Measured, `stress-values.json`).
- It is fragile: with the grid moved by 2 minutes the mean is +0.037%, p 0.452 (Measured, `amendment-values.json`).
  Without its two best windows p is 0.0149 (0.0160 with the other windows joined up) (Measured,
  `amendment-values.json`). The top 10 of 58 round trips make 90% of the net (Measured, `stress-values.json`).
- If the true gain is half the exploration's, 24 windows pass 32.9% (normal model) or 31.9% (resampled) of the time,
  each within about ±1 point (95% Monte Carlo interval from 10000 trials) (Measured, `research/HOLDOUT_R_POWER.md`). A FAILED would then not tell "no gain" from "a gain too small to see"
  (Inferred).

The choices, all J's:

1. Freeze `research/HOLDOUT_R.md` as drafted.
2. Freeze it with some of A1 to A6, written into it before the freeze.
3. Stop the line: do not freeze, record the decision in `research/HOLDOUT_R.md`, and do no further agent work on
   this setting unless J asks.
