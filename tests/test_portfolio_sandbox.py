import math

import pytest

from backend.portfolio_sandbox import (
    DIMENSIONS_B2,
    MARKET_REGIMES,
    ROUND_BANDS_B2,
    VERSION,
    apply_macro_regime,
    compute_marginal_moic,
    compute_quarterly_drift,
    confidence_adjusted_similarity,
    field_score_b2,
    forecast_sandbox_snapshot,
    load_sandbox_dataset,
    log_age_similarity,
    mulberry32,
    normalise_b2,
    reserve_signal,
    sandbox_payload,
    score_b2,
)


def test_b2_version_and_weights_sum_to_one():
    assert VERSION == 'general-gower-b2:1'
    assert sum(weight for weight, _ in DIMENSIONS_B2.values()) == pytest.approx(1.0)
    assert len(ROUND_BANDS_B2) == 7
    assert MARKET_REGIMES == ('tight', 'normal', 'frothy')


def test_log_age_similarity_early_sensitivity_and_late_compression():
    assert log_age_similarity(12, 12) == pytest.approx(1.0)
    assert log_age_similarity(6, 18) == pytest.approx(log_age_similarity(18, 6))
    assert 0.0 <= log_age_similarity(0, 120) <= 1.0
    assert log_age_similarity(0, 120) == pytest.approx(0.0)
    # 12-month delta matters much more at 6->18m than at 60->72m under log scaling.
    assert log_age_similarity(6, 18) < log_age_similarity(60, 72)


def test_round_bands_and_market_regimes_ordinal_scoring():
    assert field_score_b2('round_size_band', '2m_to_lt5m', '2m_to_lt5m') == pytest.approx(1.0)
    assert field_score_b2('round_size_band', '2m_to_lt5m', '5m_to_lt10m') == pytest.approx(5 / 6)
    assert field_score_b2('round_size_band', 'lt0.5m', 'gte50m') == pytest.approx(0.0)
    assert field_score_b2('market_regime', 'tight', 'normal') == pytest.approx(0.5)
    assert field_score_b2('market_regime', 'tight', 'frothy') == pytest.approx(0.0)

    known, unknown = normalise_b2(
        {
            'buyer': '  SMEs ',
            'sector': 'Health Technology',
            'round_size_band': 'bad_band',
            'market_regime': 'boom',
            'founder_prior_signal': True,
            'burn_multiple': -0.5,
            'prototype': True,
            'paid_pilot': 'unknown',
        }
    )
    assert known == {'buyer': 'small_business', 'sector': 'healthtech', 'prototype': 'yes'}
    assert set(unknown) == {'round_size_band', 'market_regime', 'founder_prior_signal', 'burn_multiple', 'paid_pilot'}


def test_confidence_adjusted_similarity_penalises_sparse_matches():
    subject = {
        'product_type': 'workflow',
        'buyer': 'enterprise',
        'business_model': 'saas',
        'burn_multiple': 1.4,
        'yoy_growth': 1.6,
        'ndr_pct': 118,
        'delta_burn_2q': -0.3,
        'growth_accel_2q': 0.15,
        'prototype': 'yes',
        'paid_pilot': 'yes',
        'full_time_team': 'yes',
        'founder_prior_signal': 1,
        'months_since_founding': 22,
        'round_size_band': '2m_to_lt5m',
        'sector': 'enterprise_software',
        'market_regime': 'normal',
    }
    sparse_peer = {'product_type': 'workflow', 'buyer': 'enterprise'}
    rich_peer = {
        **subject,
        'burn_multiple': 1.8,
        'yoy_growth': 1.3,
        'ndr_pct': 112,
        'months_since_founding': 26,
    }
    sparse_score = score_b2(subject, sparse_peer)
    rich_score = score_b2(subject, rich_peer)
    assert sparse_score.similarity == pytest.approx(1.0)
    assert sparse_score.coverage == pytest.approx(0.25 * (2 / 3))
    assert sparse_score.adjusted_similarity == pytest.approx(math.sqrt(0.25 * (2 / 3)))
    assert rich_score.coverage == pytest.approx(1.0)
    assert rich_score.adjusted_similarity > sparse_score.adjusted_similarity
    assert confidence_adjusted_similarity(0.8, 0.25) == pytest.approx(0.4)


