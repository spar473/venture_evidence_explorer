# Flagship roadmap

Drafted 18 December 2026 after a full repo review and external research. Sizes are effort (S ≤ 1 day, M ≈ 2–4 days, L ≈ 1–2 weeks), not dates. Tick boxes as work lands. Every item has a "done when" test so progress is checkable.

## 0. What "flagship" means here

A visiting VC, analyst or engineer should, within 90 seconds and without reading docs:

1. **Understand** what the tool does and who it is for (one sentence above the fold).
2. **See real companies**, each with dated, clickable sources.
3. **Tell real from simulated** at a glance, everywhere.
4. **Trust the numbers**: every number has a denominator, an as-of date, and an uncertainty.
5. **Clone and run it** on Windows and Linux.

Scorecard (target for v1.0):

| Dimension | Status at review of 17 Dec (see CHANGELOG for later changes) | v1.0 bar |
|---|---|---|
| Real-company coverage | 55 NZ seed entries, 2 verified outcomes, 78% unknown or lost | 150+ entries, 30+ outcomes, unknown + lost under 25% |
| Human review | 0 of 72 strict fields | 72 of 72, two named reviewers, disagreements logged |
| Validation honesty | Synthetic AUC is a tuning target | Synthetic = parameter recovery only. Predictive claims only on real held-out data |
| Parameter provenance | 0 URLs in `sandbox_params.json` | Every parameter has source URL, retrieval date, locator or an "assumption" flag |
| UI | Dense, jargon-heavy, two products mixed | One front door, design system, WCAG 2.2 AA, visual-regression tests |
| Portability | 10 tests fail on Windows default locale | Green on Ubuntu and Windows in CI |
| Release hygiene | No tags, `main` unprotected, 5 stale branches | Tagged v1.0, protected `main`, changelog current |

## 1. Decisions needed from you before building

These change the scope. My recommendation is first in each.

- [x] **D1. Decided 18 Dec 2026: option A (facts only). Option B (descriptive peer stats) is added after the cohort reaches 150.** Where do real companies appear? Recommended: **real companies in the evidence track only, shown as facts, timelines and cohort-relative descriptive statistics, never as FOLLOW-ON / HOLD signals.** Reason: publishing an evaluative verdict about a named private company is a legal and reputational risk (NZ Defamation Act 1992 truth and honest-opinion defences are fact-sensitive), and the Companies Office bulk agreement bars displaying its data on sites that are misleading or defamatory. I am not a lawyer; get a short legal read before launch.
- [x] **D2. Decided 18 Dec 2026: option A (bring-your-own portfolio, client-side only; invented companies kept as a labelled demo file).** What happens to the KPI Sandbox? Burn multiple, NDR and YoY growth are **not publicly observable for real private startups**, so a real-company version of the current Sandbox is not possible from public data. Recommended: **turn it into a "bring your own portfolio" simulator.** The user pastes or uploads a CSV of their own companies, and everything runs in the browser, so private data never leaves the device. The five invented companies remain as a demo dataset and test fixture, labelled as such.
- [x] **D3. Decided 20 Dec 2026.** *"See what was publicly knowable about a New Zealand startup at the time it raised, how comparable companies actually fared, and, on simulated portfolios, what that could mean for reserves, with every claim sourced and every unknown shown."* All UI and README copy hangs off it.
- [ ] **D4. Who are the two human reviewers** for the 72 strict fields (needs named people, not AI)? Deferred until the end of the build walkthrough.
- [x] **D5. Decided 20 Dec 2026: view-only curated evidence.** Keep MIT for code and the existing `DATA_USE.md` notice for data, with correction links. Opening the data later is easy; publishing it is hard to take back.

## 1A. Demo slice (first audience: technical VC reviewer)

**Audience and goal.** One technical decision-maker at an NZ VC who knows the portfolio better than we do. This may be the only chance for feedback, so the goal is credibility plus a feedback loop, not breadth. Any factual error about a company they know will be spotted at once; rigour and honesty are the selling points.

