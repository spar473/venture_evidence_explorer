[**Open the live demo**](https://spar473.github.io/venture_evidence_explorer/)

# Venture Evidence Explorer

**VC portfolio scouting, competing-risks survival forecasting, and strict retrospective evidence auditing.**

Compare seed-stage startups against historical peers using Ceiling / Typical / Floor scouting comps, kernel-weighted Aalen–Johansen competing-risks survival curves, marginal follow-on MOIC reserve signals, and a 2,000-trial power-law fund Monte Carlo simulator—alongside a locked, zero-leakage New Zealand cohort evidence audit.

[![Engineering checks](https://github.com/spar473/venture_evidence_explorer/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/spar473/venture_evidence_explorer/actions/workflows/checks.yml) [![GitHub Pages](https://github.com/spar473/venture_evidence_explorer/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/spar473/venture_evidence_explorer/actions/workflows/pages.yml)

[![Kora Clinical Venture Scouting Card in Portfolio Sandbox](docs/analytics-screenshots/sandbox-1440.png)](https://spar473.github.io/venture_evidence_explorer/)

<a id="3-minute-demo"></a>

## Explore the demo (3-minute walkthrough)

### Track A — Portfolio Sandbox (Live Rates)

| View | What to try |
| --- | --- |
| [Venture scouting card](https://spar473.github.io/venture_evidence_explorer/?view=sandbox) | Tap the 5 startup pills to contrast **FOLLOW-ON** (`Kora Clinical`, `FernHub Ops`), **HOLD** (`Takahe Ledger` valuation squeeze, `Wai Sensors`), and **WATCHLIST** (`Paua Cart` negative drift). Click a **Ceiling / Typical / Floor** card to spotlight its curve, press **Replay +0m→+36m** on the Trajectory Fan, and try **Cut Burn 25%** or **Tight 2026 Market** in the live What-If playground. |
| [Fund reserve rollup](https://spar473.github.io/venture_evidence_explorer/?view=rollup) | Toggle **Equal Pro-Rata ($1M each)** vs. **Auto-Optimize Reserves** ($5.0M pool, $2.0M/company cap) to see the lift in Expected TVPI and `P(TVPI >= 3.0x)` across 2,000 power-law Monte Carlo trials. Switch to **Tight 2026** for a sticky portfolio stress test, then click any bubble on the Risk / Return scatter plot to drill into its Scouting Card. |

### Track B — NZ Strict Audit (Gate Locked)

| View | What to try |
| --- | --- |
| [Company profile](https://spar473.github.io/venture_evidence_explorer/?view=profile&company=public_supie&asof=2021-11-09) | Inspect Supie’s dated pre-entry evidence and why nearest peers miss the strict check. Advance **Playback date** to reveal later events and sources without look-ahead leakage. |
| [Cohort explorer](https://spar473.github.io/venture_evidence_explorer/?view=cohort) | Select a vintage bar to inspect the 55 confirmed NZ seed entries, sort the event strip by outcome, or open **View as table** for the evidence heatmap. |
| [Scenario lab](https://spar473.github.io/venture_evidence_explorer/?view=scenario&company=public_supie) | Try the hypothetical **Business buyer** and **Subscription** presets to see Supie move from zero to four and five qualifying peers under `general-gower-b1:1`. |
| [Method lab](https://spar473.github.io/venture_evidence_explorer/?view=method) | Compare the locked real-evidence gate (`55 of 150` companies, `2 of 30` verified Series A outcomes) with the synthetic estimator calibration, **IPCW Brier Skill Score**, and **Wolbers competing-risks C-Index**. |

[Desktop and mobile screenshots across both tracks](docs/ANALYTICS_EVALUATION.md#screenshots)

<a id="method-and-limits"></a>

## Read the evidence

**Dual-track transparency.** **Portfolio Sandbox** uses an illustrative 5-company ANZ seed portfolio and 24 historical comps scored under `general-gower-b2:1` (Burn Multiple, YoY ARR Growth, NDR, 2Q Trajectory Momentum, log-scaled age, Kish $n_{\text{eff}}$ shrinkage, and macro-regime hazard multipliers) so forecasting and reserve optimization run live with zero API keys. **NZ Strict Audit** keeps the preregistered `witnessed-gower-b0:3` and `general-gower-b1:1` contracts completely untouched and gate-locked.

**Provisional research preview.** Entry facts used for the NZ Strict Audit comparison preview have been AI-checked and are pending human review. The strict evidence gate remains locked. Supie has zero qualifying peers on its recorded facts, and Partly and Halter lack enough dated entry evidence to score. The 21 November 2026 cohort audit records **55 confirmed entries**, **2 verified Series A or later rounds within 36 months**, **33 unknown outcomes**, and **10 companies lost to follow-up**.

| Documentation | What it covers |
| --- | --- |
| [Historical comparison protocol](docs/design/BACKTEST_PREREG.md) | Entry dates, source availability, scoring weights and the strict evidence gate |
| [Cohort and outcome definitions](docs/healthtech-pilot/NEXT_PHASE_PLAN.md) | Inclusion rules, follow-up status, outcome windows and release criteria |
| [Analytics evaluation](docs/ANALYTICS_EVALUATION.md) | Worked score checks, scenario results, reproducibility hashes and browser verification |
| [Data status](STATUS.md) · [Changelog](docs/CHANGELOG.md) | Evidence coverage, open data decisions and project history |

<a id="run-it"></a>

## Run locally

Requires Python 3.10–3.13 and Node.js 22.12 or later.

```sh
git clone https://github.com/spar473/venture_evidence_explorer.git
cd venture_evidence_explorer
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.lock.txt
npm ci --prefix frontend
npm run build --prefix frontend
.venv/bin/python scripts/healthtech_demo.py --serve --port 8000
```

Open [localhost:8000](http://127.0.0.1:8000). The launcher creates a fresh demo database and binds to loopback. The built demo runs without API keys or external services. Source links open the original publications or archived copies.

The [contributor guide](CONTRIBUTING.md) covers the static build, validation commands, legacy workspaces, and how to reproduce the evidence checks.

## Contribute

Found a bug or a sourced correction? [Choose an issue template](https://github.com/spar473/venture_evidence_explorer/issues/new/choose) or read the [contributor guide](CONTRIBUTING.md).

The original software and documentation use the [MIT licence](LICENSE). Curated evidence and third-party sources carry separate terms. [Data use and corrections](DATA_USE.md)
