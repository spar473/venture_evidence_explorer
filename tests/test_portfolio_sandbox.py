import math

import pytest

from backend.portfolio_sandbox import (
    DIMENSIONS_B2,
    PARAMS,
    ROUND_BANDS_B2,
    SANDBOX_PRIOR_RATES,
    VERSION,
    _build_fund_trial_matrix,
    apply_scenario_tilt,
    compute_conditional_moic,
    compute_fund_sensitivity,
    compute_quarterly_drift,
    confidence_adjusted_similarity,
    equal_pro_rata_allocations,
    field_score_b2,
    landmark_conditional_prior,
    forecast_sandbox_snapshot,
    load_sandbox_dataset,
    log_age_similarity,
    mulberry32,
    naive_top_odds_allocations,
    normalise_b2,
    optimize_reserves,
    project_subject_arr_fan,
    require_entry_post_money_m,
    reserve_signal,
    resolve_exit_tree_probs,
    sandbox_payload,
    sample_truncated_pareto,
    score_b2,
    simulate_fund_tvpi,
    solve_irr,
    student_t_cdf,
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
    assert fc['base_rates'] == pytest.approx(landmark_conditional_prior(16.0))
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
    moic = compute_conditional_moic(priced_out_terms, seed=42)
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
    drift_comps = [_make_comp('c1'), _make_comp('c2'), _make_comp('c3')]
    drift = compute_quarterly_drift(company_stub, drift_comps)
    assert drift is not None
    # Drift mixes the KPI change with three more months elapsed (a smaller remaining window).
    # Holding the clock fixed isolates the KPI effect: the better quarter must not lower the odds.
    same_clock = [
        forecast_sandbox_snapshot(q['snapshot'], drift_comps, company_stub['deal_terms'], landmark_month=16.0)
        for q in company_stub['quarters']
    ]
    assert same_clock[1]['state_estimates']['outcome'] >= same_clock[0]['state_estimates']['outcome']


def test_calibrated_sandbox_dataset_loo_and_fund_mc_envelopes():
    """Regression guard, not validation.

    `scripts/generate_sandbox_data.py` tunes the synthetic archetypes so these metrics land inside the
    `calibration` targets in `data/sandbox_params.json`. Passing shows the generator and engine still agree;
    it says nothing about predictive skill on real companies.
    """
    dataset = load_sandbox_dataset()
    comps = dataset['historical_comps']
    assert len(comps) == int(PARAMS['calibration']['target_comp_count']) == 32
    series_a = [c for c in comps if c['outcome_cause'] == 'outcome']
    rate = len(series_a) / len(comps)
    assert (
        PARAMS['calibration']['target_series_a_rate_min'] <= rate <= PARAMS['calibration']['target_series_a_rate_max']
    )
    for c in series_a:
        assert (
            PARAMS['calibration']['target_series_a_val_min_m']
            <= c['valuation_m']
            <= PARAMS['calibration']['target_series_a_val_max_m']
        )
    for c in comps:
        assert 'market_regime' not in c['snapshot']
    for company in dataset['portfolio']:
        assert require_entry_post_money_m(company['deal_terms']) > 0
        for q in company['quarters']:
            assert 'market_regime' not in q['snapshot']

    payload = sandbox_payload()
    loo = payload['backtest_metrics']
    assert (
        PARAMS['calibration']['target_loo_auc_min'] <= loo['loo_roc_auc'] <= PARAMS['calibration']['target_loo_auc_max']
    )
    assert (
        PARAMS['calibration']['target_loo_bss_min']
        <= loo['loo_brier_skill']
        <= PARAMS['calibration']['target_loo_bss_max']
    )
    assert 0.65 <= loo['arr_fan_80_coverage'] <= 0.95

    fc = payload['forecasts']
    assert fc['sb_kora_clinical']['signal'] == 'FOLLOW-ON'
    assert fc['sb_fernhub_ops']['signal'] == 'FOLLOW-ON'
    assert fc['sb_takahe_ledger']['signal'] == 'HOLD'
    assert any(r['code'] == 'R4' for r in fc['sb_takahe_ledger']['reason_codes'])
    assert fc['sb_wai_sensors']['signal'] == 'HOLD'
    assert fc['sb_wai_sensors']['extrapolation_warning']['active'] is True
    assert any(r['code'] == 'R6' for r in fc['sb_wai_sensors']['reason_codes'])
    assert fc['sb_paua_cart']['signal'] == 'WATCHLIST'
    assert fc['sb_paua_cart']['prior_only_states'] == ['series_a']
    assert fc['sb_kora_clinical']['quarterly_drift']['delta_outcome'] > 0.0
    assert fc['sb_paua_cart']['quarterly_drift']['delta_outcome'] < 0.0

    opt_sim = payload['fund_benchmarks']['optimal_crn']['simulation']
    pro_sim = payload['fund_benchmarks']['equal_pro_rata']['simulation']
    naive_sim = payload['fund_benchmarks']['naive_top_odds']['simulation']
    assert 0.15 <= opt_sim['prob_lt_1x'] <= 0.25
    assert 1.50 <= opt_sim['p50_tvpi'] <= 1.90
    assert opt_sim['prob_gte_3x'] >= 0.18
    assert opt_sim['p90_tvpi'] > 3.0
    assert opt_sim['prob_lt_1x'] <= float(PARAMS['fund_monte_carlo']['max_downside_prob_guardrail']) + 1e-12
    assert opt_sim['prob_gte_3x'] > pro_sim['prob_gte_3x']
    assert opt_sim['prob_gte_3x'] >= naive_sim['prob_gte_3x']
    for sim in (opt_sim, pro_sim, naive_sim):
        assert 0.0 < sim['cvar_10_tvpi'] <= sim['p10_tvpi']

    oos = payload['optimizer_oos']
    assert oos['train_seed'] == 2026
    assert len(oos['eval_seeds']) == 10
    assert oos['train_seed'] not in oos['eval_seeds']
    assert oos['lift_vs_pro_rata']['prob_gte_3x'] > 0.02
    assert oos['lift_vs_pro_rata']['prob_gte_3x_se'] > 0.0
    assert abs(oos['lift_vs_naive']['prob_gte_3x']) < 0.01
    assert oos['lift_vs_naive']['prob_gte_3x_se'] > 0.0
    assert oos['strategies']['optimal_crn']['cvar_10_tvpi'] > 0.0


def test_invariant_landmarking_excludes_events_at_or_before_t0():
    comps = [
        _make_comp('before_t0', cause='closure', event_month=10.0, rank=0),
        _make_comp('at_t0_boundary', cause='outcome', event_month=16.0, rank=4),
        _make_comp('after_win', cause='outcome', event_month=22.0, rank=4),
        _make_comp('after_close', cause='closure', event_month=24.0, rank=0),
        _make_comp('after_op_1', cause='censored', event_month=36.0, rank=2, arr_t0=0.6, arr_36=0.7),
        _make_comp('after_op_2', cause='censored', event_month=36.0, rank=2, arr_t0=0.6, arr_36=0.75),
    ]
    cif_m16 = weighted_cif_3state(comps, [1.0] * len(comps), horizon=36.0, landmark_month=16.0)
    assert cif_m16['outcome'] == pytest.approx(0.25)
    assert cif_m16['closure'] == pytest.approx(0.25)
    assert cif_m16['operating'] == pytest.approx(0.5)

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
    returned_ids = {c['company_id'] for c in fc['comps']}
    assert 'before_t0' not in returned_ids
    assert 'at_t0_boundary' not in returned_ids


def test_invariant_conditional_follow_on_moic_independent_of_p_series_a():
    deal_terms = {
        'initial_check_m': 0.75,
        'entry_post_money_m': 6.0,
        'follow_on_check_m': 1.5,
        'next_post_money_m': 16.0,
        'future_dilution': 0.28,
        'v_high_m': 42.0,
        'v_mid_m': 15.0,
    }
    subj = _make_comp('subj')['snapshot']
    high_pool = [_make_comp(f'w{i}', cause='outcome', event_month=22.0 + i, rank=4) for i in range(6)]
    low_pool = [_make_comp(f'l{i}', cause='closure', event_month=22.0 + i, rank=0) for i in range(6)]

    fc_high = forecast_sandbox_snapshot(subj, high_pool, deal_terms, landmark_month=16.0, bootstrap_samples=80)
    fc_low = forecast_sandbox_snapshot(subj, low_pool, deal_terms, landmark_month=16.0, bootstrap_samples=80)
    assert fc_high['p_series_a_from_today'] - fc_low['p_series_a_from_today'] > 0.25
    assert fc_high['conditional_follow_on_moic'] == fc_low['conditional_follow_on_moic']


def test_invariant_truncated_pareto_cap_across_all_2000_trials():
    payload = sandbox_payload()
    entries = [{'company': c, 'forecast': payload['forecasts'][c['company_id']]} for c in payload['portfolio']]
    # Include an extreme high-valuation entry so both $5B and 100x caps bind.
    extreme_entry = {
        'company': {
            'company_id': 'c_extreme',
            'deal_terms': {
                'initial_check_m': 2.0,
                'entry_post_money_m': 20.0,
                'follow_on_check_m': 2.0,
                'next_post_money_m': 80.0,
                'future_dilution': 0.25,
                'v_high_m': 20000.0,
                'v_mid_m': 200.0,
            },
        },
        'forecast': {'state_estimates': {'outcome': 0.90, 'operating': 0.05, 'closure': 0.05}},
    }
    all_entries = [*entries, extreme_entry]

    mc = PARAMS['fund_monte_carlo']
    alpha = float(mc['pareto_alpha'])
    exit_cap_val = float(mc['exit_cap_val_m'])
    exit_cap_mult = float(mc['exit_cap_multiple'])
    floor_ratio = float(PARAMS['follow_on_economics']['breakout_floor_ratio_of_v_high'])

    seed_payoffs, follow_mults, *_ = _build_fund_trial_matrix(all_entries, int(mc['trials']), int(mc['seed']))
    assert len(seed_payoffs) == 2000
    for idx, entry in enumerate(all_entries):
        terms = entry['company']['deal_terms']
        next_post = float(terms['next_post_money_m'])
        v_max = max(1e-3, min(exit_cap_val, next_post * exit_cap_mult))
        v_min = min(max(next_post * 1.25, float(terms['v_high_m']) * floor_ratio), v_max / 1.05)
        assert sample_truncated_pareto(1.0, alpha, v_min, v_max) == pytest.approx(v_max)
        for t in range(2000):
            mult = follow_mults[t][idx]
            assert mult <= exit_cap_mult + 1e-9
            assert mult * next_post <= exit_cap_val + 1e-6


def test_invariant_prior_only_states_have_non_degenerate_90_interval():
    paua = sandbox_payload()['forecasts']['sb_paua_cart']
    assert 'series_a' in paua['prior_only_states']
    p_lo, p_hi = paua['state_intervals_90']['outcome']
    assert (p_hi - p_lo) > 0.05

    no_closure_pool = [
        _make_comp('w1', cause='outcome', event_month=22.0, rank=4),
        _make_comp('w2', cause='outcome', event_month=25.0, rank=4),
        _make_comp('op1', cause='censored', event_month=36.0, rank=2, arr_t0=0.6, arr_36=0.7),
        _make_comp('op2', cause='censored', event_month=36.0, rank=2, arr_t0=0.6, arr_36=0.75),
    ]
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
        no_closure_pool,
        deal_terms,
        landmark_month=16.0,
        bootstrap_samples=400,
    )
    assert 'closed' in fc['prior_only_states']
    c_lo, c_hi = fc['state_intervals_90']['closure']
    assert (c_hi - c_lo) > 0.05


