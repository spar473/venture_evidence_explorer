import re
from pathlib import Path

import pytest

from backend.precedent_outlook import FollowUpPeer, effective_sample_size, estimate_outlook, weighted_cif


def test_weighted_aalen_johansen_handles_competing_events_and_tied_censoring():
    peers = [
        FollowUpPeer(1, 1, 'outcome'),
        FollowUpPeer(1, 1, 'closure'),
        FollowUpPeer(1, 1, 'censored'),
        FollowUpPeer(1, 2, 'exit'),
        FollowUpPeer(1, 3, 'outcome'),
    ]
    weights = [2, 1, 1, 1, 1]
    assert weighted_cif(peers, weights, 1) == pytest.approx({'outcome': 2 / 6, 'closure': 1 / 6, 'exit': 0})
    assert weighted_cif(peers, weights, 2) == pytest.approx({'outcome': 2 / 6, 'closure': 1 / 6, 'exit': 1 / 4})
    assert weighted_cif(peers, weights, 3) == pytest.approx({'outcome': 2 / 6 + 1 / 4, 'closure': 1 / 6, 'exit': 1 / 4})


def test_effective_sample_gate_shrinkage_and_reproducible_bootstrap():
    peers = (
        [FollowUpPeer(1, 1, 'outcome')] * 4 + [FollowUpPeer(1, 1, 'closure')] * 3 + [FollowUpPeer(1, 2, 'censored')] * 3
    )
    assert estimate_outlook(iter(()), gate_ready=False, base_rate=0.2) is None
    assert estimate_outlook(peers[:9], gate_ready=True, base_rate=0.2) is None
    unequal = [FollowUpPeer(1, 1, 'outcome')] + [FollowUpPeer(0.01, 2, 'censored')] * 11
    assert estimate_outlook(unequal, gate_ready=True, base_rate=0.2) is None
    first = estimate_outlook(peers, gate_ready=True, base_rate=0.2, prior_strength=10, bootstrap_samples=200, seed=14)
    assert first == estimate_outlook(
        peers, gate_ready=True, base_rate=0.2, prior_strength=10, bootstrap_samples=200, seed=14
    )
    assert first.effective_sample_size == pytest.approx(10)
    assert first.incidences == pytest.approx({'outcome': 0.4, 'closure': 0.3, 'exit': 0})
    assert first.shrunk_outcome == pytest.approx(0.3)
    assert 0 <= first.interval_90[0] < first.shrunk_outcome < first.interval_90[1] <= 1
    with pytest.raises(ValueError):
        FollowUpPeer(1, -1, 'outcome')


def test_shrinkage_uses_kish_n_eff():
    """Unified shrinkage uses scale-invariant Kish n_eff, matching backend/portfolio_sandbox.py."""
    full_sim = (
        [FollowUpPeer(0.9, 1, 'outcome')] * 6
        + [FollowUpPeer(0.9, 2, 'closure')] * 3
        + [FollowUpPeer(0.9, 3, 'censored')] * 3
    )
    half_sim = [FollowUpPeer(peer.similarity * 0.5, peer.duration, peer.cause) for peer in full_sim]
    est_full = estimate_outlook(
        full_sim, gate_ready=True, base_rate=0.2, prior_strength=4.0, bootstrap_samples=150, seed=7
    )
    est_half = estimate_outlook(
        half_sim, gate_ready=True, base_rate=0.2, prior_strength=4.0, bootstrap_samples=150, seed=7
    )
    assert est_full is not None and est_half is not None
    assert est_full.effective_sample_size == pytest.approx(12.0)
    assert est_half.effective_sample_size == pytest.approx(12.0)
    expected_equal = (12.0 * 0.5 + 4.0 * 0.2) / (12.0 + 4.0)
    assert est_full.shrunk_outcome == pytest.approx(expected_equal)
    assert est_half.shrunk_outcome == pytest.approx(expected_equal)

    mixed = (
        [FollowUpPeer(0.90, 1, 'outcome')] * 4
        + [FollowUpPeer(0.90, 2, 'closure')] * 2
        + [FollowUpPeer(0.70, 1, 'outcome')] * 2
        + [FollowUpPeer(0.70, 2, 'closure')] * 1
        + [FollowUpPeer(0.70, 3, 'censored')] * 3
    )
    est_mixed = estimate_outlook(
        mixed, gate_ready=True, base_rate=0.2, prior_strength=4.0, bootstrap_samples=150, seed=7
    )
    assert est_mixed is not None
    weights = [p.similarity**2 for p in mixed]
    n_eff = effective_sample_size(weights)
    w_sum = sum(weights)
    assert 10.0 <= n_eff < len(mixed)
    assert n_eff != pytest.approx(w_sum)
    p_hat = est_mixed.incidences['outcome']
    assert est_mixed.shrunk_outcome == pytest.approx((n_eff * p_hat + 4.0 * 0.2) / (n_eff + 4.0))
    assert est_mixed.shrunk_outcome != pytest.approx((w_sum * p_hat + 4.0 * 0.2) / (w_sum + 4.0))


def test_comps_method_and_method_docs_agree_on_shrinkage_denominator():
    root = Path(__file__).resolve().parents[1]
    comps_text = (root / 'docs' / 'design' / 'COMPS_METHOD.md').read_text(encoding='utf-8')
    method_text = (root / 'docs' / 'METHOD.md').read_text(encoding='utf-8')

    comps_section = comps_text.split('## 6.', 1)[1].split('## 7.', 1)[0]
    method_section = method_text.split('## Shrinkage', 1)[1].split('\n## ', 1)[0]

    comps_line = next(line for line in comps_section.splitlines() if '**Shrinkage toward the cohort base rate' in line)
    method_line = next(line for line in method_section.splitlines() if 'p_shrunk =' in line)

    denom_pattern = re.compile(r'/\s*\(([^+)]+)\s*\+')
    comps_match = denom_pattern.search(comps_line)
    method_match = denom_pattern.search(method_line)
    assert comps_match is not None and method_match is not None
    assert 'Kish' in comps_section and 'Kish' in method_section
    assert comps_match.group(1).strip() == method_match.group(1).strip() == 'n_eff'
