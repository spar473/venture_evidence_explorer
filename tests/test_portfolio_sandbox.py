import math

import pytest

from backend.portfolio_sandbox import (
    DIMENSIONS_B2,
    ROUND_BANDS_B2,
    SANDBOX_PRIOR_RATES,
    VERSION,
    apply_scenario_tilt,
    compute_marginal_moic,
    compute_quarterly_drift,
    confidence_adjusted_similarity,
    equal_pro_rata_allocations,
    field_score_b2,
    forecast_sandbox_snapshot,
    log_age_similarity,
    mulberry32,
    naive_top_odds_allocations,
    normalise_b2,
    optimize_reserves,
    project_subject_arr_fan,
    require_entry_post_money_m,
    reserve_signal,
    score_b2,
    simulate_fund_tvpi,
    weighted_cif_3state,
)


def _make_comp(
    cid: str,
    *,
    cause: str = 'outcome',
    event_month: float = 22.0,
    rank: int = 4,
    burn: float = 1.4,
    yoy: float = 1.7,
    ndr: float = 116.0,
    age: float = 19.0,
    arr_t0: float = 0.6,
    arr_36: float = 2.8,
    sector: str = 'healthtech',
    product_type: str = 'workflow',
    buyer: str = 'clinician',
    business_model: str = 'saas',
) -> dict:
    return {
        'company_id': cid,
        'display_name': cid.upper(),
        'cohort_year': 2022,
        'summary': 'Synthetic comp fixture',
        'macro_regime': 'normal',
        'outcome_cause': cause,
        'outcome_rank': rank,
        'outcome_label': f'{cause} @ +{int(event_month)}m',
        'event_month': event_month,
        'valuation_m': 24.0 if cause == 'outcome' else (10.0 if cause == 'censored' else 0.0),
        'snapshot': {
            'product_type': product_type,
            'buyer': buyer,
            'business_model': business_model,
            'burn_multiple': burn,
            'yoy_growth': yoy,
            'ndr_pct': ndr,
            'delta_burn_2q': -0.3,
            'growth_accel_2q': 0.2,
            'prototype': 'yes',
            'paid_pilot': 'yes',
            'full_time_team': 'yes',
            'founder_prior_signal': 1,
            'months_since_founding': age,
            'round_size_band': '2m_to_lt5m',
            'sector': sector,
        },
        'trajectory': [
            {'month': 0, 'arr_m': 0.25, 'label': 'Seed', 'kind': 'seed'},
            {'month': 16, 'arr_m': arr_t0, 'label': 'M16', 'kind': 'milestone'},
            {'month': 36, 'arr_m': arr_36, 'label': 'M36', 'kind': cause},
        ],
    }


def test_b2_version_and_weights_sum_to_one():
    assert VERSION == 'general-gower-b2:2'
    assert sum(weight for weight, _ in DIMENSIONS_B2.values()) == pytest.approx(1.0)
    assert len(ROUND_BANDS_B2) == 7
    all_fields = {f for _, fields in DIMENSIONS_B2.values() for f in fields}
    assert 'market_regime' not in all_fields


def test_log_age_similarity_early_sensitivity_and_late_compression():
    assert log_age_similarity(12, 12) == pytest.approx(1.0)
    assert log_age_similarity(6, 18) == pytest.approx(log_age_similarity(18, 6))
    assert 0.0 <= log_age_similarity(0, 120) <= 1.0
    assert log_age_similarity(0, 120) == pytest.approx(0.0)
    assert log_age_similarity(6, 18) < log_age_similarity(60, 72)


def test_normalisation_ignores_market_regime_and_emits_numeric_kpi_chips():
    assert field_score_b2('round_size_band', '2m_to_lt5m', '2m_to_lt5m') == pytest.approx(1.0)
    assert field_score_b2('round_size_band', '2m_to_lt5m', '5m_to_lt10m') == pytest.approx(5 / 6)
    assert field_score_b2('round_size_band', 'lt0.5m', 'gte50m') == pytest.approx(0.0)
    assert field_score_b2('market_regime', 'tight', 'normal') is None

    known, unknown = normalise_b2(
        {
            'buyer': '  SMEs ',
            'sector': 'Health Technology',
            'round_size_band': 'bad_band',
            'market_regime': 'normal',
            'founder_prior_signal': True,
            'burn_multiple': -0.5,
            'prototype': True,
            'paid_pilot': 'unknown',
        }
    )
    assert known == {'buyer': 'small_business', 'sector': 'healthtech', 'prototype': 'yes'}
    assert 'market_regime' in unknown

    left = _make_comp('a')['snapshot']
    right = _make_comp('b', burn=1.4, yoy=1.7, ndr=116.0)['snapshot']
    pair = score_b2(left, right)
    assert len(pair.top_kpi_matches) == 3
    for chip in pair.top_kpi_matches:
        assert 'full_time' not in chip.lower()
        assert 'prototype' not in chip.lower()
        assert 'vs' in chip