def test_landmark_conditional_prior_moves_mass_to_operating_as_window_shrinks():
    assert landmark_conditional_prior(0.0) == SANDBOX_PRIOR_RATES
    previous = landmark_conditional_prior(0.0)
    for landmark in (6.0, 12.0, 18.0, 24.0, 30.0, 35.0):
        prior = landmark_conditional_prior(landmark)
        assert sum(prior.values()) == pytest.approx(1.0)
        assert prior['outcome'] < previous['outcome']
        assert prior['closure'] < previous['closure']
        assert prior['operating'] > previous['operating']
        assert prior['outcome'] / prior['closure'] == pytest.approx(
            SANDBOX_PRIOR_RATES['outcome'] / SANDBOX_PRIOR_RATES['closure']
        )
        previous = prior
    at_30 = landmark_conditional_prior(30.0)
    stay = SANDBOX_PRIOR_RATES['operating'] ** (6.0 / 36.0)
    assert at_30['operating'] == pytest.approx(stay)
    assert at_30['outcome'] < 0.07
    assert landmark_conditional_prior(36.0) == pytest.approx({'outcome': 0.0, 'operating': 1.0, 'closure': 0.0})


def test_prior_only_event_state_warns_and_blocks_follow_on():
    strong_pool = [_make_comp(f'w{i}', cause='outcome', event_month=20.0 + i, rank=4) for i in range(8)] + [
        _make_comp(f'op{i}', cause='censored', event_month=36.0, rank=2) for i in range(4)
    ]
    deal_terms = {
        'initial_check_m': 0.75,
        'entry_post_money_m': 6.0,
        'follow_on_check_m': 1.5,
        'next_post_money_m': 16.0,
        'future_dilution': 0.2,
        'v_high_m': 60.0,
        'v_mid_m': 20.0,
    }
    fc = forecast_sandbox_snapshot(
        _make_comp('subj')['snapshot'], strong_pool, deal_terms, landmark_month=12.0, bootstrap_samples=40
    )
    assert fc['prior_only_states'] == ['closed']
    warning = fc['extrapolation_warning']
    assert warning['active']
    assert any('No close peer had a closure event' in reason for reason in warning['reasons'])
    assert fc['signal'] != 'FOLLOW-ON'

    states = {'outcome': 0.6, 'closure': 0.05, 'operating': 0.35}
    moic = {'mean': 9.0}
    calm = {'active': False, 'reasons': []}
    assert reserve_signal(states, moic, deal_terms, calm)[0] == 'FOLLOW-ON'
    assert reserve_signal(states, moic, deal_terms, calm, prior_only_states=['operating'])[0] == 'HOLD'


