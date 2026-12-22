# Portfolio Sandbox (synthetic)

Version `general-gower-b2:2`. Everything in the Sandbox is **simulated**. The five portfolio companies and 32 historical comps are invented. Nothing here describes a real company, and no figure should be read as a forecast for one.

## What it shows

- **Scouting Card** (`?view=sandbox`): for each invented portfolio company, age-matched comps, landmarked Aalen–Johansen competing-risks odds (Series A or later, still operating, closed), a subject ARR fan, conditional Series A MOIC, and a reserve signal (FOLLOW-ON, HOLD, WATCHLIST) with reason codes.
- **Fund Reserve Rollup** (`?view=rollup`): a 2,000-trial correlated Pareto Monte Carlo comparing three reserve allocations (optimised on common random numbers, equal pro-rata, naive top-odds) across market tilts.

## Why it exists

The strict NZ track cannot show forecasts until its evidence gate passes. The Sandbox lets the method and the interface be demonstrated on invented data. See `decisions.md`, items 11–17. For real companies the project shows sourced facts, timelines and cohort statistics only; reserve signals are never shown for a real company.

## What the numbers do and do not mean

- **Bring-your-own portfolio CSV (browser-only, roadmap 5.5).** Users can upload or paste up to 25 seed companies directly in the Portfolio Sandbox banner (`Upload portfolio CSV`). Parsing, validation, scouting forecasts, reserve optimisation, and the fresh-draw check run 100% in the browser with zero network calls (enforced by a network-blocked Playwright test). Imported companies are scored against the 32 simulated comps and assumed priors, keeping the `SIMULATED` badge. No FOLLOW-ON, HOLD or WATCHLIST signal is shown for them, because they may be real (`decisions.md`, item 17). Required headers: `company_name`, `sector`, `months_since_seed`, `arr_m`, `entry_post_money_m`, `next_post_money_m`, `initial_check_m`, `follow_on_check_m`, `burn_multiple`, `yoy_growth`, `ndr_pct`. Download the template from the panel for optional columns.
- **Fund MC v3 (amended 23 Dec 2026, `VEE-010`).** The Fund Reserve Rollup supports two explicit deployment rules: `Deploy at Series A` (default; uncalled reserves returned at 1.0x, 20% pre-closure bridge loss) and `Bridge at landmark L` (100% deployed immediately, **100% loss on closure**). An independent exit-time stream reports annualized **IRR** and realized-only **DPI** (excluding illiquid still-operating companies, per dollar committed). IRR counts still-operating companies at their assumed value in year 10. Exit years, their 0.22 log spread and the call dates are unsourced assumptions. The sensitivity tornado adds a 5th CRN-paired **Student-t copula** row (`ν = 4`, `ν = 12` vs. Gaussian) to show tail-dependence risk.
- Amended 22 Dec 2026 (`VEE-006`): the tuned leave-one-out ROC-AUC and Brier skill tiles were removed from the Sandbox UI (`?view=sandbox` and `?view=rollup`) and kept only in `tests/test_portfolio_sandbox.py` as regression guards. In their place, the UI shows the `n = 32` parameter-recovery RMSE and 90% interval coverage from [`SANDBOX_PARAMETER_RECOVERY.md`](SANDBOX_PARAMETER_RECOVERY.md).
- The reserve optimiser's lift is measured on fresh simulation draws from the same assumed model. It shows the optimiser is not fitting simulation noise. It does not test whether the assumptions are right.
- **Landmark-conditional prior.** The starting rates describe the full 36 months from the seed round. At a later landmark L, the forecast covers only the remaining window (L, 36], so the prior is converted under a constant-hazard assumption. The chance of staying operating becomes `p_operating ** ((36 - L) / 36)`, and the rest splits between Series A and closure in the original ratio. At L = 0 nothing changes. At L = 30 the Series A prior falls from 24% to about 6%. This conversion is itself an assumption.
- **Landmarked comp covariates.** Amended 22 Dec 2026: historical comps carry dated snapshots and scoring at landmark L reads only the latest snapshot with `month <= L` (audit finding `VEE-004`). No snapshot dated after `L` is read during forecasting or LOO evaluation; tests enforce this with poison mappings in Python and `Proxy` objects in TypeScript.
- **Bootstrap interval & coverage.** Amended 22 Dec 2026: `scripts/sandbox_parameter_recovery.py` compares three bootstrap schemes across `n ∈ {32, 55, 150}` and `L ∈ {0, 12, 24}` (`400` replicates, covariate-linked hazards, `200` bootstrap draws/rep; see [`SANDBOX_PARAMETER_RECOVERY.md`](SANDBOX_PARAMETER_RECOVERY.md)). `resample_topk_dirichlet` stays the default because it came closest to nominal 90% coverage (mean `83.8%`, `6.2 pp` below nominal, vs `71.9%` for `fixed_topk_bayesian_dirichlet` and `66.1%` for `fixed_topk_bayesian`). It reflects peer resampling, top-K selection, and the hand-set Dirichlet prior spread together — at `n = 32` the nominal 90% intervals covered the truth only `85.5% / 78.5% / 74.5%` of the time at `L = 0 / 12 / 24`, so read them as too narrow, most of all at late landmarks (`VEE-007`, `VEE-013`).
- **Prior-only states.** When no close peer had a Series A or closure event in the remaining window, that state's odds come from the prior alone. The support warning then fires, the interval is labelled an assumption range rather than a 90% interval, and the reserve signal cannot be FOLLOW-ON.
- Parameter provenance is in [`data/sandbox_params.sources.json`](../data/sandbox_params.sources.json). At the time of writing no parameter is fully `sourced`. The 24 percent Series A prior is an unverified citation (the cited page could not be fetched, and its horizon is unclear). The other priors, the market tilts and the exit tree are assumptions. A test fails if any parameter group lacks a status.

## Reproduce

```sh
.venv/bin/python scripts/generate_sandbox_data.py   # rewrites data/portfolio_sandbox.json deterministically
.venv/bin/python -m pytest tests/test_portfolio_sandbox.py tests/test_sandbox_param_provenance.py
npm test --prefix frontend                           # Python and TypeScript parity to 12 decimals
```

## Planned changes

See [FLAGSHIP_ROADMAP.md](FLAGSHIP_ROADMAP.md): learned shrinkage once the real cohort passes its gate, and splitting the engine into mirrored modules. The parameter-recovery study, the fund sensitivity analysis and the browser-only portfolio import are done.
