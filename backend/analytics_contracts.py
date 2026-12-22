"""Wire contracts for the four analytics views."""

from typing import Literal

from pydantic import BaseModel, HttpUrl, field_validator

from .backtest_contracts import BacktestEvent, BacktestField, BacktestReviewMetadata, BacktestSource, BacktestThresholds
from .precedent_contracts import DimensionScore
from .precedent_similarity_general import FieldValue
from .reference_pool import Status
from .workbench_gates import WorkbenchGates


class Provisional(BaseModel):
    provisional: Literal[True]
    label: str


class AnalyticsCompany(BaseModel):
    company_id: str
    name: str
    sector: str
    sector_group: str
    entry: BacktestEvent
    start: str
    end: str
    year: int
    horizon: str


class HeatmapFact(BaseModel):
    name: str
    value: FieldValue
    review_state: Literal['proposed', 'confirmed', 'rejected', 'disputed', 'ai_adjudicated']
    second_reading_matched: bool
    reviewed_by: str | None
    reviewed_on: str | None
    source: BacktestSource


class AnalyticsHistory(BaseModel):
    events: list[BacktestEvent]
    fields: dict[str, HeatmapFact]
    status: Status
    outcome_event_id: str | None
    status_clock: list[tuple[str, Status, str | None]]


class AnalyticsCohort(Provisional):
    audit_date: str
    candidate_records: int
    fields: list[str]
    subjects: list[str]
    companies: list[AnalyticsCompany]
    reveal: dict[str, AnalyticsHistory]
    gates: WorkbenchGates
    preview_peers: int
    strict_gate_passed: bool
    input_sha256: dict[str, str]


class AnalyticsPeer(BaseModel):
    company_id: str
    similarity: float | None
    coverage: float
    product_customer: float | None
    shared_fields: int
    field_scores: dict[str, float]
    dimensions: list[DimensionScore]
    qualifies: bool
    failed_bars: list[str]


class ChangedRole(BaseModel):
    recorded: list[str]
    scenario: list[str]


class AnalyticsScenario(Provisional):
    company_id: str
    cutoff: str
    scenario: bool
    similarity_version: str
    thresholds: BacktestThresholds
    overrides: dict[str, FieldValue]
    qualifying_count: int
    peers: list[AnalyticsPeer]
    roles: dict[str, list[str]]
    changed_roles: dict[str, ChangedRole]


class PresetScenario(BaseModel):
    id: str
    name: str
    result: AnalyticsScenario


class ScorerDimension(BaseModel):
    name: str
    weight: float
    fields: list[str]


class ScorerVocabulary(BaseModel):
    nodes: dict[str, str | None]
    flat: bool
    aliases: dict[str, str]


class ScorerPeer(BaseModel):
    values: dict[str, FieldValue]
    rank: int | None


class ScorerInput(BaseModel):
    dimensions: list[ScorerDimension]
    vocabulary: dict[str, ScorerVocabulary]
    bands: list[str]
    stop: list[str]
    inflections: dict[str, str]
    options: dict[str, list[str]]
    subject: dict[str, FieldValue]
    peers: dict[str, ScorerPeer]


class AnalyticsReviewReveal(BaseModel):
    evidence_reviews: list[BacktestReviewMetadata]


class AnalyticsProfile(Provisional):
    company_id: str
    cutoff: str
    input_sha256: dict[str, str]
    fields: list[BacktestField]
    covered_peer_ids: list[str]
    peer_facts: dict[str, list[BacktestField]]
    reveal: AnalyticsReviewReveal
    recorded: AnalyticsScenario
    presets: list[PresetScenario]
    scorer: ScorerInput


class WeightPerturbation(BaseModel):
    dimension: str
    delta: float
    weights: dict[str, float]
    ranks: list[list[str]]
    roles: dict[str, list[str]]
    changed_roles: list[str]


class BoundaryTie(BaseModel):
    companies: list[str]
    draws: int


class AnalyticsRobustness(Provisional):
    company_id: str
    cutoff: str
    similarity_version: str
    input_sha256: dict[str, str]
    draws: int
    seed: int
    baseline_ranks: list[list[str]]
    membership: dict[str, int]
    ranges: dict[str, dict[str, tuple[float, float]]]
    perturbations: list[WeightPerturbation]
    boundary_ties: list[BoundaryTie]


class SyntheticCurvePoint(BaseModel):
    month: int
    cause: str
    value: float


class SyntheticInterval(BaseModel):
    label: str
    n: int
    value: float
    lower: float
    upper: float


class SyntheticCalibration(BaseModel):
    group: int
    estimate: float
    observed: float
    held_out_n: int


class SyntheticEstimate(BaseModel):
    incidences: dict[str, float]
    shrunk_outcome: float
    interval_90: tuple[float, float]
    effective_sample_size: float
    horizon: float