def test_exit_tree_override_rebalances_and_updates_moic_and_signal():
    defaults = PARAMS['follow_on_economics']['post_series_a_probs']
    assert resolve_exit_tree_probs(None) == {k: float(v) for k, v in defaults.items()}

    partial = resolve_exit_tree_probs({'breakout': 0.10})
    assert partial['breakout'] == pytest.approx(0.10)
    assert sum(partial.values()) == pytest.approx(1.0)
    assert partial['modest_exit'] == pytest.approx(0.90 * (0.44 / 0.64))
    assert partial['write_off'] == pytest.approx(0.90 * (0.20 / 0.64))

    assert resolve_exit_tree_probs({'breakout': 0.0, 'modest_exit': 0.0, 'write_off': 0.0}) == {
        'breakout': 0.0,
        'modest_exit': 0.0,
        'write_off': 1.0,
    }

    data = load_sandbox_dataset()
    kora = data['portfolio'][0]
    snap = kora['quarters'][-1]['snapshot']
    base = forecast_sandbox_snapshot(
        snap, data['historical_comps'], kora['deal_terms'], landmark_month=kora['current_month_on_clock']
    )
    lower = forecast_sandbox_snapshot(
        snap,
        data['historical_comps'],
        kora['deal_terms'],
        landmark_month=kora['current_month_on_clock'],
        exit_tree={'breakout': 0.10, 'modest_exit': 0.62, 'write_off': 0.28},
    )
    assert base['signal'] == 'FOLLOW-ON'
    assert base['conditional_moic_mean'] == pytest.approx(3.5397, abs=1e-3)
    assert lower['conditional_moic_mean'] == pytest.approx(1.8881, abs=1e-3)
    assert lower['signal'] == 'HOLD'

    watch = compute_conditional_moic(
        kora['deal_terms'], exit_tree={'breakout': 0.13, 'modest_exit': 0.17, 'write_off': 0.70}
    )
    assert watch['mean'] < 1.4
    assert (
        reserve_signal(base['state_estimates'], watch, kora['deal_terms'], base['extrapolation_warning'])[0]
        == 'WATCHLIST'
    )


