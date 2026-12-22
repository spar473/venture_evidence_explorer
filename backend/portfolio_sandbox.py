"""Portfolio Sandbox v2 similarity, landmarked survival, and Fund Monte Carlo engine (`general-gower-b2:2`)."""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from functools import lru_cache
import json
import math
from pathlib import Path
from types import MappingProxyType
from typing import Any, Literal

from .database import ROOT
from .precedent_contracts import DimensionScore
from .precedent_outlook import Cause, percentile
from .precedent_similarity_general import VOCABULARY, categorical_score
from .survival_eval import SurvivalOutcome, fit_censoring_km, ipcw_brier_score, loo_base_rate_predictions

SANDBOX_PARAMS_PATH = ROOT / 'data/sandbox_params.json'
SANDBOX_DATA_PATH = ROOT / 'data/portfolio_sandbox.json'
SANDBOX_RECOVERY_PATH = ROOT / 'data/sandbox_recovery_summary.json'


def load_sandbox_params(path: Path = SANDBOX_PARAMS_PATH) -> dict[str, Any]:
    """Load the versioned Portfolio Sandbox parameter registry from disk."""
    return json.loads(path.read_text(encoding='utf-8'))


PARAMS: dict[str, Any] = load_sandbox_params()
VERSION: str = str(PARAMS['version'])

_SIM = PARAMS['similarity']
_SURV = PARAMS['survival']
_EXTRAP = PARAMS['extrapolation']
_TILTS = PARAMS['scenario_tilts']['tilts']
_ECON = PARAMS['follow_on_economics']
_SIG = PARAMS['reserve_signal']
_MC = PARAMS['fund_monte_carlo']
_FAN = PARAMS['arr_fan']

SANDBOX_TOP_K: int = int(_SIM['top_k'])
SANDBOX_GAMMA: float = float(_SIM['kernel_gamma'])
SANDBOX_NAMED_COMP_MIN_SIMILARITY: float = float(_SIM['named_comp_min_similarity'])
SANDBOX_NAMED_COMP_MIN_COUNT: int = int(_SIM['named_comp_min_count'])
SANDBOX_MIN_N_EFF: float = float(_EXTRAP['min_effective_sample_size'])
SANDBOX_MIN_MAX_SIMILARITY: float = float(_EXTRAP['min_max_similarity'])
SANDBOX_MIN_RISK_SET: int = int(_EXTRAP['min_risk_set_size'])
SANDBOX_HORIZON: float = float(_SURV['horizon_months'])
SANDBOX_PRIOR_STRENGTH: float = float(_SURV['prior_strength'])
SANDBOX_DIRICHLET_CONC: float = float(_SURV['dirichlet_concentration'])
SANDBOX_BOOTSTRAP_SAMPLES: int = int(_SURV['bootstrap_samples'])
SANDBOX_SEED: int = int(_SURV['seed'])
SANDBOX_PRIOR_RATES: dict[str, float] = {
    'outcome': float(_SURV['prior_rates']['outcome']),
    'operating': float(_SURV['prior_rates']['operating']),
    'closure': float(_SURV['prior_rates']['closure']),
}

FUND_RESERVE_POOL_M: float = float(_MC['reserve_pool_m'])
FUND_MAX_PER_COMPANY_M: float = float(_MC['max_per_company_m'])
FUND_ALLOC_STEP_M: float = float(_MC['alloc_step_m'])
FUND_MONTE_CARLO_TRIALS: int = int(_MC['trials'])
FUND_MONTE_CARLO_SEED: int = int(_MC['seed'])
FUND_HURDLE_TVPI: float = float(_MC['hurdle_tvpi'])
FUND_DOWNSIDE_TVPI: float = float(_MC['downside_tvpi'])

MacroRegime = Literal['tight', 'normal', 'frothy']
ReserveSignal = Literal['FOLLOW-ON', 'HOLD', 'WATCHLIST']
CompRole = Literal['ceiling', 'typical', 'floor', 'representative']

MACRO_REGIME_MULTIPLIERS: dict[MacroRegime, tuple[float, float]] = {
    'normal': (float(_TILTS['normal']['outcome_multiplier']), float(_TILTS['normal']['closure_multiplier'])),
    'tight': (float(_TILTS['tight']['outcome_multiplier']), float(_TILTS['tight']['closure_multiplier'])),
    'frothy': (float(_TILTS['frothy']['outcome_multiplier']), float(_TILTS['frothy']['closure_multiplier'])),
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

DIMENSIONS_B2 = MappingProxyType(
    {str(spec['name']): (float(spec['weight']), tuple(str(f) for f in spec['fields'])) for spec in _SIM['dimensions']}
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
_KPI_DISPLAY_FIELDS = tuple(str(f) for f in _SIM['kpi_display_fields'])

B2Value = str | float | int
B2Snapshot = Mapping[str, Any]


@dataclass(frozen=True)
class PairScoreB2:
    similarity: float
    coverage: float
    adjusted_similarity: float
    dimensions: list[DimensionScore]
    fields: dict[str, float]
    top_kpi_matches: list[str]


def round_half_up(x: float) -> int:
    """Sign-preserving half-away-from-zero integer rounding matching Math.round-style parity."""
    rounded = int(math.floor(abs(x) + 0.5))
    return -rounded if x < 0 else rounded


def effective_sample_size(weights: Sequence[float]) -> float:
    """Kish effective sample size: (sum w_i)^2 / sum(w_i^2)."""
    total = math.fsum(weights)
    if total <= 0:
        return 0.0
    denom = math.fsum((weight / total) ** 2 for weight in weights)
    return 1.0 / denom if denom > 0 else 0.0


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


def sample_standard_normal(rng) -> float:
    """Deterministic Box-Muller standard normal draw."""
    u1 = max(1e-12, rng())
    u2 = rng()
    return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * math.pi * u2)


def normal_cdf(x: float) -> float:
    """Deterministic standard normal CDF via Abramowitz & Stegun 7.1.26."""
    sign = -1.0 if x < 0.0 else 1.0
    z = abs(x) / math.sqrt(2.0)
    t = 1.0 / (1.0 + 0.3275911 * z)
    poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t
    erf_approx = 1.0 - poly * math.exp(-(z * z))
    return 0.5 * (1.0 + sign * erf_approx)


def student_t_cdf(x: float, df: int) -> float:
    """Exact Student-t CDF for even positive integer degrees of freedom (A&S 26.7.3)."""
    if df < 2 or df % 2 != 0:
        raise ValueError(f'student_t_cdf requires an even integer df >= 2, got {df}')
    m = df // 2
    denom = x * x + df
    ratio = df / denom
    term = 1.0
    series = 1.0
    for k in range(1, m):
        term *= ((2 * k - 1) / (2 * k)) * ratio
        series += term
    return 0.5 + (x / (2.0 * math.sqrt(denom))) * series


def solve_irr(cashflows: Sequence[tuple[float, float]]) -> float:
    """Solve annualized IRR via deterministic 60-step bisection on [-0.99, 5.0]."""
    pos_sum = math.fsum(cf for _, cf in cashflows if cf > 0.0)
    neg_sum = math.fsum(cf for _, cf in cashflows if cf < 0.0)
    if neg_sum >= 0.0:
        return 0.0
    if pos_sum <= 0.0:
        return -1.0

    def npv(rate: float) -> float:
        base = 1.0 + rate
        return math.fsum(cf / (base**t) for t, cf in cashflows)

    lo = -0.99
    hi = 5.0
    if npv(lo) <= 0.0:
        return -1.0
    if npv(hi) >= 0.0:
        return hi
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if npv(mid) > 0.0:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


DeploymentRule = Literal['deploy_at_a', 'bridge_at_landmark']
DEFAULT_DEPLOYMENT_RULE: DeploymentRule = 'deploy_at_a'


def sample_gamma(alpha: float, rng) -> float:
    """Marsaglia-Tsang (2000) Gamma(alpha, 1) draw using deterministic rng."""
    if alpha <= 0.0:
        raise ValueError('Gamma shape alpha must be positive')
    if alpha < 1.0:
        u = max(1e-12, rng())
        return sample_gamma(alpha + 1.0, rng) * (u ** (1.0 / alpha))
    d = alpha - 1.0 / 3.0
    c = 1.0 / math.sqrt(9.0 * d)
    while True:
        x = sample_standard_normal(rng)
        v_base = 1.0 + c * x
        if v_base <= 0.0:
            continue
        v = v_base * v_base * v_base
        u = rng()
        if u < 1.0 - 0.0331 * (x * x) * (x * x):
            return d * v
        if math.log(max(1e-12, u)) < 0.5 * x * x + d * (1.0 - v + math.log(v)):
            return d * v


def sample_dirichlet(alphas: Sequence[float], rng) -> list[float]:
    """Sample a Dirichlet simplex vector using deterministic Gamma draws."""
    draws = [sample_gamma(a, rng) for a in alphas]
    total = math.fsum(draws)
    if total <= 0.0:
        return [1.0 / len(alphas)] * len(alphas)
    return [d / total for d in draws]


def sample_truncated_pareto(u: float, alpha: float, x_min: float, x_max: float) -> float:
    """Inverse-CDF draw from a right-truncated Pareto(alpha, x_min, x_max) distribution."""
    lo = max(1e-6, float(x_min))
    hi = max(lo * 1.0001, float(x_max))
    u_clamped = min(1.0 - 1e-12, max(0.0, float(u)))
    ratio_pow = (lo / hi) ** alpha
    return lo * ((1.0 - u_clamped * (1.0 - ratio_pow)) ** (-1.0 / alpha))


def weighted_quantile(values: Sequence[float], weights: Sequence[float], q: float) -> float:
    """Kernel-weighted empirical quantile via midpoint CDF linear interpolation."""
    pairs = [(float(v), idx, float(w)) for idx, (v, w) in enumerate(zip(values, weights, strict=True)) if w > 0.0]
    if not pairs:
        return 0.0
    pairs.sort(key=lambda item: (item[0], item[1]))
    total = math.fsum(item[2] for item in pairs)
    if total <= 0.0:
        return pairs[0][0]
    cums: list[float] = []
    running = 0.0
    for _, _, w in pairs:
        cums.append((running + 0.5 * w) / total)
        running += w
    if q <= cums[0]:
        return pairs[0][0]
    if q >= cums[-1]:
        return pairs[-1][0]
    for idx in range(len(pairs) - 1):
        if cums[idx] <= q <= cums[idx + 1]:
            span = cums[idx + 1] - cums[idx]
            if span <= 0.0:
                return pairs[idx][0]
            frac = (q - cums[idx]) / span
            return pairs[idx][0] + frac * (pairs[idx + 1][0] - pairs[idx][0])
    return pairs[-1][0]


def interpolate_arr(points: Sequence[Mapping[str, Any]], month: float) -> float:
    """Piecewise linear interpolation of a trajectory ARR curve at a given month."""
    if not points:
        return 0.0
    if month <= float(points[0]['month']):
        return float(points[0]['arr_m'])
    for idx in range(1, len(points)):
        prev = points[idx - 1]
        curr = points[idx]
        m_prev = float(prev['month'])
        m_curr = float(curr['month'])
        if month <= m_curr:
            span = m_curr - m_prev
            if span <= 0.0:
                return float(curr['arr_m'])
            ratio = (month - m_prev) / span
            return float(prev['arr_m']) + ratio * (float(curr['arr_m']) - float(prev['arr_m']))
    return float(points[-1]['arr_m'])


def log_age_similarity(left: float, right: float) -> float:
    """Log-scaled company age similarity over 0..months_since_founding_max."""
    max_months = float(_SIM['ranges']['months_since_founding_max'])
    a = max(0.0, float(left))
    b = max(0.0, float(right))
    return max(0.0, 1.0 - abs(math.log1p(a) - math.log1p(b)) / math.log1p(max_months))


def confidence_adjusted_similarity(similarity: float, coverage: float) -> float:
    """Down-weight sparse matches by sqrt(coverage)."""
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
    """Normalise an operating-KPI snapshot for `general-gower-b2:2`, excluding market_regime."""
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
    """Compute per-field similarity in [0, 1] under `general-gower-b2:2`."""
    ranges = _SIM['ranges']
    if name in _VOCAB_MAP:
        return categorical_score(_VOCAB_MAP[name], str(left), str(right))
    if name == 'burn_multiple':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / float(ranges['burn_multiple']))
    if name == 'yoy_growth':
        a = max(0.0, float(left))
        b = max(0.0, float(right))
        return max(0.0, 1.0 - abs(math.log1p(a) - math.log1p(b)) / math.log(float(ranges['yoy_growth_max_ratio'])))
    if name == 'ndr_pct':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / float(ranges['ndr_pct']))
    if name == 'delta_burn_2q':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / float(ranges['delta_burn_2q']))
    if name == 'growth_accel_2q':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / float(ranges['growth_accel_2q']))
    if name in _BINARY_FIELDS:
        return float(str(left) == str(right))
    if name == 'founder_prior_signal':
        return max(0.0, 1.0 - abs(float(left) - float(right)) / float(ranges['founder_prior_signal']))
    if name == 'months_since_founding':
        return log_age_similarity(float(left), float(right))
    if name == 'round_size_band':
        return 1.0 - abs(ROUND_BANDS_B2.index(str(left)) - ROUND_BANDS_B2.index(str(right))) / float(
            ranges['round_size_band_steps']
        )
    return None


