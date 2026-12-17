[**Open the live demo**](https://spar473.github.io/venture_evidence_explorer/)

# Venture Evidence Explorer

**VC portfolio scouting, landmarked competing-risks forecasting, and strict retrospective evidence auditing.**

Compare seed-stage startups against age-matched synthetic peers using Ceiling / Typical / Floor scouting comps, landmarked Aalen–Johansen competing-risks survival curves, subject-centered ARR trajectory fans, conditional follow-on MOIC distributions, and a 2,000-trial correlated Pareto fund Monte Carlo simulator—alongside a locked, zero-leakage New Zealand cohort evidence audit.

[![Engineering checks](https://github.com/spar473/venture_evidence_explorer/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/spar473/venture_evidence_explorer/actions/workflows/checks.yml) [![GitHub Pages](https://github.com/spar473/venture_evidence_explorer/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/spar473/venture_evidence_explorer/actions/workflows/pages.yml)

[![Kora Clinical Venture Scouting Card in Portfolio Sandbox](docs/analytics-screenshots/sandbox-1440.png)](https://spar473.github.io/venture_evidence_explorer/)

<a id="3-minute-demo"></a>

## Explore the demo (3-minute walkthrough)

### Track A — Portfolio Sandbox (Synthetic Sandbox)

| View | What to try |
| --- | --- |
| [Venture scouting card](https://spar473.github.io/venture_evidence_explorer/?view=sandbox) | Tap the 5 startup pills to contrast **FOLLOW-ON** (`Kora Clinical`, `FernHub Ops`), **HOLD** (`Takahe Ledger` priced out at `$29.5M` post, `Wai Sensors` out-of-support guardrail), and **WATCHLIST** (`Paua Cart` negative drift and prior-only state notice). Inspect the **Subject ARR Fan**, **Landmarked Odds** alongside **Conditional Series A MOIC**, numeric KPI chips + **Gower attribution drawer**, and expand the collapsible **What-If** drawer for live **Scenario Tilt** testing. |
| [Fund reserve rollup](https://spar473.github.io/venture_evidence_explorer/?view=rollup) | Compare **Auto-Optimize (CRN)** against **Equal Pro-Rata ($1M each)** and **Naive Top-Odds** ($5.0M pool, $2.0M/company cap) across 2,000 correlated Gaussian-copula ($\rho = 0.35$) right-truncated Pareto ($\alpha = 1.45$) trials. Switch to **Tight Market Tilt** for a sticky portfolio stress test, inspect the priced-out annotation on the Risk / Return Map, and click any bubble to drill into its Scouting Card. |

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

**Dual-track transparency.** **Portfolio Sandbox** uses an illustrative 5-company ANZ seed portfolio and 32 calibrated synthetic historical comps (25% Series A rate, `$17.5M–$42.0M` ANZ Series A post-money range, self-check ROC-AUC `0.75` and Brier skill `+15 pp`; the generator is tuned to hit these targets, so they check that the code is self-consistent and are not evidence of predictive skill) scored under `general-gower-b2:2` (parameterized in `data/sandbox_params.json`, with landmarked Aalen–Johansen risk sets $\mathcal{R}(t_0)$, external Carta 2022 Dirichlet prior, conditional post-Series-A exit tree, PitchBook/Carta-calibrated Scenario Tilts, and correlated right-truncated Pareto fund Monte Carlo) so forecasting and reserve optimization run live with zero API keys. **NZ Strict Audit** keeps the preregistered `witnessed-gower-b0:3`, `general-gower-b1:1`, and $\Sigma w$ shrinkage estimator (`backend/precedent_outlook.py` matching `COMPS_METHOD.md`) completely untouched and gate-locked.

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