def test_unified_adjusted_similarity_penalises_sparse_matches():
    subject = _make_comp('subj')['snapshot']
    sparse_peer = {'product_type': 'workflow', 'buyer': 'clinician'}
    rich_peer = _make_comp('rich', burn=1.8, yoy=1.3, ndr=112.0, age=24.0)['snapshot']
    sparse_score = score_b2(subject, sparse_peer)
    rich_score = score_b2(subject, rich_peer)
    assert sparse_score.similarity == pytest.approx(1.0)
    assert sparse_score.coverage == pytest.approx(0.25 * (2 / 3))
    assert sparse_score.adjusted_similarity == pytest.approx(math.sqrt(0.25 * (2 / 3)))
    assert rich_score.coverage == pytest.approx(1.0)
    assert rich_score.adjusted_similarity > sparse_score.adjusted_similarity
    assert confidence_adjusted_similarity(0.8, 0.25) == pytest.approx(0.4)


def test_landmarked_cif_and_prior_only_states():
    comps = [
        _make_comp('early_close', cause='closure', event_month=12.0, rank=0),
        _make_comp('late_win_1', cause='outcome', event_month=22.0, rank=4),
        _make_comp('late_win_2', cause='outcome', event_month=24.0, rank=4),
        _make_comp('late_op_1', cause='censored', event_month=36.0, rank=2, arr_t0=0.6, arr_36=0.7),
        _make_comp('late_op_2', cause='censored', event_month=36.0, rank=2, arr_t0=0.6, arr_36=0.75),
    ]
    cif_m0 = weighted_cif_3state(comps, [1.0] * len(comps), horizon=36.0, landmark_month=0.0)
    cif_m16 = weighted_cif_3state(comps, [1.0] * len(comps), horizon=36.0, landmark_month=16.0)
    assert cif_m0['closure'] == pytest.approx(0.2)
    assert cif_m16['closure'] == pytest.approx(0.0)
    assert cif_m16['outcome'] == pytest.approx(0.5)

    deal_terms = {
        'initial_check_m': 0.75,
        'entry_post_money_m': 6.0,
        'follow_on_check_m': 1.5,
        'next_post_money_m': 16.0,
        'future_dilution': 0.28,
        'v_high_m': 40.0,
        'v_mid_m': 14.0,
    }
    fc = forecast_sandbox_snapshot(
        _make_comp('subj')['snapshot'],
        comps,
        deal_terms,
        landmark_month=16.0,
        subject_arr_m=0.8,
        bootstrap_samples=80,
    )
    assert fc['risk_set_count'] == 4
    assert fc['base_rates'] == pytest.approx(SANDBOX_PRIOR_RATES)
    assert 'closed' in fc['prior_only_states']
    assert sum(fc['state_estimates'].values()) == pytest.approx(1.0)
    floor_comp = next(c for c in fc['comps'] if c['role'] == 'floor')
    assert floor_comp['honest_role_label'] == 'Still at seed at m36, flat ARR'


def test_subject_arr_fan_and_conditional_moic_and_reason_codes():
    comps = [
        _make_comp('c1', cause='outcome', event_month=22.0, rank=4, arr_t0=0.5, arr_36=2.5),
        _make_comp('c2', cause='outcome', event_month=25.0, rank=4, arr_t0=0.5, arr_36=2.0),
        _make_comp('c3', cause='censored', event_month=36.0, rank=2, arr_t0=0.5, arr_36=0.6),
    ]
    top_pool = [{'comp': c, 'adjusted_similarity': 0.9} for c in comps]
    fan = project_subject_arr_fan(1.0, 16.0, top_pool, horizon=36.0)
    assert fan['points'][0]['month'] == 16.0
    assert fan['points'][0]['p50'] == pytest.approx(1.0)
    assert fan['points'][-1]['month'] == 36.0
    assert fan['points'][-1]['p10'] < fan['points'][-1]['p50'] < fan['points'][-1]['p90']
    assert fan['points'][-1]['p90'] <= 5.0 + 1e-9

    priced_out_terms = {
        'initial_check_m': 0.9,
        'entry_post_money_m': 8.5,
        'follow_on_check_m': 2.0,
        'next_post_money_m': 29.5,
        'future_dilution': 0.30,
        'v_high_m': 102.0,
        'v_mid_m': 22.0,
    }
    moic = compute_marginal_moic(priced_out_terms, seed=42)
    assert 0.0 <= moic['p10'] <= moic['p50'] <= moic['p90']
    assert moic['mean'] > 0.0
    sig, rationale, codes = reserve_signal(
        {'outcome': 0.55, 'operating': 0.30, 'closure': 0.15},
        moic,
        priced_out_terms,
        {'active': False, 'reasons': []},
        [],
    )
    assert sig == 'HOLD'
    assert 'priced out' in rationale.lower()
    assert any(c['code'] == 'R4' for c in codes)

    frothy = apply_scenario_tilt({'outcome': 0.80, 'closure': 0.10, 'operating': 0.10}, 'frothy')
    assert sum(frothy.values()) == pytest.approx(1.0)