def _format_kpi_chip(name: str, left_val: float, right_val: float) -> str:
    if name == 'burn_multiple':
        l_r = round_half_up(left_val * 10.0) / 10.0
        r_r = round_half_up(right_val * 10.0) / 10.0
        return f'Burn {l_r:.1f}x vs {r_r:.1f}x'
    if name == 'yoy_growth':
        return f'YoY {round_half_up(left_val * 100)}% vs {round_half_up(right_val * 100)}%'
    if name == 'ndr_pct':
        return f'NDR {round_half_up(left_val)}% vs {round_half_up(right_val)}%'
    if name == 'delta_burn_2q':
        l_r = round_half_up(left_val * 10.0) / 10.0
        r_r = round_half_up(right_val * 10.0) / 10.0
        return f'Burn Δ {l_r:+.1f}x vs {r_r:+.1f}x'
    if name == 'growth_accel_2q':
        return f'Accel {round_half_up(left_val * 100):+d}% vs {round_half_up(right_val * 100):+d}%'
    if name == 'months_since_founding':
        return f'Age {round_half_up(left_val)}m vs {round_half_up(right_val)}m'
    return f'{name} {left_val:.2f} vs {right_val:.2f}'


def score_b2(left_raw: B2Snapshot, right_raw: B2Snapshot) -> PairScoreB2:
    """Score two snapshots under `general-gower-b2:2` with numeric top-KPI match chips."""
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
    kpi_candidates = [f for f in _KPI_DISPLAY_FIELDS if f in field_scores and f in left and f in right]
    kpi_candidates.sort(key=lambda f: (-field_scores[f], f))
    top_kpi_matches = [
        _format_kpi_chip(f, float(left[f]), float(right[f]))
        for f in kpi_candidates[: int(_SIM['top_kpi_matches_count'])]
    ]
    return PairScoreB2(
        similarity=similarity,
        coverage=coverage,
        adjusted_similarity=confidence_adjusted_similarity(similarity, coverage),
        dimensions=dimensions,
        fields=field_scores,
        top_kpi_matches=top_kpi_matches,
    )


