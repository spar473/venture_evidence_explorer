"""Portfolio Sandbox similarity & forecasting engine (`general-gower-b2:1`)."""

from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache
import json
import math
from pathlib import Path
from types import MappingProxyType
from typing import Any, Literal, Mapping

from .database import ROOT
from .precedent_contracts import DimensionScore
from .precedent_outlook import percentile
from .precedent_similarity_general import VOCABULARY, categorical_score


def effective_sample_size(weights) -> float:
    """Kish effective sample size: (sum w_i)^2 / sum(w_i^2)."""
    weights = list(weights)
    total = math.fsum(weights)
    if total <= 0:
        return 0.0
    denom = math.fsum((weight / total) ** 2 for weight in weights)
    return 1.0 / denom if denom > 0 else 0.0


VERSION = 'general-gower-b2:1'
SANDBOX_DATA_PATH = ROOT / 'data/portfolio_sandbox.json'

SANDBOX_TOP_K = 12
SANDBOX_MIN_N_EFF = 7.5
SANDBOX_MIN_MAX_SIMILARITY = 0.60
SANDBOX_HORIZON = 36.0
SANDBOX_GAMMA = 2.0
SANDBOX_PRIOR_STRENGTH = 4.0
SANDBOX_BOOTSTRAP_SAMPLES = 300
SANDBOX_SEED = 42

MacroRegime = Literal['tight', 'normal', 'frothy']
ReserveSignal = Literal['FOLLOW-ON', 'HOLD', 'WATCHLIST']
CompRole = Literal['ceiling', 'typical', 'floor', 'representative']

MACRO_REGIME_MULTIPLIERS: dict[MacroRegime, tuple[float, float]] = {
    'normal': (1.0, 1.0),
    'tight': (0.78, 1.20),
    'frothy': (1.25, 0.85),
}

ROUND_BANDS_B2 = (
    'lt0.5m',
    '0.5m_to_lt2m',
    '2m_to_lt5m',
    '5m_to_lt10m',
    '10m_to_lt25m',
    '25m_to_lt50m',
    'gte50m',
)
MARKET_REGIMES = ('tight', 'normal', 'frothy')

DIMENSIONS_B2 = MappingProxyType(
    {
        'Product and customer': (0.25, ('product_type', 'buyer', 'business_model')),
        'Traction and efficiency': (0.30, ('burn_multiple', 'yoy_growth', 'ndr_pct')),
        'Trajectory momentum': (0.15, ('delta_burn_2q', 'growth_accel_2q')),
        'Stage and team signal': (0.15, ('prototype', 'paid_pilot', 'full_time_team', 'founder_prior_signal')),
        'Funding context and market': (
            0.15,
            ('months_since_founding', 'round_size_band', 'sector', 'market_regime'),
        ),
    }
)

_VOCAB_MAP = {
    'product_type': 'product_type',
    'buyer': 'buyer',
    'business_model': 'business_model',
    'sector': 'sector_normalised',
}
_BINARY_FIELDS = frozenset({'prototype', 'paid_pilot', 'full_time_team'})
_NONNEGATIVE_NUMERIC_FIELDS = frozenset({'burn_multiple', 'yoy_growth', 'ndr_pct', 'months_since_founding'})
_SIGNED_NUMERIC_FIELDS = frozenset({'delta_burn_2q', 'growth_accel_2q'})

B2Value = str | float | int
B2Snapshot = Mapping[str, Any]


@dataclass(frozen=True)
class PairScoreB2:
    similarity: float
    coverage: float
    adjusted_similarity: float
    dimensions: list[DimensionScore]
    fields: dict[str, float]


def log_age_similarity(left: float, right: float) -> float:
    """Log-scaled company age similarity over 0..120 months."""
    a = max(0.0, float(left))
    b = max(0.0, float(right))
    return max(0.0, 1.0 - abs(math.log1p(a) - math.log1p(b)) / math.log1p(120.0))