def test_fund_mc_requires_entry_post_and_crn_optimizer():
    with pytest.raises(ValueError, match='entry_post_money_m'):
        require_entry_post_money_m({'initial_check_m': 0.5, 'next_post_money_m': 15.0})

    entries = [
        {
            'company': {
                'company_id': 'c_star',
                'deal_terms': {
                    'initial_check_m': 0.8,
                    'entry_post_money_m': 6.0,
                    'follow_on_check_m': 1.5,
                    'next_post_money_m': 16.0,
                    'future_dilution': 0.28,
                    'v_high_m': 45.0,
                    'v_mid_m': 14.0,
                },
            },
            'forecast': {'state_estimates': {'outcome': 0.62, 'operating': 0.26, 'closure': 0.12}},
        },
        {
            'company': {
                'company_id': 'c_good',
                'deal_terms': {
                    'initial_check_m': 0.8,
                    'entry_post_money_m': 7.0,
                    'follow_on_check_m': 1.5,
                    'next_post_money_m': 18.0,
                    'future_dilution': 0.28,
                    'v_high_m': 42.0,
                    'v_mid_m': 14.0,
                },
            },
            'forecast': {'state_estimates': {'outcome': 0.52, 'operating': 0.33, 'closure': 0.15}},
        },
        {
            'company': {
                'company_id': 'c_priced_out',
                'deal_terms': {
                    'initial_check_m': 0.9,
                    'entry_post_money_m': 9.0,
                    'follow_on_check_m': 2.0,
                    'next_post_money_m': 32.0,
                    'future_dilution': 0.30,
                    'v_high_m': 40.0,
                    'v_mid_m': 14.0,
                },
            },
            'forecast': {'state_estimates': {'outcome': 0.55, 'operating': 0.30, 'closure': 0.15}},
        },
        {
            'company': {
                'company_id': 'c_weak',
                'deal_terms': {
                    'initial_check_m': 0.5,
                    'entry_post_money_m': 5.5,
                    'follow_on_check_m': 0.75,
                    'next_post_money_m': 15.0,
                    'future_dilution': 0.32,
                    'v_high_m': 25.0,
                    'v_mid_m': 9.0,
                },
            },
            'forecast': {'state_estimates': {'outcome': 0.12, 'operating': 0.33, 'closure': 0.55}},
        },
    ]

    opt = optimize_reserves(entries)
    pro = equal_pro_rata_allocations(entries)
    naive = naive_top_odds_allocations(entries)

    assert opt['c_weak'] == 0.0
    assert naive['c_priced_out'] == 2.0
    sim_opt = simulate_fund_tvpi(entries, opt)
    sim_pro = simulate_fund_tvpi(entries, pro)
    sim_naive = simulate_fund_tvpi(entries, naive)
    assert sim_opt['prob_gte_3x'] >= sim_pro['prob_gte_3x']
    assert sim_opt['prob_gte_3x'] >= sim_naive['prob_gte_3x']
    assert sim_opt['p90_tvpi'] > sim_opt['p50_tvpi'] > sim_opt['p10_tvpi']

    rng_a = mulberry32(42)
    rng_b = mulberry32(42)
    assert [rng_a() for _ in range(10)] == [rng_b() for _ in range(10)]

    company_stub = {
        'company_id': 'c_star',
        'current_month_on_clock': 16,
        'deal_terms': entries[0]['company']['deal_terms'],
        'quarters': [
            {'quarter': '2026-Q3', 'arr_m': 0.55, 'snapshot': _make_comp('q3', burn=1.8)['snapshot']},
            {'quarter': '2026-Q4', 'arr_m': 0.85, 'snapshot': _make_comp('q4', burn=1.3)['snapshot']},
        ],
    }
    drift = compute_quarterly_drift(company_stub, [_make_comp('c1'), _make_comp('c2'), _make_comp('c3')])
    assert drift is not None and drift['delta_outcome'] >= 0.0
