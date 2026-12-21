#!/usr/bin/env python3
"""Deterministic synthetic Portfolio Sandbox dataset generator (`general-gower-b2:2`)."""

import json
from pathlib import Path
import random
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.portfolio_sandbox import (
    PARAMS,
    SANDBOX_DATA_PATH,
    VERSION,
    equal_pro_rata_allocations,
    naive_top_odds_allocations,
    optimize_reserves,
    sandbox_payload,
    simulate_fund_tvpi,
)

COMP_SPECS: list[tuple[str, str, str, str, str, str, int, str, str]] = [
    # (company_id, display_name, sector, product_type, buyer, business_model, cohort_year, macro_regime, summary)
    (
        'hc_radflow_nz',
        'RadFlow Health',
        'healthtech',
        'workflow',
        'radiologist',
        'saas',
        2021,
        'frothy',
        'Radiology reporting workflow SaaS deployed across ANZ imaging clinics.',
    ),
    (
        'hc_medscribe_anz',
        'MedScribe ANZ',
        'healthtech',
        'workflow',
        'general_practitioner',
        'saas',
        2022,
        'normal',
        'GP consultation documentation workflow with bottom-up clinic adoption.',
    ),
    (
        'hc_optipath_au',
        'OptiPath Care',
        'healthtech',
        'workflow',
        'optometrist',
        'saas',
        2022,
        'normal',
        'Optometry referral and imaging SaaS deployed across ANZ clinics.',
    ),
    (
        'hc_theatre_sync',
        'TheatreSync',
        'healthtech',
        'analytics',
        'surgeon',
        'saas',
        2023,
        'tight',
        'Surgical scheduling analytics platform for private hospitals.',
    ),
    (
        'hc_ward_pulse',
        'WardPulse',
        'healthtech',
        'workflow',
        'clinician',
        'saas',
        2021,
        'normal',
        'Inpatient rounding workflow tool; steady retention but slow DHB procurement.',
    ),
    (
        'hc_clinidata_rx',
        'CliniData Rx',
        'healthtech',
        'analytics',
        'clinician',
        'saas',
        2022,
        'tight',
        'Clinical trial recruitment tool; stalled after EHR integration delays.',
    ),
    (
        'hc_triage_ai',
        'TriageLink',
        'healthtech',
        'workflow',
        'clinician',
        'saas',
        2022,
        'normal',
        'Specialist referral intake triage workflow for outpatient clinics.',
    ),
    (
        'hc_nurse_roster',
        'ShiftCare NZ',
        'healthtech',
        'workflow',
        'clinician',
        'subscription',
        2023,
        'tight',
        'Allied-health shift scheduling tool; struggled with regional churn.',
    ),
    (
        'hc_dockflow_b2b',
        'DockFlow B2B',
        'enterprise_software',
        'workflow',
        'enterprise',
        'saas',
        2021,
        'frothy',
        'Cross-border customs and freight compliance workflow for exporters.',
    ),
    (
        'hc_clearaudit_nz',
        'ClearAudit NZ',
        'enterprise_software',
        'workflow',
        'enterprise',
        'saas',
        2022,
        'normal',
        'ESG and supplier audit automation for mid-market manufacturers.',
    ),
    (
        'hc_quota_craft',
        'QuotaCraft',
        'enterprise_software',
        'analytics',
        'enterprise',
        'saas',
        2022,
        'normal',
        'Revenue operations and commission forecasting for B2B sales teams.',
    ),
    (
        'hc_procure_mate',
        'ProcureMate',
        'enterprise_software',
        'workflow',
        'enterprise',
        'saas',
        2023,
        'tight',
        'Vendor intake and purchase-order automation; steady mid-market ARR.',
    ),
    (
        'hc_compliance_iq',
        'ComplianceIQ',
        'enterprise_software',
        'workflow',
        'enterprise',
        'saas',
        2022,
        'tight',
        'ISO compliance workflow; stalled after high enterprise CAC.',
    ),
    (
        'hc_supply_mesh',
        'SupplyMesh',
        'enterprise_software',
        'workflow',
        'enterprise',
        'saas',
        2021,
        'normal',
        'Export documentation workflow; plateaued after initial NZ pilots.',
    ),
    (
        'hc_port_sync',
        'PortSync Ops',
        'enterprise_software',
        'workflow',
        'small_business',
        'saas',
        2022,
        'normal',
        'Customs broker workflow; low net expansion prevented Series A.',
    ),
    (
        'hc_docu_vault',
        'DocuVault ANZ',
        'enterprise_software',
        'analytics',
        'enterprise',
        'subscription',
        2023,
        'tight',
        'Contract lifecycle extraction; closed when procurement froze.',
    ),
    (
        'hc_kestrel_pay',
        'Kestrel Pay',
        'fintech',
        'analytics',
        'enterprise',
        'saas',
        2022,
        'normal',
        'Automated accounts-receivable reconciliation and cash forecasting.',
    ),
    (
        'hc_ledger_bridge',
        'LedgerBridge',
        'fintech',
        'analytics',
        'enterprise',
        'saas',
        2022,
        'normal',
        'Multi-entity consolidation and FX reporting for mid-market CFOs.',
    ),
    (
        'hc_paystream_nz',
        'PayStream NZ',
        'fintech',
        'analytics',
        'enterprise',
        'saas',
        2023,
        'tight',
        'Treasury liquidity dashboard; solid retention, flat expansion.',
    ),
    (
        'hc_treasury_fox',
        'TreasuryFox',
        'fintech',
        'analytics',
        'enterprise',
        'saas',
        2021,
        'frothy',
        'FX hedging analytics; strong pilots but missed Series A milestone.',
    ),
    (
        'hc_invoice_pulse',
        'InvoicePulse',
        'fintech',
        'workflow',
        'small_business',
        'saas',
        2022,
        'normal',
        'Automated invoice chasing for SMEs; high churn in downturn.',
    ),
    (
        'hc_credit_rail',
        'CreditRail',
        'fintech',
        'analytics',
        'enterprise',
        'saas',
        2022,
        'tight',
        'B2B underwriting telemetry; stalled after banking partner delay.',
    ),
    (
        'hc_bounty_fin',
        'BountyFin',
        'fintech',
        'analytics',
        'small_business',
        'subscription',
        2023,
        'tight',
        'SMB cashflow planner; wound down at month 19.',
    ),
    (
        'hc_basket_dash',
        'BasketDash',
        'retail_ecommerce',
        'marketplace',
        'household',
        'marketplace_commission',
        2021,
        'frothy',
        'Hyper-local grocery courier marketplace; unit economics broke.',
    ),
    (
        'hc_freshdrop_nz',
        'FreshDrop NZ',
        'retail_ecommerce',
        'marketplace',
        'household',
        'marketplace_commission',
        2022,
        'tight',
        'Farm-to-door produce marketplace; cold-chain burn forced shutdown.',
    ),
    (
        'hc_corner_shop',
        'CornerShop Direct',
        'retail_ecommerce',
        'marketplace',
        'household',
        'marketplace_commission',
        2022,
        'tight',
        'Convenience store delivery aggregator; closed after take-rate squeeze.',
    ),
    (
        'hc_artisan_crate',
        'Artisan Crate',
        'retail_ecommerce',
        'marketplace',
        'household',
        'marketplace_commission',
        2022,
        'normal',
        'Specialty pantry subscription marketplace; profitable micro-scale.',
    ),
    (
        'hc_trade_loop',
        'TradeLoop',
        'retail_ecommerce',
        'marketplace',
        'small_business',
        'marketplace_commission',
        2021,
        'normal',
        'Wholesale surplus inventory marketplace; steady GMV, flat take rate.',
    ),
    (
        'hc_pantry_run',
        'PantryRun',
        'retail_ecommerce',
        'marketplace',
        'household',
        'marketplace_commission',
        2023,
        'tight',
        'Local meal-kit delivery marketplace; high CAC caused closure.',
    ),
    (
        'hc_pasture_grid',
        'PastureGrid',
        'agritech',
        'analytics',
        'small_business',
        'saas',
        2022,
        'normal',
        'Satellite pasture-cover analytics for NZ pastoral farms.',
    ),
    (
        'hc_herd_telemetry',
        'HerdTelemetry',
        'agritech',
        'industrial_equipment',
        'small_business',
        'hardware_sale',
        2022,
        'normal',
        'Wearable collar telemetry; hardware margin constrained scale.',
    ),
    (
        'hc_hydro_probe',
        'HydroProbe',
        'agritech',
        'industrial_equipment',
        'small_business',
        'hardware_sale',
        2023,
        'tight',
        'Irrigation sensor probe; working-capital crunch forced closure.',
    ),
]