**Assumptions to confirm.** The meeting date is not yet known, so this slice is sized for roughly 2–4 weeks. Companies Office bulk access cannot arrive before 5 January (support closure), so nothing in the slice depends on it.

**Showcase set (10–12 companies).**
- Already in the fixture and widely known in NZ: Halter, Sharesies, Hnry, Tracksuit, Partly, Alimetry, Volpara, Formus Labs, First AML, Carepatron. Supie is in as the "verified closure" case; handle it factually and respectfully.
- Candidate additions from third-party NZ VC portfolio lists (verify before use): Dawn Aerospace, Tradify, Crimson Education, Ethique, Fuel50. Each must meet the existing inclusion rule (first institutional pre-seed or seed, 2012–2022) or it stays out of the cohort and appears only as a labelled reference.
- Rules: (1) at least two dated events, each with source and witness; (2) never state a fund investment link unless the fund's own page lists it (third-party trackers disagree widely); (3) no third-party fund logos or branding; (4) you must be able to explain each company in 60 seconds from its own words.

**Must do** (in this order)
- [ ] Phase 0 items 0.1–0.9.
- [ ] Phase 1 items 1.1–1.3 (one sentence, three views, tier badge).
- [ ] 2.1, 2.2 (tokens, tabular numerals), 2.4 (company page for the showcase set), 2.7 (plain language), 2.11 (empty, loading and error states).
- [ ] 3.4 for the showcase set: archive every cited URL and fix dead links.
- [ ] **Showcase fact audit** (new; table generated by `scripts/build_fact_audit.py` into `docs/healthtech-pilot/FACT_AUDIT.md`, 106 facts, check columns blank): re-open every source for every showcase fact, tick it off in a table, and log the reviewer as exactly who did it. Self-review is allowed but must be labelled "author review", never "independent".
- [x] 4.8 Method page: what is real, what is simulated, what is assumed, what was tested.
- [x] 6.1 README rewrite (done 18 Dec; still uses the draft D3 sentence and has no animated capture yet).
- [ ] **`docs/PITCH_PREP.md`** (new; first draft written 18 Dec): a 3-minute demo script, ten hard questions with honest answers (for example "why only 2 outcomes?", "why synthetic KPIs?", "what would you change with our data?"), and a one-page "what I would build with real fund data".

**Should do**
- [ ] 2.3 subset: `DataTable`, `TierBadge`, `ProvenanceChip`.
- [ ] 2.5 Cohort as a sortable table.
- [x] 4.1 Parameter-recovery study (small, and a strong engineering story).
- [x] 4.5 Fund sensitivity tornado.

**Stretch: moved out of the January slice.** The meeting is in early January, which leaves roughly 10–12 working days once the holiday break is allowed for. The bring-your-own CSV upload therefore moves to after the meeting. Show it on a slide as "next", not as a feature.
- [ ] 5.5 minimal bring-your-own CSV: upload a small portfolio, run the existing scouting card and reserve rollup entirely in the browser, with a test proving no network calls. A live demo on their own sample portfolio is the strongest thing a technical reviewer could try.

**Defer** until after the meeting: cohort growth to 150, full 72-field review, conformal and embedding work, dependency upgrades, 3.1 request can still be submitted now.

**Schedule (updated 18 Dec: everything for the meeting, including the pitch deck, finished by 31 Dec).**

