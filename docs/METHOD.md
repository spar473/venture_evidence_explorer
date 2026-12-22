# Methods and evidence boundaries

## Lexical comparison

`b0-token-overlap-1.0`: lowercase alphanumeric tokens, fixed stopwords and a published morphology map in `backend/retrieval.py` (e.g. images/imaging→image and surgical→surgery). Tokens shorter than three characters are excluded. Each venture contributes a set of eligible sourced tokens; repeated observations do not multiply a token's weight. For token t, IDF = 1 + ln((N+1)/(df(t)+1)), computed on all ventures. Score = matched query IDF sum / all query IDF sum. A candidate must match at least two distinct informative query tokens and cover at least 15% of query tokens. Return up to three, sorted by score then stable venture ID. Filters restrict candidates, not corpus IDFs. The corpus is part of the method input; expanding evidence can change rankings.

Selecting a subject, or entering its exact name/alias, derives the query from its eligible observations. A description naming one known venture preserves the description and excludes that venture. Ambiguous identities require selecting a subject. Candidate filters are explicit and visible under comparison settings; browse text search is not a comparison filter.

This heuristic is intentionally conservative and unvalidated. Shared wording is not demonstrated relevance; no match does not establish irrelevance. Pathway mode can compare origin wording, not verified market access, regulatory progress or deployment. Wording differences do not assert feature absence or company weaknesses. There are no accepted structured features, semantic retrieval, investment ranking or confidence probabilities. Awards, prestige, press volume and all proposed annotations are excluded from ranking. No experimental proposal matching is exposed.

Ten venture/project identities, seven sources, 20 observations, seven awards, ten connections and 50 proposals remain the supplied baseline. These are historical publisher reports, not independent validation or current profiles. All legal names, registrations, operating status and funding stages remain unverified. Publication dates differ from retrieval and event dates; 2026 retrieval does not establish past source availability. Source pages are not archived and may change. No success rate, programme effectiveness or return can be inferred from this selected sample.


## NZ healthtech and the reference pool

The healthtech dossier links scoped pathway precedents to published claims, their passage locators and unresolved questions. Reference-document dates anchor the elapsed-time view. Historical comparison requires evidence that the cited version was available by the cutoff. The separate [next-phase plan](healthtech-pilot/NEXT_PHASE_PLAN.md) specifies a hand-picked import and trajectory fixture, followed by an outcome-blind inclusion run. Any later rates depend on the rule-based cohort, follow-up quality and the published analysis gates.

## Shrinkage

Both `backend/precedent_outlook.py` (`estimate_outlook`, `prior_strength = 4`) and the Portfolio Sandbox (`backend/portfolio_sandbox.py` and `frontend/src/analytics-views/portfolio-engine.ts`, `prior_strength = 6`) shrink kernel-weighted competing-risks cumulative incidence toward the prior using **Kish effective sample size**, `n_eff = (Σw_i)² / Σw_i²`:

`p_shrunk = (n_eff · p_hat + prior_strength · p_prior) / (n_eff + prior_strength)`

Sum-of-weights shrinkage (`Σw_i`) depends on weight scaling and overstates precision when weights are uneven; Kish `n_eff` is scale-invariant and discounts concentrated weights. `prior_strength` remains a fixed design choice until empirical-Bayes or hierarchical shrinkage (roadmap 4.3) can be learned once the real cohort passes its gate.

Amended 22 Dec 2026 (`VEE-007`, `VEE-013`): the Portfolio Sandbox's default bootstrap scheme remains `resample_topk_dirichlet` (resample risk set → top-K → Dirichlet prior draw). In a 400-replicate covariate-linked parameter-recovery study across `n ∈ {32, 55, 150}` and `L ∈ {0, 12, 24}` ([`SANDBOX_PARAMETER_RECOVERY.md`](SANDBOX_PARAMETER_RECOVERY.md)), it averaged `83.8%` coverage on nominal 90% intervals (`6.2 pp` below nominal), closer than `fixed_topk_bayesian_dirichlet` (`71.9%`) and `fixed_topk_bayesian` (`66.1%`). It mixes sampling variability, top-K selection, and prior spread, and under-covers at `n = 32` (`85.5% / 78.5% / 74.5%`) partly because fixed-prior shrinkage creates negative bias when the subject is above the cohort prior.

## What is real, simulated, assumed and tested

One page for the flagship demo. The same summary appears at the top of the app's Method view.

**Real.** 55 confirmed NZ seed entries (2012–2022) with dated, sourced events. The 21 November 2026 audit records 2 verified Series A or later rounds within 36 months, 33 unknown outcomes and 10 lost to follow-up. Facts carry the tier **REAL · AI-checked**: a dated public source checked by automated tooling. No human review is logged, so nothing carries **REAL · reviewed**. The audit table for each dated fact is generated by `scripts/build_fact_audit.py` into [healthtech-pilot/FACT_AUDIT.md](healthtech-pilot/FACT_AUDIT.md); its check columns stay blank until a named person fills them in.

**Simulated.** The five portfolio companies and 32 historical comps in the Portfolio views, and the charts on the Method view, are invented. Historical comps carry dated snapshots and scoring at landmark `L` reads only the latest snapshot with `month <= L` (amended 22 Dec 2026, `VEE-004`). As of 22 Dec 2026 (`VEE-006`), the tuned Sandbox LOO ROC-AUC and Brier skill remain in `tests/test_portfolio_sandbox.py` as regression guards only and are replaced in the Sandbox UI by the parameter-recovery results ([`SANDBOX_PARAMETER_RECOVERY.md`](SANDBOX_PARAMETER_RECOVERY.md)); Method Lab skill figures remain engine self-checks, not evidence of forecasting skill. See [SANDBOX.md](SANDBOX.md).

**Assumed.** Starting rates, market tilts, the exit tree and the correlated heavy-tailed fund model. Fund MC v3 (amended 23 Dec 2026, `VEE-010`) adds an explicit deployment rule toggle (`deploy_at_a` vs `bridge_at_landmark` with 100% loss on closure), time-to-exit IRR/DPI draws, and a Student-t copula tornado row (`ν = 4, 12` vs. Gaussian). Each parameter group has a status in [`data/sandbox_params.sources.json`](../data/sandbox_params.sources.json). None is fully sourced at the time of writing. The Carta 24 percent prior is an unverified citation.

**Tested.** Python and TypeScript scorers match to 12 decimals. The browser tests check that every number and chart carries a tier badge and that nothing is shown as human-reviewed. The strict evidence gate (150 companies, 30 outcomes, limited unknowns) is enforced in code, and the real cohort does not pass it. Added 23 Dec 2026 (`VEE-014`): `backend/survival_eval.py` provides Graf et al. (1999) **IPCW** Brier scoring, a **leave-one-out** unweighted competing-risks baseline, and a strict `entry_year < cutoff_year` **temporal holdout** evaluator gated behind `gate_ready=True` (decision D1). On the Portfolio Sandbox's 32 synthetic comps, all 11 censored comps are censored at 36 months so IPCW Brier equals standard Brier (`0.1639`), while switching the baseline to leave-one-out removes the held-out comp from its own baseline (`0.1875` → `0.1998`).

**What failed or is missing.** The real cohort is too small for any forecast. Source witnesses are missing for 44 of 106 dated facts. The Companies Office bulk-file field list was not confirmed. Dark mode and a visual-regression suite are not built.