# Target archetypes: 'win' (8), 'op' (12), 'clo' (12) -> 25% Series A, 37.5% operating, 37.5% closed.
# Deliberately includes false-positive traps (strong KPIs that stall/close) and false negatives (modest KPIs that win)
# so LOO ROC-AUC lands in [0.68, 0.78] and Brier Skill Score lands in [0.10, 0.20].
ARCHETYPES: dict[str, str] = {
    'hc_radflow_nz': 'win',
    'hc_medscribe_anz': 'win',
    'hc_optipath_au': 'win_modest',
    'hc_theatre_sync': 'win',
    'hc_ward_pulse': 'op_strong_trap',
    'hc_clinidata_rx': 'clo',
    'hc_triage_ai': 'op',
    'hc_nurse_roster': 'clo',
    'hc_dockflow_b2b': 'win',
    'hc_clearaudit_nz': 'win',
    'hc_quota_craft': 'op_strong_trap',
    'hc_procure_mate': 'op',
    'hc_compliance_iq': 'clo_strong_trap',
    'hc_supply_mesh': 'op',
    'hc_port_sync': 'clo',
    'hc_docu_vault': 'clo',
    'hc_kestrel_pay': 'win',
    'hc_ledger_bridge': 'win_modest',
    'hc_paystream_nz': 'op_strong_trap',
    'hc_treasury_fox': 'op',
    'hc_invoice_pulse': 'clo',
    'hc_credit_rail': 'clo_strong_trap',
    'hc_bounty_fin': 'clo',
    'hc_basket_dash': 'clo',
    'hc_freshdrop_nz': 'clo',
    'hc_corner_shop': 'clo',
    'hc_artisan_crate': 'op',
    'hc_trade_loop': 'op',
    'hc_pantry_run': 'clo',
    'hc_pasture_grid': 'op',
    'hc_herd_telemetry': 'op',
    'hc_hydro_probe': 'clo',
}