def test_fund_sensitivity_uses_shared_engine_and_renormalises_exit_tree():
    payload = sandbox_payload()
    entries = [{'company': c, 'forecast': payload['forecasts'][c['company_id']]} for c in payload['portfolio']]
    alloc = payload['fund_benchmarks']['optimal_crn']['allocations']

    rows = compute_fund_sensitivity(entries, alloc)
    assert {row['id'] for row in rows} == {'breakout', 'rho', 'alpha', 'cap', 'copula_df'}

    base = simulate_fund_tvpi(entries, alloc, trials=800, seed=2026, include_bins=False)
    for row in rows:
        assert row['base_tvpi'] == pytest.approx(base['p50_tvpi'], abs=1e-12)
        assert row['base_downside'] == pytest.approx(base['prob_lt_1x'], abs=1e-12)

    low_bo = simulate_fund_tvpi(
        entries, alloc, trials=800, seed=2026, overrides={'breakout_prob': 0.26}, include_bins=False
    )
    high_bo = simulate_fund_tvpi(
        entries, alloc, trials=800, seed=2026, overrides={'breakout_prob': 0.46}, include_bins=False
    )
    breakout_row = next(row for row in rows if row['id'] == 'breakout')
    assert breakout_row['low_tvpi'] == pytest.approx(low_bo['p50_tvpi'], abs=1e-12)
    assert breakout_row['high_tvpi'] == pytest.approx(high_bo['p50_tvpi'], abs=1e-12)
    assert breakout_row['low_tvpi'] == pytest.approx(1.4446, abs=1e-3)
    assert breakout_row['high_tvpi'] == pytest.approx(1.6138, abs=1e-3)
    assert breakout_row['low_tvpi'] > 1.41
    assert breakout_row['high_tvpi'] < 1.65