def confidence_adjusted_similarity(similarity: float, coverage: float) -> float:
    """Down-weight sparse matches visually by sqrt(coverage)."""
    return similarity * math.sqrt(max(0.0, coverage))


def _normalise_binary(raw: Any) -> str | None:
    if isinstance(raw, bool):
        return 'yes' if raw else 'no'
    if isinstance(raw, str):
        cleaned = raw.strip().casefold()
        if cleaned in ('yes', 'true'):
            return 'yes'
        if cleaned in ('no', 'false'):
            return 'no'
    return None


def _normalise_number(raw: Any) -> float | None:
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    value = float(raw)
    return value if math.isfinite(value) else None


def normalise_b2(snapshot: B2Snapshot) -> tuple[dict[str, B2Value], dict[str, Any]]:
    """Normalise an operating-KPI snapshot for `general-gower-b2:1`, separating unknown/invalid values."""
    known: dict[str, B2Value] = {}
    unknown: dict[str, Any] = {}
    for name, raw in snapshot.items():
        if raw is None:
            continue
        if name in _VOCAB_MAP:
            vocab_field = _VOCAB_MAP[name]
            tree = VOCABULARY.fields[vocab_field]
            value = ' '.join(str(raw).casefold().split())
            value = tree.aliases.get(value, value)
            if value not in tree.nodes():
                unknown[name] = raw
            else:
                known[name] = value
        elif name in _BINARY_FIELDS:
            binary = _normalise_binary(raw)
            if binary is None:
                unknown[name] = raw
            else:
                known[name] = binary
        elif name == 'founder_prior_signal':
            num = _normalise_number(raw)
            if num is None or num not in (0.0, 1.0, 2.0):
                unknown[name] = raw
            else:
                known[name] = int(num)
        elif name == 'round_size_band':
            band = str(raw).strip().casefold()
            if band not in ROUND_BANDS_B2:
                unknown[name] = raw
            else:
                known[name] = band
        elif name == 'market_regime':
            regime = str(raw).strip().casefold()
            if regime not in MARKET_REGIMES:
                unknown[name] = raw
            else:
                known[name] = regime
        elif name in _NONNEGATIVE_NUMERIC_FIELDS:
            num = _normalise_number(raw)
            if num is None or num < 0:
                unknown[name] = raw
            else:
                known[name] = num
        elif name in _SIGNED_NUMERIC_FIELDS:
            num = _normalise_number(raw)
            if num is None:
                unknown[name] = raw
            else:
                known[name] = num
        else:
            unknown[name] = raw
    return known, unknown


def field_score_b2(name: str, left: B2Value, right: B2Value) -> float | None:
    """Compute per-field similarity in [0, 1] under `general-gower-b2:1`."""
    if name in _VOCAB_MAP:
        return categorical_score(_VOCAB_MAP[name], str(left), str(right))
    if name == 'burn_multiple':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / 3.5)
    if name == 'yoy_growth':
        a = max(0.0, float(left))
        b = max(0.0, float(right))
        return max(0.0, 1.0 - abs(math.log1p(a) - math.log1p(b)) / math.log(6.0))
    if name == 'ndr_pct':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / 70.0)
    if name == 'delta_burn_2q':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / 2.0)
    if name == 'growth_accel_2q':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / 1.0)
    if name in _BINARY_FIELDS:
        return float(str(left) == str(right))
    if name == 'founder_prior_signal':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / 2.0)
    if name == 'months_since_founding':
        return log_age_similarity(float(left), float(right))
    if name == 'round_size_band':
        return 1.0 - abs(ROUND_BANDS_B2.index(str(left)) - ROUND_BANDS_B2.index(str(right))) / 6.0
    if name == 'market_regime':
        return 1.0 - abs(MARKET_REGIMES.index(str(left)) - MARKET_REGIMES.index(str(right))) / 2.0
    return None


