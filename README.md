[**Open the live demo**](https://spar473.github.io/venture_evidence_explorer/)

# Venture Evidence Explorer

**See what was publicly knowable about a New Zealand startup at the time it raised, how comparable companies actually fared, and, on simulated portfolios, what that could mean for reserves, with every claim sourced and every unknown shown.**

[![Engineering checks](https://github.com/spar473/venture_evidence_explorer/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/spar473/venture_evidence_explorer/actions/workflows/checks.yml) [![GitHub Pages](https://github.com/spar473/venture_evidence_explorer/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/spar473/venture_evidence_explorer/actions/workflows/pages.yml)

[![Companies view showing a sourced company dossier with data-tier badges](docs/analytics-screenshots/showcase-alimetry-1440.png)](https://spar473.github.io/venture_evidence_explorer/)

<a id="real-vs-simulated"></a>

## What is real and what is simulated

Every number and chart in the app carries one of four badges. A screenshot of any view tells you which kind of data you are looking at.

| Badge | Meaning | Where it appears |
| --- | --- | --- |
| **REAL · reviewed** | Real data and a named person re-opened the cited source | Nowhere yet. No human review has been logged. |
| **REAL · AI-checked** | Real data with a dated public source, checked by automated tooling. Human review is pending. | Companies, Cohort, and the real counts on Method |
| **SIMULATED** | Invented data. It says nothing about any real company. | Portfolio views and the charts on Method |
| **YOUR DATA** | Supplied by you and processed only in your browser | Not built yet |

For real companies the app shows sourced facts, dated timelines and cohort counts. It never shows a verdict or a forecast for a real company. If you import your own portfolio by CSV, those companies are scored only against invented peers, stay badged SIMULATED and get no reserve signal. The Portfolio views run the same method on invented companies so you can see how it would behave, and the figures they report are engine self-checks, not evidence that the method forecasts well. [How and why](docs/SANDBOX.md).

<a id="3-minute-demo"></a>

## Three-minute path

| Step | View | What to try |
| --- | --- | --- |
| 1 | [Companies](https://spar473.github.io/venture_evidence_explorer/?view=profile&company=public_supie&asof=2021-11-09) | Pick a company and read its dated evidence. Move the playback date to reveal later events and sources. Nothing from after the chosen date is used. |
| 2 | [Cohort](https://spar473.github.io/venture_evidence_explorer/?view=cohort) | See the 55 confirmed NZ seed entries, how many outcomes are verified and how many are unknown. Open **View as table** under any chart. |
| 3 | [Portfolio](https://spar473.github.io/venture_evidence_explorer/?view=sandbox) | Simulated only. Step through five invented companies and see peers, a range of ARR paths and a reserve signal, then open [the reserve rollup](https://spar473.github.io/venture_evidence_explorer/?view=rollup). |
| 4 | [Method](https://spar473.github.io/venture_evidence_explorer/?view=method) | What is real, simulated, assumed and tested, with the evidence gate that still blocks any real-company forecast. |

[Desktop and mobile screenshots](docs/ANALYTICS_EVALUATION.md#screenshots)

<a id="method-and-limits"></a>

## Limits you should know about

- **The evidence gate is locked.** The real cohort has 55 confirmed companies and 2 verified Series A outcomes within 36 months, against a requirement of 150 and 30. Until it passes, the app shows no forecast for any real company.
- **No independent human has reviewed the facts yet.** The 72 strict fields were proposed by AI and checked by automated tooling. The author re-opened every showcase source on 20 Dec; that is author review, not independent review. [Who made and checked each record](DATA_USE.md#who-made-and-checked-each-record).
- **Few outcomes are known.** 33 of the 55 outcomes are unknown and 10 more are lost to follow-up. The Cohort view shows these rather than hiding them.
- **Simulated figures are tuned.** The generator that creates the invented companies is set to land on preset values, so metrics such as ROC-AUC or Brier skill on that data check the code, not the method. Parameter sources and their status are in [the register](data/sandbox_params.sources.json). At the time of writing none is fully sourced.

| Documentation | What it covers |
| --- | --- |
| [Method](docs/METHOD.md) | What is real, simulated, assumed and tested, in one page |
| [Portfolio Sandbox](docs/SANDBOX.md) | The simulated portfolio, what its numbers mean, how to reproduce it |
| [Historical comparison protocol](docs/design/BACKTEST_PREREG.md) | Entry dates, source availability, scoring weights and the evidence gate |
| [Cohort and outcome definitions](docs/healthtech-pilot/NEXT_PHASE_PLAN.md) | Inclusion rules, follow-up status and release criteria |
| [Analytics evaluation](docs/ANALYTICS_EVALUATION.md) | Worked score checks, reproducibility hashes and browser verification |
| [Decisions](docs/decisions.md) · [Roadmap](docs/FLAGSHIP_ROADMAP.md) | Why the project is built this way, and what comes next |
| [Parameter recovery](docs/PARAMETER_RECOVERY.md) | Synthetic check of estimator bias, RMSE and 90% interval coverage by sample size |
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

On Windows use `.venv\Scripts\python.exe` in place of `.venv/bin/python`.

Open [localhost:8000](http://127.0.0.1:8000). The launcher creates a fresh demo database and binds to loopback. The built demo runs without API keys or external services. Source links open the original publications or archived copies.

The [contributor guide](CONTRIBUTING.md) covers the static build, validation commands and how to reproduce the evidence checks.

## Contribute

Found a bug or a sourced correction? [Choose an issue template](https://github.com/spar473/venture_evidence_explorer/issues/new/choose) or read the [contributor guide](CONTRIBUTING.md).

The original software and documentation use the [MIT licence](LICENSE). Curated evidence is view-only and carries separate terms alongside third-party sources. [Data use and corrections](DATA_USE.md)
