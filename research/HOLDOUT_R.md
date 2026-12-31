# Held-out test of R-h5-l10-b160-s0: stopped, never run

> **Status: STOPPED by J on 2026-12-30 ("stop the 2027 test").** The rules were never frozen, the test was never run,
> and no result exists. This file only records the decision.

## What was planned

A single test of the one setting the exploration labelled "confirmed and cost-robust" (`research/RESULTS.md`), on 24
windows of 28 days from 2025-10-01, to be run in August 2027. The full draft rules and code are in the git history at
commit `c637265` ([PR #15](https://github.com/QualiaRain/btc-link-paper-trader/pull/15)). A proposal to harden them,
[PR #18](https://github.com/QualiaRain/btc-link-paper-trader/pull/18), was closed unmerged on 2026-12-31; its files stay
reachable through that PR (commit `037ec2f`). An earlier 14-window version
(`research/HELDOUT_CONTRACT.md`) was already superseded; this decision does not bring it back.

## Why it was stopped

An agent recommended stopping, for the reasons below, and J agreed. The figures come from the 24 confirmation windows,
which had already been seen. The first three points are **Measured** by the scripts of PR #17 and again by separate
code on 2026-12-30; the fourth by the script its bullet names.

- **Costs.** The same trades break even at a fee of about 36 bps per fill. At the 90 bps entry fee the README gives for
  Coinbase Advanced they average −1.28% per window. A pass would not have changed that.
- **Few trades.** 10 of 58 trades made 90% of the net gain.
- **Timing.** Starting the rule's 5-minute clock two minutes later cuts the average from +0.835% to +0.037% per window.
- **Weak answer.** If the real gain were half the measured one, the test would have missed it about two times in three
  (`research/heldout-r-power.mjs` in PR #18; an independent simulation agreed).

## What this does and does not mean

- It is not a finding that the setting fails on new data. That was not tested.
- The exploration's record and label stand as written.
- No held-out test has used the data from 2025-09-30 on, so a different question could still use it. It is
  not wholly unseen: see "Runs and records" in `research/README.md`.
- Testing this setting again would need new rules and J's go-ahead.