def score_b2(left_raw: B2Snapshot, right_raw: B2Snapshot) -> PairScoreB2:
    """Score two snapshots under `general-gower-b2:1`."""
    left, _ = normalise_b2(left_raw)
    right, _ = normalise_b2(right_raw)
    dimensions: list[DimensionScore] = []
    field_scores: dict[str, float] = {}
    coverage = 0.0
    weighted_sum = 0.0
    available_weight = 0.0
    for dimension, (weight, fields) in DIMENSIONS_B2.items():
        scores: dict[str, float] = {}
        for name in fields:
            if name in left and name in right:
                val = field_score_b2(name, left[name], right[name])
                if val is not None:
                    scores[name] = val
        observed = len(scores) / len(fields)
        similarity = sum(scores.values()) / len(scores) if scores else None
        coverage += weight * observed
        if similarity is not None:
            weighted_sum += weight * similarity
            available_weight += weight
        dimensions.append(
            DimensionScore(
                dimension=dimension,
                similarity=similarity,
                coverage=observed,
                matched_fields=[key for key, val in scores.items() if val > 0],
                different_fields=[key for key, val in scores.items() if val < 1],
            )
        )
        field_scores.update(scores)
    similarity = weighted_sum / available_weight if available_weight else 0.0
    return PairScoreB2(
        similarity=similarity,
        coverage=coverage,
        adjusted_similarity=confidence_adjusted_similarity(similarity, coverage),
        dimensions=dimensions,
        fields=field_scores,
    )


def _imul32(a: int, b: int) -> int:
    return ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)) & 0xFFFFFFFF


def mulberry32(seed: int):
    """Deterministic 32-bit PRNG matching TypeScript's Math.imul / >>> 0 bit-for-bit."""
    state = seed & 0xFFFFFFFF

    def next_float() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = _imul32(state ^ (state >> 15), (1 | state) & 0xFFFFFFFF)
        inner = _imul32(t ^ (t >> 7), (61 | t) & 0xFFFFFFFF)
        t = (((t + inner) & 0xFFFFFFFF) ^ t) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

    return next_float