| When | Focus | Done when |
|---|---|---|
| Fri 18 – Sat 19 Dec | Phase 0 code: 0.1 encoding, 0.2 OS matrix, 0.3 relabel synthetic metrics, 0.9 copy bugs. You decide D3 (the one sentence) and confirm the showcase list | CI green on Ubuntu and Windows; no synthetic metric presented as validation |
| Sun 20 – Mon 21 Dec | 0.4 parameter register, 0.5 prior horizon, 0.6 decision record, 0.7 doc refresh, 0.8 branch hygiene. Design tokens and tabular numerals (2.1, 2.2). Collapse navigation (1.2, 1.3). You submit the Companies Office request (3.1) | Docs current; tokens applied to the front door |
| Tue 22 – Thu 24 Dec | Company page redesign for the showcase set (2.4), plain-language pass (2.7), loading and empty states (2.11) | Every showcase company renders from sourced data on desktop and mobile |
| Fri 25 – Sun 27 Dec | Fact audit of every showcase fact (you re-open sources; I prepare the table and links). Archive cited URLs (3.4). Method page (4.8) | Audit table fully ticked; Method page live |
| Mon 28 – Tue 29 Dec | README, generated screenshots, **pitch deck**, `PITCH_PREP.md`, 90-second recording | Deck, script and recording drafted |
| Wed 30 Dec | Dress rehearsal on a clean machine, offline run, fix list | A 3-minute run with no stumbles |
| **Thu 31 Dec: freeze** | Bug fixes and copy only. Tag from a green SHA (`v0.9.1` was red and is superseded by `v0.9.2`). Final deck export, handout PDF, backup recording | Hosted site and local build both load; deck exported |

**Cannot be finished by 31 Dec, and why.** These continue after the meeting.
- Independent review of all 72 strict fields: needs two named humans.
- Cohort growth to 150 companies and 30 outcomes: weeks of source research.
- Companies Office bulk data: access requests are not handled until after 5 Jan.
- Bring-your-own CSV upload, conformal and embedding work, dependency upgrades.

**Pitch deck outline (about 10 slides, built in the 28–29 Dec window).** (1) The one-sentence pitch; (2) the problem: public evidence is scattered and unlabelled; (3) what we built: sourced timelines for real NZ companies; (4) one showcase company walkthrough; (5) the cohort and what the data can and cannot say yet (2 outcomes, 55 entries); (6) real vs simulated: the tier badges; (7) method and honesty: preregistration, strict gate, what failed; (8) the simulator and "bring your own portfolio" as next; (9) what I would build with real fund data; (10) asks: feedback, correction review, permission to keep named companies.

**Biggest schedule risks:** (1) the fact audit, which is slow and cannot be skipped; (2) holiday availability; (3) scope creep into design polish at the expense of accuracy. If time runs short, cut design polish before cutting fact checks.

**Meeting-day checklist**
- [ ] Works offline: a local build via `healthtech_demo.py` plus the hosted link as backup. Try it on a clean machine.
- [ ] A 90-second screen recording as a fallback.
- [ ] One printed or PDF page: the sentence, three screenshots, the real-vs-simulated table.
- [ ] Questions to ask them: what data they wish they had; how they track follow-on decisions today; whether named companies may stay in the demo; whether they would review corrections for the showcase set.
- [ ] A way to capture feedback straight afterwards (a short note template in `docs/USER_FEEDBACK.md`).

## 2. Phase 0 · Honesty and hygiene (do first, about 3 days)

Nothing here adds features. It removes the things a sceptical reviewer would find in ten minutes.

