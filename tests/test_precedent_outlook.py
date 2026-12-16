import pytest

from backend.precedent_outlook import FollowUpPeer, estimate_outlook, weighted_cif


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
    assert first.state_estimates == pytest.approx({'outcome': 0.3, 'closure': 0.3, 'operating': 0.4})
    assert first.interval_90 == first.state_intervals_90['outcome']
    with pytest.raises(ValueError):
        FollowUpPeer(1, -1, 'outcome')


def test_shrinkage_uses_effective_sample_size_and_is_scale_invariant():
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
    assert est_half.shrunk_outcome == pytest.approx(est_full.shrunk_outcome)
    assert est_half.interval_90 == pytest.approx(est_full.interval_90)
    assert est_half.state_estimates == pytest.approx(est_full.state_estimates)
    for state in ('outcome', 'closure', 'operating'):
        assert est_half.state_intervals_90[state] == pytest.approx(est_full.state_intervals_90[state])
    # With 12 equal-weight peers (s=0.45, gamma=2 -> raw weight_sum=2.43), shrinkage uses n_eff=12, not 2.43.
    expected_shrunk = (12.0 * 0.5 + 4.0 * 0.2) / (12.0 + 4.0)
    assert est_half.shrunk_outcome == pytest.approx(expected_shrunk)
    # Without closure_base_rate, closure remains unshrunk (0.25, not shrunk toward 0).
    assert est_half.state_estimates['closure'] == pytest.approx(0.25)


def test_closure_base_rate_and_three_state_intervals():
    peers = (
        [FollowUpPeer(0.8, 1, 'outcome')] * 5
        + [FollowUpPeer(0.8, 2, 'closure')] * 3
        + [FollowUpPeer(0.8, 3, 'censored')] * 4
    )
    est = estimate_outlook(
        peers,
        gate_ready=True,
        base_rate=0.25,
        closure_base_rate=0.15,
        prior_strength=4.0,
        bootstrap_samples=200,
        seed=11,
    )
    assert est is not None
    expected_outcome = (12.0 * (5 / 12) + 4.0 * 0.25) / 16.0
    expected_closure = (12.0 * (3 / 12) + 4.0 * 0.15) / 16.0
    expected_operating = max(0.0, 1.0 - expected_outcome - expected_closure)
    assert est.state_estimates == pytest.approx(
        {'outcome': expected_outcome, 'closure': expected_closure, 'operating': expected_operating}
    )
    assert set(est.state_intervals_90) == {'outcome', 'closure', 'operating'}
    for state, (lo, hi) in est.state_intervals_90.items():
        assert 0.0 <= lo <= hi <= 1.0
        assert lo <= est.state_estimates[state] <= hi
    assert est.interval_90 == est.state_intervals_90['outcome']

    for bad_closure in (-0.1, 1.1, float('nan'), 0.8):
        with pytest.raises(ValueError, match='Invalid estimator configuration'):
            estimate_outlook(peers, gate_ready=True, base_rate=0.3, closure_base_rate=bad_closure)