def weighted_cif_3state(
    comps: list[dict[str, Any]],
    weights: list[float],
    horizon: float = SANDBOX_HORIZON,
) -> dict[str, float]:
    """Kernel-weighted Aalen-Johansen CIF for outcome and closure up to horizon."""
    at_risk = math.fsum(weights)
    survival = 1.0
    inc_outcome = 0.0
    inc_closure = 0.0
    groups: dict[float, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for comp, weight in zip(comps, weights, strict=True):
        duration = float(comp['event_month'])
        if duration <= horizon and weight > 0:
            cause = str(comp['outcome_cause'])
            groups[duration][cause] += weight
            groups[duration]['_total'] += weight
    for duration in sorted(groups):
        if at_risk <= 0:
            break
        group = groups[duration]
        step_out = group.get('outcome', 0.0) / at_risk
        step_clo = group.get('closure', 0.0) / at_risk
        inc_outcome += survival * step_out
        inc_closure += survival * step_clo
        survival *= max(0.0, 1.0 - step_out - step_clo)
        at_risk -= group['_total']
    return {'outcome': min(1.0, inc_outcome), 'closure': min(1.0, inc_closure)}


def apply_macro_regime(states: Mapping[str, float], macro_regime: MacroRegime) -> dict[str, float]:
    """Apply macro-regime hazard multipliers and renormalize so probabilities sum to 1."""
    m_out, m_clo = MACRO_REGIME_MULTIPLIERS[macro_regime]
    out = max(0.0, states['outcome']) * m_out
    clo = max(0.0, states['closure']) * m_clo
    op = max(0.0, states['operating'])
    total = out + clo + op
    if total <= 0:
        return {'outcome': 0.0, 'closure': 0.0, 'operating': 1.0}
    return {'outcome': out / total, 'closure': clo / total, 'operating': op / total}


def compute_cohort_base_rates(
    comps: list[dict[str, Any]],
    horizon: float = SANDBOX_HORIZON,
) -> tuple[float, float]:
    """Unweighted cohort CIF base rates for Series A+ outcome and verified closure."""
    if not comps:
        return 0.0, 0.0
    cif = weighted_cif_3state(comps, [1.0] * len(comps), horizon=horizon)
    return cif['outcome'], cif['closure']


def compute_marginal_moic(state_estimates: Mapping[str, float], deal_terms: Mapping[str, Any]) -> float:
    """Next-dollar expected follow-on MOIC given competing-risk probabilities and deal terms."""
    next_post = max(0.1, float(deal_terms['next_post_money_m']))
    dilution = min(0.95, max(0.0, float(deal_terms['future_dilution'])))
    v_high = float(deal_terms['v_high_m'])
    v_mid = float(deal_terms['v_mid_m'])
    numerator = state_estimates['outcome'] * v_high * (1.0 - dilution) + state_estimates['operating'] * v_mid * (
        1.0 - 0.5 * dilution
    )
    return numerator / next_post


def reserve_signal(
    state_estimates: Mapping[str, float],
    expected_moic: float,
    deal_terms: Mapping[str, Any],
    extrapolation_warning: Mapping[str, Any],
) -> tuple[ReserveSignal, str]:
    """Classify follow-on decision, evaluating WATCHLIST before FOLLOW-ON."""
    p_out = state_estimates['outcome']
    p_clo = state_estimates['closure']
    next_post = float(deal_terms['next_post_money_m'])
    if p_clo >= 0.30 or expected_moic < 1.6:
        if p_clo >= 0.30 and expected_moic < 1.6:
            reason = (
                f'Elevated closure risk ({p_clo:.0%}) and {expected_moic:.2f}x follow-on MOIC breach reserve floor.'
            )
        elif p_clo >= 0.30:
            reason = f'Elevated closure risk ({p_clo:.0%} >= 30%) overrides upside; preserve reserves.'
        else:
            reason = f'Next-dollar MOIC ({expected_moic:.2f}x) sits below the 1.60x follow-on hurdle.'
        return 'WATCHLIST', reason
    if expected_moic >= 2.5 and p_out >= 0.45 and not extrapolation_warning['active']:
        return (
            'FOLLOW-ON',
            f'{p_out:.0%} Series A+ odds and {expected_moic:.2f}x next-dollar MOIC at ${next_post:g}M post-money.',
        )
    if extrapolation_warning['active']:
        return 'HOLD', 'Profile sits outside historical peer support; cap reserve posture at HOLD until verified.'
    if p_out >= 0.45 and expected_moic < 2.5:
        return (
            'HOLD',
            f'Strong comps ({p_out:.0%} Series A+ odds), but ${next_post:g}M post-money compresses next-dollar upside to {expected_moic:.2f}x.',
        )
    return (
        'HOLD',
        f'Selective pro-rata: {p_out:.0%} Series A+ odds and {expected_moic:.2f}x follow-on MOIC.',
    )


def _select_primary_comps(ranked_pool: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not ranked_pool:
        return []
    ranks = sorted(int(item['comp']['outcome_rank']) for item in ranked_pool)

    def summarize(role: CompRole, item: dict[str, Any]) -> dict[str, Any]:
        fields: dict[str, float] = item['pair'].fields
        matched = [key for key, score in sorted(fields.items(), key=lambda kv: (-kv[1], kv[0])) if score >= 0.75][:3]
        different = [key for key, score in sorted(fields.items(), key=lambda kv: (kv[1], kv[0])) if score < 0.5][:2]
        comp = item['comp']
        return {
            'role': role,
            'company_id': comp['company_id'],
            'display_name': comp['display_name'],
            'cohort_year': comp['cohort_year'],
            'macro_regime': comp['macro_regime'],
            'outcome_cause': comp['outcome_cause'],
            'outcome_rank': comp['outcome_rank'],
            'outcome_label': comp['outcome_label'],
            'event_month': comp['event_month'],
            'valuation_m': comp['valuation_m'],
            'similarity': item['similarity'],
            'coverage': item['coverage'],
            'adjusted_similarity': item['adjusted_similarity'],
            'matched_fields': matched,
            'different_fields': different,
            'summary': comp['summary'],
            'trajectory': comp['trajectory'],
        }

    if ranks[0] == ranks[-1]:
        return [summarize('representative', ranked_pool[0])]
    ceiling = max(ranked_pool, key=lambda item: int(item['comp']['outcome_rank']))
    floor = min(ranked_pool, key=lambda item: int(item['comp']['outcome_rank']))
    remaining = [
        item
        for item in ranked_pool
        if item['comp']['company_id'] not in {ceiling['comp']['company_id'], floor['comp']['company_id']}
    ]
    selected = [summarize('ceiling', ceiling)]
    if remaining:
        median = ranks[(len(ranks) - 1) // 2]
        typical = min(remaining, key=lambda item: abs(int(item['comp']['outcome_rank']) - median))
        selected.append(summarize('typical', typical))
    selected.append(summarize('floor', floor))
    return selected


def forecast_sandbox_snapshot(
    subject_snapshot: B2Snapshot,
    comps: list[dict[str, Any]],
    deal_terms: Mapping[str, Any],
    *,
    macro_regime: MacroRegime = 'normal',
    base_rate: float | None = None,
    closure_base_rate: float | None = None,
    horizon: float = SANDBOX_HORIZON,
    gamma: float = SANDBOX_GAMMA,
    prior_strength: float = SANDBOX_PRIOR_STRENGTH,
    bootstrap_samples: int = SANDBOX_BOOTSTRAP_SAMPLES,
    seed: int = SANDBOX_SEED,
) -> dict[str, Any]:
    """Run full sandbox forecast (similarity ranking, 3-state CIF, macro regime, MOIC, comps)."""
    if base_rate is None or closure_base_rate is None:
        coh_out, coh_clo = compute_cohort_base_rates(comps, horizon=horizon)
        if base_rate is None:
            base_rate = coh_out
        if closure_base_rate is None:
            closure_base_rate = coh_clo

    scored = []
    for comp in comps:
        pair = score_b2(subject_snapshot, comp['snapshot'])
        scored.append(
            {
                'comp': comp,
                'pair': pair,
                'similarity': pair.similarity,
                'coverage': pair.coverage,
                'adjusted_similarity': pair.adjusted_similarity,
            }
        )
    scored.sort(key=lambda item: (-item['adjusted_similarity'], str(item['comp']['company_id'])))
    top_pool = scored[:SANDBOX_TOP_K]
    active = [(item['comp'], item['similarity'] ** gamma) for item in top_pool if item['similarity'] > 0]
    active_comps = [pair[0] for pair in active]
    weights = [pair[1] for pair in active]

    n_eff = effective_sample_size(weights) if weights else 0.0
    max_similarity = max((item['similarity'] for item in top_pool), default=0.0)

    def shrunk_vector(cif: Mapping[str, float], eff_n: float) -> dict[str, float]:
        denom = eff_n + prior_strength
        out = (eff_n * cif['outcome'] + prior_strength * base_rate) / denom if denom > 0 else cif['outcome']
        clo = (eff_n * cif['closure'] + prior_strength * closure_base_rate) / denom if denom > 0 else cif['closure']
        op = max(0.0, 1.0 - out - clo)
        return apply_macro_regime({'outcome': out, 'closure': clo, 'operating': op}, macro_regime)

    if active_comps:
        point_cif = weighted_cif_3state(active_comps, weights, horizon=horizon)
        state_estimates = shrunk_vector(point_cif, n_eff)
        rng = mulberry32(seed)
        replicates: dict[str, list[float]] = {'outcome': [], 'closure': [], 'operating': []}
        count = len(active_comps)
        for _ in range(bootstrap_samples):
            ids = [int(rng() * count) for _ in range(count)]
            sample_comps = [active_comps[i] for i in ids]
            sample_weights = [weights[i] for i in ids]
            sample_cif = weighted_cif_3state(sample_comps, sample_weights, horizon=horizon)
            rep = shrunk_vector(sample_cif, effective_sample_size(sample_weights))
            for state in ('outcome', 'closure', 'operating'):
                replicates[state].append(rep[state])
        state_intervals_90 = {}
        for state in ('outcome', 'closure', 'operating'):
            replicates[state].sort()
            state_intervals_90[state] = (
                percentile(replicates[state], 0.05),
                percentile(replicates[state], 0.95),
            )
    else:
        state_estimates = apply_macro_regime(
            {
                'outcome': base_rate,
                'closure': closure_base_rate,
                'operating': max(0.0, 1.0 - base_rate - closure_base_rate),
            },
            macro_regime,
        )
        state_intervals_90 = {k: (v, v) for k, v in state_estimates.items()}

    reasons: list[str] = []
    if max_similarity < SANDBOX_MIN_MAX_SIMILARITY:
        reasons.append('Closest historical peer similarity is below 60% — profile sits outside historical support.')
    if n_eff < SANDBOX_MIN_N_EFF:
        reasons.append('Effective peer sample size (n_eff) is below 7.5 — forecast relies on too few close peers.')

    extrapolation_warning = {
        'active': len(reasons) > 0,
        'reasons': reasons,
        'max_similarity': max_similarity,
        'effective_sample_size': n_eff,
        'min_max_similarity': SANDBOX_MIN_MAX_SIMILARITY,
        'min_effective_sample_size': SANDBOX_MIN_N_EFF,
    }
    expected_moic = compute_marginal_moic(state_estimates, deal_terms)
    signal, rationale = reserve_signal(state_estimates, expected_moic, deal_terms, extrapolation_warning)
    comps_selected = _select_primary_comps(top_pool)

    return {
        'similarity_version': VERSION,
        'macro_regime': macro_regime,
        'horizon_months': horizon,
        'base_rates': {'outcome': base_rate, 'closure': closure_base_rate},
        'effective_sample_size': n_eff,
        'max_similarity': max_similarity,
        'peer_count': len(top_pool),
        'state_estimates': state_estimates,
        'state_intervals_90': state_intervals_90,
        'extrapolation_warning': extrapolation_warning,
        'marginal_moic': expected_moic,
        'signal': signal,
        'signal_rationale': rationale,
        'comps': comps_selected,
        'top_peers': [
            {
                'company_id': item['comp']['company_id'],
                'display_name': item['comp']['display_name'],
                'similarity': item['similarity'],
                'coverage': item['coverage'],
                'adjusted_similarity': item['adjusted_similarity'],
                'outcome_cause': item['comp']['outcome_cause'],
                'outcome_label': item['comp']['outcome_label'],
                'event_month': item['comp']['event_month'],
            }
            for item in top_pool
        ],
    }


def _drift_driver(prev_snap: Mapping[str, Any], curr_snap: Mapping[str, Any]) -> str:
    parts: list[str] = []
    if 'burn_multiple' in prev_snap and 'burn_multiple' in curr_snap:
        p_burn = float(prev_snap['burn_multiple'])
        c_burn = float(curr_snap['burn_multiple'])
        if abs(c_burn - p_burn) >= 0.1:
            parts.append(f'Burn {p_burn:.1f}x -> {c_burn:.1f}x')
    if 'yoy_growth' in prev_snap and 'yoy_growth' in curr_snap:
        p_gr = float(prev_snap['yoy_growth'])
        c_gr = float(curr_snap['yoy_growth'])
        if abs(c_gr - p_gr) >= 0.08:
            parts.append(f'YoY {p_gr:.0%} -> {c_gr:.0%}')
    if 'ndr_pct' in prev_snap and 'ndr_pct' in curr_snap:
        p_ndr = float(prev_snap['ndr_pct'])
        c_ndr = float(curr_snap['ndr_pct'])
        if abs(c_ndr - p_ndr) >= 3:
            parts.append(f'NDR {p_ndr:.0f}% -> {c_ndr:.0f}%')
    return ', '.join(parts[:2]) if parts else 'Operating KPIs steady vs. prior quarter'


def compute_quarterly_drift(
    company: Mapping[str, Any],
    comps: list[dict[str, Any]],
    *,
    macro_regime: MacroRegime = 'normal',
    base_rate: float | None = None,
    closure_base_rate: float | None = None,
    curr_forecast: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Compute quarter-over-quarter shift in Series A+ odds, closure risk, and MOIC."""
    quarters = company.get('quarters', [])
    if len(quarters) < 2:
        return None
    prev_q = quarters[-2]
    curr_q = quarters[-1]
    deal_terms = company['deal_terms']
    prev_forecast = forecast_sandbox_snapshot(
        prev_q['snapshot'],
        comps,
        deal_terms,
        macro_regime=macro_regime,
        base_rate=base_rate,
        closure_base_rate=closure_base_rate,
    )
    if curr_forecast is None:
        curr_forecast = forecast_sandbox_snapshot(
            curr_q['snapshot'],
            comps,
            deal_terms,
            macro_regime=macro_regime,
            base_rate=base_rate,
            closure_base_rate=closure_base_rate,
        )
    return {
        'previous_quarter': prev_q['quarter'],
        'current_quarter': curr_q['quarter'],
        'delta_outcome': curr_forecast['state_estimates']['outcome'] - prev_forecast['state_estimates']['outcome'],
        'delta_closure': curr_forecast['state_estimates']['closure'] - prev_forecast['state_estimates']['closure'],
        'delta_moic': curr_forecast['marginal_moic'] - prev_forecast['marginal_moic'],
        'driver_summary': _drift_driver(prev_q['snapshot'], curr_q['snapshot']),
    }


@lru_cache(maxsize=2)
def load_sandbox_dataset(path: Path = SANDBOX_DATA_PATH) -> dict[str, Any]:
    """Load the curated Portfolio Sandbox dataset from disk."""
    return json.loads(path.read_text(encoding='utf-8'))


@lru_cache(maxsize=2)
def sandbox_payload(path: Path = SANDBOX_DATA_PATH) -> dict[str, Any]:
    """Return the Portfolio Sandbox dataset plus baseline forecasts for all portfolio startups."""
    dataset = load_sandbox_dataset(path)
    comps = dataset['historical_comps']
    base_rate, closure_base_rate = compute_cohort_base_rates(comps)
    forecasts = {}
    for company in dataset['portfolio']:
        latest = company['quarters'][-1]
        forecast = forecast_sandbox_snapshot(
            latest['snapshot'],
            comps,
            company['deal_terms'],
            macro_regime='normal',
            base_rate=base_rate,
            closure_base_rate=closure_base_rate,
        )
        drift = compute_quarterly_drift(
            company,
            comps,
            macro_regime='normal',
            base_rate=base_rate,
            closure_base_rate=closure_base_rate,
            curr_forecast=forecast,
        )
        forecasts[company['company_id']] = {
            **forecast,
            'quarterly_drift': drift,
        }
    return {
        'sandbox': True,
        'label': dataset['label'],
        'similarity_version': dataset['similarity_version'],
        'horizon_months': dataset['horizon_months'],
        'base_rates': {'outcome': base_rate, 'closure': closure_base_rate},
        'portfolio': dataset['portfolio'],
        'historical_comps': comps,
        'forecasts': forecasts,
    }