- [x] **0.1 Fix Windows encoding (S).** *(Done 18 Dec on branch `flagship/phase-0`: 119 calls fixed; 280 of 280 pass on a default Windows locale.)* Add `encoding='utf-8'` to the 34 `read_text`/`write_text` calls and the ~8 `open()` calls in `backend/` and `scripts/` (`grep -rnE "\.(write_text|read_text)\(" backend scripts | grep -v encoding`). Done when: `pytest -q` passes with no `PYTHONUTF8` set on the Windows machine (currently 2 failed, 8 errors).
- [x] **0.2 Add OS matrix to CI (S).** *(Added `portability` job; unverified until pushed.)* Add `windows-latest` to the backend job (pytest only). macOS is out of scope. Done when: both green.
- [x] **0.3 Reframe the synthetic metrics (S).** *(Done: UI panels, README and test docstring.)* In the Sandbox "How far to trust this" panel, README and `ANALYTICS_EVALUATION.md`: rename "LOO ROC-AUC 0.75 / BSS +15 pp" to **"Calibration targets (synthetic): the generator was tuned to land here. This is a self-consistency check, not validation."** Remove the test asserting the metrics fall in the tuned envelope or rename it as a regression guard. Done when: no page presents a synthetic metric as evidence of predictive skill.
- [x] **0.4 Parameter provenance register (M).** *(Done 18 Dec: `data/sandbox_params.sources.json` plus `tests/test_sandbox_param_provenance.py`. No parameter is yet fully sourced.)* Create `data/sandbox_params.sources.json`. For each parameter group (prior rates 24/36/40, Dirichlet strength, tilt multipliers 0.78/1.22, exit tree 36/44/20, Pareto α 1.45, copula ρ 0.35) record: source URL, retrieval date, exact locator, and `status: sourced | derived | assumption`. Anything not traceable is labelled `assumption` in the UI. Done when: a test fails if a parameter lacks a status.
- [x] **0.5 Fix the prior horizon mismatch (S).** *(Documented in the register as an unverified citation with a horizon warning. Still to do: a human opens the Carta page and confirms cohort and date.)* Carta describes seed cohorts reaching Series A at roughly 50% over about four years and a median of about 2.1 years to Series A (SaaStr summary of Carta data). A 24% prior for a 36-month window needs an explicit source and cohort year. Document which Carta cohort and as-of date produced each of 24/36/40 and whether the 36% / 40% split is published at all (I could not verify it; the Carta page returned 403).
- [x] **0.6 Decision record (S).** *(Decisions 11–15 in `docs/decisions.md`.)* Append to `docs/decisions.md`: why the Sandbox exists, how it reconciles with the "no probability before the gate" rule in `NEXT_STEPS.md` (answer: synthetic only, labelled), and the D1/D2 outcomes.
- [x] **0.7 Refresh stale docs (S).** *(STATUS, NEXT_STEPS, CHANGELOG, NEXT_PHASE_PLAN header and `docs/SANDBOX.md`.)* `STATUS.md`, `NEXT_STEPS.md`, `docs/CHANGELOG.md` (no December entries), `NEXT_PHASE_PLAN.md` header ("Nothing implemented yet" is false; P1 shipped), and add a short `docs/SANDBOX.md`.
- [ ] **0.8 Housekeeping (S).** Delete the five merged remote branches, enable branch protection on `main` (require CI), add `SECURITY.md`, a PR template, Dependabot, and tag `v0.9.0`.
- [x] **0.9 Copy bugs (S).** *(Done: headline odds now match the card; axis label fixed.)* Hero says "~45% Series A odds" above a card showing 47%; the rollup tile shows "0x · P(<1x) 23%". Find both in `scouting-card-view.tsx` and the rollup view.

## 3. Phase 1 · Product definition (about 2 days)

- [ ] **1.1** Write the D3 sentence and three user stories: (a) analyst preparing a meeting, (b) partner deciding reserves, (c) engineer evaluating rigor.
- [x] **1.2** *(Done 18 Dec: `shell.tsx`; default landing is now Companies.)* Collapse navigation to a single front door with **three** top-level views: **Companies** (evidence), **Cohort** (outcomes and coverage), **Portfolio** (bring-your-own simulator). Move Scenario lab and Method lab under "Method" as secondary pages.
- [x] **1.3** *(Done 18 Dec: `tier.tsx`. Applied to every KPI tile and Figure and both banners; the Sandbox views are badged per card, not per number. Method lab mixes real counts and simulated charts under one real banner, with each chart badged separately.)* Define one **data-tier badge** used on every number and chart: `REAL · reviewed`, `REAL · AI-checked`, `SIMULATED`, `YOUR DATA`. Done when: a screenshot of any view makes the tier obvious without reading text.
- [ ] **1.4** Wireframe the three views at 1440 and 390 px before touching code (Figma plugin is available, or HTML sketches).

## 4. Phase 2 · UI and design system (about 2–3 weeks)

Research basis: Stripe-style financial tables are the commonly cited reference (right-aligned tabular numerals, inline sparklines, drill-downs that keep your place); restrained colour so highlights mean something; trust signals such as timestamps and audit trails. These come from general fintech-dashboard guidance, not PitchBook or Harmonic teardowns, which I did not find. Do a manual teardown of two or three competitors yourself.