class SyntheticSkill(BaseModel):
    brier_model: float
    brier_base_rate: float
    brier_skill_score: float
    c_index: float
    evaluated_n: int
    horizon: float


class AnalyticsMethod(BaseModel):
    synthetic: Literal[True]
    label: str
    seed: int
    reference_n: int
    curves: list[SyntheticCurvePoint]
    sizes: list[SyntheticInterval]
    calibration: list[SyntheticCalibration]
    skill: SyntheticSkill
    estimate: SyntheticEstimate


class SandboxDealTerms(BaseModel):
    initial_check_m: float
    entry_post_money_m: float
    follow_on_check_m: float
    next_post_money_m: float
    future_dilution: float
    v_high_m: float
    v_mid_m: float


class SandboxQuarter(BaseModel):
    quarter: str
    runway_months: float
    arr_m: float
    snapshot: dict[str, str | int | float]


class SandboxCompany(BaseModel):
    company_id: str
    display_name: str
    tagline: str
    sector: str
    stage: str
    founded_date: str
    as_of_quarter: str
    current_month_on_clock: int
    deal_terms: SandboxDealTerms
    quarters: list[SandboxQuarter]


class SandboxTrajectoryPoint(BaseModel):
    month: float
    arr_m: float
    label: str
    kind: str


class SandboxProjectedPoint(BaseModel):
    month: float
    arr_m: float


class SandboxArrFanPoint(BaseModel):
    month: float
    p10: float
    p25: float
    p50: float
    p75: float
    p90: float


class SandboxArrFan(BaseModel):
    landmark_month: float
    subject_arr_t0: float
    points: list[SandboxArrFanPoint]


class SandboxCompSnapshot(BaseModel):
    month: float
    snapshot: dict[str, str | int | float]


class SandboxHistoricalComp(BaseModel):
    company_id: str
    display_name: str
    cohort_year: int
    summary: str
    macro_regime: Literal['tight', 'normal', 'frothy']
    outcome_cause: Literal['outcome', 'closure', 'censored']
    outcome_rank: int
    outcome_label: str
    event_month: float
    valuation_m: float
    snapshot: dict[str, str | int | float]
    snapshots: list[SandboxCompSnapshot] = []
    trajectory: list[SandboxTrajectoryPoint]


class SandboxExtrapolationWarning(BaseModel):
    active: bool
    reasons: list[str]
    max_similarity: float
    effective_sample_size: float
    min_max_similarity: float
    min_effective_sample_size: float
    relaxed_named_comps: bool


class SandboxReasonCode(BaseModel):
    code: str
    category: str
    polarity: str
    label: str
    detail: str


class SandboxConditionalMoic(BaseModel):
    p10: float
    p50: float
    p90: float
    mean: float
    dilution: float
    expected_years_to_exit: float
    post_series_a_probs: dict[str, float]


class SandboxSelectedComp(BaseModel):
    role: Literal['ceiling', 'typical', 'floor', 'representative']
    company_id: str
    display_name: str
    cohort_year: int
    macro_regime: Literal['tight', 'normal', 'frothy']
    outcome_cause: str
    outcome_rank: int
    outcome_label: str
    honest_role_label: str
    event_month: float
    valuation_m: float
    similarity: float
    coverage: float
    adjusted_similarity: float
    matched_fields: list[str]
    different_fields: list[str]
    top_kpi_matches: list[str]
    dimensions: list[DimensionScore]
    summary: str
    trajectory: list[SandboxTrajectoryPoint]
    projected_trajectory: list[SandboxProjectedPoint]


class SandboxTopPeer(BaseModel):
    company_id: str
    display_name: str
    similarity: float
    coverage: float
    adjusted_similarity: float
    outcome_cause: str
    outcome_label: str
    event_month: float
    top_kpi_matches: list[str]


class SandboxQuarterlyDrift(BaseModel):
    previous_quarter: str
    current_quarter: str
    delta_outcome: float
    delta_closure: float
    delta_moic: float
    driver_summary: str


class SandboxCompanyForecast(BaseModel):
    similarity_version: str
    macro_regime: Literal['tight', 'normal', 'frothy']
    landmark_month: float
    remaining_horizon_months: float
    horizon_months: float
    risk_set_count: int
    base_rates: dict[str, float]
    effective_sample_size: float
    max_similarity: float
    peer_count: int
    prior_only_states: list[str]
    state_estimates: dict[str, float]
    state_intervals_90: dict[str, tuple[float, float]]
    p_series_a_from_today: float
    conditional_follow_on_moic: SandboxConditionalMoic
    extrapolation_warning: SandboxExtrapolationWarning
    conditional_moic_mean: float
    signal: Literal['FOLLOW-ON', 'HOLD', 'WATCHLIST']
    signal_rationale: str
    reason_codes: list[SandboxReasonCode]
    arr_fan: SandboxArrFan
    comps: list[SandboxSelectedComp]
    top_peers: list[SandboxTopPeer]
    quarterly_drift: SandboxQuarterlyDrift | None