def test_student_t_cdf_matches_numerical_integration():
    def simpson_t_cdf(x: float, df: int, steps: int = 2000) -> float:
        if x == 0.0:
            return 0.5
        a, b = (0.0, x) if x > 0.0 else (x, 0.0)
        h = (b - a) / steps
        coeff = math.gamma((df + 1) / 2.0) / (math.sqrt(df * math.pi) * math.gamma(df / 2.0))

        def pdf(u: float) -> float:
            return coeff * (1.0 + (u * u) / df) ** (-(df + 1) / 2.0)

        total = pdf(a) + pdf(b)
        for i in range(1, steps):
            total += (4.0 if i % 2 == 1 else 2.0) * pdf(a + i * h)
        integral = total * h / 3.0
        return 0.5 + integral if x > 0.0 else 0.5 - integral

    for df in (2, 4, 12):
        for x in (-3.0, -1.25, 0.0, 0.75, 2.5):
            assert student_t_cdf(x, df) == pytest.approx(simpson_t_cdf(x, df), abs=1e-8)
    with pytest.raises(ValueError, match='even integer'):
        student_t_cdf(0.5, 3)


def test_fund_mc_v3_bridge_loss_irr_dpi_and_t_copula():
    payload = sandbox_payload()
    entries = [{'company': c, 'forecast': payload['forecasts'][c['company_id']]} for c in payload['portfolio']]
    alloc = payload['fund_benchmarks']['optimal_crn']['allocations']

    sim_a = simulate_fund_tvpi(entries, alloc, deployment_rule='deploy_at_a')
    sim_b = simulate_fund_tvpi(entries, alloc, deployment_rule='bridge_at_landmark')
    assert sim_a['deployment_rule'] == 'deploy_at_a'
    assert sim_b['deployment_rule'] == 'bridge_at_landmark'
    assert sim_a['expected_dpi'] < sim_a['expected_tvpi']
    assert sim_a['p10_irr'] <= sim_a['p50_irr'] <= sim_a['p90_irr']
    # On closures bridge_at_landmark loses 100% of deployed reserves, severely worsening CVaR 10%
    # even though operating_exit_multiple_on_entry=1.95 lifts surviving operating bridges.
    assert sim_b['cvar_10_tvpi'] < sim_a['cvar_10_tvpi'] - 0.15

    # 100%-closure single-company check: bridge_at_landmark loses 100% of deployed reserve.
    dead_entry = [
        {
            'company': {
                **payload['portfolio'][0],
                'company_id': 'dead_co',
                'deal_terms': {**payload['portfolio'][0]['deal_terms'], 'initial_check_m': 1.0},
            },
            'forecast': {
                'state_estimates': {'outcome': 0.0, 'operating': 0.0, 'closure': 1.0},
                'conditional_moic_mean': 0.0,
                'signal': 'WATCHLIST',
            },
        }
    ]
    dead_a = simulate_fund_tvpi(
        dead_entry, {'dead_co': 2.0}, trials=20, reserve_pool_m=2.0, deployment_rule='deploy_at_a'
    )
    dead_b = simulate_fund_tvpi(
        dead_entry, {'dead_co': 2.0}, trials=20, reserve_pool_m=2.0, deployment_rule='bridge_at_landmark'
    )
    assert dead_a['expected_tvpi'] == pytest.approx((2.0 * 0.8) / 3.0, abs=1e-12)
    assert dead_b['expected_tvpi'] == pytest.approx(0.0, abs=1e-12)
    assert dead_b['expected_dpi'] == pytest.approx(0.0, abs=1e-12)
    assert dead_b['p50_irr'] == pytest.approx(-1.0, abs=1e-12)

    assert solve_irr([(0.0, -1.0), (1.0, 1.1)]) == pytest.approx(0.10, abs=1e-6)
    sim_t4 = simulate_fund_tvpi(entries, alloc, trials=800, seed=2026, overrides={'t_copula_df': 4.0})
    sim_g = simulate_fund_tvpi(entries, alloc, trials=800, seed=2026)
    assert sim_t4['p50_tvpi'] != sim_g['p50_tvpi']