- [x] **2.1 Tokens (M).** *(Done 18 Dec: `frontend/src/tokens.css`; `views.css` now references tokens. Dark mode not built.)* One file for colour (neutral ramp plus one accent plus four semantic states), type scale, spacing (4/8 px grid), radius, elevation, motion. Light and dark. Replace the ad-hoc "editorial palette" values scattered across `views.css`, `style.css` and the workbench styles.
- [x] **2.2 Typography (S).** *(Done 18 Dec: tabular numerals on the whole analytics app; one text face.)* One text face plus one tabular-numeral face. Turn on `font-variant-numeric: tabular-nums` for all figures. Done when: numbers in a column align on the decimal.
- [ ] **2.3 Core components (L).** Build once, reuse everywhere: `DataTable` (sortable, sticky header, density toggle, keyboard nav), `StatTile`, `TierBadge`, `ProvenanceChip` (source, publisher date, witness type, click to drawer), `AsOfBar`, `EmptyState`, `AbstainCard` ("why no comps yet"), `Drawer`, `Tooltip`. Add a `/?view=components` gallery page for review and visual tests.
- [x] **2.4 Company page redesign (L).** Done 20 Dec for the ten showcase companies. Layout: header (name, sector, tier badge, as-of) → one-line verdict-free summary → timeline of dated events with source chips → "what was knowable then" panel → nearest cohort peers table → open questions. Progressive disclosure: advanced scores behind "Show method".
- [ ] **2.5 Cohort page (M).** Replace bespoke heatmap with a plain sortable table first; add the chart as an enhancement. Always show N and status counts beside every chart (this is already a plan rule).
- [ ] **2.6 Uncertainty charts (M).** Research: quantile dotplots lowered the variance of people's probability estimates in Kay et al. (CHI 2016), but Kale et al. (2020) found the best design for estimating magnitude is not always best for decisions, and I found no study on fan charts specifically. So **do not assume**: prototype fan chart vs. quantile dotplot for the MOIC distribution and test with 5 reviewers (task: "what's the chance this returns under 1x?"). Keep whichever gives more accurate answers.
- [x] **2.7 Plain language pass (S).** *(Done 18 Dec for the analytics views: CRN, Gower, Aalen–Johansen and PECOTA/CARMELO removed from headlines and buttons; the term stays in a tooltip where useful.)* Replace "PECOTA/CARMELO kernel", "CRN", "Gower attribution", "Aalen–Johansen" in headlines with plain phrases. Keep the term in a "Method" tooltip with a one-line explanation and link.
- [ ] **2.8 Accessibility (M).** WCAG 2.2 AA: contrast, focus order, reduced motion, table fallback for each chart (already partly present), axe in CI at 1440 and 390 (already present for four views; extend to all).
- [ ] **2.9 Performance budget (S).** Initial JS under 250 KB gzip, Lighthouse mobile ≥ 90 on every view (Profile previously needed work). Fail CI below the budget.
- [ ] **2.10 Visual regression (M).** Playwright screenshot tests for each view at 1440 and 390, light and dark, with a small pixel-diff tolerance. Retire hand-captured README screenshots in favour of generated ones.
- [x] **2.11 Empty, loading and error states (S).** *(Done 18 Dec: `states.tsx` with skeleton loading, an error state with a reload button, and an empty state.)* The rollup page showed a bare "Loading…" in my review. Skeleton screens and a clear failure message.

## 5. Phase 3 · Real-company data programme (ongoing, 6–10 weeks)

### Sources checked in this research