class SandboxBacktestMetrics(BaseModel):
    evaluated_n: int
    series_a_count: int
    cohort_series_a_rate: float
    loo_roc_auc: float
    loo_brier_model: float
    loo_brier_base: float
    loo_brier_skill: float
    arr_fan_evaluated_n: int
    arr_fan_80_coverage: float


class SandboxTvpiBin(BaseModel):
    start: float
    end: float
    label: str
    count: int
    pct: float


class SandboxFundSimulation(BaseModel):
    trials: int
    deployment_rule: Literal['deploy_at_a', 'bridge_at_landmark'] = 'deploy_at_a'
    total_initial_m: float
    reserve_pool_m: float
    total_allocated_m: float
    unallocated_cash_m: float
    total_committed_m: float
    expected_tvpi: float
    p10_tvpi: float
    p50_tvpi: float
    p90_tvpi: float
    cvar_10_tvpi: float
    expected_irr: float
    p10_irr: float
    p50_irr: float
    p90_irr: float
    expected_dpi: float
    p50_dpi: float
    prob_lt_1x: float
    prob_gte_3x: float
    bins: list[SandboxTvpiBin]


class SandboxFundBenchmark(BaseModel):
    allocations: dict[str, float]
    simulation: SandboxFundSimulation


class SandboxOosMetrics(BaseModel):
    expected_tvpi: float
    expected_tvpi_se: float
    prob_gte_3x: float
    prob_gte_3x_se: float
    prob_lt_1x: float
    prob_lt_1x_se: float
    cvar_10_tvpi: float
    cvar_10_tvpi_se: float


class SandboxOosEvaluation(BaseModel):
    train_seed: int
    eval_seeds: list[int]
    trials_per_seed: int
    strategies: dict[str, SandboxOosMetrics]
    lift_vs_pro_rata: SandboxOosMetrics
    lift_vs_naive: SandboxOosMetrics


class SandboxRecoveryLandmarkHighlight(BaseModel):
    true_conditional_cif: float
    mean_estimate: float
    bias: float
    rmse_estimator: float
    rmse_unweighted_cif: float
    coverage_90: float
    coverage_90_mcse: float
    mean_width_90: float


class SandboxRecoverySummary(BaseModel):
    seed: int
    replicates: int
    bootstrap_samples: int
    horizon_months: int
    chosen_bootstrap_scheme: str
    n32_highlights: dict[str, SandboxRecoveryLandmarkHighlight]


class PortfolioSandboxPayload(BaseModel):
    sandbox: Literal[True]
    label: str
    similarity_version: str
    params_version: str
    horizon_months: int
    base_rates: dict[str, float]
    portfolio: list[SandboxCompany]
    historical_comps: list[SandboxHistoricalComp]
    forecasts: dict[str, SandboxCompanyForecast]
    backtest_metrics: SandboxBacktestMetrics
    recovery_summary: SandboxRecoverySummary
    fund_benchmarks: dict[str, SandboxFundBenchmark]
    optimizer_oos: SandboxOosEvaluation


class ShowcaseSource(BaseModel):
    source_id: str
    title: str
    publisher: str
    url: HttpUrl
    kind: str
    published_on: str | None = None
    retrieved_on: str | None = None
    available_on: str | None = None
    proof_kind: str | None = None
    proof_locator: str | None = None
    has_proof: bool
    passage: str | None = None

    @field_validator('url')
    @classmethod
    def require_https_url(cls, value: HttpUrl) -> HttpUrl:
        if value.scheme != 'https':
            raise ValueError('Source URL must use https')
        return value


class ShowcaseEvent(BaseModel):
    event_id: str
    kind: str
    date_value: str | None = None
    date_precision: str | None = None
    date_basis: str | None = None
    claim: str
    passage: str | None = None
    round_label: str | None = None
    institutional_investor: str | None = None
    instrument: str | None = None
    origin: Literal['fixture', 'follow_up']
    source: ShowcaseSource


class ShowcaseStats(BaseModel):
    total_events: int
    dated_events: int
    proof_backed_events: int
    missing_proof_events: int


class ShowcaseCompany(BaseModel):
    company_id: str
    fixture_id: str
    follow_up_id: str | None = None
    cohort_subject_id: str | None = None
    display_name: str
    sector: str
    aliases: list[str]
    entry_basis: str
    closure_case: bool
    origin_source: ShowcaseSource
    first_dated_event: str | None = None
    events: list[ShowcaseEvent]
    stats: ShowcaseStats
    open_questions: list[str]


class ShowcasePayload(BaseModel):
    format_version: int
    tier: Literal['ai_checked']
    as_of: str
    companies: list[ShowcaseCompany]
