# Changelog

## Unreleased

- The Supie dossier no longer names Icehouse Ventures as its investor. The claim came from one trade article, and Icehouse's own portfolio page does not list Supie, so it broke the showcase rule on fund investment links. The seed round, its source link and the liquidation event stay. A test now fails if a dossier names Icehouse for a company its portfolio page does not list.
- Imported portfolios no longer show FOLLOW-ON, HOLD or WATCHLIST signals, or the colours, headline wording, rationale and threshold reason codes that go with them, because an imported company may be real (`docs/decisions.md`, item 17). Simulated odds, MOIC, reserve splits and thin-support warnings stay. The invented demo portfolio is unchanged.
- Fixes from reviewing the `v0.9.3` follow-up stack. In the portfolio CSV import: company names no longer appear in the page URL (a reload would have sent them to the host), importing a second file with the same name and row count now resets the reserve split, notes about unrecognised categories are shown after import, and growth typed as `140` or NDR typed as `1.16` is rejected with the right unit instead of being scored. The rollup no longer says the optimiser "beats" an equal split when the lift is negative, labels the real equal-split amount, and says how IRR treats companies still operating. The release workflow reads the changelog at the tagged commit and refuses commits that are not on `main`. `docs/PITCH_PREP.md` and `docs/SANDBOX.md` match the current screens. No demo-portfolio number changes.
- Added **IPCW Brier scoring, leave-one-out base rate, and a gated temporal holdout evaluator** (`backend/survival_eval.py`, `VEE-014`) ready for when the real evidence gate passes. Wired `compute_loo_backtest` in `backend/portfolio_sandbox.py` to use Graf et al. (1999) IPCW Brier and a leave-one-out baseline so no held-out comp enters its own baseline. Because all 11 censored synthetic comps censor at 36 months, `loo_brier_model` stays `0.1639`, while `loo_brier_base` moves `0.1875` → `0.1998` and `loo_brier_skill` (regression guard only; not displayed in the UI) moves `0.1258` → `0.1796`. Documented with dated `23 Dec 2026` notes in `docs/design/COMPS_METHOD.md` §7 and `docs/METHOD.md`.