| Source | What I verified | Use | Caveat |
|---|---|---|---|
| NZ Companies Office bulk data | Free, updated monthly, licensed for "research and business purposes", no attribution clause found | Legal entity, registration date, status, removal date, to evidence closures | Field list and any insolvency file **not confirmed** on the pages I read. Agreement is silent on redistributing derived data and on publishing named records. Bars display on "Excluded Websites" (misleading, defamatory, privacy-infringing). Support closed 24 Dec–5 Jan |
| NZBN API | Free, real-time | Entity lookup by NZBN | Endpoint docs and rate limits not checked |
| NZGCP and Angel Association Young Company Finance reports | 2025 total reported about NZ$754M over 166 deals, H1 2026 about NZ$776M over 68 deals (secondary coverage; sources differ) | Cross-check cohort coverage by year | Read the primary PDFs; do not rely on press summaries |
| Carta seed-to-A data | Cohort graduation ceilings around 50% and median about 2.1 years (SaaStr summary) | Benchmarks and priors | Page returned 403; figures are from search snippets. Not NZ-specific |
| Value Add VC dataset | CC BY 4.0, 1,109 rounds, 2018–2026, source link per row, stage buckets | Step-up and valuation benchmarks | Tracked sample, leans to larger rounds, geography field not found. Do not use for graduation rates |
| SEC Form D | Public quarterly bulk files | US comparables | About half of raw rows are funds; no stage labels; coverage has been eroding |
| Crunchbase, PitchBook, Dealroom, LinkedIn | n/a | **Do not scrape** (your `DATA_USE.md`) | |

### Steps

- [ ] **3.1 Request Companies Office bulk access (S, you).** Account and access requests are yours to submit (needs authority to agree to terms). Ask three questions in the request: field list, whether an insolvency/liquidation file exists, and whether aggregated or derived public display is allowed. Expect a delay over the holiday closure.
- [ ] **3.2 Re-key entities on NZBN (M).** Add `nzbn` and `companies_office_id` to company records. Done when: every cohort company has either an NZBN or an explicit "none found" reason.
- [ ] **3.3 Automate closure evidence (M).** From bulk files or NZBN API, flag removed and in-liquidation entities. Closures still need a human to confirm it is the same company (renames, pivots).
- [x] **3.4 Archive every cited URL (M).** Done 20 Dec for the showcase set: 31 of 31 unique URLs archived. For all sources without a witness (16 of 56 in the fixture; 0 archive captures), submit to the Wayback Machine and store the capture URL and timestamp. Re-source the dead HeartLab HiNZ link.
- [ ] **3.5 Grow the cohort from 55 to 150 (L, ongoing).** Use public fund portfolio pages and announcements only, apply the frozen inclusion rule before looking at outcomes, record date and source of each inclusion decision, report coverage by vintage and sector weekly. Cross-check totals against the YCF reports.
- [ ] **3.6 Human review (L).** Build a small review screen (field, source excerpt, accept / correct / reject, reviewer, date). Review all 72 fields with two named reviewers (D4); log disagreements and report agreement.
- [ ] **3.7 Founder correction loop (S).** On each company page, a "Suggest a correction" link (issue template exists). Offer founders of the first 20 companies a courtesy preview before launch. This improves accuracy and reduces legal risk.
- [ ] **3.8 Legal read (S, you).** Show a lawyer the company page template and the Companies Office agreement clauses; confirm wording rules (facts and sources only, no verdicts, no "likely to fail").
- [ ] **3.9 Real benchmarks for step-ups (M).** Pull Value Add VC rows, filter to AUD/NZD or inspect geography in the CSV, and compare to the sandbox's Series A valuation band (US$ vs NZ$ conversion noted). Use only for sanity checks and label as non-NZ if so.

## 6. Phase 4 · Methodology upgrade (about 3–4 weeks, parallel with Phase 3)

Research basis (search results; papers not all read in full, flagged below).

