"""Sandbox-engine parameter recovery & bootstrap coverage study (VEE-007, VEE-013).

Exercises the shipped Portfolio Sandbox engine (``forecast_sandbox_snapshot``) with:
- Landmarking at ``L in (0, 12, 24)`` months (horizon 36m),
- Dated comp snapshots matching the landmarked covariate format (VEE-004),
- Similarity genuinely tied to covariates via a latent quality score ``z ~ N(0, 1)``,
- Sample sizes ``n in (32, 55, 150)``,
- Paired comparison of three bootstrap schemes across the same simulated cohorts:
  1. ``resample_topk_dirichlet`` (resample risk set -> top K indices -> Dirichlet prior draw)
  2. ``fixed_topk_bayesian`` (fixed top-K peers with Exp(1) Bayesian weights, fixed prior)
  3. ``fixed_topk_bayesian_dirichlet`` (fixed top-K peers with Exp(1) weights + Dirichlet prior draw)
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from random import Random
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.portfolio_sandbox import (
    BootstrapScheme,
    SANDBOX_HORIZON,
    forecast_sandbox_snapshot,
    weighted_cif_3state,
)

DEFAULT_SIZES = (32, 55, 150)
DEFAULT_LANDMARKS = (0.0, 12.0, 24.0)
DEFAULT_REPLICATES = 400
DEFAULT_BOOTSTRAP_SAMPLES = 200
DEFAULT_SEED = 20261222
NOMINAL_COVERAGE = 0.90
SUBJECT_Z = 0.5
H_OUT_BASE = 0.014
H_CLO_BASE = 0.015
H_OUT_BETA = 0.65
H_CLO_BETA = -0.55
H_CENSOR = 0.009
SCHEMES: tuple[BootstrapScheme, ...] = (
    'resample_topk_dirichlet',
    'fixed_topk_bayesian',
    'fixed_topk_bayesian_dirichlet',
)
DUMMY_TERMS: dict[str, float] = {
    'initial_check_m': 0.75,
    'entry_post_money_m': 6.0,
    'follow_on_check_m': 1.5,
    'next_post_money_m': 18.0,
    'future_dilution': 0.28,
    'v_high_m': 45.0,
    'v_mid_m': 14.0,
}


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def true_conditional_cif(landmark_month: float, z: float = SUBJECT_Z, horizon: float = SANDBOX_HORIZON) -> float:
    """Analytical conditional Series A CIF over (L, H] for latent score z under constant hazards."""
    dt = max(0.0, horizon - landmark_month)
    h_out = H_OUT_BASE * math.exp(H_OUT_BETA * z)
    h_clo = H_CLO_BASE * math.exp(H_CLO_BETA * z)
    h_tot = h_out + h_clo
    if h_tot <= 0.0 or dt <= 0.0:
        return 0.0
    return (h_out / h_tot) * (1.0 - math.exp(-h_tot * dt))


def _snapshot_from_z(z: float, month: float, rng: Random | None = None) -> dict[str, str | int | float]:
    def noise(sd: float) -> float:
        return rng.gauss(0.0, sd) if rng is not None else 0.0

    return {
        'product_type': 'workflow',
        'buyer': 'enterprise',
        'business_model': 'saas',
        'sector': 'enterprise_software',
        'prototype': 'yes',
        'paid_pilot': 'yes',
        'full_time_team': 'yes',
        'round_size_band': '2m_to_lt5m',
        'founder_prior_signal': 1,
        'months_since_founding': int(12 + month),
        'burn_multiple': round(_clamp(2.1 - 0.55 * z + noise(0.20), 0.70, 4.80), 2),
        'yoy_growth': round(_clamp(1.2 + 0.45 * z + noise(0.18), 0.10, 3.00), 2),
        'ndr_pct': round(_clamp(106.0 + 9.0 * z + noise(3.5), 75.0, 140.0), 1),
        'delta_burn_2q': round(_clamp(-0.25 * z + noise(0.12), -1.20, 1.20), 2),
        'growth_accel_2q': round(_clamp(0.15 * z + noise(0.08), -0.60, 0.60), 2),
    }


def simulate_cohort(rng: Random, n: int) -> list[dict[str, Any]]:
    comps: list[dict[str, Any]] = []
    for i in range(n):
        z = rng.gauss(0.0, 1.0)
        h_out = H_OUT_BASE * math.exp(H_OUT_BETA * z)
        h_clo = H_CLO_BASE * math.exp(H_CLO_BETA * z)
        t_out = rng.expovariate(h_out)
        t_clo = rng.expovariate(h_clo)
        t_cens = min(SANDBOX_HORIZON + 1.0, rng.expovariate(H_CENSOR))
        cause, ev_month = min(
            (('outcome', t_out), ('closure', t_clo), ('censored', t_cens)),
            key=lambda pair: pair[1],
        )
        ev_month = round(ev_month, 4)
        snap_months = [m for m in (0, 6, 12, 18, 24, 30) if m == 0 or m < ev_month]
        snapshots = [{'month': float(m), 'snapshot': _snapshot_from_z(z, float(m), rng)} for m in snap_months]
        comps.append(
            {
                'company_id': f'sim_c{i:03d}',
                'display_name': f'Sim {i}',
                'cohort_year': 2020,
                'summary': 'Simulated cohort company',
                'macro_regime': 'normal',
                'outcome_cause': cause,
                'outcome_rank': 4 if cause == 'outcome' else (2 if cause == 'censored' else 0),
                'outcome_label': cause,
                'event_month': ev_month,
                'valuation_m': 24.0 if cause == 'outcome' else 0.0,
                'snapshot': snapshots[0]['snapshot'],
                'snapshots': snapshots,
                'trajectory': [
                    {'month': 0, 'arr_m': 0.35, 'label': 'Seed', 'kind': 'seed'},
                    {'month': 36, 'arr_m': 1.2 if cause == 'outcome' else 0.5, 'label': 'End', 'kind': 'milestone'},
                ],
            }
        )
    return comps


def _sd(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0
    mean = sum(values) / len(values)
    return math.sqrt(sum((v - mean) ** 2 for v in values) / (len(values) - 1))


def run_study(
    sizes: tuple[int, ...] = DEFAULT_SIZES,
    landmarks: tuple[float, ...] = DEFAULT_LANDMARKS,
    replicates: int = DEFAULT_REPLICATES,
    bootstrap_samples: int = DEFAULT_BOOTSTRAP_SAMPLES,
    seed: int = DEFAULT_SEED,
) -> dict[str, Any]:
    rng = Random(seed)
    truths = {f'{int(L)}': true_conditional_cif(L, SUBJECT_Z, SANDBOX_HORIZON) for L in landmarks}
    cells: list[dict[str, Any]] = []

    for n in sizes:
        # Generate cohorts once per size so all landmarks and schemes are paired.
        cohorts = [simulate_cohort(rng, n) for _ in range(replicates)]
        for L in landmarks:
            truth = truths[f'{int(L)}']
            subject_snap = _snapshot_from_z(SUBJECT_Z, L, None)
            estimates: list[float] = []
            raw_cifs: list[float] = []
            scheme_cov: dict[BootstrapScheme, int] = {s: 0 for s in SCHEMES}
            scheme_widths: dict[BootstrapScheme, list[float]] = {s: [] for s in SCHEMES}
            fitted = 0
            skipped = 0

            for rep_idx, comps in enumerate(cohorts):
                risk_set = [c for c in comps if float(c['event_month']) > L]
                if not risk_set:
                    skipped += 1
                    continue
                fitted += 1
                rep_seed = seed + n * 10000 + int(L) * 1000 + rep_idx
                unweighted = weighted_cif_3state(
                    risk_set, [1.0] * len(risk_set), horizon=SANDBOX_HORIZON, landmark_month=L
                )['outcome']
                raw_cifs.append(unweighted)

                est: float | None = None
                for scheme in SCHEMES:
                    fc = forecast_sandbox_snapshot(
                        subject_snap,
                        comps,
                        DUMMY_TERMS,
                        landmark_month=L,
                        subject_arr_m=0.45,
                        bootstrap_samples=bootstrap_samples,
                        bootstrap_scheme=scheme,
                        seed=rep_seed,
                    )
                    if est is None:
                        est = float(fc['state_estimates']['outcome'])
                    lo, hi = fc['state_intervals_90']['outcome']
                    if lo <= truth <= hi:
                        scheme_cov[scheme] += 1
                    scheme_widths[scheme].append(hi - lo)
                assert est is not None
                estimates.append(est)

            k = fitted
            bias = sum(e - truth for e in estimates) / k if k else 0.0
            sq_err = [(e - truth) ** 2 for e in estimates]
            rmse = math.sqrt(sum(sq_err) / k) if k else 0.0
            raw_rmse = math.sqrt(sum((r - truth) ** 2 for r in raw_cifs) / k) if k else 0.0
            bias_se = _sd([e - truth for e in estimates]) / math.sqrt(k) if k > 1 else 0.0
            rmse_se = (_sd(sq_err) / math.sqrt(k)) / (2.0 * rmse) if k > 1 and rmse > 0 else 0.0

            scheme_stats: dict[str, dict[str, float]] = {}
            for s in SCHEMES:
                cov = scheme_cov[s] / k if k else 0.0
                cov_se = math.sqrt(cov * (1.0 - cov) / k) if k else 0.0
                width = sum(scheme_widths[s]) / k if k else 0.0
                scheme_stats[s] = {
                    'coverage_90': round(cov, 4),
                    'coverage_90_mcse': round(cov_se, 4),
                    'mean_width_90': round(width, 4),
                    'abs_error_from_nominal': round(abs(cov - NOMINAL_COVERAGE), 4),
                }

            cells.append(
                {
                    'n': n,
                    'landmark_month': int(L),
                    'replicates_attempted': replicates,
                    'replicates_fitted': k,
                    'skipped': skipped,
                    'true_conditional_cif': round(truth, 4),
                    'mean_estimate': round(sum(estimates) / k, 4) if k else None,
                    'bias': round(bias, 4),
                    'bias_mcse': round(bias_se, 4),
                    'rmse_estimator': round(rmse, 4),
                    'rmse_estimator_mcse': round(rmse_se, 4),
                    'rmse_unweighted_cif': round(raw_rmse, 4),
                    'beats_unweighted_cif': rmse < raw_rmse if k else False,
                    'schemes': scheme_stats,
                }
            )

    bootstrap_comparison: dict[str, dict[str, float]] = {}
    for s in SCHEMES:
        covs = [c['schemes'][s]['coverage_90'] for c in cells]
        errs = [abs(v - NOMINAL_COVERAGE) for v in covs]
        widths = [c['schemes'][s]['mean_width_90'] for c in cells]
        bootstrap_comparison[s] = {
            'mean_coverage_90': round(sum(covs) / len(covs), 4),
            'mean_abs_error_from_90': round(sum(errs) / len(errs), 4),
            'min_coverage_90': round(min(covs), 4),
            'max_coverage_90': round(max(covs), 4),
            'mean_width_90': round(sum(widths) / len(widths), 4),
        }

    chosen = min(
        SCHEMES,
        key=lambda s: (
            bootstrap_comparison[s]['mean_abs_error_from_90'],
            bootstrap_comparison[s]['mean_width_90'],
        ),
    )

    n32 = {
        str(c['landmark_month']): {
            'true_conditional_cif': c['true_conditional_cif'],
            'mean_estimate': c['mean_estimate'],
            'bias': c['bias'],
            'rmse_estimator': c['rmse_estimator'],
            'rmse_unweighted_cif': c['rmse_unweighted_cif'],
            'coverage_90': c['schemes'][chosen]['coverage_90'],
            'coverage_90_mcse': c['schemes'][chosen]['coverage_90_mcse'],
            'mean_width_90': c['schemes'][chosen]['mean_width_90'],
        }
        for c in cells
        if c['n'] == 32
    }

    return {
        'study': 'sandbox_engine_parameter_recovery',
        'synthetic_only': True,
        'seed': seed,
        'replicates': replicates,
        'bootstrap_samples': bootstrap_samples,
        'horizon_months': int(SANDBOX_HORIZON),
        'subject_z': SUBJECT_Z,
        'dgp': {
            'h_out_base': H_OUT_BASE,
            'h_clo_base': H_CLO_BASE,
            'h_out_beta': H_OUT_BETA,
            'h_clo_beta': H_CLO_BETA,
            'h_censor': H_CENSOR,
        },
        'truths_by_landmark': {k: round(v, 4) for k, v in truths.items()},
        'chosen_bootstrap_scheme': chosen,
        'bootstrap_comparison': bootstrap_comparison,
        'results': cells,
        'n32_highlights': n32,
    }


def _reading(report: dict[str, Any]) -> list[str]:
    chosen = report['chosen_bootstrap_scheme']
    comp = report['bootstrap_comparison']
    cells = report['results']
    beats = sum(1 for c in cells if c['beats_unweighted_cif'])
    chosen_stats = comp[chosen]
    bullets = [
        f'- **Closest scheme to nominal 90% coverage across all {len(cells)} `(n, L)` cells:** '
        f'`{chosen}` (mean coverage `{chosen_stats["mean_coverage_90"] * 100:.1f}%`, '
        f'mean |error| `{chosen_stats["mean_abs_error_from_90"] * 100:.1f} pp`, '
        f'mean width `{chosen_stats["mean_width_90"]:.4f}`).',
        f'- **Kernel weighting vs unweighted risk-set CIF:** the shipped Sandbox estimator achieves lower RMSE '
        f'in `{beats}` of `{len(cells)}` `(n, L)` cells when similarity is tied to outcome-bearing covariates.',
    ]
    for scheme in SCHEMES:
        st = comp[scheme]
        bullets.append(
            f'- **`{scheme}` summary:** mean coverage `{st["mean_coverage_90"] * 100:.1f}%` '
            f'(range `{st["min_coverage_90"] * 100:.1f}%`–`{st["max_coverage_90"] * 100:.1f}%`), '
            f'mean |error from 90%| `{st["mean_abs_error_from_90"] * 100:.1f} pp`, '
            f'mean width `{st["mean_width_90"]:.4f}`.'
        )
    bullets.append(
        '- **No predictive claim:** simulated hazards are smooth and stationary with known covariate link. '
        'Real private startups have clustering, regime shifts, missingness, and unmeasured confounding.'
    )
    return bullets


def render_markdown(report: dict[str, Any]) -> str:
    lines = [
        '# Sandbox-Engine Parameter Recovery & Bootstrap Coverage (Synthetic)',
        '',
        'Generated by `scripts/sandbox_parameter_recovery.py`. Tests `backend/portfolio_sandbox.py`',
        '(`forecast_sandbox_snapshot`, landmarked snapshots, top-K kernel weighting, shrinkage) against a',
        '**known covariate-linked competing-risks truth** at landmarks `L = 0, 12, 24` months.',
        '',
        f'- **Seed:** `{report["seed"]}` · **Replicates per n:** `{report["replicates"]}` · '
        f'**Bootstrap draws/rep:** `{report["bootstrap_samples"]}` · **Horizon:** `{report["horizon_months"]}m`',
        f'- **Subject latent score:** `z = {report["subject_z"]}` · '
        f'**Hazards:** `h_out(z) = {report["dgp"]["h_out_base"]} * exp({report["dgp"]["h_out_beta"]}*z)`, '
        f'`h_clo(z) = {report["dgp"]["h_clo_base"]} * exp({report["dgp"]["h_clo_beta"]}*z)`, '
        f'`h_censor = {report["dgp"]["h_censor"]}`',
        '- **Analytical truths (remaining-window Series A CIF):** '
        + ', '.join(f'`L={k}` → `{v:.4f}`' for k, v in report['truths_by_landmark'].items()),
        f'- **Chosen bootstrap scheme (lowest mean |coverage − 90%|):** `{report["chosen_bootstrap_scheme"]}`',
        '',
        '## Recovery & Bootstrap Coverage by `(n, L)`',
        '',
        'Values in parentheses are Monte Carlo standard errors (MCSE). Lower RMSE is better; coverage target is 90%.',
        '',
        '| n | L (m) | Truth | Mean est. | Bias (MCSE) | Est. RMSE (MCSE) | Unw. CIF RMSE | `resample_topk_dirichlet` cov (MCSE) | `fixed_topk_bayesian` cov (MCSE) | `fixed_topk_bayesian_dirichlet` cov (MCSE) |',
        '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ]
    for c in report['results']:
        s1 = c['schemes']['resample_topk_dirichlet']
        s2 = c['schemes']['fixed_topk_bayesian']
        s3 = c['schemes']['fixed_topk_bayesian_dirichlet']
        lines.append(
            f'| {c["n"]} | {c["landmark_month"]} | {c["true_conditional_cif"]:.4f} '
            f'| {c["mean_estimate"]:.4f} | {c["bias"]:+.4f} ({c["bias_mcse"]:.4f}) '
            f'| {c["rmse_estimator"]:.4f} ({c["rmse_estimator_mcse"]:.4f}) | {c["rmse_unweighted_cif"]:.4f} '
            f'| {s1["coverage_90"] * 100:.1f}% ({s1["coverage_90_mcse"] * 100:.1f}) '
            f'| {s2["coverage_90"] * 100:.1f}% ({s2["coverage_90_mcse"] * 100:.1f}) '
            f'| {s3["coverage_90"] * 100:.1f}% ({s3["coverage_90_mcse"] * 100:.1f}) |'
        )
    lines.extend(
        [
            '',
            '## Bootstrap Scheme Comparison (Averaged Across All 9 Cells)',
            '',
            '| Scheme | Mean 90% cov | Min–Max cov | Mean \\|cov − 90%\\| | Mean width |',
            '|---|---:|---:|---:|---:|',
        ]
    )
    for scheme in SCHEMES:
        st = report['bootstrap_comparison'][scheme]
        lines.append(
            f'| `{scheme}` | {st["mean_coverage_90"] * 100:.1f}% '
            f'| {st["min_coverage_90"] * 100:.1f}%–{st["max_coverage_90"] * 100:.1f}% '
            f'| {st["mean_abs_error_from_90"] * 100:.1f} pp | {st["mean_width_90"]:.4f} |'
        )
    lines.extend(['', '## Reading the Table', '', *_reading(report), ''])
    return '\n'.join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--replicates', type=int, default=DEFAULT_REPLICATES)
    parser.add_argument('--bootstrap-samples', type=int, default=DEFAULT_BOOTSTRAP_SAMPLES)
    parser.add_argument('--seed', type=int, default=DEFAULT_SEED)
    parser.add_argument('--json-out', type=Path, default=ROOT / 'data' / 'sandbox_recovery_summary.json')
    parser.add_argument('--md-out', type=Path, default=ROOT / 'docs' / 'SANDBOX_PARAMETER_RECOVERY.md')
    args = parser.parse_args()
    report = run_study(replicates=args.replicates, bootstrap_samples=args.bootstrap_samples, seed=args.seed)
    args.json_out.parent.mkdir(parents=True, exist_ok=True)
    args.json_out.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8', newline='\n')
    args.md_out.parent.mkdir(parents=True, exist_ok=True)
    args.md_out.write_text(render_markdown(report), encoding='utf-8', newline='\n')
    print(f'Wrote {args.md_out} and {args.json_out}')
    print(f'Chosen bootstrap scheme: {report["chosen_bootstrap_scheme"]}')


if __name__ == '__main__':
    main()