def test_all_five_dimensions_and_reference_pair():
    left = {
        'product_type': 'workflow',
        'buyer': 'Clinicians',
        'business_model': 'saas',
        'burn_multiple': 1.5,
        'yoy_growth': 1.5,
        'ndr_pct': 115.0,
        'delta_burn_2q': -0.4,
        'growth_accel_2q': 0.2,
        'prototype': 'yes',
        'paid_pilot': 'yes',
        'full_time_team': 'yes',
        'founder_prior_signal': 2,
        'months_since_founding': 18,
        'round_size_band': '2m_to_lt5m',
        'sector': 'healthtech',
        'market_regime': 'normal',
    }
    right = {
        'product_type': 'analytics',
        'buyer': 'radiologist',
        'business_model': 'subscription',
        'burn_multiple': 2.2,
        'yoy_growth': 1.0,
        'ndr_pct': 108.0,
        'delta_burn_2q': 0.0,
        'growth_accel_2q': 0.0,
        'prototype': 'yes',
        'paid_pilot': 'no',
        'full_time_team': 'yes',
        'founder_prior_signal': 1,
        'months_since_founding': 24,
        'round_size_band': '5m_to_lt10m',
        'sector': 'biotech',
        'market_regime': 'tight',
    }
    pair = score_b2(left, right)
    assert pair.coverage == pytest.approx(1.0)
    assert [dim.dimension for dim in pair.dimensions] == list(DIMENSIONS_B2)
    assert pair.dimensions[0].similarity == pytest.approx(0.5)
    assert pair.fields['burn_multiple'] == pytest.approx(1.0 - 0.7 / 3.5)
    assert pair.fields['yoy_growth'] == pytest.approx(1.0 - abs(math.log1p(1.5) - math.log1p(1.0)) / math.log(6.0))
    assert pair.fields['ndr_pct'] == pytest.approx(0.9)
    assert pair.fields['delta_burn_2q'] == pytest.approx(0.8)
    assert pair.fields['growth_accel_2q'] == pytest.approx(0.8)
    assert pair.fields['paid_pilot'] == pytest.approx(0.0)
    assert pair.fields['founder_prior_signal'] == pytest.approx(0.5)
    assert pair.fields['round_size_band'] == pytest.approx(5 / 6)
    assert pair.fields['sector'] == pytest.approx(0.5)
    assert pair.fields['market_regime'] == pytest.approx(0.5)
    assert 0.5 < pair.similarity < 0.8
    assert pair.adjusted_similarity == pytest.approx(pair.similarity)


def test_sandbox_dataset_signals_drifts_and_trajectories():
    payload = sandbox_payload()
    assert payload['sandbox'] is True
    assert len(payload['portfolio']) == 5
    assert len(payload['historical_comps']) == 24
    for company in payload['portfolio']:
        assert len(company['quarters']) >= 3
    for comp in payload['historical_comps']:
        assert comp['macro_regime'] in MARKET_REGIMES
        months = [pt['month'] for pt in comp['trajectory']]
        assert months[0] == 0 and months[-1] == 36
        assert months == sorted(months)

    signals = {cid: fc['signal'] for cid, fc in payload['forecasts'].items()}
    assert set(signals.values()) == {'FOLLOW-ON', 'HOLD', 'WATCHLIST'}
    assert signals['sb_kora_clinical'] == 'FOLLOW-ON'
    assert signals['sb_fernhub_ops'] == 'FOLLOW-ON'
    assert signals['sb_takahe_ledger'] == 'HOLD'
    assert signals['sb_wai_sensors'] == 'HOLD'
    assert signals['sb_paua_cart'] == 'WATCHLIST'

    drifts = {cid: fc['quarterly_drift']['delta_outcome'] for cid, fc in payload['forecasts'].items()}
    assert any(delta > 0.02 for delta in drifts.values())
    assert any(delta < -0.02 for delta in drifts.values())
    assert drifts['sb_kora_clinical'] > 0
    assert drifts['sb_paua_cart'] < 0