def test_no_comp_feature_dated_after_landmark_is_read():
    from collections.abc import Mapping

    class _PoisonSnapshot(Mapping):
        def __init__(self, msg: str):
            self._msg = msg

        def __getitem__(self, key):
            raise AssertionError(self._msg)

        def __iter__(self):
            raise AssertionError(self._msg)

        def __len__(self):
            raise AssertionError(self._msg)

        def __contains__(self, key):
            raise AssertionError(self._msg)

    dataset = load_sandbox_dataset()
    comps = dataset['historical_comps']
    for comp in comps:
        snaps = comp['snapshots']
        months = [float(entry['month']) for entry in snaps]
        assert months[0] == 0.0
        assert months == sorted(months)
        assert len(months) == len(set(months))
        for m in months:
            assert m == 0.0 or m < float(comp['event_month'])

    kora = dataset['portfolio'][0]
    subject_snap = kora['quarters'][-1]['snapshot']
    subject_arr = float(kora['quarters'][-1]['arr_m'])

    for landmark in (0.0, 12.0, 16.0, 18.0, 24.0):
        baseline = forecast_sandbox_snapshot(
            subject_snap,
            comps,
            kora['deal_terms'],
            landmark_month=landmark,
            subject_arr_m=subject_arr,
            bootstrap_samples=0,
        )
        poisoned_comps = []
        mutated_comps = []
        for comp in comps:
            poisoned_snaps = []
            mutated_snaps = []
            for entry in comp['snapshots']:
                m = float(entry['month'])
                if m > landmark + 1e-12:
                    poisoned_snaps.append(
                        {
                            'month': m,
                            'snapshot': _PoisonSnapshot(
                                f'Read comp {comp["company_id"]} snapshot dated {m} after landmark {landmark}'
                            ),
                        }
                    )
                    mutated_snaps.append(
                        {
                            'month': m,
                            'snapshot': {
                                **entry['snapshot'],
                                'burn_multiple': 99.0,
                                'yoy_growth': -99.0,
                                'ndr_pct': 1.0,
                            },
                        }
                    )
                else:
                    poisoned_snaps.append(entry)
                    mutated_snaps.append(entry)
            poisoned_comps.append(
                {**comp, 'snapshot': _PoisonSnapshot('Read fallback undated snapshot'), 'snapshots': poisoned_snaps}
            )
            mutated_comps.append({**comp, 'snapshots': mutated_snaps})

        poisoned_fc = forecast_sandbox_snapshot(
            subject_snap,
            poisoned_comps,
            kora['deal_terms'],
            landmark_month=landmark,
            subject_arr_m=subject_arr,
            bootstrap_samples=0,
        )
        mutated_fc = forecast_sandbox_snapshot(
            subject_snap,
            mutated_comps,
            kora['deal_terms'],
            landmark_month=landmark,
            subject_arr_m=subject_arr,
            bootstrap_samples=0,
        )
        for state in ('outcome', 'closure', 'operating'):
            assert poisoned_fc['state_estimates'][state] == pytest.approx(baseline['state_estimates'][state], abs=1e-12)
            assert mutated_fc['state_estimates'][state] == pytest.approx(baseline['state_estimates'][state], abs=1e-12)
        assert poisoned_fc['effective_sample_size'] == pytest.approx(baseline['effective_sample_size'], abs=1e-12)


def test_sandbox_docs_document_landmarked_comp_snapshots():
    from pathlib import Path

    sandbox_doc = (Path(__file__).resolve().parents[1] / 'docs' / 'SANDBOX.md').read_text(encoding='utf-8')
    assert 'Amended 22 Dec 2026' in sandbox_doc
    assert 'month <= L' in sandbox_doc or 'month ≤ L' in sandbox_doc
