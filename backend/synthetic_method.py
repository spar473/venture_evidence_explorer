"""Synthetic-only demonstration of the locked competing-outcomes estimator."""

from collections import Counter
from dataclasses import asdict
from functools import lru_cache
from random import Random
from typing import Any

from .precedent_outlook import CAUSES, Cause, FollowUpPeer, estimate_outlook, weighted_cif

SYNTHETIC_LABEL = 'Synthetic cohort, no real company'
TODAY_REFERENCE_N = 55


def ipcw_brier_skill(
    held_out_pairs: list[tuple[FollowUpPeer, float]],
    base_rate_pred: float,
    horizon: float = 36.0,
) -> dict[str, float]:
    """Out-of-sample IPCW Brier Score and Brier Skill Score vs. naive base rate."""
    if not held_out_pairs:
        return {'brier_model': 0.0, 'brier_base_rate': 0.0, 'brier_skill_score': 0.0}
    total_by_time: Counter[float] = Counter()
    censored_by_time: Counter[float] = Counter()
    for peer, _ in held_out_pairs:
        total_by_time[peer.duration] += 1
        if peer.cause == 'censored':
            censored_by_time[peer.duration] += 1
    at_risk = len(held_out_pairs)
    g_surv = 1.0
    g_before: dict[float, float] = {}
    for t in sorted(total_by_time):
        if t > horizon:
            break
        g_before[t] = g_surv
        cens = censored_by_time[t]
        if cens > 0 and at_risk > 0:
            g_surv *= max(1e-6, 1.0 - cens / at_risk)
        at_risk -= total_by_time[t]
    g_horizon = max(1e-6, g_surv)

    loss_model = 0.0
    loss_base = 0.0
    for peer, pred in held_out_pairs:
        if peer.duration <= horizon:
            if peer.cause == 'censored':
                continue
            y = 1.0 if peer.cause == 'outcome' else 0.0
            weight = 1.0 / max(1e-6, g_before[peer.duration])
        else:
            y = 0.0
            weight = 1.0 / g_horizon
        loss_model += weight * (pred - y) ** 2
        loss_base += weight * (base_rate_pred - y) ** 2
    n = len(held_out_pairs)
    brier_model = loss_model / n
    brier_base = loss_base / n
    bss = 1.0 - (brier_model / brier_base) if brier_base > 0 else 0.0
    return {
        'brier_model': brier_model,
        'brier_base_rate': brier_base,
        'brier_skill_score': bss,
    }


def competing_risks_c_index(
    held_out_pairs: list[tuple[FollowUpPeer, float]],
    horizon: float = 36.0,
) -> float:
    """Wolbers et al. time-dependent competing-risks C-index on out-of-sample pairs."""
    concordant = 0.0
    comparable = 0
    for i, (peer_i, pred_i) in enumerate(held_out_pairs):
        if peer_i.cause != 'outcome' or peer_i.duration > horizon:
            continue
        t_i = peer_i.duration
        for j, (peer_j, pred_j) in enumerate(held_out_pairs):
            if i == j:
                continue
            if peer_j.duration > t_i or (peer_j.duration <= t_i and peer_j.cause in ('closure', 'exit')):
                comparable += 1
                if pred_i > pred_j:
                    concordant += 1.0
                elif pred_i == pred_j:
                    concordant += 0.5
    return concordant / comparable if comparable else 0.5


def synthetic_peers(rng: Random, count: int, risk: float) -> list[FollowUpPeer]:
    peers = []
    for _ in range(count):
        times: dict[Cause, float] = {
            'outcome': rng.expovariate(risk),
            'closure': rng.expovariate(0.013),
            'exit': rng.expovariate(0.005),
            'censored': min(37, rng.expovariate(0.009)),
        }
        cause, duration = min(times.items(), key=lambda item: item[1])
        peers.append(FollowUpPeer(round(rng.uniform(0.55, 0.95), 6), round(duration, 6), cause))
    return peers


def estimate(peers: list[FollowUpPeer], seed: int) -> Any:
    result = estimate_outlook(peers, gate_ready=True, base_rate=0.30, seed=seed)
    if result is None:
        raise ValueError('Synthetic sample missed the effective-size bar')
    return result


@lru_cache(maxsize=8)
def method_lab(seed: int, today_n: int = TODAY_REFERENCE_N) -> dict[str, Any]:
    if not 20 <= today_n <= 500:
        raise ValueError('The reference count must be between 20 and 500')
    rng = Random(seed)
    peers = synthetic_peers(rng, 500, 0.018)
    weights = [peer.similarity**2 for peer in peers]
    curves = []
    for month in range(37):
        cif = weighted_cif(peers, weights, month)
        curves.extend({'month': month, 'cause': cause, 'value': cif[cause]} for cause in CAUSES)
    sizes = []
    for label, size in [('Today', today_n), ('150', 150), ('500', 500)]:
        fitted = estimate(peers[:size], seed)
        sizes.append(
            {
                'label': label,
                'n': size,
                'value': fitted.shrunk_outcome,
                'lower': fitted.interval_90[0],
                'upper': fitted.interval_90[1],
            }
        )
    calibration = []
    held_out_pairs: list[tuple[FollowUpPeer, float]] = []
    pooled_train: list[FollowUpPeer] = []
    for i, risk in enumerate((0.004, 0.012, 0.025, 0.045, 0.08), start=1):
        train = synthetic_peers(rng, 120, risk)
        held_out = synthetic_peers(rng, 240, risk)
        pooled_train.extend(train)
        pred = estimate(train, seed).shrunk_outcome
        observed = weighted_cif(held_out, [1] * len(held_out), 36)['outcome']
        calibration.append(
            {
                'group': i,
                'estimate': pred,
                'observed': observed,
                'held_out_n': len(held_out),
            }
        )
        held_out_pairs.extend((peer, pred) for peer in held_out)
    base_rate_pred = weighted_cif(pooled_train, [1.0] * len(pooled_train), 36)['outcome']
    skill = {
        **ipcw_brier_skill(held_out_pairs, base_rate_pred, horizon=36.0),
        'c_index': competing_risks_c_index(held_out_pairs, horizon=36.0),
        'evaluated_n': len(held_out_pairs),
        'horizon': 36.0,
    }
    return {
        'label': SYNTHETIC_LABEL,
        'synthetic': True,
        'seed': seed,
        'reference_n': today_n,
        'curves': curves,
        'sizes': sizes,
        'calibration': calibration,
        'skill': skill,
        'estimate': asdict(estimate(peers, seed)),
    }


def synthetic_cohort(seed: int) -> dict[str, Any]:
    return {
        'synthetic': True,
        'label': SYNTHETIC_LABEL,
        'seed': seed,
        'companies': [
            {'id': f'synthetic-{i:03}', **asdict(peer)}
            for i, peer in enumerate(synthetic_peers(Random(seed), 500, 0.018), start=1)
        ],
    }