| Topic | Finding | Implication |
|---|---|---|
| Synthetic validation | Simulation-based calibration and parameter recovery test whether inference works. They say little about predictive performance on real data (Bayesian Workflow, SBC literature) | Use synthetic data for recovery and identifiability only |
| Small-sample AJ intervals | Asymptotic intervals can miss nominal coverage in small samples; resampling is usually preferred, but the naive bootstrap has known handicaps (Dobler and Pauly 2014, not read) | Compare bootstrap schemes in a coverage simulation at your actual n (30–150) |
| Competing-risks calibration | Alberge et al. (AISTATS 2026) propose competing-risks calibration measures and recalibration | Add a calibration check to the real-cohort backtest |
| Conformal methods | Finite-sample valid lower bounds exist for right-censored data (Davidov et al., ICLR 2025). A 2026 preprint targets cause-of-failure sets under competing risks (title only seen) | Evaluate once n ≥ 150. Do not oversell |
| Partial pooling | Hierarchical Bayesian models pull small groups toward the global rate, shrinkage learned from data | Replace hand-set `prior_strength = 6` with a learned sector hierarchy once data allows |
| Portfolio simulation | Recent work models dependence between deals as central to outlier outcomes (Sakamoto et al., arXiv 2602.07761; arXiv 2604.23087); practitioners warn outputs are only as good as inputs | Add sensitivity analysis around ρ and α; cite these |
| LLM benchmarks | VCBench (9,000 anonymized founders, 9% base rate) reports LLMs beating market-index precision, with anonymization tested adversarially | If an LLM model is ever added, anonymise and re-identification-test first (already in plan) |

- [x] **4.1 Parameter-recovery study (M).** Done 20 Dec; 400 replicates with Monte Carlo standard errors since the pre-freeze fixes. Simulate cohorts from known truth (n = 32, 55, 150, 500), fit the engine, report bias, interval coverage and the n at which the engine beats the base rate. This replaces the circular LOO claim with a legitimate synthetic result.
- [ ] **4.2 Baselines and ablations (M).** On the real cohort, once the gate permits: base rate, sector base rate, kNN on Gower, logistic regression. Report Brier skill relative to base rate with a bootstrap interval. If Gower does not beat the sector base rate, say so on the Method page.
- [ ] **4.3 Learned shrinkage (M).** Replace fixed prior strength with an empirical-Bayes or hierarchical estimate by sector and vintage; show how much each company's estimate moved from its group mean.
- [ ] **4.4 Interval coverage simulation (M).** For n in {30, 55, 150}, compare the current Dirichlet bootstrap with weird/wild bootstrap and report nominal vs actual coverage. Pick one; document it.
- [x] **4.5 Fund Monte Carlo sensitivity (M).** Tornado done 20 Dec; the lift distribution across resampled parameters is still open. Tornado chart for ρ ∈ {0, 0.2, 0.35, 0.5}, α ∈ {1.2…1.8}, truncation cap, and post-A tree. State plainly that the optimiser's TVPI lift is in-sample under model assumptions, and show the lift's distribution across resampled parameter draws.
- [ ] **4.6 Temporal holdout (M).** Earlier vintages train, later vintages test; no company in both. Required before any M3 model is shown.
- [ ] **4.7 Embedding retrieval (M1, optional, L).** Only if reviewers find B0/Gower peers weak. Local sentence-embedding model, compared with B0 on the six existing tasks. Skip if Phase 3 data is the bottleneck.
- [x] **4.8 Method page rewrite (M).** *(Done 18 Dec: panel on the Method view and `docs/METHOD.md`. The skill cards are relabelled as engine self-checks. Parameter links are by register, not per number.)* One page: what is real, what is simulated, what is assumed, what was tested, what failed. Link every parameter to the 0.4 register.

## 7. Phase 5 · Engineering (about 1–2 weeks)

- [ ] **5.1 Reduce duplicated engine risk (M).** Keep Python as the source of truth. Generate the TypeScript constants from `sandbox_params.json`, keep the 12-decimal parity test, and split `portfolio_sandbox.py` (1,655 lines) and `portfolio-engine.ts` (1,901 lines) into modules (similarity, survival, economics, fund MC).
- [ ] **5.2 Split large view files (S).** `scouting-card-view.tsx` (1,089) and `fund-rollup-view.tsx` (886) into components from 2.3.
- [ ] **5.3 Upgrades (M).** Playwright 1.58 → current, drop the `ubuntu-24.04` pin, TypeScript and FastAPI/Starlette majors, one PR each.
- [ ] **5.4 Security basics (S).** CSP meta tag for the static site, `npm audit` and `pip-audit` in CI, no secrets, documented data handling for the BYO-portfolio feature (client-side only).
- [ ] **5.5 BYO-portfolio import (L).** CSV schema and template, client-side parsing, validation messages in plain language, no network calls (assert with a Playwright test that blocks the network). This is the feature that makes the simulator useful to a real fund.
- [ ] **5.6 Cache the cohort audit (S).** Existing next-step item 9.