- Added **Fund MC v3 UI controls** on the Fund Reserve Rollup (`?view=rollup`, `VEE-010`): an explicit **deployment rule toggle** (`Deploy at Series A` vs `Bridge at landmark L (100% loss on closure)`), **Median IRR** (`7.8%` baseline) and realized-only **Expected DPI** (`1.50x`, excluding illiquid operating companies) readouts, benchmark-card IRR/DPI figures, and updated tornado copy covering the 5th **Student-t copula (`ν = 4, 12`)** row. Under `Bridge at landmark L`, `CVaR 10%` drops from `0.65x` to `0.42x`.
- Added **Fund MC v3** engine support (`VEE-010`) with mirrored Python/TypeScript 12-decimal parity: explicit `deployment_rule` (`deploy_at_a` default vs `bridge_at_landmark` with 100% loss on deployed bridges on closure), independent time-to-exit draws reporting **IRR** (`expected_irr`, `p10/p50/p90_irr`) and realized-only **DPI** (`expected_dpi`, `p50_dpi`), exact even-df **Student-t copula** (`student_t_cdf`), and a 5th `Copula tail (Student-t ν)` tornado sensitivity row. Default Gaussian `deploy_at_a` TVPI, `P(≥3x)`, `P(<1x)`, and `CVaR 10%` are unchanged. UI toggle and IRR/DPI KPI display follow in Stack `8b`.
- Added the browser-only **Upload portfolio CSV** drawer (`frontend/src/analytics-views/byo-csv-panel.tsx`, wired into `shell.tsx`) with local file upload, paste input, local Blob template download, plain-English validation errors, and reset back to the 5 demo companies. Preserves the `SIMULATED` badge and runs with zero network calls, verified by a network-blocked Playwright E2E test with axe checks (`DATA_USE.md` and `docs/SANDBOX.md` updated; roadmap 5.5).
- Added the client-side **bring-your-own-portfolio CSV parser, template, and in-browser payload builder** (`frontend/src/analytics-views/byo-csv.ts`, `frontend/test/byo-csv.mjs`) supporting RFC-4180 CSVs, percentage shorthand, plain-English validation, unknown-category warnings, and full in-memory scoring via the existing TypeScript engine (roadmap 5.5). UI drawer and network-blocked E2E test follow in Stack `7b`.
- Replaced the circular `Self-check ROC-AUC` and `Self-check Brier skill` tiles on the Portfolio Sandbox Scouting Card (`?view=sandbox`) and Fund Reserve Rollup (`?view=rollup`) with the **Parameter recovery (`n = 32`, `L = 0 / 12 / 24`)** RMSE and 90% interval coverage results (`0.12 / 0.12 / 0.09` RMSE, lower is better; `86% / 79% / 75%` coverage on a 90% target with `resample_topk_dirichlet`) (`VEE-006`). LOO ROC-AUC and BSS remain in `tests/test_portfolio_sandbox.py` as regression guards.
- Added a 400-replicate **Sandbox-engine parameter recovery & bootstrap coverage study** (`scripts/sandbox_parameter_recovery.py`, `docs/SANDBOX_PARAMETER_RECOVERY.md`, `data/sandbox_recovery_summary.json`) at landmarks `L = 0, 12, 24` and `n ∈ {32, 55, 150}` with covariate-linked hazards (`VEE-007`, `VEE-013`). Added mirrored `bootstrap_scheme` / `bootstrapScheme` options (`resample_topk_dirichlet`, `fixed_topk_bayesian`, `fixed_topk_bayesian_dirichlet`) with 12-decimal Python/TS parity. Kept `resample_topk_dirichlet` as default: it averaged `83.8%` coverage on nominal 90% intervals (`85.5% / 78.5% / 74.5%` at `n = 32`), closer than `fixed_topk_bayesian_dirichlet` (`71.9%`) and `fixed_topk_bayesian` (`66.1%`). No hosted-site behavior or numbers change in this PR.
- Historical comps in the Portfolio Sandbox now carry dated snapshots (`0, 6, 12, 18, 24, 30` months prior to each comp's event month), and scoring at landmark `L` reads only the latest snapshot with `month <= L` (`VEE-004`). Both Python and TypeScript engines guard against reading future-dated snapshots, verified by poison-mapping/`Proxy` tests and 12-decimal parity at `L = 0, 12, 16, 18, 24`. Self-check LOO ROC-AUC moves `0.7500` → `0.7396` and LOO BSS `0.1528` → `0.1258`; ARR 80% fan coverage stays `81.2%`; `sb_fernhub_ops` `p_A` `0.3758` → `0.3751`, `sb_takahe_ledger` `0.3726` → `0.3725`, `sb_wai_sensors` `0.1479` → `0.1469`, all signals unchanged; fund `optimal_crn` `E[TVPI]` `2.3216` → `2.3217`, `CVaR 10%` `0.6530` → `0.6532`, `breakout` tornado high `1.6153` → `1.6138`.
- Added a guarded `workflow_dispatch` release workflow (`.github/workflows/release.yml` + `scripts/check_release_ready.py`) that refuses to tag unless `checks.yml` succeeded on the exact 40-character SHA, `docs/CHANGELOG.md` contains a dated non-superseded section for the version, and the tag does not already exist. Not triggered; guard logic covered by unit tests. No hosted-site behavior or numbers change.
- Hardened showcase source URLs and static CSP: `ShowcaseSource.url` is now an https-only `HttpUrl` (enforced in both `backend/analytics_contracts.py` and `backend/showcase.py`, rejecting `javascript:`, `data:`, `http:`, and empty strings; all 32 existing showcase URLs are already `https://`), and the static GitHub Pages build emits a `Content-Security-Policy` meta tag hashed to its inline preload script. No hosted-site layout or numbers change.
- CI supply-chain hardening: pinned every GitHub Action in `checks.yml` and `pages.yml` by full commit SHA (version in trailing comment), added `pip-audit -r requirements.lock.txt`, `npm audit --audit-level=high`, a static bundle gzip budget (`scripts/check_bundle_budget.py`: total `300,000 B` vs `273,008 B` today, core `195,000 B` vs `177,293 B`, max single asset `95,000 B` vs `85,453 B`), `frontend/package.json` `engines` (`>=22.12.0`), and `.nvmrc` (`22`). Upgraded `starlette` `0.46.2` → `1.7.0` (with `fastapi` `0.115.12` → `0.162.5`, adding `annotated-doc==0.0.6` and `opentelemetry-api==1.46.2`) and `pytest` `8.3.5` → `9.0.3` to resolve 16 known advisories reported by `pip-audit`. No hosted-site behavior or numbers change.
- Added **CVaR 10%** (`cvar_10_tvpi`, higher is better) and a **10-seed fresh-draw optimiser check** (optimised on seed `2026`, evaluated on fresh simulation draws `2027–2036` from the same assumed model) to the Fund Reserve Rollup (`?view=rollup`), with Python/TypeScript 12-decimal parity and regenerated API contract. This checks the optimiser is not fitting simulation noise; it does not test whether the assumptions are right. On those 10 fresh seeds, the optimised split beats Equal Pro-Rata by `+3.7 ± 0.2 pp` on `P(≥3x)` and `+0.22 ± 0.01x` `E[TVPI]` with a worse worst-10% average (`CVaR 10%` `0.65x` vs `0.67x`), and sits `+0.5 ± 0.1 pp` vs. Naive Top-Odds (`+0.02 ± 0.00x` `E[TVPI]`) with a better worst-10% average (`0.65x` vs `0.62x`). Takeaway copy reports these lifts and CVaR directions explicitly.
- The Fund Reserve Rollup sensitivity tornado now calls the shared fund Monte Carlo engine (removing the separate TypeScript loop), with a Python mirror and a 12-decimal parity test. When `Post-A breakout share` moves, the remaining modest-exit and write-off shares now renormalise proportionally instead of letting write-off absorb the whole difference. On the hosted `?view=rollup` baseline (`800` matched draws), `Post-A breakout share` narrows from `1.40x–1.68x` (`P(<1.0x)` `24%–16%`) to `1.44x–1.62x` (`21%–19%`); the other three rows and the main fund simulation do not change.
- Unified shrinkage in `backend/precedent_outlook.py` onto Kish effective sample size (`n_eff = (Σw)² / Σw²`), matching the Portfolio Sandbox, documented the rule in `docs/METHOD.md`, and amended `docs/design/COMPS_METHOD.md` §6 (with a dated note recording the change from `Σwᵢ` to Kish `n_eff` and a test asserting both docs agree). Regenerated `docs/PARAMETER_RECOVERY.md` (400 replicates): at `n = 32`, bias moves `-0.0052` → `-0.0010`, RMSE `0.0818` → `0.0874`, 90% coverage `86.2%` → `87.5%` (now within 2 MCSE of 90% at every tested `n`). On the Method Lab's simulated charts (`?view=method`), Today's shrunk estimate moves `0.4064` → `0.4114` and Brier Skill Score moves `+25.8%` → `+25.9%`; C-index stays `0.73`. Real-company dossiers and Portfolio Sandbox numbers do not change.
- `scripts/check_docs.py` now scans only Git-tracked Markdown files in the repo root and `docs/` (falling back to a directory glob if Git is unavailable), so untracked local notes no longer break local doc checks. No hosted-site behavior or numbers change.

## 21 December 2026 · v0.9.3 · Pre-freeze honesty fixes

- The Scouting card's post-Series A exit tree is now an editable assumption, labelled "Assumption (unsourced)". You can change the breakout, modest-exit and write-off odds, their valuations and post-A dilution; the odds rebalance to 100% and the conditional MOIC and reserve signal update live. Edits stay in the browser. The shipped defaults in `data/sandbox_params.json` are unchanged, and a parity test covers the override in both engines.
- Company dossiers no longer show what happened after the playback date. Later events, the closure tag and open questions about later sources stay hidden until you press "Reveal what happened next". An e2e test checks this.
- Removed unverified Carta, PitchBook and Correlation Ventures attributions from the parameter file, engine reason text and UI copy. Those values are now labelled as assumptions, matching `data/sandbox_params.sources.json`. A test fails if a publisher name returns without that status.
- The Sandbox prior now depends on the landmark. The 36-month starting rates are converted to the remaining window under a constant-hazard assumption, so a late landmark no longer borrows a full 36 months of Series A and closure odds. When no close peer had a Series A or closure event in the window, the support warning fires, the range is labelled an assumption range, and the signal cannot be FOLLOW-ON. Remaining-window odds for the five invented companies fall 2.5 to 3.3 points. The fund simulation's chance of 3x or better falls by about 1.5 points for each allocation. No reserve signal changes, and the leave-one-out self-check is unchanged.
- Renamed the forecast field `marginal_moic` to `conditional_moic_mean` (contract regenerated).
- Parameter recovery runs 400 replicates by default, reports Monte Carlo standard errors, and writes its narrative from the numbers. The previous text claimed a coverage pattern the table did not show.
- `verify.py`, `check_migrations.py` and `verify_research.py` close their SQLite connections and now run in the Windows CI job. The Sandbox generator writes LF line endings, and CI compares its output byte for byte.
- Vite 8.3.5 → 8.3.8 (critical dev-server advisory for 8.3.0–8.3.6).
- Docs: fact counts agree (106), stale dates and anchors fixed, `VALIDATION.md` marked as an archived 21–22 Nov snapshot.

## 20 December 2026 · v0.9.2 · Contract fix (supersedes v0.9.1)

- Regenerated the OpenAPI and TypeScript contract for `ShowcasePayload`. CI failed on `v0.9.1` because the contract check did not match; use `v0.9.2`.
- Recorded the Halter Series F Wayback capture: 31 of 31 unique showcase URLs are now archived.

## 20 December 2026 · v0.9.1 · Showcase dossiers (CI red; superseded by v0.9.2)

- Ten-company showcase dossier with dated source chips, playback and open questions (`backend/showcase.py`, `showcase-dossier.tsx`).
- Sortable 55-entry cohort table, fund sensitivity tornado and the synthetic parameter-recovery study.
- Showcase fact audit with author review recorded on 20 Dec. This is author review, not independent review.
- Automated axe checks (zero serious or critical findings) on all six analytics views at desktop and mobile widths.
- Added `SECURITY.md` and a pull request template.

## 18 December 2026 · Design tokens, plain language and the Method page

- Added `frontend/src/tokens.css` (colour, type scale, spacing, radius, elevation, motion) and pointed `views.css` at it. Tabular numerals are on for the whole analytics app.
- Replaced jargon in headlines and buttons (CRN, Gower attribution, Aalen–Johansen, PECOTA/CARMELO) with plain wording. The method term stays in a tooltip on the reserve benchmark.
- Added loading (skeleton), error (with a reload button) and empty states in `states.tsx`.
- Method view: new "What you can rely on" panel (real, simulated, assumed, tested), and the two skill cards are now labelled engine self-checks on generated data.
- Rewrote the README around real versus simulated data and a four-step path. Added `docs/PITCH_PREP.md`, `docs/USER_FEEDBACK.md`, `scripts/build_fact_audit.py` and its generated table `docs/healthtech-pilot/FACT_AUDIT.md` (106 dated facts, 44 without a witness, review columns blank).

## 18 December 2026 · Front door and data tiers

- Collapsed navigation to three primary views: Companies, Cohort and Portfolio. Method lab and Scenario lab sit under a secondary Method link; Scouting card and Fund reserve rollup are tabs under Portfolio. Existing `?view=` URLs still work. The default landing view is now Companies, not the synthetic Sandbox.
- Added a data-tier badge (`REAL · reviewed`, `REAL · AI-checked`, `SIMULATED`, `YOUR DATA`) on every KPI tile and figure and in both banners. Nothing is `REAL · reviewed` yet, and a test asserts that. Replaced the old "synthetic" micro-labels and the header pill with the same badge.

## 18 December 2026 · Honesty and portability pass

- Read and wrote every text file as UTF-8 with LF newlines. The Python suite now passes on a default Windows locale. Added a Windows CI job and let the browser-test server find the project venv.
- Renamed the Sandbox "How far to trust this" panels to "Engine self-check (synthetic data)". The tuned leave-one-out scores are not evidence of predictive skill.
- Added `data/sandbox_params.sources.json` and a test that every parameter group has a provenance status.
- Added [FLAGSHIP_ROADMAP.md](FLAGSHIP_ROADMAP.md), [SANDBOX.md](SANDBOX.md) and decisions 11–15.

## 16–17 December 2026 · Portfolio Sandbox v2

- Added a synthetic ANZ seed portfolio, 32 invented historical comps, landmarked competing-risks forecasts, subject ARR fans, conditional follow-on MOIC and a correlated Pareto fund Monte Carlo. TypeScript mirrors the Python engine and parity tests compare them to 12 decimals.
- Added the Scouting Card and Fund Reserve Rollup views. Every figure is labelled synthetic.

## 23 November 2026 · Analytics views

- Added a date slider, peer map, development curves, dated source drawers and keyboard-accessible chart tables.
- Added cohort count charts, an event strip and an evidence heatmap. Added deterministic scenarios, seeded weight checks and a synthetic-only estimator demo.
- Added a static export and Pages workflow with six-place Python and TypeScript scorer parity. The historical clinical scorer and strict evidence gate retain their existing tests and contracts.

## 23 November 2026 · Time Machine provisional preview

- Added CSV-driven AI adjudication to the entry packet and a separate preview count beside the strict evidence gate.
- Added the fixed general similarity profile, read-only backtest endpoint and reproducible preview run. Supie, Partly and Halter all abstain.
- Added the Time Machine page with dated sources, nearest available cases, a peer-history toggle and a separate outcome reveal. [Case results](healthtech-pilot/PREVIEW_RESULTS.md) and [acceptance evidence](healthtech-pilot/PREVIEW_EVALUATION.md).

This is the project history, moved out of the README on 2026-11-21. Sections are kept as they were written, oldest framing first and later sections appended, so some statements are now out of date. Examples: "No remote repository" (there is now a GitHub remote with CI), the root SHA-256 manifests (now in `archive/manifests/`) and `handover/` (now a release asset; the retired handover notes and completion reports remain in Git history at `090b8d0`). The current state is in the [README](../README.md), [STATUS.md](../STATUS.md) and [VALIDATION.md](../VALIDATION.md).

## 22 November 2026 · Historical evidence research follow-up

- Expanded the separate packet from 20 to 72 proposed fields: 69 strict and three lenient-only. Actual pre-entry capture bodies support additional evidence for Narrative, Parcelport, Vidapp, Myovolt, Marama Labs and First AML; dated sources add Firstcheck, StretchSense, Formus and Inhibit proposals.
- Nine Partly-eligible peers now have at least five strict proposals, up from two. None is human-confirmed; six more sufficiently covered peers are still needed even if every current proposal is accepted. The gate remains at 0 of 15.
- Added a field-by-field review with source versions and interpretation limits. Retained late, revised and inaccessible-source investigations. Partly's subject snapshot remains empty; 1Centre's three descriptors remain lenient-only.
- No scorer, endpoint, backtest or UI was implemented. Source PDFs and full article bodies are not redistributed; existing application packets and b0:3 are unchanged.

## 22 November 2026 · Time Machine preregistration and evidence checkpoint

- Preserved the original brief and committed the retrospective protocol before any Time Machine scoring run, including clocks, weights, vocabulary, thresholds, review requirements and evaluation rules.
- Added a separate `backtest_entry` packet contract and coverage audit. Proposals cannot pass as confirmed fields; late evidence, unsupported review metadata, duplicate features and changed cohort anchors are refused.
- Recorded twenty proposed fields for four companies, with explicit empty Partly/Halter snapshots and source-access limitations. Added proposed sector mappings with all raw labels and source references preserved.
- The fixed data gate is **not met**: 0 of 32 Partly-eligible peers have five confirmed strict fields; two could clear after proposal review. No general scorer, backtest endpoint or UI was implemented. This pass does not exhaust historical research.
- Added the coverage validator to CI; the optional `--require-gate` command exits nonzero on the shortfall. Existing b0:3 responses and source packets are preserved.

## 22 November 2026 · Pre-demo repository and language cleanup

- Licensed original code and associated documentation under MIT, with a separate data boundary and source-terms review in `DATA_USE.md`. The curated evidence has no blanket open-data licence.
- Removed the listed agent completion and handover records, restoration script, stage records and tracked generated outputs. Git history retains the historical records; runtime output stays ignored.
- Fixed long sidebar subject labels by allowing text to wrap within the sidebar at desktop and mobile widths.
- Replaced the workbench's main jargon labels with “Public by”, “Only info public at the time”, “comparable”, “Series A status unknown” and “Not researched yet”. API field names, witness rules, outcomes and similarity thresholds are unchanged.

## 2026-11-21 · Pre-demo polish sprint

- **Data checks** ([STATUS.md](../STATUS.md)):
  - Partly's "Series A" label is inferred from its source; an owner decision is pending.
  - Toku's clinical user is weak but stated.
  - First AML stays unknown because no round has a public price.
  - The PwC rows still need a hand check.
  - No data changed.
- **Workbench:**
  - Opens on the Outcome library.
  - Abstaining comps show a "Why no comps yet" panel with nearest candidates against unchanged thresholds.
  - Present-day labels on the outcome and gate views.
  - A small-denominator note for healthtech.
  - COMPS_METHOD §3.1 documents the α weights.
- **Tests:** 21 new cases for competing terminal events, alternate-clock outcomes, as-of guards and the snapshot validator. Two new browser tests.
- **Hygiene and CI:**
  - prettier and ruff format; ruff check and prettier --check in CI.
  - Node 24 action majors and deduplicated triggers.
  - Least-privilege permissions, concurrency and timeouts.
- **Repository:**
  - README rewritten.
  - This changelog.
  - LICENSE (all rights reserved) and DATA_USE.md.
  - Refreshed VALIDATION and NEXT_STEPS.
  - SHA-256 manifests retired to `archive/manifests/`.
  - `handover/` moved to the `archive/handover-2026-11-21` release.
  - Bootstrap no longer dirties a tracked CSV.

## Before 2026-11-21 (former README)

Compare early NZ ventures against sourced company histories in the Precedent & Outcome Workbench.<br>
Align peers at institutional funding, provider or clinical study, regulatory decision or first paid customer.<br>
Inspect dated evidence, known outcomes and unanswered diligence questions.<br>
Export an unweighted screening note for Venture Frame. Outcome rates require cohort coverage and held-out validation.<br>
Start with **Precedents → Automated Breast MRI Reporting → Overview**. [Comparison method](design/COMPS_METHOD.md)

![Precedent workbench Overview for Automated Breast MRI Reporting, with the curated trajectory, comp abstention, milestone checklist and locked outcome rates](healthtech-pilot/screenshots/workbench-overview.png)

More captures: [Evidence](healthtech-pilot/screenshots/workbench-evidence.png) · [Outcome library](healthtech-pilot/screenshots/workbench-outcome-library.png). The [browser tests](../frontend/e2e/workbench.spec.ts) regenerate them. The [verification log](healthtech-pilot/STATUS.md#round-review--21-november-2026) records the latest run.

### Two-dossier integration pilot · Prompt 1

Research interchange **0.2.1** is now supported through a separate validated, transactional adapter and namespaced research graph. It is not application input version 1 or 2. **Research dossiers** opens the supplied RosterLab and QuickMas evidence, unknowns, events/targets, unresolved cases, and question-specific supported versus withheld conclusions. Their existing-app identity links remain proposed; no legal identity, human acceptance or B0 feature projection is invented.

```sh
# After installing requirements.lock.txt and backing up an existing SQLite DB:
python scripts/bootstrap.py
python scripts/import_research.py --db outputs/venture_evidence.sqlite --as-of 2026-11-18 --report outputs/research-dry-run.json
python scripts/import_research.py --db outputs/venture_evidence.sqlite --as-of 2026-11-18 --apply --report outputs/research-import.json
python scripts/verify_research.py
python scripts/export_research.py --db outputs/venture_evidence.sqlite --output-dir outputs/research-exports
```

Dry run is the default and reports every mapped, preserved, quarantined or unsupported field without writes. See `docs/research_import.md`, `docs/research_api.md`, `docs/pilot_identity_review.md` and the current `engineering_completion.md`. Frozen research-package completion reports describe their historical snapshots; the root report describes this pilot. `PILOT_SHA256SUMS.txt` is the new source manifest; prior engineering/release manifests remain historical provenance. Restart an already running API after upgrading code/schema. Startup never silently imports dossiers.

### Engineering review implementation · 18 November 2026

Core phases A–F are implemented: atomic migrations, strict reusable imports, versioned historical evidence, explicit retrieval policies, paginated summaries and lazy profiles, generated API types, reproducible comparison exports/replay, modular UI and runnable evaluation/CI infrastructure. The historical B0 scoring version and original evidence remain intact. Review-era specifications/manifests remain provenance records, not current checksums.

See `docs/evidence_contract.md` for input versions, unknown/partial dates and recovery; `docs/api_and_comparison_runs.md` for the paginated API and replay limits; and `docs/academic_extensions.md` for research prerequisites. E1/E3 are scaffolded, E2 is implemented with a synthetic-only demo, and E4/sequential decisions are deferred. No research data or human judgments are manufactured. Original blank relevance judgments produce no relevance metrics.

Existing research databases need the additive migration before this version is served. Back up with SQLite's backup API first, then run bootstrap with the original seed. Applied migrations and existing evidence are never rewritten. Input schema 1 remains supported; schema 2 supplies explicit date intervals and typed values only when real records exist.

### Run locally

Python 3.10+ and Node 22.12+ (tested on Python 3.10.10 and Node 26.12.1), with npm. Package installation needs internet; the built application needs no network, credentials or paid APIs. External source links require internet when opened.

From the project directory:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.lock.txt
.venv/bin/python scripts/bootstrap.py
.venv/bin/python scripts/verify.py
cd frontend
npm ci
npm run build
cd ..
.venv/bin/python scripts/serve.py
```

Open http://127.0.0.1:8000. The launcher binds only to loopback. Once dependencies and the frontend are built, restart with `.venv/bin/python scripts/serve.py`. Use `--port 8001` if 8000 is in use. `VEE_DB=/absolute/path.sqlite` selects an existing migrated database. The app never silently replaces or reimports a database on startup. Evidence requests use read-only SQLite connections. Intake saves and workbench claim disputes use separate local write transactions. Disputes preserve the original source claims and the frozen outcome audit.

Install the documented Python dependencies before bootstrap or verification; strict ingestion now uses the already required Pydantic dependency. `python scripts/check_migrations.py` remains standard-library only. Bootstrap imports into `outputs/venture_evidence.sqlite`, applies checksummed migrations and exports database tables/analyses. Do not hand-edit CSVs as a source of truth. `data/seed.json` is the preserved input fixture; the application reads database records only.

Development: run the service, then `cd frontend && npm run dev`. Vite proxies `/api` to loopback port 8000. The normal release serves its built JS/CSS from FastAPI on one origin. No CDN assets, analytics or external fonts are used.

### Implemented

- Search names, aliases and sourced product wording; intersect programme, award year and connection filters. Programme/year must match the same award row. Clear reset, loading, empty and recoverable error states.
- Venture profiles with historical product and relationship observations, recorded awards, source URLs, publishers, publication/retrieval dates, effective/event dates, passage locators and review status. Source spellings are not legal identities. Unknown legal identity, operating status and funding stay null and display as unverified.
- Separate, visibly proposed analyst annotations with links to their evidence basis. No reviewer decisions are invented.
- Select a venture or describe an investigation. Product/customer mode uses product observations; commercialisation mode additionally uses sourced university-origin wording. Explainable B0 lexical ranking returns zero to three candidates, excludes the subject, shows matching terms/fields, source passages, wording differences, unknown evidence and five generic suggested diligence questions.
- Stage/milestone mode explicitly abstains: eligible commercial milestone data is absent. Deterministic/template briefs make no claim to LLM reasoning.
- Three analytical SQL views and CSV exports: recorded recognition by programme/year; overlapping connection types; source publication age and evidence coverage. Raw observations and proposed annotations have separate downloads. Empty CSV cells mean unknown/not recorded.
- Repeatable parameterised imports, immutable-record conflict refusal, rollback, strict imported-column validation, FK/subject checks, database immutability triggers, append-only review-event structure and atomic replacement of each CSV file.

### Demo path

Start the disposable demo from the checkout after building the frontend.

```sh
.venv/bin/python scripts/healthtech_demo.py --serve --port 8006
```

1. At [the local demo](http://127.0.0.1:8006), open **Precedents → Automated Breast MRI Reporting**. Switch the trajectory from the first institutional round to the first regulatory decision and open an event.
2. Open **Evidence**, then select **Comparison snapshots**. Compare the source witnesses and the open cells. The five university projects remain analogy queries; for a company subject the same toggle reads **What was public at the same stage**.
3. Open **Outcome library**. Inspect Partly, Halter, Supie and Tiro Lifesciences, then change the outcome from Series A or later to the next priced equity round.
4. Return to **Precedents → Outlook** for the current cohort counts and permissioned data requirements.
5. Select **Export screening note** and open the JSON in Venture Frame through **Projects → Import**.

The previous directory, comparison and full dossier views are available through **Research mode** in the sidebar (`/?mode=research`).

Research mode:

![Research mode dossier showing the Formus comparison and links to source claims](healthtech-pilot/mri-comparison.png)

See the [API and evidence contracts](research_api.md#precedent-workbench) for anchor rules, provenance and outcome scope.

### Verification

```sh
.venv/bin/python scripts/bootstrap.py
.venv/bin/python scripts/verify.py
.venv/bin/python -m pytest -q
cd frontend
npm run build
npx playwright test
```

For browser tests, first run `npx playwright install chromium` in `frontend/`. Playwright automatically bootstraps a disposable temporary database and starts a loopback server; the research database is untouched. Set `VEE_PYTHON` if the installed Python dependencies are in a virtual environment, `VEE_TEST_PORT` to override the test port, `CHROME_PATH` to opt into a local compatible Chromium binary, or `VEE_URL` to use an already running service. Browser tests cover actual rendered flows, CSV downloads, API failure recovery, loading and narrow layout. See `VALIDATION.md` for observed results and limits. Backend tests use temporary databases; synthetic reviews/overlaps never enter the release database.

`evaluation/queries.json` contains six development tasks and `evaluation/judgments.csv` remains blank. No precision, nDCG, reviewer agreement, usefulness or time savings is claimed.

### Handover

See `docs/architecture.md` for data flow and PostgreSQL migration path; `docs/decisions.md` for tradeoffs; `NEXT_STEPS.md` for priority extensions. Original specifications and research notes remain as historical starter documents; their future-tense roadmap is not a claim of implemented functionality. `SHA256SUMS.txt` is the original starter manifest, retained for provenance; it does not describe the modified release. The original `RELEASE_SHA256SUMS.txt` is retained for provenance; `ENGINEERING_SHA256SUMS.txt` describes the preceding core implementation; `PILOT_SHA256SUMS.txt` describes this pilot.

No remote repository, deployment, private submissions, contact records or external model integration is included. Power BI-ready CSVs are delivered, not a `.pbix` report. MCDA Studio has not been modified.

### Interface refinement

The directory now uses aligned record columns, a compact filter toolbar and a keyboard-accessible evidence drawer. Comparison and analytical screens share a neutral token system and readable labels. See `docs/design.md` for the design references and current browser verification. No new component libraries or external fonts are required.

### Reproducible engineering checks

```sh
python scripts/check_migrations.py
python scripts/export_contract.py --check
python scripts/evaluate.py --db outputs/venture_evidence.sqlite --output outputs/development-evaluation.json
python scripts/benchmark.py --db outputs/venture_evidence.sqlite --repeats 50
python scripts/benchmark.py --synthetic-ventures 1000 --repeats 20
python scripts/academic_demo.py
```

Comparison JSON exports include logical corpus digests, selected observation IDs/review states, policy/method versions and request/result signatures. Replay refuses a changed corpus or altered record; retain the corresponding SQLite snapshot for later reproduction. Evidence remains read-only through exploration; explicit intake routes append draft revisions in separate transactions. Synthetic scale benchmarks create a temporary corpus and never modify the input database.

The API directory now returns explicit pagination (`items`, `total`, `limit`, `offset`) with summary objects; full assertions remain at the venture detail endpoint. Frontend types are generated from the exported OpenAPI contract. Regenerate with `python scripts/export_contract.py` whenever contracts change; CI checks drift. The committed CI workflow is infrastructure, not a claim that GitHub Actions has run for uncommitted local changes.

### Local intake, discovery and evaluation · Prompts 2–5

**Add venture** saves append-only local drafts, aliases, descriptions and optional attributed claims with original date precision. Local assertions and unreviewed source attribution stay visible. Duplicate suggestions do not resolve identity. Saved drafts supply a literal query under `intake-b0-query-1.0`; their assertions never become trusted corpus evidence. Accepted-only policy and real resolved-subject exclusions remain explicit. See `docs/intake.md`.

**Discovery queue** inspects 274 staged leads across 27 source families, 42 sources and 365 overlapping listings. They are not 274 accepted unique NZ ventures or a national population. Identity, dated NZ/period evidence and independent review remain pending. Source-only appearances cannot promote a venture. See `docs/discovery.md` for dry-run/import and externally supplied review sidecars.

```sh
python scripts/import_discovery.py --report outputs/discovery-dry-run.json
# After backup, stage only:
python scripts/import_discovery.py --db outputs/venture_evidence.sqlite --apply --report outputs/discovery-import.json
python scripts/evaluation_workbench.py freeze --db outputs/venture_evidence.sqlite --output-dir outputs/frozen-evaluation --as-of 2026-11-18
python scripts/evaluation_workbench.py review-materials --bundle outputs/frozen-evaluation --output-dir outputs/human-review
python scripts/evaluation_workbench.py run --bundle outputs/frozen-evaluation --output outputs/evaluation-run.json
```

The frozen evaluation/review workflow preserves blank real judgments, retains reviewer disagreements, checks leakage and computes reviewer-specific metrics only when supplied labels permit. Independent held-out profiles/tasks are explicitly pending. Existing B0 golden results and original evaluation inputs are unchanged. See `docs/evaluation_workbench.md`, `docs/release_reproducibility.md` and the current root `engineering_completion.md` for executed checks, fresh-install blockers and recovery. `REMAINING_SHA256SUMS.txt` describes this source; earlier manifests are retained historical records.

### Current-state review fixes

Saved-draft recovery now retains the draft identity, base revision and uncertain-save request across reload/tab navigation. Stale completions are guarded, switching is disabled during a save, and concurrent server revisions require explicit reconciliation while preserving local edits. Mapping decisions follow indirect source and review chronology; source-less assertions cannot bypass inspection dates. Dossiers lead with attributed venture information and precision-preserving evidence dates; discovery uses readable labels with IDs/raw values still inspectable. See `docs/intake.md`, `docs/research_import.md` and the root `engineering_completion.md`. `REVIEW_FIX_SHA256SUMS.txt` is the current source manifest; all earlier manifests remain historical provenance.

The current-state review fixes (F1–F3) and dossier/discovery presentation refinements are documented in the current root completion report. `REVIEW_FIX_SHA256SUMS.txt` is the latest source manifest; `REMAINING_SHA256SUMS.txt` remains the unchanged Prompts 2–5 provenance record. No new migration, corpus promotion or human decision was required.

### Continue from another computer

The 18 November handover was prepared on `implementation/vee-workbench`; current development continues from `main`. Start with [handover/DESKTOP_START.md](handover/DESKTOP_START.md) for Windows PowerShell and macOS/Linux instructions. [handover/README.md](handover/README.md) indexes supplied documents, verification history, captures, original archives and the consistent evidence snapshot. Runtime databases/dependencies stay local; the restore script refuses to overwrite an existing database.

### Consolidated project handover · 18 November 2026

The latest end-to-end project context is [the master handover](handover/master-2026-11-18/Code_Agent_Handover_v2_2026-11-18.md). It covers the initial plan, expanded NZ research goals, implemented workflows, evidence boundaries, latest fixes and remaining work. [Start here](handover/master-2026-11-18/README.md) for the copy-ready new-chat prompt, complete project archive and snapshot verification. Use the current branch for development; archived source copies are frozen references.

### NZ healthtech comparison pilot · 19 November 2026

Open **Research dossiers** to see how many university projects have a supported comparison. The full pilot has eight project–venture pairs across five distinct reference ventures. MRI Reporting has three precedents covering breast imaging (Volpara), specialist planning (Formus) and hospital MR feasibility testing (Wellumio). Open **Compare elapsed time** to inspect document, event and target dates relative to each precedent’s reference document. PulseMap and the RosterLab contrast abstain. Historical snapshots require verified archive evidence.

```sh
npm --prefix frontend run build
python scripts/healthtech_demo.py --serve --evaluate
```

The command creates a disposable database, verifies dry-run and repeat-import safety, and serves on <http://127.0.0.1:8001>. See [the pilot guide](healthtech-pilot/README.md) for dependency setup, evidence limits and reproducible commands, and [the checkpoint](healthtech-pilot/STATUS.md) for actual verification results. The pilot guide links to the three-method review kit, cash scenario prototype and forecast feasibility check.
