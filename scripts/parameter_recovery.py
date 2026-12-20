"""Parameter-recovery study for the competing-risks estimator (roadmap 4.1).

Simulates cohorts with known true 36-month Series A cumulative incidence, runs
``estimate_outlook`` across sample sizes n in (32, 55, 150, 500), and reports
bias, RMSE, 90% interval coverage, and whether the estimator beats the cohort
mean base rate. This replaces circular synthetic tuning targets with a real
statistical check of estimator behavior.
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

from backend.precedent_outlook import FollowUpPeer, estimate_outlook, weighted_cif

DEFAULT_SIZES = (32, 55, 150, 500)
DEFAULT_REPLICATES = 400
NOMINAL_COVERAGE = 0.90
HORIZON = 36.0
TRUE_OUTCOME_RATE = 0.018
TRUE_CLOSURE_RATE = 0.013
TRUE_EXIT_RATE = 0.005
TRUE_CENSOR_RATE = 0.009
BASE_RATE_PRIOR = 0.30


def true_36m_cif(
    h_outcome: float = TRUE_OUTCOME_RATE,
    h_closure: float = TRUE_CLOSURE_RATE,
    h_exit: float = TRUE_EXIT_RATE,
    horizon: float = HORIZON,
) -> float:
    total_h = h_outcome + h_closure + h_exit
    return (h_outcome / total_h) * (1.0 - math.exp(-total_h * horizon))


def simulate_cohort(rng: Random, n: int, h_outcome: float = TRUE_OUTCOME_RATE) -> list[FollowUpPeer]:
    peers: list[FollowUpPeer] = []
    for _ in range(n):
        times = {
            'outcome': rng.expovariate(h_outcome),
            'closure': rng.expovariate(TRUE_CLOSURE_RATE),
            'exit': rng.expovariate(TRUE_EXIT_RATE),
            'censored': min(HORIZON + 1.0, rng.expovariate(TRUE_CENSOR_RATE)),
        }
        cause, duration = min(times.items(), key=lambda item: item[1])
        similarity = round(rng.uniform(0.55, 0.95), 6)
        peers.append(FollowUpPeer(similarity, round(duration, 6), cause))  # type: ignore[arg-type]
    return peers


def _sd(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0
    mean = sum(values) / len(values)
    return math.sqrt(sum((v - mean) ** 2 for v in values) / (len(values) - 1))


def _reading(report: dict[str, Any]) -> list[str]:
    """Narrative bullets computed from the table, so the prose cannot contradict the numbers."""
    rows = [r for r in report['results'] if r['replicates_fitted']]
    if not rows:
        return ['- No replicate produced a fitted estimate.']
    first, last = rows[0], rows[-1]
    rmses = [r['rmse_estimator'] for r in rows]
    monotone = all(a > b for a, b in zip(rmses, rmses[1:]))
    bullets = [
        f'- **RMSE** goes from `{first["rmse_estimator"]:.4f}` at n = {first["n"]} to '
        f'`{last["rmse_estimator"]:.4f}` at n = {last["n"]}'
        + (', falling at every step.' if monotone else ', but not at every step; see the table.')
    ]
    biased = [r for r in rows if abs(r['bias']) > 2.0 * r['bias_mcse']]
    if biased:
        bullets.append(
            '- **Bias** is more than two Monte Carlo standard errors from zero at '
            + ', '.join(f'n = {r["n"]} ({r["bias"]:+.4f})' for r in biased)
            + '. The shrinkage prior pulls small samples toward it.'
        )
    else:
        bullets.append('- **Bias** is within two Monte Carlo standard errors of zero at every n.')
    nominal = f'{NOMINAL_COVERAGE * 100:.0f}%'
    under = [r for r in rows if r['interval_90_coverage'] + 2.0 * r['interval_90_coverage_mcse'] < NOMINAL_COVERAGE]
    over = [r for r in rows if r['interval_90_coverage'] - 2.0 * r['interval_90_coverage_mcse'] > NOMINAL_COVERAGE]
    if under:
        bullets.append(
            f'- **90% interval coverage** is below the nominal {nominal}, by more than two standard errors, at '
            + ', '.join(f'n = {r["n"]} ({r["interval_90_coverage"] * 100:.0f}%)' for r in under)
            + '. Read those intervals as too narrow.'
        )
    if over:
        bullets.append(
            f'- **90% interval coverage** is above the nominal {nominal} at '
            + ', '.join(f'n = {r["n"]} ({r["interval_90_coverage"] * 100:.0f}%)' for r in over)
            + '. Those intervals are conservative.'
        )
    if not under and not over:
        bullets.append(f'- **90% interval coverage** is within two standard errors of {nominal} at every n.')
    beats = [r['n'] for r in rows if r['beats_unweighted_cif']]
    bullets.append(
        f'- **Against the plain unweighted CIF**, the estimator has lower RMSE at {len(beats)} of {len(rows)} sizes'
        + (f' (n = {", ".join(str(n) for n in beats)}).' if beats else '.')
        + ' Similarities here are random and unrelated to outcomes, so weighting cannot help; any gain comes from'
        ' shrinkage.'
    )
    bullets.append(
        '- **Scope.** This exercises `backend/precedent_outlook.estimate_outlook` (sum-of-weights shrinkage), not the'
        ' Portfolio Sandbox engine in `backend/portfolio_sandbox.py`.'
    )
    bullets.append(
        '- **No predictive claim:** generated hazards are stationary and independent; real venture cohorts have'
        ' clustering, regime shifts and informative censoring.'
    )
    return bullets


def run_study(
    sizes: tuple[int, ...] = DEFAULT_SIZES,
    replicates: int = DEFAULT_REPLICATES,
    seed: int = 20261220,
) -> dict[str, Any]:
    truth = true_36m_cif()
    rng = Random(seed)
    rows: list[dict[str, Any]] = []
    for n in sizes:
        estimates: list[float] = []
        raw_cifs: list[float] = []
        covered = 0
        widths: list[float] = []
        skipped = 0
        for rep in range(replicates):
            peers = simulate_cohort(rng, n)
            fitted = estimate_outlook(peers, gate_ready=True, base_rate=BASE_RATE_PRIOR, seed=seed + n * 100 + rep)
            if fitted is None:
                skipped += 1
                continue
            est = float(fitted.shrunk_outcome)
            lo, hi = float(fitted.interval_90[0]), float(fitted.interval_90[1])
            unweighted = weighted_cif(peers, [1.0] * len(peers), HORIZON)['outcome']
            estimates.append(est)
            raw_cifs.append(unweighted)
            widths.append(hi - lo)
            if lo <= truth <= hi:
                covered += 1
        k = len(estimates)
        bias = sum(e - truth for e in estimates) / k if k else 0.0
        sq_err = [(e - truth) ** 2 for e in estimates]
        mse = sum(sq_err) / k if k else 0.0
        rmse = math.sqrt(mse)
        raw_rmse = math.sqrt(sum((e - truth) ** 2 for e in raw_cifs) / k) if k else 0.0
        coverage = covered / k if k else 0.0
        mean_width = sum(widths) / k if k else 0.0
        # Monte Carlo standard errors: these say how much the table itself would move with another seed.
        bias_se = _sd([e - truth for e in estimates]) / math.sqrt(k) if k > 1 else 0.0
        rmse_se = (_sd(sq_err) / math.sqrt(k)) / (2.0 * rmse) if k > 1 and rmse > 0 else 0.0
        coverage_se = math.sqrt(coverage * (1.0 - coverage) / k) if k else 0.0
        rows.append(
            {
                'n': n,
                'replicates_attempted': replicates,
                'replicates_fitted': k,
                'skipped': skipped,
                'true_36m_cif': round(truth, 4),
                'mean_estimate': round(sum(estimates) / k, 4) if k else None,
                'bias': round(bias, 4),
                'bias_mcse': round(bias_se, 4),
                'rmse_estimator': round(rmse, 4),
                'rmse_estimator_mcse': round(rmse_se, 4),
                'rmse_unweighted_cif': round(raw_rmse, 4),
                'beats_unweighted_cif': rmse < raw_rmse if k else False,
                'interval_90_coverage': round(coverage, 4),
                'interval_90_coverage_mcse': round(coverage_se, 4),
                'mean_interval_90_width': round(mean_width, 4),
            }
        )
    return {
        'study': 'competing_risks_parameter_recovery',
        'synthetic_only': True,
        'seed': seed,
        'replicates_per_size': replicates,
        'horizon_months': HORIZON,
        'true_hazards': {
            'outcome': TRUE_OUTCOME_RATE,
            'closure': TRUE_CLOSURE_RATE,
            'exit': TRUE_EXIT_RATE,
            'censoring': TRUE_CENSOR_RATE,
        },
        'true_36m_cif': round(truth, 4),
        'shrinkage_prior_base_rate': BASE_RATE_PRIOR,
        'results': rows,
    }


def render_markdown(report: dict[str, Any]) -> str:
    truth_pct = f'{report["true_36m_cif"] * 100:.1f}%'
    lines = [
        '# Parameter-recovery study (synthetic)',
        '',
        'Generated by `scripts/parameter_recovery.py`. This study tests whether the competing-risks estimator',
        'recovers a **known simulated truth** across sample sizes. It says nothing about predictive skill on real',
        'private startups — real predictive claims require passing the evidence gate and a temporal holdout.',
        '',
        f'- **True 36-month Series A CIF:** `{report["true_36m_cif"]:.4f}` ({truth_pct})',
        f'- **Shrinkage prior base rate:** `{report["shrinkage_prior_base_rate"]:.2f}`',
        f'- **Replicates per sample size:** {report["replicates_per_size"]} (seed `{report["seed"]}`)',
        '- **Hazards (per month):** '
        f'outcome `{report["true_hazards"]["outcome"]}`, '
        f'closure `{report["true_hazards"]["closure"]}`, '
        f'exit `{report["true_hazards"]["exit"]}`, '
        f'censoring `{report["true_hazards"]["censoring"]}`',
        '',
        'Values in brackets are Monte Carlo standard errors across replicates.',
        '',
        '| n | Fitted | Mean est. | Bias (MCSE) | Estimator RMSE (MCSE) | Unweighted CIF RMSE | 90% CI coverage (MCSE) | Mean 90% width |',
        '|---:|---:|---:|---:|---:|---:|---:|---:|',
    ]
    for row in report['results']:
        if not row['replicates_fitted']:
            lines.append(f'| {row["n"]} | 0/{row["replicates_attempted"]} | – | – | – | – | – | – |')
            continue
        lines.append(
            f'| {row["n"]} | {row["replicates_fitted"]}/{row["replicates_attempted"]} '
            f'| {row["mean_estimate"]:.4f} | {row["bias"]:+.4f} ({row["bias_mcse"]:.4f}) '
            f'| {row["rmse_estimator"]:.4f} ({row["rmse_estimator_mcse"]:.4f}) | {row["rmse_unweighted_cif"]:.4f} '
            f'| {row["interval_90_coverage"] * 100:.1f}% ({row["interval_90_coverage_mcse"] * 100:.1f}) '
            f'| {row["mean_interval_90_width"]:.4f} |'
        )
    lines.extend(['', '## Reading the table', '', *_reading(report), ''])
    return '\n'.join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--replicates', type=int, default=DEFAULT_REPLICATES)
    parser.add_argument('--seed', type=int, default=20261220)
    parser.add_argument('--json-out', type=Path, default=ROOT / 'outputs' / 'parameter_recovery.json')
    parser.add_argument('--md-out', type=Path, default=ROOT / 'docs' / 'PARAMETER_RECOVERY.md')
    args = parser.parse_args()
    report = run_study(replicates=args.replicates, seed=args.seed)
    args.json_out.parent.mkdir(parents=True, exist_ok=True)
    args.json_out.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8', newline='\n')
    args.md_out.parent.mkdir(parents=True, exist_ok=True)
    args.md_out.write_text(render_markdown(report), encoding='utf-8', newline='\n')
    print(f'Wrote {args.md_out} and {args.json_out}')


if __name__ == '__main__':
    main()