## 8. Phase 6 · Launch (about 1 week)

- [ ] **6.1** README: D3 sentence, one animated capture of the company page, "Real vs simulated" table, 3-minute path. Move caveats to `docs/METHOD.md` as P0 intended.
- [ ] **6.2** Tag `v1.0.0`, attach a data release with checksums, add `CITATION.cff` and a Zenodo DOI.
- [ ] **6.3** Structured feedback round with 5 people (2 VC, 1 ecosystem, 1 data scientist, 1 founder): fixed task list, time-to-answer, source-found yes/no, free comments. Report results honestly in `docs/USER_FEEDBACK.md`; no claims beyond what was measured.
- [ ] **6.4** Lighthouse, axe and visual-regression baselines checked into CI.
- [ ] **6.5** Short write-up: "What we learned about NZ seed outcomes" using only gate-passing numbers.

## 9. Suggested order

1. Phase 0 and decisions D1–D5 (parallel).
2. Phase 1, then start Phase 3.1, 3.4 and 3.6 immediately because data and review are the slowest.
3. Phase 2 and Phase 4 in parallel while data grows.
4. Phase 5.5 (BYO portfolio) once the design system exists.
5. Phase 6 when the scorecard in section 0 is green.

## 10. Source notes and confidence

- **Verified by reading the page:** Companies Office Bulk Data Access Agreement (updated 1 Sept 2024); Value Add VC dataset pages (CC BY 4.0, snapshot 10 Nov 2026).
- **Search results only (page not read):** Carta cohort figures (the Carta page returned 403), YCF 2025/2026 deal totals, VCBench details, conformal survival and competing-risk calibration papers, Aalen–Johansen bootstrap literature, quantile dotplot studies, portfolio-simulation papers, fintech dashboard design guidance.
- **Not found:** Companies Office bulk-file field list and any insolvency file; geography field in the Value Add VC data; any study of fan-chart comprehension; PitchBook/Harmonic/Affinity design teardowns.

Links: [Carta seed data](https://carta.com/data/linkedin-seed-2022-only-24-percent-reach-series-a/) · [SaaStr summary of Carta State of Seed](https://www.saastr.com/the-state-of-seed-today-10-key-learnings-from-cartas-latest-data) · [Companies Office bulk agreement](https://www.companiesoffice.govt.nz/data-services/ways-to-get-our-data/bulk-data-access-agreement/) · [Companies Office register-by-register](https://www.companiesoffice.govt.nz/data-services/available-data/register-by-register) · [Value Add VC data](https://valueaddvc.com/statistics) · [Davidov et al., ICLR 2025](https://proceedings.iclr.cc/paper_files/paper/2025/file/f49d76cf84df83a611883c621c96d2d9-Paper-Conference.pdf) · [Alberge et al., AISTATS 2026](https://proceedings.mlr.press/v300/alberge26a.html) · [Sakamoto et al. 2026](https://arxiv.org/abs/2602.07761) · [VCBench](https://arxiv.org/abs/2509.14448) · [Kay et al., quantile dotplots](https://vis.mit.edu/classes/6.859/readings/pdfs/Kay-WhenishIsMyBus.pdf) · [Kale et al. 2020](https://mucollective.northwestern.edu/files/2020%20-%20Kale,%20Visual%20Reasoning%20Strategies%20for%20Effect%20Size%20Judgements.pdf) · [Stan partial pooling case study](https://mc-stan.org/learn-stan/case-studies/pool-binary-trials.html) · [Defamation Act 1992](https://www.legislation.govt.nz/act/public/1992/105/en/latest/)