def weighted_cif_3state(
    comps: Sequence[Mapping[str, Any]],
    weights: Sequence[float],
    horizon: float = SANDBOX_HORIZON,
    landmark_month: float = 0.0,
) -> dict[str, float]:
    """Landmarked kernel-weighted Aalen-Johansen CIF over (landmark_month, horizon]."""
    risk_pairs = [
        (comp, float(weight))
        for comp, weight in zip(comps, weights, strict=True)
        if float(comp['event_month']) > landmark_month and float(weight) > 0.0
    ]
    at_risk = math.fsum(weight for _, weight in risk_pairs)
    if at_risk <= 0.0:
        return {'outcome': 0.0, 'closure': 0.0, 'operating': 1.0}
    survival = 1.0
    inc_outcome = 0.0
    inc_closure = 0.0
    groups: dict[float, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for comp, weight in risk_pairs:
        duration = float(comp['event_month'])
        if duration <= horizon:
            cause = str(comp['outcome_cause'])
            groups[duration][cause] += weight
            groups[duration]['_total'] += weight
    for duration in sorted(groups):
        if at_risk <= 0.0:
            break
        group = groups[duration]
        step_out = group.get('outcome', 0.0) / at_risk
        step_clo = group.get('closure', 0.0) / at_risk
        inc_outcome += survival * step_out
        inc_closure += survival * step_clo
        survival *= max(0.0, 1.0 - step_out - step_clo)
        at_risk -= group['_total']
    out = min(1.0, inc_outcome)
    clo = min(1.0, inc_closure)
    op = max(0.0, 1.0 - out - clo)
    return {'outcome': out, 'closure': clo, 'operating': op}


def apply_scenario_tilt(states: Mapping[str, float], macro_regime: MacroRegime) -> dict[str, float]:
    """Apply the assumed (unsourced, illustrative) Scenario Tilt multipliers and renormalize to the simplex."""
    m_out, m_clo = MACRO_REGIME_MULTIPLIERS[macro_regime]
    out = max(0.0, float(states['outcome'])) * m_out
    clo = max(0.0, float(states['closure'])) * m_clo
    op = max(0.0, float(states['operating']))
    total = out + clo + op
    if total <= 0.0:
        return {'outcome': 0.0, 'closure': 0.0, 'operating': 1.0}
    return {'outcome': out / total, 'closure': clo / total, 'operating': op / total}


def apply_macro_regime(states: Mapping[str, float], macro_regime: MacroRegime) -> dict[str, float]:
    """Compatibility alias for `apply_scenario_tilt`."""
    return apply_scenario_tilt(states, macro_regime)


def compute_cohort_base_rates(
    comps: Sequence[Mapping[str, Any]],
    horizon: float = SANDBOX_HORIZON,
    landmark_month: float = 0.0,
) -> tuple[float, float]:
    """Unweighted cohort CIF rates for Series A+ and closure (not used as external prior)."""
    if not comps:
        return 0.0, 0.0
    cif = weighted_cif_3state(comps, [1.0] * len(comps), horizon=horizon, landmark_month=landmark_month)
    return cif['outcome'], cif['closure']


EXIT_TREE_KEYS = ('breakout', 'modest_exit', 'write_off')


def resolve_exit_tree_probs(exit_tree: Mapping[str, float] | None = None) -> dict[str, float]:
    """Return post-Series A exit-tree probabilities, applying optional overrides."""
    raw_probs = _ECON['post_series_a_probs']
    defaults = {k: float(raw_probs[k]) for k in EXIT_TREE_KEYS}
    if not exit_tree:
        return defaults
    provided = {k: max(0.0, float(exit_tree[k])) for k in EXIT_TREE_KEYS if k in exit_tree and exit_tree[k] is not None}
    if not provided:
        return defaults
    missing = [k for k in EXIT_TREE_KEYS if k not in provided]
    provided_sum = sum(provided.values())
    if not missing:
        if provided_sum <= 0.0:
            return {'breakout': 0.0, 'modest_exit': 0.0, 'write_off': 1.0}
        return {k: provided[k] / provided_sum for k in EXIT_TREE_KEYS}
    if provided_sum >= 1.0:
        return {k: (provided[k] / provided_sum if k in provided else 0.0) for k in EXIT_TREE_KEYS}
    remainder = 1.0 - provided_sum
    missing_default_sum = sum(defaults[k] for k in missing)
    if missing_default_sum > 0.0:
        return {
            k: (provided[k] if k in provided else remainder * (defaults[k] / missing_default_sum))
            for k in EXIT_TREE_KEYS
        }
    share = remainder / len(missing)
    return {k: (provided[k] if k in provided else share) for k in EXIT_TREE_KEYS}


def compute_conditional_moic(
    deal_terms: Mapping[str, Any],
    *,
    seed: int = SANDBOX_SEED,
    exit_tree: Mapping[str, float] | None = None,
) -> dict[str, Any]:
    """Conditional follow-on MOIC distribution given Series A is offered at next_post_money_m."""
    next_post = max(0.1, float(deal_terms['next_post_money_m']))
    dilution = min(0.95, max(0.0, float(deal_terms['future_dilution'])))
    v_high = float(deal_terms['v_high_m'])
    v_mid = float(deal_terms['v_mid_m'])

    probs = resolve_exit_tree_probs(exit_tree)
    q_break = probs['breakout']
    q_modest = probs['modest_exit']
    q_writeoff = probs['write_off']
    alpha = float(_ECON['breakout_pareto_alpha'])
    floor_ratio = float(_ECON['breakout_floor_ratio_of_v_high'])
    max_exit_val = float(_ECON['breakout_max_exit_val_m'])
    max_mult = float(_ECON['breakout_max_multiple_on_a_post'])
    modest_sd = float(_ECON['modest_exit_dispersion_log_sd'])
    modest_dil_factor = float(_ECON['modest_exit_dilution_factor'])
    trials = int(_ECON['conditional_moic_trials'])
    rng = mulberry32(seed + int(_ECON['conditional_moic_seed_offset']))

    v_max = max(1e-3, min(max_exit_val, next_post * max_mult))
    v_min = min(max(next_post * 1.25, v_high * floor_ratio), v_max / 1.05)

    moics: list[float] = []
    total_moic = 0.0
    for _ in range(trials):
        u_state = rng()
        u_tail = rng()
        z_mod = sample_standard_normal(rng)
        if u_state < q_break:
            exit_val = sample_truncated_pareto(u_tail, alpha, v_min, v_max)
            moic = (exit_val * (1.0 - dilution)) / next_post
        elif u_state < q_break + q_modest:
            exit_val = v_mid * math.exp(modest_sd * z_mod - 0.5 * modest_sd * modest_sd)
            moic = (exit_val * (1.0 - dilution * modest_dil_factor)) / next_post
        else:
            moic = 0.0
        moics.append(moic)
        total_moic += moic
    moics.sort()

    non_zero_weight = q_break + q_modest
    expected_years = (
        (
            q_break * float(_ECON['expected_years_to_exit_breakout'])
            + q_modest * float(_ECON['expected_years_to_exit_modest'])
        )
        / non_zero_weight
        if non_zero_weight > 0.0
        else float(_ECON['expected_years_to_exit_breakout'])
    )

    return {
        'p10': percentile(moics, 0.10),
        'p50': percentile(moics, 0.50),
        'p90': percentile(moics, 0.90),
        'mean': total_moic / trials if trials > 0 else 0.0,
        'dilution': dilution,
        'expected_years_to_exit': expected_years,
        'post_series_a_probs': {
            'breakout': q_break,
            'modest_exit': q_modest,
            'write_off': q_writeoff,
        },
    }


PRIOR_ONLY_EVENT_LABELS = {'series_a': 'Series A', 'closed': 'closure'}


def reserve_signal(
    state_estimates: Mapping[str, float],
    conditional_moic: Mapping[str, Any] | float,
    deal_terms: Mapping[str, Any],
    extrapolation_warning: Mapping[str, Any],
    prior_only_states: Sequence[str] = (),
) -> tuple[ReserveSignal, str, list[dict[str, str]]]:
    """Classify follow-on reserve posture with structured R1-R7 reason codes."""
    p_out = float(state_estimates['outcome'])
    p_clo = float(state_estimates['closure'])
    mean_moic = float(conditional_moic['mean']) if isinstance(conditional_moic, Mapping) else float(conditional_moic)
    next_post = float(deal_terms['next_post_money_m'])
    follow_check = float(deal_terms.get('follow_on_check_m', 0.0))
    dilution = float(deal_terms.get('future_dilution', 0.0))
    follow_own = follow_check / max(0.1, next_post)

    min_p_a = float(_SIG['follow_on_min_p_series_a'])
    min_mean_moic = float(_SIG['follow_on_min_conditional_mean_moic'])
    max_p_clo = float(_SIG['watchlist_max_p_closure'])
    floor_moic = float(_SIG['watchlist_min_conditional_mean_moic'])
    floor_p_a = float(_SIG['watchlist_min_p_series_a'])
    max_dil = float(_SIG['max_acceptable_dilution'])
    min_own = float(_SIG['min_follow_on_ownership_pct'])
    stretch_post = float(_SIG['valuation_stretch_post_money_m'])

    reason_codes: list[dict[str, str]] = []
    if p_out >= min_p_a:
        reason_codes.append(
            {
                'code': 'R1',
                'category': 'odds',
                'polarity': 'positive',
                'label': 'Strong landmarked Series A odds',
                'detail': f'{round_half_up(p_out * 100)}% remaining-horizon Series A probability clears {round_half_up(min_p_a * 100)}% bar.',
            }
        )
    elif p_out < floor_p_a:
        reason_codes.append(
            {
                'code': 'R1',
                'category': 'odds',
                'polarity': 'negative',
                'label': 'Low remaining Series A odds',
                'detail': f'{round_half_up(p_out * 100)}% Series A probability sits below {round_half_up(floor_p_a * 100)}% floor.',
            }
        )
    if p_clo >= max_p_clo:
        reason_codes.append(
            {
                'code': 'R2',
                'category': 'odds',
                'polarity': 'negative',
                'label': 'Elevated landmarked closure risk',
                'detail': f'{round_half_up(p_clo * 100)}% remaining-horizon closure risk breaches {round_half_up(max_p_clo * 100)}% ceiling.',
            }
        )
    if mean_moic >= min_mean_moic:
        reason_codes.append(
            {
                'code': 'R3',
                'category': 'valuation',
                'polarity': 'positive',
                'label': 'Attractive conditional follow-on MOIC',
                'detail': f'{mean_moic:.2f}x conditional Series A MOIC clears {min_mean_moic:.2f}x hurdle.',
            }
        )
    elif mean_moic < floor_moic:
        reason_codes.append(
            {
                'code': 'R3',
                'category': 'valuation',
                'polarity': 'negative',
                'label': 'Sub-hurdle conditional MOIC',
                'detail': f'{mean_moic:.2f}x conditional MOIC sits below {floor_moic:.2f}x reserve floor.',
            }
        )
    if next_post >= stretch_post:
        reason_codes.append(
            {
                'code': 'R4',
                'category': 'valuation',
                'polarity': 'negative',
                'label': f'Priced out at ${next_post:g}M post',
                'detail': f'${next_post:g}M Series A post-money exceeds ${stretch_post:g}M valuation stretch threshold (assumption) and compresses upside.',
            }
        )
    if dilution > max_dil or follow_own < min_own:
        reason_codes.append(
            {
                'code': 'R5',
                'category': 'dilution',
                'polarity': 'negative',
                'label': 'Thin follow-on ownership or heavy dilution',
                'detail': f'Post-A dilution {round_half_up(dilution * 100)}% / follow-on stake {follow_own:.1%}.',
            }
        )
    if extrapolation_warning.get('active'):
        reason_codes.append(
            {
                'code': 'R6',
                'category': 'support',
                'polarity': 'negative',
                'label': 'Thin historical peer support',
                'detail': ' '.join(str(r) for r in extrapolation_warning.get('reasons', ())),
            }
        )
    if prior_only_states:
        reason_codes.append(
            {
                'code': 'R7',
                'category': 'support',
                'polarity': 'warning',
                'label': 'Prior-only outcome state',
                'detail': f'Zero close peer events in ({", ".join(prior_only_states)}); anchored to the assumed prior (unverified Carta citation).',
            }
        )

    if p_clo >= max_p_clo or mean_moic < floor_moic or p_out < floor_p_a:
        if p_clo >= max_p_clo:
            rationale = f'Elevated closure risk ({round_half_up(p_clo * 100)}%) overrides upside; preserve reserves.'
        elif p_out < floor_p_a:
            rationale = f'Remaining Series A odds ({round_half_up(p_out * 100)}%) fall below reserve floor.'
        else:
            rationale = f'Conditional Series A MOIC ({mean_moic:.2f}x) sits below the {floor_moic:.2f}x hurdle.'
        return 'WATCHLIST', rationale, reason_codes

    if extrapolation_warning.get('active') or prior_only_states:
        return (
            'HOLD',
            'Profile sits outside close historical support; hold follow-on decision until peer evidence thickens.',
            reason_codes,
        )
    if next_post >= stretch_post:
        return (
            'HOLD',
            f'Strong Series A odds ({round_half_up(p_out * 100)}%), but priced out at ${next_post:g}M post-money ({mean_moic:.2f}x conditional MOIC).',
            reason_codes,
        )
    if p_out >= min_p_a and mean_moic >= min_mean_moic:
        return (
            'FOLLOW-ON',
            f'{round_half_up(p_out * 100)}% landmarked Series A odds and {mean_moic:.2f}x conditional MOIC at ${next_post:g}M post-money.',
            reason_codes,
        )
    return (
        'HOLD',
        f'Selective pro-rata: {round_half_up(p_out * 100)}% landmarked Series A odds and {mean_moic:.2f}x conditional MOIC.',
        reason_codes,
    )


def _fan_month_grid(landmark_month: float, horizon: float) -> list[float]:
    step = float(_FAN['step_months'])
    months = [float(landmark_month)]
    m = float(landmark_month) + step
    while m < horizon - 1e-9:
        months.append(m)
        m += step
    if months[-1] < horizon - 1e-9:
        months.append(float(horizon))
    return months


def project_subject_arr_fan(
    subject_arr_t0: float,
    landmark_month: float,
    top_pool: Sequence[Mapping[str, Any]],
    horizon: float = SANDBOX_HORIZON,
    gamma: float = SANDBOX_GAMMA,
) -> dict[str, Any]:
    """Compute subject-centered PECOTA/CARMELO ARR fan from landmark_month to horizon."""
    months = _fan_month_grid(landmark_month, horizon)
    min_floor = float(_FAN['min_arr_floor_m'])
    subj_arr = max(min_floor, float(subject_arr_t0))
    weighted_peers = [
        (item['comp'], float(item['adjusted_similarity']) ** gamma)
        for item in top_pool
        if float(item['adjusted_similarity']) > 0.0
    ]
    if not weighted_peers:
        points = [
            {'month': m, 'p10': subj_arr, 'p25': subj_arr, 'p50': subj_arr, 'p75': subj_arr, 'p90': subj_arr}
            for m in months
        ]
        return {'landmark_month': float(landmark_month), 'subject_arr_t0': subj_arr, 'points': points}

    weights = [w for _, w in weighted_peers]
    peer_t0 = [max(min_floor, interpolate_arr(comp['trajectory'], landmark_month)) for comp, _ in weighted_peers]
    points: list[dict[str, float]] = []
    for m in months:
        projected = [
            subj_arr * (interpolate_arr(comp['trajectory'], m) / base_t0)
            for (comp, _), base_t0 in zip(weighted_peers, peer_t0, strict=True)
        ]
        points.append(
            {
                'month': m,
                'p10': weighted_quantile(projected, weights, 0.10),
                'p25': weighted_quantile(projected, weights, 0.25),
                'p50': weighted_quantile(projected, weights, 0.50),
                'p75': weighted_quantile(projected, weights, 0.75),
                'p90': weighted_quantile(projected, weights, 0.90),
            }
        )
    return {'landmark_month': float(landmark_month), 'subject_arr_t0': subj_arr, 'points': points}


def _project_comp_trajectory(
    comp: Mapping[str, Any],
    subject_arr_t0: float,
    landmark_month: float,
    months: Sequence[float],
) -> list[dict[str, float]]:
    min_floor = float(_FAN['min_arr_floor_m'])
    subj_arr = max(min_floor, float(subject_arr_t0))
    base_t0 = max(min_floor, interpolate_arr(comp['trajectory'], landmark_month))
    return [{'month': m, 'arr_m': subj_arr * (interpolate_arr(comp['trajectory'], m) / base_t0)} for m in months]


def _honest_role_label(
    role: CompRole,
    comp: Mapping[str, Any],
    landmark_month: float,
    horizon: float,
) -> str:
    min_floor = float(_FAN['min_arr_floor_m'])
    arr_t0 = max(min_floor, interpolate_arr(comp['trajectory'], landmark_month))
    arr_36 = interpolate_arr(comp['trajectory'], horizon)
    ratio = arr_36 / arr_t0
    cause = str(comp['outcome_cause'])
    event_m = round_half_up(float(comp['event_month']))
    if cause == 'closure':
        return f'Closed at +{event_m}m'
    if cause == 'censored':
        if ratio <= 1.35:
            return 'Still at seed at m36, flat ARR'
        return f'Still at seed at m36, slow growth ({ratio:.1f}x ARR)'
    if role == 'floor':
        return f'Slower Series A at +{event_m}m (no closures in close peers)'
    return str(comp['outcome_label'])


def _select_primary_comps(
    ranked_pool: list[dict[str, Any]],
    subject_arr_t0: float,
    landmark_month: float,
    horizon: float,
) -> tuple[list[dict[str, Any]], bool]:
    if not ranked_pool:
        return [], False
    qualifying = [
        item for item in ranked_pool if float(item['adjusted_similarity']) >= SANDBOX_NAMED_COMP_MIN_SIMILARITY
    ]
    relaxed = len(qualifying) < SANDBOX_NAMED_COMP_MIN_COUNT
    pool = ranked_pool if relaxed else qualifying
    ranks = sorted(int(item['comp']['outcome_rank']) for item in pool)
    months = _fan_month_grid(landmark_month, horizon)
    matched_thresh = float(_SIM['matched_field_threshold'])
    diff_thresh = float(_SIM['different_field_threshold'])

    def summarize(role: CompRole, item: dict[str, Any]) -> dict[str, Any]:
        fields: dict[str, float] = item['pair'].fields
        matched = [
            key
            for key, score in sorted(fields.items(), key=lambda kv: (-kv[1], kv[0]))
            if key not in _BINARY_FIELDS and score >= matched_thresh
        ][:3]
        different = [
            key
            for key, score in sorted(fields.items(), key=lambda kv: (kv[1], kv[0]))
            if key not in _BINARY_FIELDS and score < diff_thresh
        ][:2]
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
            'honest_role_label': _honest_role_label(role, comp, landmark_month, horizon),
            'event_month': comp['event_month'],
            'valuation_m': comp['valuation_m'],
            'similarity': item['similarity'],
            'coverage': item['coverage'],
            'adjusted_similarity': item['adjusted_similarity'],
            'matched_fields': matched,
            'different_fields': different,
            'top_kpi_matches': item['pair'].top_kpi_matches,
            'dimensions': [
                {
                    'dimension': d.dimension,
                    'similarity': d.similarity,
                    'coverage': d.coverage,
                    'matched_fields': list(d.matched_fields),
                    'different_fields': list(d.different_fields),
                }
                for d in item['pair'].dimensions
            ],
            'summary': comp['summary'],
            'trajectory': comp['trajectory'],
            'projected_trajectory': _project_comp_trajectory(comp, subject_arr_t0, landmark_month, months),
        }

    if ranks[0] == ranks[-1]:
        return [summarize('representative', pool[0])], relaxed
    ceiling = max(
        pool,
        key=lambda item: (int(item['comp']['outcome_rank']), float(item['adjusted_similarity'])),
    )
    floor = min(
        pool,
        key=lambda item: (int(item['comp']['outcome_rank']), -float(item['adjusted_similarity'])),
    )
    remaining = [
        item
        for item in pool
        if item['comp']['company_id'] not in {ceiling['comp']['company_id'], floor['comp']['company_id']}
    ]
    selected = [summarize('ceiling', ceiling)]
    if remaining:
        median = ranks[(len(ranks) - 1) // 2]
        typical = min(
            remaining,
            key=lambda item: (abs(int(item['comp']['outcome_rank']) - median), -float(item['adjusted_similarity'])),
        )
        selected.append(summarize('typical', typical))
    selected.append(summarize('floor', floor))
    return selected, relaxed


def landmark_conditional_prior(
    landmark_month: float,
    horizon: float = SANDBOX_HORIZON,
    rates: Mapping[str, float] | None = None,
) -> dict[str, float]:
    """Prior for the remaining window (L, H], given the company is still operating at month L.

    The register's prior rates are cumulative incidences over (0, H] measured from the seed round.
    Reusing them unchanged at a late landmark claims as much Series A and closure mass in the last
    few months as over the whole window. Assuming constant cause-specific hazards over (0, H], the
    chance of staying operating through the remaining window is p_op ** ((H - L) / H), and the event
    mass splits between Series A and closure in the same ratio as at L = 0. At L = 0 the rates are
    returned unchanged; as L approaches H, all mass moves to operating (nothing left to happen).
    """
    base = SANDBOX_PRIOR_RATES if rates is None else rates
    p_out = float(base['outcome'])
    p_op = float(base['operating'])
    p_clo = float(base['closure'])
    if landmark_month <= 0.0 or horizon <= 0.0:
        return {'outcome': p_out, 'operating': p_op, 'closure': p_clo}
    remaining = max(0.0, (horizon - landmark_month) / horizon)
    stay = p_op**remaining
    event_mass = 1.0 - stay
    event_total = p_out + p_clo
    if event_total <= 0.0:
        return {'outcome': 0.0, 'operating': 1.0, 'closure': 0.0}
    return {
        'outcome': event_mass * p_out / event_total,
        'operating': stay,
        'closure': event_mass * p_clo / event_total,
    }


def comp_snapshot_at_landmark(comp: Mapping[str, Any], landmark_month: float) -> B2Snapshot:
    """Return the comp snapshot known at landmark L without reading any entry dated after L."""
    series = comp.get('snapshots')
    if series is not None and len(series) > 0:
        best_entry: Mapping[str, Any] | None = None
        best_month = -math.inf
        for entry in series:
            month = float(entry['month'])
            if month <= landmark_month + 1e-12 and month >= best_month:
                best_month = month
                best_entry = entry
        if best_entry is None:
            raise ValueError(
                f'Historical comp {comp.get("company_id", "<unknown>")} has no snapshot at or before month {landmark_month}'
            )
        return best_entry['snapshot']
    return comp['snapshot']


BootstrapScheme = Literal['resample_topk_dirichlet', 'fixed_topk_bayesian', 'fixed_topk_bayesian_dirichlet']
DEFAULT_BOOTSTRAP_SCHEME: BootstrapScheme = 'resample_topk_dirichlet'


def forecast_sandbox_snapshot(
    subject_snapshot: B2Snapshot,
    comps: Sequence[Mapping[str, Any]],
    deal_terms: Mapping[str, Any],
    *,
    landmark_month: float = 0.0,
    subject_arr_m: float | None = None,
    macro_regime: MacroRegime = 'normal',
    horizon: float = SANDBOX_HORIZON,
    gamma: float = SANDBOX_GAMMA,
    prior_strength: float = SANDBOX_PRIOR_STRENGTH,
    dirichlet_concentration: float = SANDBOX_DIRICHLET_CONC,
    bootstrap_samples: int = SANDBOX_BOOTSTRAP_SAMPLES,
    bootstrap_scheme: BootstrapScheme = DEFAULT_BOOTSTRAP_SCHEME,
    seed: int = SANDBOX_SEED,
    exit_tree: Mapping[str, float] | None = None,
) -> dict[str, Any]:
    """Run full v2 landmarked sandbox forecast with Dirichlet bootstrap and subject ARR fan."""
    prior = landmark_conditional_prior(landmark_month, horizon)
    prior_out = prior['outcome']
    prior_op = prior['operating']
    prior_clo = prior['closure']

    risk_set = [comp for comp in comps if float(comp['event_month']) > landmark_month]
    scored: list[dict[str, Any]] = []
    for comp in risk_set:
        pair = score_b2(subject_snapshot, comp_snapshot_at_landmark(comp, landmark_month))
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
    active = [
        (item['comp'], item['adjusted_similarity'] ** gamma) for item in top_pool if item['adjusted_similarity'] > 0.0
    ]
    active_comps = [pair[0] for pair in active]
    weights = [pair[1] for pair in active]

    n_eff = effective_sample_size(weights) if weights else 0.0
    max_similarity = max((item['adjusted_similarity'] for item in top_pool), default=0.0)

    def shrink_with_prior(
        cif: Mapping[str, float],
        eff_n: float,
        p_o: float,
        p_op: float,
        p_c: float,
    ) -> dict[str, float]:
        denom = eff_n + prior_strength
        out = (eff_n * cif['outcome'] + prior_strength * p_o) / denom if denom > 0 else cif['outcome']
        clo = (eff_n * cif['closure'] + prior_strength * p_c) / denom if denom > 0 else cif['closure']
        op = (eff_n * cif['operating'] + prior_strength * p_op) / denom if denom > 0 else max(0.0, 1.0 - out - clo)
        return apply_scenario_tilt({'outcome': out, 'closure': clo, 'operating': max(0.0, op)}, macro_regime)

    if active_comps:
        point_cif = weighted_cif_3state(active_comps, weights, horizon=horizon, landmark_month=landmark_month)
        state_estimates = shrink_with_prior(point_cif, n_eff, prior_out, prior_op, prior_clo)
    else:
        state_estimates = apply_scenario_tilt(
            {'outcome': prior_out, 'closure': prior_clo, 'operating': prior_op},
            macro_regime,
        )

    if bootstrap_samples > 0 and scored:
        rng = mulberry32(seed)
        replicates: dict[str, list[float]] = {'outcome': [], 'closure': [], 'operating': []}
        n_risk = len(scored)
        alphas = [
            dirichlet_concentration * prior_out,
            dirichlet_concentration * prior_op,
            dirichlet_concentration * prior_clo,
        ]
        for _ in range(bootstrap_samples):
            if bootstrap_scheme == 'resample_topk_dirichlet':
                drawn_ids = sorted(int(rng() * n_risk) for _ in range(n_risk))
                draw_top = [scored[idx] for idx in drawn_ids[:SANDBOX_TOP_K]]
                pi_b = sample_dirichlet(alphas, rng)
                draw_comps = [item['comp'] for item in draw_top if item['adjusted_similarity'] > 0.0]
                draw_weights = [
                    item['adjusted_similarity'] ** gamma for item in draw_top if item['adjusted_similarity'] > 0.0
                ]
            elif bootstrap_scheme in ('fixed_topk_bayesian', 'fixed_topk_bayesian_dirichlet'):
                draw_comps = active_comps
                draw_weights = [w * (-math.log(max(1e-12, 1.0 - rng()))) for w in weights]
                pi_b = (
                    sample_dirichlet(alphas, rng)
                    if bootstrap_scheme == 'fixed_topk_bayesian_dirichlet'
                    else [prior_out, prior_op, prior_clo]
                )
            else:
                raise ValueError(f'Unknown bootstrap_scheme: {bootstrap_scheme}')
            if draw_comps:
                draw_cif = weighted_cif_3state(draw_comps, draw_weights, horizon=horizon, landmark_month=landmark_month)
                rep = shrink_with_prior(
                    draw_cif,
                    effective_sample_size(draw_weights),
                    pi_b[0],
                    pi_b[1],
                    pi_b[2],
                )
            else:
                rep = apply_scenario_tilt(
                    {'outcome': pi_b[0], 'closure': pi_b[2], 'operating': pi_b[1]},
                    macro_regime,
                )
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
        state_intervals_90 = {k: (v, v) for k, v in state_estimates.items()}

    n_out_events = sum(
        1
        for item in top_pool
        if item['comp']['outcome_cause'] == 'outcome' and landmark_month < float(item['comp']['event_month']) <= horizon
    )
    n_clo_events = sum(
        1
        for item in top_pool
        if item['comp']['outcome_cause'] == 'closure' and landmark_month < float(item['comp']['event_month']) <= horizon
    )
    n_op_events = sum(
        1
        for item in top_pool
        if not (
            item['comp']['outcome_cause'] in ('outcome', 'closure') and float(item['comp']['event_month']) <= horizon
        )
    )
    prior_only_states: list[str] = []
    if n_out_events == 0:
        prior_only_states.append('series_a')
    if n_op_events == 0:
        prior_only_states.append('operating')
    if n_clo_events == 0:
        prior_only_states.append('closed')

    subj_arr_val = float(subject_arr_m) if subject_arr_m is not None else float(_FAN['min_arr_floor_m'])
    comps_selected, relaxed_named_comps = _select_primary_comps(top_pool, subj_arr_val, landmark_month, horizon)
    arr_fan = project_subject_arr_fan(subj_arr_val, landmark_month, top_pool, horizon=horizon, gamma=gamma)

    reasons: list[str] = []
    if len(risk_set) < SANDBOX_MIN_RISK_SET:
        reasons.append(
            f'Fewer than {SANDBOX_MIN_RISK_SET} historical comps survived past +{round_half_up(landmark_month)}m.'
        )
    if max_similarity < SANDBOX_MIN_MAX_SIMILARITY:
        reasons.append(
            f'Closest landmarked peer similarity is below {round_half_up(SANDBOX_MIN_MAX_SIMILARITY * 100)}% — profile sits outside historical support.'
        )
    if n_eff < SANDBOX_MIN_N_EFF:
        reasons.append(
            f'Effective peer sample size (n_eff = {n_eff:.1f}) is below {SANDBOX_MIN_N_EFF:.1f} — forecast relies on too few close peers.'
        )
    if relaxed_named_comps:
        reasons.append(
            f'Fewer than {SANDBOX_NAMED_COMP_MIN_COUNT} landmarked peers clear {round_half_up(SANDBOX_NAMED_COMP_MIN_SIMILARITY * 100)}% similarity.'
        )
    unsupported_events = [PRIOR_ONLY_EVENT_LABELS[s] for s in prior_only_states if s in PRIOR_ONLY_EVENT_LABELS]
    if unsupported_events:
        reasons.append(
            f'No close peer had a {" or ".join(unsupported_events)} event in '
            f'(+{round_half_up(landmark_month)}m, +{round_half_up(horizon)}m]; those odds come from the assumed prior alone.'
        )

    extrapolation_warning = {
        'active': len(reasons) > 0,
        'reasons': reasons,
        'max_similarity': max_similarity,
        'effective_sample_size': n_eff,
        'min_max_similarity': SANDBOX_MIN_MAX_SIMILARITY,
        'min_effective_sample_size': SANDBOX_MIN_N_EFF,
        'relaxed_named_comps': relaxed_named_comps,
    }
    conditional_moic = compute_conditional_moic(deal_terms, seed=seed, exit_tree=exit_tree)
    expected_moic = float(conditional_moic['mean'])
    signal, rationale, reason_codes = reserve_signal(
        state_estimates,
        conditional_moic,
        deal_terms,
        extrapolation_warning,
        prior_only_states,
    )

    return {
        'similarity_version': VERSION,
        'macro_regime': macro_regime,
        'landmark_month': float(landmark_month),
        'remaining_horizon_months': max(0.0, float(horizon) - float(landmark_month)),
        'horizon_months': float(horizon),
        'risk_set_count': len(risk_set),
        'base_rates': {'outcome': prior_out, 'operating': prior_op, 'closure': prior_clo},
        'effective_sample_size': n_eff,
        'max_similarity': max_similarity,
        'peer_count': len(top_pool),
        'prior_only_states': prior_only_states,
        'state_estimates': state_estimates,
        'state_intervals_90': state_intervals_90,
        'p_series_a_from_today': state_estimates['outcome'],
        'conditional_follow_on_moic': conditional_moic,
        'extrapolation_warning': extrapolation_warning,
        'conditional_moic_mean': expected_moic,
        'signal': signal,
        'signal_rationale': rationale,
        'reason_codes': reason_codes,
        'arr_fan': arr_fan,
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
                'top_kpi_matches': item['pair'].top_kpi_matches,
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
            parts.append(f'YoY {round_half_up(p_gr * 100)}% -> {round_half_up(c_gr * 100)}%')
    if 'ndr_pct' in prev_snap and 'ndr_pct' in curr_snap:
        p_ndr = float(prev_snap['ndr_pct'])
        c_ndr = float(curr_snap['ndr_pct'])
        if abs(c_ndr - p_ndr) >= 3:
            parts.append(f'NDR {round_half_up(p_ndr)}% -> {round_half_up(c_ndr)}%')
    return ', '.join(parts[:2]) if parts else 'Operating KPIs steady vs. prior quarter'


def compute_quarterly_drift(
    company: Mapping[str, Any],
    comps: Sequence[Mapping[str, Any]],
    *,
    macro_regime: MacroRegime = 'normal',
    curr_forecast: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Compute quarter-over-quarter shift in landmarked Series A+ odds, closure risk, and MOIC."""
    quarters = company.get('quarters', [])
    if len(quarters) < 2:
        return None
    prev_q = quarters[-2]
    curr_q = quarters[-1]
    deal_terms = company['deal_terms']
    curr_clock = float(company.get('current_month_on_clock', 0.0))
    prev_clock = max(0.0, curr_clock - 3.0)
    prev_forecast = forecast_sandbox_snapshot(
        prev_q['snapshot'],
        comps,
        deal_terms,
        landmark_month=prev_clock,
        subject_arr_m=float(prev_q.get('arr_m', 0.5)),
        macro_regime=macro_regime,
    )
    if curr_forecast is None:
        curr_forecast = forecast_sandbox_snapshot(
            curr_q['snapshot'],
            comps,
            deal_terms,
            landmark_month=curr_clock,
            subject_arr_m=float(curr_q.get('arr_m', 0.5)),
            macro_regime=macro_regime,
        )
    return {
        'previous_quarter': prev_q['quarter'],
        'current_quarter': curr_q['quarter'],
        'delta_outcome': curr_forecast['state_estimates']['outcome'] - prev_forecast['state_estimates']['outcome'],
        'delta_closure': curr_forecast['state_estimates']['closure'] - prev_forecast['state_estimates']['closure'],
        'delta_moic': curr_forecast['conditional_moic_mean'] - prev_forecast['conditional_moic_mean'],
        'driver_summary': _drift_driver(prev_q['snapshot'], curr_q['snapshot']),
    }


def require_entry_post_money_m(deal_terms: Mapping[str, Any]) -> float:
    """Require an explicit positive seed entry_post_money_m (never infer from next round)."""
    val = deal_terms.get('entry_post_money_m')
    if val is None or isinstance(val, bool) or not isinstance(val, (int, float)) or float(val) <= 0.0:
        raise ValueError('deal_terms.entry_post_money_m is required and must be positive')
    return float(val)


def _build_fund_trial_matrix(
    entries: Sequence[Mapping[str, Any]],
    trials: int,
    seed: int,
    overrides: Mapping[str, float | str] | None = None,
    deployment_rule: DeploymentRule | None = None,
) -> tuple[
    list[list[float]],
    list[list[float]],
    list[list[float]],
    list[list[float]],
    list[list[float]],
    list[list[bool]],
    DeploymentRule,
]:
    """Generate correlated Gaussian/Student-t copula + right-truncated Pareto trial payoffs."""
    ov = overrides or {}
    rule_raw = deployment_rule if deployment_rule is not None else ov.get('deployment_rule', DEFAULT_DEPLOYMENT_RULE)
    rule: DeploymentRule = 'bridge_at_landmark' if rule_raw == 'bridge_at_landmark' else 'deploy_at_a'
    rho = float(ov['rho']) if ov.get('rho') is not None else float(_MC['macro_correlation_rho'])
    sqrt_rho = math.sqrt(rho)
    sqrt_one_minus_rho = math.sqrt(1.0 - rho)
    t_df_raw = ov.get('t_copula_df')
    t_df = int(t_df_raw) if t_df_raw is not None else None
    if t_df is not None and (t_df < 2 or t_df % 2 != 0):
        raise ValueError(f't_copula_df must be an even integer >= 2, got {t_df}')
    alpha = float(ov['alpha']) if ov.get('alpha') is not None else float(_MC['pareto_alpha'])
    exit_cap_val = float(ov['exit_cap_val_m']) if ov.get('exit_cap_val_m') is not None else float(_MC['exit_cap_val_m'])
    exit_cap_mult = (
        float(ov['exit_cap_multiple']) if ov.get('exit_cap_multiple') is not None else float(_MC['exit_cap_multiple'])
    )
    d_seed_to_a = float(_MC['seed_to_series_a_dilution'])
    d_seed_op = float(_MC['seed_operating_dilution'])
    op_mult = float(_MC['operating_exit_multiple_on_entry'])
    op_sd = float(_MC['operating_exit_log_sd'])
    pre_clo_loss = float(_MC['pre_closure_bridge_loss_fraction'])
    op_bridge_frac = float(_MC['operating_bridge_deploy_fraction'])

    exit_tree = {'breakout': float(ov['breakout_prob'])} if ov.get('breakout_prob') is not None else None
    probs = resolve_exit_tree_probs(exit_tree)
    q_break = probs['breakout']
    q_modest = probs['modest_exit']
    floor_ratio = float(_ECON['breakout_floor_ratio_of_v_high'])
    modest_sd = float(_ECON['modest_exit_dispersion_log_sd'])
    modest_dil_factor = float(_ECON['modest_exit_dilution_factor'])
    y_break = float(_ECON['expected_years_to_exit_breakout'])
    y_modest = float(_ECON['expected_years_to_exit_modest'])
    time_sd = 0.22

    rng = mulberry32(seed)
    rng_time = mulberry32((seed ^ 0x51A7E3) & 0xFFFFFFFF)
    rng_copula = mulberry32((seed ^ 0x7C09A1) & 0xFFFFFFFF)
    n_companies = len(entries)
    seed_payoffs: list[list[float]] = []
    follow_mults: list[list[float]] = []
    call_fracs: list[list[float]] = []
    call_times: list[list[float]] = []
    exit_times: list[list[float]] = []
    realized_flags: list[list[bool]] = []

    precomputed: list[dict[str, float]] = []
    for entry in entries:
        terms = entry['company']['deal_terms']
        entry_post = require_entry_post_money_m(terms)
        initial_check = float(terms['initial_check_m'])
        next_post = max(0.1, float(terms['next_post_money_m']))
        d_post_a = min(0.95, max(0.0, float(terms['future_dilution'])))
        v_high = float(terms['v_high_m'])
        v_mid = float(terms['v_mid_m'])
        v_max = max(1e-3, min(exit_cap_val, next_post * exit_cap_mult))
        v_min = min(max(next_post * 1.25, v_high * floor_ratio), v_max / 1.05)
        landmark_yrs = float(entry['company'].get('current_month_on_clock', 0.0)) / 12.0
        states = entry['forecast']['state_estimates']
        precomputed.append(
            {
                'entry_post': entry_post,
                'seed_own': initial_check / entry_post,
                'next_post': next_post,
                'd_post_a': d_post_a,
                'v_min': v_min,
                'v_max': v_max,
                'v_mid': v_mid,
                'landmark_yrs': landmark_yrs,
                'p_out': float(states['outcome']),
                'p_op': float(states['operating']),
            }
        )

    for _ in range(trials):
        z_macro = sample_standard_normal(rng)
        t_scale = math.sqrt((2.0 * sample_gamma(t_df / 2.0, rng_copula)) / t_df) if t_df is not None else 1.0
        row_seed: list[float] = [0.0] * n_companies
        row_follow: list[float] = [0.0] * n_companies
        row_call_frac: list[float] = [0.0] * n_companies
        row_call_time: list[float] = [0.0] * n_companies
        row_exit_time: list[float] = [10.0] * n_companies
        row_realized: list[bool] = [False] * n_companies
        for idx in range(n_companies):
            spec = precomputed[idx]
            eps = sample_standard_normal(rng)
            u_exit = rng()
            u_tail = rng()
            z_op = sample_standard_normal(rng)
            z_time = sample_standard_normal(rng_time)
            latent = sqrt_rho * z_macro + sqrt_one_minus_rho * eps
            u_corr = 1.0 - (student_t_cdf(latent / t_scale, t_df) if t_df is not None else normal_cdf(latent))
            l_yrs = spec['landmark_yrs']

            if u_corr < spec['p_out']:
                t_call = max(0.25, l_yrs) if rule == 'bridge_at_landmark' else max(0.5, l_yrs + 0.75)
                row_call_frac[idx] = 1.0
                row_call_time[idx] = t_call
                if u_exit < q_break:
                    exit_val = sample_truncated_pareto(u_tail, alpha, spec['v_min'], spec['v_max'])
                    dil_eff = spec['d_post_a']
                    raw_t = t_call + y_break * math.exp(time_sd * z_time - 0.5 * time_sd * time_sd)
                    row_exit_time[idx] = min(12.0, max(t_call + 2.0, raw_t))
                    row_realized[idx] = True
                elif u_exit < q_break + q_modest:
                    exit_val = spec['v_mid'] * math.exp(modest_sd * z_op - 0.5 * modest_sd * modest_sd)
                    dil_eff = spec['d_post_a'] * modest_dil_factor
                    raw_t = t_call + y_modest * math.exp(time_sd * z_time - 0.5 * time_sd * time_sd)
                    row_exit_time[idx] = min(10.0, max(t_call + 1.5, raw_t))
                    row_realized[idx] = True
                else:
                    exit_val = 0.0
                    dil_eff = spec['d_post_a']
                    row_exit_time[idx] = min(10.0, t_call + 2.0)
                    row_realized[idx] = False
                row_seed[idx] = spec['seed_own'] * (1.0 - d_seed_to_a) * (1.0 - dil_eff) * exit_val
                row_follow[idx] = ((1.0 - dil_eff) * exit_val) / spec['next_post']
            elif u_corr < spec['p_out'] + spec['p_op']:
                op_val = spec['entry_post'] * op_mult * math.exp(op_sd * z_op - 0.5 * op_sd * op_sd)
                row_seed[idx] = spec['seed_own'] * (1.0 - d_seed_op) * op_val
                if rule == 'bridge_at_landmark':
                    row_follow[idx] = op_val / spec['entry_post']
                    row_call_frac[idx] = 1.0
                    row_call_time[idx] = max(0.25, l_yrs)
                else:
                    row_follow[idx] = op_bridge_frac * (op_val / spec['entry_post']) + (1.0 - op_bridge_frac)
                    row_call_frac[idx] = op_bridge_frac
                    row_call_time[idx] = max(0.5, l_yrs + 0.5)
                row_exit_time[idx] = 10.0
                row_realized[idx] = False
            else:
                row_seed[idx] = 0.0
                if rule == 'bridge_at_landmark':
                    row_follow[idx] = 0.0
                    row_call_frac[idx] = 1.0
                    row_call_time[idx] = max(0.25, l_yrs)
                else:
                    row_follow[idx] = 1.0 - pre_clo_loss
                    row_call_frac[idx] = pre_clo_loss
                    row_call_time[idx] = max(0.25, l_yrs + 0.25)
                row_exit_time[idx] = min(10.0, row_call_time[idx] + 1.0)
                row_realized[idx] = False
        seed_payoffs.append(row_seed)
        follow_mults.append(row_follow)
        call_fracs.append(row_call_frac)
        call_times.append(row_call_time)
        exit_times.append(row_exit_time)
        realized_flags.append(row_realized)
    return seed_payoffs, follow_mults, call_fracs, call_times, exit_times, realized_flags, rule


def _evaluate_fund_matrix(
    entries: Sequence[Mapping[str, Any]],
    allocations: Mapping[str, float],
    seed_payoffs: Sequence[Sequence[float]],
    follow_mults: Sequence[Sequence[float]],
    *,
    reserve_pool_m: float,
    hurdle_tvpi: float,
    downside_tvpi: float,
    include_bins: bool,
    call_fracs: Sequence[Sequence[float]] | None = None,
    call_times: Sequence[Sequence[float]] | None = None,
    exit_times: Sequence[Sequence[float]] | None = None,
    realized_flags: Sequence[Sequence[bool]] | None = None,
    deployment_rule: DeploymentRule = DEFAULT_DEPLOYMENT_RULE,
) -> dict[str, Any]:
    trials = len(seed_payoffs)
    initial_checks = [float(entry['company']['deal_terms']['initial_check_m']) for entry in entries]
    total_initial_m = math.fsum(initial_checks)
    total_allocated_m = 0.0
    normalized_alloc: list[float] = []
    for entry in entries:
        cid = str(entry['company']['company_id'])
        requested = max(0.0, float(allocations.get(cid, 0.0)))
        granted = min(requested, max(0.0, reserve_pool_m - total_allocated_m))
        total_allocated_m += granted
        normalized_alloc.append(granted)
    unallocated_cash_m = max(0.0, reserve_pool_m - total_allocated_m)
    total_committed_m = max(0.1, total_initial_m + reserve_pool_m)

    bin_count = int(_MC['histogram_bin_count'])
    bin_width = float(_MC['histogram_bin_width'])
    counts = [0] * bin_count
    tvpis: list[float] = []
    dpis: list[float] = []
    irrs: list[float] = []
    sum_tvpi = 0.0
    sum_dpi = 0.0
    sum_irr = 0.0
    hurdle_hits = 0
    downside_hits = 0
    n_companies = len(entries)
    compute_cf = (
        call_fracs is not None and call_times is not None and exit_times is not None and realized_flags is not None
    )

    for t in range(trials):
        s_row = seed_payoffs[t]
        f_row = follow_mults[t]
        proceeds = unallocated_cash_m
        realized_proceeds = 0.0
        cfs: list[tuple[float, float]] = [(0.0, -total_initial_m)] if compute_cf else []
        for idx in range(n_companies):
            alloc = normalized_alloc[idx]
            gross = s_row[idx] + alloc * f_row[idx]
            proceeds += gross
            if compute_cf:
                assert call_fracs is not None
                assert call_times is not None
                assert exit_times is not None
                assert realized_flags is not None
                cf_frac = call_fracs[t][idx]
                t_call = call_times[t][idx]
                t_exit = exit_times[t][idx]
                is_real = realized_flags[t][idx]
                called_amt = alloc * cf_frac
                if called_amt > 0.0:
                    cfs.append((t_call, -called_amt))
                if is_real:
                    realized_proceeds += gross
                    if gross > 0.0:
                        cfs.append((t_exit, gross))
                else:
                    uncalled_refund = alloc * (1.0 - cf_frac)
                    terminal_nav = max(0.0, gross - uncalled_refund)
                    if terminal_nav > 0.0:
                        cfs.append((t_exit, terminal_nav))
        tvpi = proceeds / total_committed_m
        tvpis.append(tvpi)
        sum_tvpi += tvpi
        if compute_cf:
            dpi = realized_proceeds / total_committed_m
            irr = solve_irr(cfs)
            dpis.append(dpi)
            irrs.append(irr)
            sum_dpi += dpi
            sum_irr += irr
        if tvpi >= hurdle_tvpi:
            hurdle_hits += 1
        if tvpi < downside_tvpi:
            downside_hits += 1
        if include_bins:
            bin_idx = min(bin_count - 1, max(0, int(math.floor(tvpi / bin_width))))
            counts[bin_idx] += 1

    tvpis.sort()
    dpis.sort()
    irrs.sort()
    tail_count = max(1, int(math.floor(0.10 * len(tvpis)))) if tvpis else 0
    cvar_10_tvpi = math.fsum(tvpis[:tail_count]) / tail_count if tail_count else 0.0
    bins = []
    if include_bins:
        for idx, count in enumerate(counts):
            start = round(idx * bin_width, 1)
            end = round((idx + 1) * bin_width, 1)
            label = f'{start:.1f}x+' if idx == bin_count - 1 else f'{start:.1f}–{end:.1f}x'
            bins.append(
                {'start': start, 'end': end, 'label': label, 'count': count, 'pct': count / trials if trials else 0.0}
            )

    return {
        'trials': trials,
        'deployment_rule': deployment_rule,
        'total_initial_m': total_initial_m,
        'reserve_pool_m': reserve_pool_m,
        'total_allocated_m': total_allocated_m,
        'unallocated_cash_m': unallocated_cash_m,
        'total_committed_m': total_committed_m,
        'expected_tvpi': sum_tvpi / trials if trials else 0.0,
        'p10_tvpi': percentile(tvpis, 0.10) if tvpis else 0.0,
        'p50_tvpi': percentile(tvpis, 0.50) if tvpis else 0.0,
        'p90_tvpi': percentile(tvpis, 0.90) if tvpis else 0.0,
        'cvar_10_tvpi': cvar_10_tvpi,
        'expected_irr': sum_irr / len(irrs) if irrs else 0.0,
        'p10_irr': percentile(irrs, 0.10) if irrs else 0.0,
        'p50_irr': percentile(irrs, 0.50) if irrs else 0.0,
        'p90_irr': percentile(irrs, 0.90) if irrs else 0.0,
        'expected_dpi': sum_dpi / len(dpis) if dpis else 0.0,
        'p50_dpi': percentile(dpis, 0.50) if dpis else 0.0,
        'prob_lt_1x': downside_hits / trials if trials else 0.0,
        'prob_gte_3x': hurdle_hits / trials if trials else 0.0,
        'bins': bins,
    }


def simulate_fund_tvpi(
    entries: Sequence[Mapping[str, Any]],
    allocations: Mapping[str, float],
    *,
    trials: int = FUND_MONTE_CARLO_TRIALS,
    seed: int = FUND_MONTE_CARLO_SEED,
    reserve_pool_m: float = FUND_RESERVE_POOL_M,
    hurdle_tvpi: float = FUND_HURDLE_TVPI,
    downside_tvpi: float = FUND_DOWNSIDE_TVPI,
    overrides: Mapping[str, float | str] | None = None,
    deployment_rule: DeploymentRule | None = None,
    include_bins: bool = True,
) -> dict[str, Any]:
    """Run correlated right-truncated Pareto fund Monte Carlo simulation."""
    seed_payoffs, follow_mults, call_fracs, call_times, exit_times, realized_flags, rule = _build_fund_trial_matrix(
        entries, trials, seed, overrides=overrides, deployment_rule=deployment_rule
    )
    return _evaluate_fund_matrix(
        entries,
        allocations,
        seed_payoffs,
        follow_mults,
        reserve_pool_m=reserve_pool_m,
        hurdle_tvpi=hurdle_tvpi,
        downside_tvpi=downside_tvpi,
        include_bins=include_bins,
        call_fracs=call_fracs,
        call_times=call_times,
        exit_times=exit_times,
        realized_flags=realized_flags,
        deployment_rule=rule,
    )


FUND_SENSITIVITY_SPECS: tuple[dict[str, Any], ...] = (
    {
        'id': 'breakout',
        'label': 'Post-A breakout share',
        'low_label': '26%',
        'high_label': '46%',
        'base_label': '36%',
        'low': {'breakout_prob': 0.26},
        'high': {'breakout_prob': 0.46},
    },
    {
        'id': 'alpha',
        'label': 'Pareto tail shape (α)',
        'low_label': '1.80 (lighter)',
        'high_label': '1.20 (heavier)',
        'base_label': '1.45',
        'low': {'alpha': 1.8},
        'high': {'alpha': 1.2},
    },
    {
        'id': 'cap',
        'label': 'Exit valuation cap',
        'low_label': '$2.5B / 50x',
        'high_label': '$10B / 200x',
        'base_label': '$5B / 100x',
        'low': {'exit_cap_val_m': 2500.0, 'exit_cap_multiple': 50.0},
        'high': {'exit_cap_val_m': 10000.0, 'exit_cap_multiple': 200.0},
    },
    {
        'id': 'rho',
        'label': 'Cross-deal correlation (ρ)',
        'low_label': '0.00',
        'high_label': '0.50',
        'base_label': '0.35',
        'low': {'rho': 0.0},
        'high': {'rho': 0.5},
    },
    {
        'id': 'copula_df',
        'label': 'Copula tail (Student-t ν)',
        'low_label': 'ν = 4 (heavy tails)',
        'high_label': 'ν = 12 (moderate)',
        'base_label': 'Gaussian (ν = ∞)',
        'low': {'t_copula_df': 4.0},
        'high': {'t_copula_df': 12.0},
    },
)


def compute_fund_sensitivity(
    entries: Sequence[Mapping[str, Any]],
    allocations: Mapping[str, float],
    *,
    trials: int = min(800, FUND_MONTE_CARLO_TRIALS),
    seed: int = FUND_MONTE_CARLO_SEED,
    deployment_rule: DeploymentRule = DEFAULT_DEPLOYMENT_RULE,
) -> list[dict[str, Any]]:
    """One-at-a-time sensitivity tornado calling the shared fund Monte Carlo engine."""
    base = simulate_fund_tvpi(
        entries, allocations, trials=trials, seed=seed, deployment_rule=deployment_rule, include_bins=False
    )
    base_tvpi = float(base['p50_tvpi'])
    base_downside = float(base['prob_lt_1x'])
    rows: list[dict[str, Any]] = []
    for spec in FUND_SENSITIVITY_SPECS:
        low_res = simulate_fund_tvpi(
            entries,
            allocations,
            trials=trials,
            seed=seed,
            overrides=spec['low'],
            deployment_rule=deployment_rule,
            include_bins=False,
        )
        high_res = simulate_fund_tvpi(
            entries,
            allocations,
            trials=trials,
            seed=seed,
            overrides=spec['high'],
            deployment_rule=deployment_rule,
            include_bins=False,
        )
        low_tvpi = float(low_res['p50_tvpi'])
        high_tvpi = float(high_res['p50_tvpi'])
        rows.append(
            {
                'id': spec['id'],
                'label': spec['label'],
                'low_label': spec['low_label'],
                'high_label': spec['high_label'],
                'base_label': spec['base_label'],
                'low_tvpi': low_tvpi,
                'high_tvpi': high_tvpi,
                'base_tvpi': base_tvpi,
                'low_downside': float(low_res['prob_lt_1x']),
                'high_downside': float(high_res['prob_lt_1x']),
                'base_downside': base_downside,
                'spread': max(abs(high_tvpi - low_tvpi), abs(high_tvpi - base_tvpi), abs(low_tvpi - base_tvpi)),
            }
        )
    rows.sort(key=lambda row: (-row['spread'], row['id']))
    return rows


FUND_OOS_SEED_COUNT = 10
_OOS_METRICS = ('expected_tvpi', 'prob_gte_3x', 'prob_lt_1x', 'cvar_10_tvpi')


def _mean_se(values: Sequence[float]) -> tuple[float, float]:
    n = len(values)
    if n == 0:
        return 0.0, 0.0
    mean = math.fsum(values) / n
    if n == 1:
        return mean, 0.0
    var = math.fsum((v - mean) ** 2 for v in values) / (n - 1)
    return mean, math.sqrt(var / n)


def _summarize_oos(runs: Sequence[Mapping[str, float]]) -> dict[str, float]:
    out: dict[str, float] = {}
    for metric in _OOS_METRICS:
        mean, se = _mean_se([float(run[metric]) for run in runs])
        out[metric] = mean
        out[f'{metric}_se'] = se
    return out


def evaluate_optimizer_oos(
    entries: Sequence[Mapping[str, Any]],
    optimal_alloc: Mapping[str, float],
    pro_rata_alloc: Mapping[str, float],
    naive_alloc: Mapping[str, float],
    *,
    train_seed: int = FUND_MONTE_CARLO_SEED,
    eval_seeds: Sequence[int] | None = None,
    trials: int = FUND_MONTE_CARLO_TRIALS,
    reserve_pool_m: float = FUND_RESERVE_POOL_M,
    hurdle_tvpi: float = FUND_HURDLE_TVPI,
    downside_tvpi: float = FUND_DOWNSIDE_TVPI,
    deployment_rule: DeploymentRule = DEFAULT_DEPLOYMENT_RULE,
) -> dict[str, Any]:
    """Evaluate allocations on fresh out-of-sample seeds paired with common random numbers."""
    seeds = (
        [int(s) for s in eval_seeds]
        if eval_seeds is not None
        else [int(train_seed) + i for i in range(1, FUND_OOS_SEED_COUNT + 1)]
    )
    alloc_map = {
        'optimal_crn': optimal_alloc,
        'equal_pro_rata': pro_rata_alloc,
        'naive_top_odds': naive_alloc,
    }
    runs: dict[str, list[dict[str, float]]] = {name: [] for name in alloc_map}
    for seed in seeds:
        seed_payoffs, follow_mults, *_ = _build_fund_trial_matrix(
            entries, trials, seed, deployment_rule=deployment_rule
        )
        for name, alloc in alloc_map.items():
            sim = _evaluate_fund_matrix(
                entries,
                alloc,
                seed_payoffs,
                follow_mults,
                reserve_pool_m=reserve_pool_m,
                hurdle_tvpi=hurdle_tvpi,
                downside_tvpi=downside_tvpi,
                include_bins=False,
                deployment_rule=deployment_rule,
            )
            runs[name].append({metric: float(sim[metric]) for metric in _OOS_METRICS})

    def paired_lift(base_name: str) -> dict[str, float]:
        diffs = [
            {metric: runs['optimal_crn'][i][metric] - runs[base_name][i][metric] for metric in _OOS_METRICS}
            for i in range(len(seeds))
        ]
        return _summarize_oos(diffs)

    return {
        'train_seed': int(train_seed),
        'eval_seeds': seeds,
        'trials_per_seed': int(trials),
        'strategies': {name: _summarize_oos(items) for name, items in runs.items()},
        'lift_vs_pro_rata': paired_lift('equal_pro_rata'),
        'lift_vs_naive': paired_lift('naive_top_odds'),
    }


def equal_pro_rata_allocations(
    entries: Sequence[Mapping[str, Any]],
    reserve_pool_m: float = FUND_RESERVE_POOL_M,
    max_per_company_m: float = FUND_MAX_PER_COMPANY_M,
) -> dict[str, float]:
    """Equal split of reserve pool across portfolio companies up to per-company cap."""
    if not entries:
        return {}
    per_company = min(max_per_company_m, reserve_pool_m / len(entries))
    rounded = round(per_company * 100.0) / 100.0
    return {str(entry['company']['company_id']): rounded for entry in entries}


def naive_top_odds_allocations(
    entries: Sequence[Mapping[str, Any]],
    reserve_pool_m: float = FUND_RESERVE_POOL_M,
    max_per_company_m: float = FUND_MAX_PER_COMPANY_M,
    step_m: float = FUND_ALLOC_STEP_M,
) -> dict[str, float]:
    """Benchmark allocator that ranks purely by Series A probability, ignoring valuation."""
    allocations = {str(entry['company']['company_id']): 0.0 for entry in entries}
    ordered = sorted(
        entries,
        key=lambda e: (-float(e['forecast']['state_estimates']['outcome']), str(e['company']['company_id'])),
    )
    remaining = reserve_pool_m
    for entry in ordered:
        cid = str(entry['company']['company_id'])
        while remaining >= step_m - 1e-9 and allocations[cid] + step_m <= max_per_company_m + 1e-9:
            allocations[cid] = round((allocations[cid] + step_m) * 100.0) / 100.0
            remaining = round((remaining - step_m) * 100.0) / 100.0
    return allocations


def optimize_reserves(
    entries: Sequence[Mapping[str, Any]],
    reserve_pool_m: float = FUND_RESERVE_POOL_M,
    max_per_company_m: float = FUND_MAX_PER_COMPANY_M,
    step_m: float = FUND_ALLOC_STEP_M,
    *,
    trials: int = FUND_MONTE_CARLO_TRIALS,
    seed: int = FUND_MONTE_CARLO_SEED,
    hurdle_tvpi: float = FUND_HURDLE_TVPI,
    downside_tvpi: float = FUND_DOWNSIDE_TVPI,
    max_downside_prob_guardrail: float = float(_MC['max_downside_prob_guardrail']),
    deployment_rule: DeploymentRule = DEFAULT_DEPLOYMENT_RULE,
) -> dict[str, float]:
    """Non-circular CRN optimizer maximizing P(TVPI >= 3.0x) subject to P(TVPI < 1.0x) guardrail."""
    allocations = {str(entry['company']['company_id']): 0.0 for entry in entries}
    if not entries or reserve_pool_m <= 0.0:
        return allocations
    seed_payoffs, follow_mults, *_ = _build_fund_trial_matrix(entries, trials, seed, deployment_rule=deployment_rule)

    def score_alloc(cand: Mapping[str, float]) -> tuple[int, float, float, float]:
        res = _evaluate_fund_matrix(
            entries,
            cand,
            seed_payoffs,
            follow_mults,
            reserve_pool_m=reserve_pool_m,
            hurdle_tvpi=hurdle_tvpi,
            downside_tvpi=downside_tvpi,
            include_bins=False,
            deployment_rule=deployment_rule,
        )
        in_guardrail = 1 if res['prob_lt_1x'] <= max_downside_prob_guardrail + 1e-12 else 0
        return (in_guardrail, float(res['prob_gte_3x']), float(res['expected_tvpi']), -float(res['prob_lt_1x']))

    cids = sorted(allocations.keys())
    remaining = reserve_pool_m
    current_score = score_alloc(allocations)
    while remaining >= step_m - 1e-9:
        best_cid: str | None = None
        best_score = current_score
        for cid in cids:
            if allocations[cid] + step_m > max_per_company_m + 1e-9:
                continue
            cand = dict(allocations)
            cand[cid] = round((cand[cid] + step_m) * 100.0) / 100.0
            cand_score = score_alloc(cand)
            if cand_score > best_score:
                best_score = cand_score
                best_cid = cid
        if best_cid is None:
            break
        allocations[best_cid] = round((allocations[best_cid] + step_m) * 100.0) / 100.0
        remaining = round((remaining - step_m) * 100.0) / 100.0
        current_score = best_score

    # Pairwise CRN swap refinement over the exact 2,000 trial matrix.
    improved = True
    while improved:
        improved = False
        best_swap: tuple[str, str] | None = None
        best_score = current_score
        for src in cids:
            if allocations[src] < step_m - 1e-9:
                continue
            for dst in cids:
                if src == dst or allocations[dst] + step_m > max_per_company_m + 1e-9:
                    continue
                cand = dict(allocations)
                cand[src] = round((cand[src] - step_m) * 100.0) / 100.0
                cand[dst] = round((cand[dst] + step_m) * 100.0) / 100.0
                cand_score = score_alloc(cand)
                if cand_score > best_score:
                    best_score = cand_score
                    best_swap = (src, dst)
        if best_swap is not None:
            src, dst = best_swap
            allocations[src] = round((allocations[src] - step_m) * 100.0) / 100.0
            allocations[dst] = round((allocations[dst] + step_m) * 100.0) / 100.0
            current_score = best_score
            improved = True
    return allocations


def _to_cause(raw: Any) -> Cause:
    if raw == 'outcome':
        return 'outcome'
    if raw == 'closure':
        return 'closure'
    if raw == 'exit':
        return 'exit'
    if raw == 'censored':
        return 'censored'
    raise ValueError(f'Unknown follow-up cause: {raw!r}')


def compute_loo_backtest(comps: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Leave-one-out calibration metrics (ROC-AUC, IPCW Brier Skill Score, 80% ARR fan coverage)."""
    dummy_terms = {
        'initial_check_m': 0.75,
        'entry_post_money_m': 6.0,
        'follow_on_check_m': 1.5,
        'next_post_money_m': 18.0,
        'future_dilution': 0.28,
        'v_high_m': 45.0,
        'v_mid_m': 14.0,
    }
    labels: list[int] = []
    preds: list[float] = []
    outcomes: list[SurvivalOutcome] = []
    for idx, comp in enumerate(comps):
        train = [c for j, c in enumerate(comps) if j != idx]
        fc = forecast_sandbox_snapshot(
            comp_snapshot_at_landmark(comp, 0.0),
            train,
            dummy_terms,
            landmark_month=0.0,
            subject_arr_m=float(comp['trajectory'][0]['arr_m']) if comp.get('trajectory') else 0.3,
            bootstrap_samples=0,
        )
        cause = _to_cause(comp['outcome_cause'])
        labels.append(1 if cause == 'outcome' else 0)
        preds.append(float(fc['state_estimates']['outcome']))
        outcomes.append(
            SurvivalOutcome(
                duration=float(comp['event_month']),
                cause=cause,
                company_id=str(comp.get('company_id', '')),
            )
        )

    pos = [p for y, p in zip(labels, preds, strict=True) if y == 1]
    neg = [p for y, p in zip(labels, preds, strict=True) if y == 0]
    if pos and neg:
        concordant = 0.0
        for p_pos in pos:
            for p_neg in neg:
                if p_pos > p_neg:
                    concordant += 1.0
                elif p_pos == p_neg:
                    concordant += 0.5
        roc_auc = concordant / (len(pos) * len(neg))
    else:
        roc_auc = 0.5

    n = len(labels)
    base_rate = sum(labels) / n if n else 0.0
    censoring_km = fit_censoring_km(outcomes)
    loo_base_preds = loo_base_rate_predictions(outcomes, horizon=SANDBOX_HORIZON)
    model_brier = ipcw_brier_score(preds, outcomes, horizon=SANDBOX_HORIZON, censoring_km=censoring_km)
    base_brier = ipcw_brier_score(loo_base_preds, outcomes, horizon=SANDBOX_HORIZON, censoring_km=censoring_km)
    brier_model = model_brier.brier
    brier_base = base_brier.brier
    bss = 1.0 - (brier_model / brier_base) if brier_base > 0.0 else 0.0

    # 80% ARR fan coverage evaluated at landmark_month = 12.0 for surviving comps.
    arr_covered = 0
    arr_evaluated = 0
    landmark = 12.0
    horizon = SANDBOX_HORIZON
    for idx, comp in enumerate(comps):
        if float(comp['event_month']) <= landmark:
            continue
        train = [c for j, c in enumerate(comps) if j != idx and float(c['event_month']) > landmark]
        if not train:
            continue
        fc = forecast_sandbox_snapshot(
            comp_snapshot_at_landmark(comp, landmark),
            train,
            dummy_terms,
            landmark_month=landmark,
            subject_arr_m=interpolate_arr(comp['trajectory'], landmark),
            horizon=horizon,
            bootstrap_samples=0,
        )
        m36_point = fc['arr_fan']['points'][-1]
        actual_m36 = interpolate_arr(comp['trajectory'], horizon)
        arr_evaluated += 1
        if m36_point['p10'] <= actual_m36 <= m36_point['p90']:
            arr_covered += 1

    return {
        'evaluated_n': n,
        'series_a_count': len(pos),
        'cohort_series_a_rate': base_rate,
        'loo_roc_auc': roc_auc,
        'loo_brier_model': brier_model,
        'loo_brier_base': brier_base,
        'loo_brier_skill': bss,
        'arr_fan_evaluated_n': arr_evaluated,
        'arr_fan_80_coverage': arr_covered / arr_evaluated if arr_evaluated else 0.0,
    }


@lru_cache(maxsize=2)
def load_sandbox_dataset(path: Path = SANDBOX_DATA_PATH) -> dict[str, Any]:
    """Load the curated Portfolio Sandbox dataset from disk."""
    return json.loads(path.read_text(encoding='utf-8'))


def load_sandbox_recovery_summary(path: Path = SANDBOX_RECOVERY_PATH) -> dict[str, Any]:
    """Load the compact parameter-recovery summary displayed in the Sandbox UI."""
    raw = json.loads(path.read_text(encoding='utf-8'))
    return {
        'seed': int(raw['seed']),
        'replicates': int(raw['replicates']),
        'bootstrap_samples': int(raw['bootstrap_samples']),
        'horizon_months': int(raw['horizon_months']),
        'chosen_bootstrap_scheme': str(raw['chosen_bootstrap_scheme']),
        'n32_highlights': raw['n32_highlights'],
    }


@lru_cache(maxsize=2)
def sandbox_payload(path: Path = SANDBOX_DATA_PATH) -> dict[str, Any]:
    """Return the Portfolio Sandbox dataset, baseline v2 forecasts, LOO metrics, and fund benchmarks."""
    dataset = load_sandbox_dataset(path)
    comps = dataset['historical_comps']
    forecasts: dict[str, Any] = {}
    entries: list[dict[str, Any]] = []
    for company in dataset['portfolio']:
        latest = company['quarters'][-1]
        landmark = float(company.get('current_month_on_clock', 0.0))
        arr_m = float(latest.get('arr_m', 0.5))
        forecast = forecast_sandbox_snapshot(
            latest['snapshot'],
            comps,
            company['deal_terms'],
            landmark_month=landmark,
            subject_arr_m=arr_m,
            macro_regime='normal',
        )
        drift = compute_quarterly_drift(
            company,
            comps,
            macro_regime='normal',
            curr_forecast=forecast,
        )
        full_fc = {**forecast, 'quarterly_drift': drift}
        forecasts[company['company_id']] = full_fc
        entries.append({'company': company, 'forecast': full_fc})

    opt_alloc = optimize_reserves(entries)
    pro_rata_alloc = equal_pro_rata_allocations(entries)
    naive_alloc = naive_top_odds_allocations(entries)

    return {
        'sandbox': True,
        'label': dataset['label'],
        'similarity_version': VERSION,
        'params_version': VERSION,
        'horizon_months': dataset['horizon_months'],
        'base_rates': dict(SANDBOX_PRIOR_RATES),
        'portfolio': dataset['portfolio'],
        'historical_comps': comps,
        'forecasts': forecasts,
        'backtest_metrics': compute_loo_backtest(comps),
        'recovery_summary': load_sandbox_recovery_summary(),
        'fund_benchmarks': {
            'optimal_crn': {
                'allocations': opt_alloc,
                'simulation': simulate_fund_tvpi(entries, opt_alloc),
            },
            'equal_pro_rata': {
                'allocations': pro_rata_alloc,
                'simulation': simulate_fund_tvpi(entries, pro_rata_alloc),
            },
            'naive_top_odds': {
                'allocations': naive_alloc,
                'simulation': simulate_fund_tvpi(entries, naive_alloc),
            },
        },
        'optimizer_oos': evaluate_optimizer_oos(entries, opt_alloc, pro_rata_alloc, naive_alloc),
    }