def test_macro_regimes_preserve_simplex_and_interval_ordering():
    dataset = load_sandbox_dataset()
    comps = dataset['historical_comps']
    for company in dataset['portfolio']:
        snap = company['quarters'][-1]['snapshot']
        by_regime = {
            regime: forecast_sandbox_snapshot(snap, comps, company['deal_terms'], macro_regime=regime)
            for regime in ('normal', 'tight', 'frothy')
        }
        for regime, fc in by_regime.items():
            est = fc['state_estimates']
            assert sum(est.values()) == pytest.approx(1.0)
            for state in ('outcome', 'closure', 'operating'):
                assert 0.0 <= est[state] <= 1.0
                lo, hi = fc['state_intervals_90'][state]
                assert 0.0 <= lo <= est[state] <= hi <= 1.0, (company['company_id'], regime, state)
        assert by_regime['tight']['state_estimates']['outcome'] < by_regime['normal']['state_estimates']['outcome']
        assert by_regime['tight']['state_estimates']['closure'] > by_regime['normal']['state_estimates']['closure']
        assert by_regime['frothy']['state_estimates']['outcome'] > by_regime['normal']['state_estimates']['outcome']
        assert by_regime['frothy']['state_estimates']['closure'] < by_regime['normal']['state_estimates']['closure']

    # High-probability extreme test under frothy 1.25x still sums to 1.0 in [0, 1].
    frothy = apply_macro_regime({'outcome': 0.90, 'closure': 0.05, 'operating': 0.05}, 'frothy')
    assert sum(frothy.values()) == pytest.approx(1.0)
    assert all(0.0 <= v <= 1.0 for v in frothy.values())


def test_signal_precedence_and_extrapolation_guardrail():
    deal_terms = {
        'initial_check_m': 0.5,
        'follow_on_check_m': 1.0,
        'next_post_money_m': 10.0,
        'future_dilution': 0.2,
        'v_high_m': 90.0,
        'v_mid_m': 15.0,
    }
    risky_states = {'outcome': 0.50, 'closure': 0.32, 'operating': 0.18}
    moic = compute_marginal_moic(risky_states, deal_terms)
    assert moic >= 2.5
    signal, reason = reserve_signal(risky_states, moic, deal_terms, {'active': False})
    assert signal == 'WATCHLIST'
    assert 'closure risk' in reason.lower()

    dataset = load_sandbox_dataset()
    comps = dataset['historical_comps']
    # Normal What-If adjustment on Kora Clinical does NOT trip the extrapolation warning.
    kora = next(c for c in dataset['portfolio'] if c['company_id'] == 'sb_kora_clinical')
    what_if_snap = {**kora['quarters'][-1]['snapshot'], 'burn_multiple': 1.0, 'yoy_growth': 2.2}
    what_if_fc = forecast_sandbox_snapshot(what_if_snap, comps, kora['deal_terms'])
    assert what_if_fc['extrapolation_warning']['active'] is False

    # Extreme out-of-support profile DOES trip the extrapolation warning and caps signal at HOLD (never FOLLOW-ON).
    alien_snap = {
        'product_type': 'materials',
        'buyer': 'government',
        'business_model': 'licensing',
        'burn_multiple': 0.4,
        'yoy_growth': 4.5,
        'ndr_pct': 160,
        'delta_burn_2q': -1.9,
        'growth_accel_2q': 0.9,
        'prototype': 'no',
        'paid_pilot': 'no',
        'full_time_team': 'no',
        'founder_prior_signal': 0,
        'months_since_founding': 2,
        'round_size_band': 'gte50m',
        'sector': 'aerospace',
        'market_regime': 'frothy',
    }
    alien_fc = forecast_sandbox_snapshot(alien_snap, comps, deal_terms)
    assert alien_fc['extrapolation_warning']['active'] is True
    assert alien_fc['signal'] != 'FOLLOW-ON'

    # Deterministic mulberry32 & quarterly drift sanity check.
    rng_a = mulberry32(42)
    rng_b = mulberry32(42)
    assert [rng_a() for _ in range(10)] == [rng_b() for _ in range(10)]
    drift = compute_quarterly_drift(kora, comps)
    assert drift is not None
    assert drift['previous_quarter'] == '2026-Q3'
    assert drift['current_quarter'] == '2026-Q4'