def _build_comp(
    spec: tuple[str, str, str, str, str, str, int, str, str], idx: int, rng: random.Random
) -> dict[str, Any]:
    cid, name, sector, ptype, buyer, bmodel, cohort_year, regime, summary = spec
    arch = ARCHETYPES[cid]

    if arch in ('win', 'op_strong_trap', 'clo_strong_trap'):
        burn = round(rng.uniform(1.20, 1.85), 2)
        yoy = round(rng.uniform(1.45, 2.05), 2)
        ndr = round(rng.uniform(114.0, 124.0), 1)
        delta_burn = round(rng.uniform(-0.65, -0.15), 2)
        accel = round(rng.uniform(0.12, 0.35), 2)
        founder_sig = rng.choice([1, 2])
        age = rng.randint(15, 23)
        band = '2m_to_lt5m'
    elif arch in ('win_modest', 'op'):
        burn = round(rng.uniform(1.85, 2.65), 2)
        yoy = round(rng.uniform(0.80, 1.35), 2)
        ndr = round(rng.uniform(100.0, 112.0), 1)
        delta_burn = round(rng.uniform(-0.15, 0.25), 2)
        accel = round(rng.uniform(-0.08, 0.14), 2)
        founder_sig = rng.choice([0, 1])
        age = rng.randint(17, 27)
        band = '2m_to_lt5m' if sector != 'retail_ecommerce' else '0.5m_to_lt2m'
    else:  # 'clo'
        burn = round(rng.uniform(2.55, 3.60), 2)
        yoy = round(rng.uniform(0.35, 0.95), 2)
        ndr = round(rng.uniform(82.0, 99.0), 1)
        delta_burn = round(rng.uniform(0.20, 0.90), 2)
        accel = round(rng.uniform(-0.40, -0.05), 2)
        founder_sig = rng.choice([0, 1])
        age = rng.randint(15, 25)
        band = '0.5m_to_lt2m' if sector == 'retail_ecommerce' else '2m_to_lt5m'

    if arch in ('win', 'win_modest'):
        cause = 'outcome'
        rank = 5 if arch == 'win' and idx % 5 == 0 else 4
        event_month = float(rng.randint(18, 28))
        valuation_m = round(rng.uniform(17.5, 42.0), 1)
        outcome_label = f'${valuation_m:g}M Series A @ +{int(event_month)}m'
        arr0 = round(rng.uniform(0.30, 0.50), 2)
        arr_ev = round(arr0 * rng.uniform(3.4, 5.2), 2)
        arr36 = round(arr_ev * rng.uniform(1.55, 2.2), 2)
        arr12 = round(arr0 + (arr_ev - arr0) * (12.0 / event_month), 2)
        trajectory = [
            {'month': 0, 'arr_m': arr0, 'label': 'Seed round', 'kind': 'seed'},
            {'month': 12, 'arr_m': arr12, 'label': 'Commercial traction', 'kind': 'milestone'},
            {'month': int(event_month), 'arr_m': arr_ev, 'label': outcome_label, 'kind': 'outcome'},
            {'month': 36, 'arr_m': arr36, 'label': f'${arr36:.1f}M ARR', 'kind': 'milestone'},
        ]
    elif arch.startswith('op'):
        cause = 'censored'
        rank = 2
        event_month = 36.0
        valuation_m = round(rng.uniform(8.0, 16.0), 1)
        outcome_label = 'Operating on Seed @ +36m'
        arr0 = round(rng.uniform(0.24, 0.42), 2)
        mult36 = rng.uniform(1.5, 2.4) if arch == 'op_strong_trap' else rng.uniform(1.08, 1.55)
        arr12 = round(arr0 * rng.uniform(1.05, 1.35), 2)
        arr24 = round(arr0 * (1.0 + (mult36 - 1.0) * 0.65), 2)
        arr36 = round(arr0 * mult36, 2)
        trajectory = [
            {'month': 0, 'arr_m': arr0, 'label': 'Seed round', 'kind': 'seed'},
            {'month': 12, 'arr_m': arr12, 'label': 'Bridge / runway watch', 'kind': 'milestone'},
            {'month': 24, 'arr_m': arr24, 'label': 'Modest seed expansion', 'kind': 'milestone'},
            {'month': 36, 'arr_m': arr36, 'label': 'Operating on Seed', 'kind': 'censored'},
        ]
    else:
        cause = 'closure'
        rank = 0
        event_month = float(rng.randint(12, 30))
        valuation_m = 0.0
        outcome_label = f'Closed @ +{int(event_month)}m'
        arr0 = round(rng.uniform(0.22, 0.38), 2)
        arr_mid = round(arr0 * rng.uniform(1.05, 1.30), 2)
        arr_end = round(max(0.05, arr_mid * rng.uniform(0.45, 0.85)), 2)
        mid_m = max(6, int(event_month // 2))
        trajectory = [
            {'month': 0, 'arr_m': arr0, 'label': 'Seed round', 'kind': 'seed'},
            {'month': mid_m, 'arr_m': arr_mid, 'label': 'Runway compression', 'kind': 'milestone'},
            {'month': int(event_month), 'arr_m': arr_end, 'label': outcome_label, 'kind': 'closure'},
            {'month': 36, 'arr_m': 0.05, 'label': 'Inactive', 'kind': 'closure'},
        ]

    paid_pilot = 'yes' if arch != 'clo' else rng.choice(['yes', 'no'])

    def _clamp(val: float, lo: float, hi: float) -> float:
        return max(lo, min(hi, val))

    def _snapshot_at(month: int) -> dict[str, str | int | float]:
        q_offset = (month - 12) / 3.0
        # Gentle drift backward/forward from the month-12 anchor so landmarked snapshots
        # evolve plausibly without peeking past the comp's event month.
        burn_m = round(_clamp(burn + 0.12 * q_offset * delta_burn, 0.70, 4.80), 2)
        yoy_m = round(_clamp(yoy + 0.12 * q_offset * accel, 0.10, 3.00), 2)
        ndr_dir = 1.0 if accel >= 0.0 else -1.0
        ndr_m = round(_clamp(ndr + 0.6 * q_offset * ndr_dir, 75.0, 140.0), 1)
        atten = 0.6 if month == 0 else (0.8 if month == 6 else 1.0)
        dburn_m = round(delta_burn * atten, 2)
        accel_m = round(accel * atten, 2)
        paid_pilot_m = 'yes' if (month >= 6 and arch != 'clo') else paid_pilot
        return {
            'product_type': ptype,
            'buyer': buyer,
            'business_model': bmodel,
            'burn_multiple': burn_m,
            'yoy_growth': yoy_m,
            'ndr_pct': ndr_m,
            'delta_burn_2q': dburn_m,
            'growth_accel_2q': accel_m,
            'prototype': 'yes',
            'paid_pilot': paid_pilot_m,
            'full_time_team': 'yes',
            'founder_prior_signal': founder_sig,
            'months_since_founding': max(3, age - 12 + month),
            'round_size_band': band,
            'sector': sector,
        }

    snapshot_months = [m for m in (0, 6, 12, 18, 24, 30) if m == 0 or m < event_month]
    snapshots = [{'month': float(m), 'snapshot': _snapshot_at(m)} for m in snapshot_months]

    return {
        'company_id': cid,
        'display_name': name,
        'cohort_year': cohort_year,
        'summary': summary,
        'macro_regime': regime,
        'outcome_cause': cause,
        'outcome_rank': rank,
        'outcome_label': outcome_label,
        'event_month': event_month,
        'valuation_m': valuation_m,
        'snapshot': snapshots[0]['snapshot'],
        'snapshots': snapshots,
        'trajectory': trajectory,
    }


def _build_portfolio() -> list[dict[str, Any]]:
    return [
        {
            'company_id': 'sb_kora_clinical',
            'display_name': 'Kora Clinical',
            'tagline': 'AI triage and dictation workflow for ANZ specialist clinics',
            'sector': 'healthtech',
            'stage': 'Seed',
            'founded_date': '2025-03',
            'as_of_quarter': '2026-Q4',
            'current_month_on_clock': 16,
            'deal_terms': {
                'initial_check_m': 0.75,
                'entry_post_money_m': 4.5,
                'follow_on_check_m': 1.5,
                'next_post_money_m': 16.0,
                'future_dilution': 0.28,
                'v_high_m': 95.0,
                'v_mid_m': 34.0,
            },
            'quarters': [
                {
                    'quarter': '2026-Q2',
                    'runway_months': 14,
                    'arr_m': 0.42,
                    'snapshot': {
                        'product_type': 'workflow',
                        'buyer': 'clinician',
                        'business_model': 'saas',
                        'burn_multiple': 2.4,
                        'yoy_growth': 1.15,
                        'ndr_pct': 107,
                        'delta_burn_2q': 0.0,
                        'growth_accel_2q': 0.02,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 1,
                        'months_since_founding': 15,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'healthtech',
                    },
                },
                {
                    'quarter': '2026-Q3',
                    'runway_months': 16,
                    'arr_m': 0.58,
                    'snapshot': {
                        'product_type': 'workflow',
                        'buyer': 'clinician',
                        'business_model': 'saas',
                        'burn_multiple': 2.1,
                        'yoy_growth': 1.32,
                        'ndr_pct': 110,
                        'delta_burn_2q': -0.2,
                        'growth_accel_2q': 0.08,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 1,
                        'months_since_founding': 18,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'healthtech',
                    },
                },
                {
                    'quarter': '2026-Q4',
                    'runway_months': 18,
                    'arr_m': 0.86,
                    'snapshot': {
                        'product_type': 'workflow',
                        'buyer': 'clinician',
                        'business_model': 'saas',
                        'burn_multiple': 1.35,
                        'yoy_growth': 1.85,
                        'ndr_pct': 120,
                        'delta_burn_2q': -0.55,
                        'growth_accel_2q': 0.30,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 1,
                        'months_since_founding': 19,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'healthtech',
                    },
                },
            ],
        },
        {
            'company_id': 'sb_fernhub_ops',
            'display_name': 'FernHub Ops',
            'tagline': 'Automated procurement and compliance workflow for mid-market exporters',
            'sector': 'enterprise_software',
            'stage': 'Seed',
            'founded_date': '2025-01',
            'as_of_quarter': '2026-Q4',
            'current_month_on_clock': 18,
            'deal_terms': {
                'initial_check_m': 0.85,
                'entry_post_money_m': 5.2,
                'follow_on_check_m': 1.75,
                'next_post_money_m': 18.0,
                'future_dilution': 0.28,
                'v_high_m': 98.0,
                'v_mid_m': 36.0,
            },
            'quarters': [
                {
                    'quarter': '2026-Q2',
                    'runway_months': 15,
                    'arr_m': 0.65,
                    'snapshot': {
                        'product_type': 'workflow',
                        'buyer': 'enterprise',
                        'business_model': 'saas',
                        'burn_multiple': 2.3,
                        'yoy_growth': 1.15,
                        'ndr_pct': 106,
                        'delta_burn_2q': 0.0,
                        'growth_accel_2q': 0.02,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 2,
                        'months_since_founding': 17,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'enterprise_software',
                    },
                },
                {
                    'quarter': '2026-Q3',
                    'runway_months': 16,
                    'arr_m': 0.84,
                    'snapshot': {
                        'product_type': 'workflow',
                        'buyer': 'enterprise',
                        'business_model': 'saas',
                        'burn_multiple': 2.0,
                        'yoy_growth': 1.32,
                        'ndr_pct': 110,
                        'delta_burn_2q': -0.2,
                        'growth_accel_2q': 0.1,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 2,
                        'months_since_founding': 18,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'enterprise_software',
                    },
                },
                {
                    'quarter': '2026-Q4',
                    'runway_months': 19,
                    'arr_m': 1.18,
                    'snapshot': {
                        'product_type': 'workflow',
                        'buyer': 'enterprise',
                        'business_model': 'saas',
                        'burn_multiple': 1.4,
                        'yoy_growth': 1.78,
                        'ndr_pct': 118,
                        'delta_burn_2q': -0.5,
                        'growth_accel_2q': 0.28,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 2,
                        'months_since_founding': 21,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'enterprise_software',
                    },
                },
            ],
        },
        {
            'company_id': 'sb_takahe_ledger',
            'display_name': 'Takahe Ledger',
            'tagline': 'Real-time treasury & FX analytics for trans-Tasman CFO teams',
            'sector': 'fintech',
            'stage': 'Seed+',
            'founded_date': '2024-10',
            'as_of_quarter': '2026-Q4',
            'current_month_on_clock': 18,
            'deal_terms': {
                'initial_check_m': 0.9,
                'entry_post_money_m': 6.0,
                'follow_on_check_m': 2.0,
                'next_post_money_m': 29.5,
                'future_dilution': 0.30,
                'v_high_m': 68.0,
                'v_mid_m': 25.0,
            },
            'quarters': [
                {
                    'quarter': '2026-Q2',
                    'runway_months': 18,
                    'arr_m': 0.9,
                    'snapshot': {
                        'product_type': 'analytics',
                        'buyer': 'enterprise',
                        'business_model': 'saas',
                        'burn_multiple': 1.85,
                        'yoy_growth': 1.35,
                        'ndr_pct': 112,
                        'delta_burn_2q': -0.15,
                        'growth_accel_2q': 0.08,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 2,
                        'months_since_founding': 18,
                        'round_size_band': '5m_to_lt10m',
                        'sector': 'fintech',
                    },
                },
                {
                    'quarter': '2026-Q3',
                    'runway_months': 19,
                    'arr_m': 1.15,
                    'snapshot': {
                        'product_type': 'analytics',
                        'buyer': 'enterprise',
                        'business_model': 'saas',
                        'burn_multiple': 1.65,
                        'yoy_growth': 1.52,
                        'ndr_pct': 115,
                        'delta_burn_2q': -0.25,
                        'growth_accel_2q': 0.14,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 2,
                        'months_since_founding': 23,
                        'round_size_band': '5m_to_lt10m',
                        'sector': 'fintech',
                    },
                },
                {
                    'quarter': '2026-Q4',
                    'runway_months': 21,
                    'arr_m': 1.46,
                    'snapshot': {
                        'product_type': 'analytics',
                        'buyer': 'enterprise',
                        'business_model': 'saas',
                        'burn_multiple': 1.32,
                        'yoy_growth': 1.82,
                        'ndr_pct': 121,
                        'delta_burn_2q': -0.4,
                        'growth_accel_2q': 0.24,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 2,
                        'months_since_founding': 18,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'fintech',
                    },
                },
            ],
        },
        {
            'company_id': 'sb_wai_sensors',
            'display_name': 'Wai Sensors',
            'tagline': 'Soil-nitrate telemetry hardware and subscription alerts for dairy farms',
            'sector': 'agritech',
            'stage': 'Seed',
            'founded_date': '2024-09',
            'as_of_quarter': '2026-Q4',
            'current_month_on_clock': 19,
            'deal_terms': {
                'initial_check_m': 0.6,
                'entry_post_money_m': 4.8,
                'follow_on_check_m': 1.0,
                'next_post_money_m': 12.0,
                'future_dilution': 0.28,
                'v_high_m': 48.0,
                'v_mid_m': 20.0,
            },
            'quarters': [
                {
                    'quarter': '2026-Q2',
                    'runway_months': 13,
                    'arr_m': 0.34,
                    'snapshot': {
                        'product_type': 'industrial_equipment',
                        'buyer': 'small_business',
                        'business_model': 'hardware_sale',
                        'burn_multiple': 2.4,
                        'yoy_growth': 0.85,
                        'ndr_pct': 101,
                        'delta_burn_2q': 0.1,
                        'growth_accel_2q': -0.05,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 1,
                        'months_since_founding': 21,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'agritech',
                    },
                },
                {
                    'quarter': '2026-Q3',
                    'runway_months': 11,
                    'arr_m': 0.4,
                    'snapshot': {
                        'product_type': 'industrial_equipment',
                        'buyer': 'small_business',
                        'business_model': 'hardware_sale',
                        'burn_multiple': 2.3,
                        'yoy_growth': 0.9,
                        'ndr_pct': 102,
                        'delta_burn_2q': -0.05,
                        'growth_accel_2q': 0.02,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 1,
                        'months_since_founding': 24,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'agritech',
                    },
                },
                {
                    'quarter': '2026-Q4',
                    'runway_months': 10,
                    'arr_m': 0.44,
                    'snapshot': {
                        'product_type': 'industrial_equipment',
                        'buyer': 'small_business',
                        'business_model': 'hardware_sale',
                        'burn_multiple': 2.5,
                        'yoy_growth': 0.78,
                        'ndr_pct': 100,
                        'delta_burn_2q': 0.25,
                        'growth_accel_2q': -0.1,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 1,
                        'months_since_founding': 27,
                        'round_size_band': '2m_to_lt5m',
                        'sector': 'agritech',
                    },
                },
            ],
        },
        {
            'company_id': 'sb_paua_cart',
            'display_name': 'Paua Cart',
            'tagline': 'Same-day local grocery and specialty pantry marketplace',
            'sector': 'retail_ecommerce',
            'stage': 'Seed',
            'founded_date': '2024-12',
            'as_of_quarter': '2026-Q4',
            'current_month_on_clock': 15,
            'deal_terms': {
                'initial_check_m': 0.5,
                'entry_post_money_m': 4.5,
                'follow_on_check_m': 0.75,
                'next_post_money_m': 15.0,
                'future_dilution': 0.32,
                'v_high_m': 46.0,
                'v_mid_m': 10.0,
            },
            'quarters': [
                {
                    'quarter': '2026-Q2',
                    'runway_months': 11,
                    'arr_m': 0.38,
                    'snapshot': {
                        'product_type': 'marketplace',
                        'buyer': 'household',
                        'business_model': 'marketplace_commission',
                        'burn_multiple': 2.4,
                        'yoy_growth': 1.05,
                        'ndr_pct': 98,
                        'delta_burn_2q': 0.1,
                        'growth_accel_2q': -0.05,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 0,
                        'months_since_founding': 18,
                        'round_size_band': '0.5m_to_lt2m',
                        'sector': 'retail_ecommerce',
                    },
                },
                {
                    'quarter': '2026-Q3',
                    'runway_months': 9,
                    'arr_m': 0.42,
                    'snapshot': {
                        'product_type': 'marketplace',
                        'buyer': 'household',
                        'business_model': 'marketplace_commission',
                        'burn_multiple': 2.2,
                        'yoy_growth': 0.95,
                        'ndr_pct': 96,
                        'delta_burn_2q': 0.15,
                        'growth_accel_2q': -0.08,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 0,
                        'months_since_founding': 21,
                        'round_size_band': '0.5m_to_lt2m',
                        'sector': 'retail_ecommerce',
                    },
                },
                {
                    'quarter': '2026-Q4',
                    'runway_months': 6,
                    'arr_m': 0.43,
                    'snapshot': {
                        'product_type': 'marketplace',
                        'buyer': 'household',
                        'business_model': 'marketplace_commission',
                        'burn_multiple': 3.4,
                        'yoy_growth': 0.48,
                        'ndr_pct': 85,
                        'delta_burn_2q': 0.85,
                        'growth_accel_2q': -0.35,
                        'prototype': 'yes',
                        'paid_pilot': 'yes',
                        'full_time_team': 'yes',
                        'founder_prior_signal': 0,
                        'months_since_founding': 24,
                        'round_size_band': '0.5m_to_lt2m',
                        'sector': 'retail_ecommerce',
                    },
                },
            ],
        },
    ]


def generate_dataset() -> dict[str, Any]:
    """Generate the calibrated Portfolio Sandbox v2 JSON dataset."""
    seed = int(PARAMS['calibration']['generator_seed'])
    rng = random.Random(seed)
    comps = [_build_comp(spec, idx, rng) for idx, spec in enumerate(COMP_SPECS)]
    return {
        'sandbox': True,
        'label': 'Portfolio Sandbox — calibrated synthetic ANZ seed cohort',
        'similarity_version': VERSION,
        'horizon_months': int(PARAMS['survival']['horizon_months']),
        'portfolio': _build_portfolio(),
        'historical_comps': comps,
    }


def main() -> None:
    dataset = generate_dataset()
    SANDBOX_DATA_PATH.write_text(json.dumps(dataset, indent=2) + '\n', encoding='utf-8', newline='\n')
    sandbox_payload.cache_clear()
    payload = sandbox_payload(SANDBOX_DATA_PATH)
    loo: dict[str, Any] = payload['backtest_metrics']
    entries = [{'company': c, 'forecast': payload['forecasts'][c['company_id']]} for c in payload['portfolio']]
    opt = optimize_reserves(entries)
    pro = equal_pro_rata_allocations(entries)
    naive = naive_top_odds_allocations(entries)
    sim_opt = simulate_fund_tvpi(entries, opt)
    sim_pro = simulate_fund_tvpi(entries, pro)
    sim_naive = simulate_fund_tvpi(entries, naive)

    print(
        f'Comps: {len(dataset["historical_comps"])} | Series A: {loo["series_a_count"]} ({loo["cohort_series_a_rate"]:.1%})'
    )
    print(
        f'LOO ROC-AUC: {loo["loo_roc_auc"]:.4f} | LOO BSS: {loo["loo_brier_skill"]:.4f} | ARR 80% cov: {loo["arr_fan_80_coverage"]:.1%}'
    )
    for cid, fc in payload['forecasts'].items():
        print(
            f'  {cid}: signal={fc["signal"]} p_A={fc["p_series_a_from_today"]:.3f} p_clo={fc["state_estimates"]["closure"]:.3f} '
            f'moic_mean={fc["conditional_follow_on_moic"]["mean"]:.2f}x extrap={fc["extrapolation_warning"]["active"]} '
            f'prior_only={fc["prior_only_states"]} drift={fc["quarterly_drift"]["delta_outcome"]:+.3f}'
        )
    print(
        f'Fund Opt  : alloc={opt} | p<1x={sim_opt["prob_lt_1x"]:.3f} p50={sim_opt["p50_tvpi"]:.2f}x p90={sim_opt["p90_tvpi"]:.2f}x p>=3x={sim_opt["prob_gte_3x"]:.3f}'
    )
    print(
        f'Fund Pro  : p<1x={sim_pro["prob_lt_1x"]:.3f} p50={sim_pro["p50_tvpi"]:.2f}x p90={sim_pro["p90_tvpi"]:.2f}x p>=3x={sim_pro["prob_gte_3x"]:.3f}'
    )
    print(
        f'Fund Naive: p<1x={sim_naive["prob_lt_1x"]:.3f} p50={sim_naive["p50_tvpi"]:.2f}x p90={sim_naive["p90_tvpi"]:.2f}x p>=3x={sim_naive["prob_gte_3x"]:.3f}'
    )


if __name__ == '__main__':
    main()
