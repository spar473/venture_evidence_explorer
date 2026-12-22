import rawParams from "../../../data/sandbox_params.json" with { type: "json" };

export const SANDBOX_PARAMS = rawParams;
export const B2_VERSION: string = rawParams.version;

const _SIM = rawParams.similarity;
const _SURV = rawParams.survival;
const _EXTRAP = rawParams.extrapolation;
const _TILTS = rawParams.scenario_tilts.tilts;
const _ECON = rawParams.follow_on_economics;
const _SIG = rawParams.reserve_signal;
const _MC = rawParams.fund_monte_carlo;
const _FAN = rawParams.arr_fan;

export const SANDBOX_TOP_K: number = _SIM.top_k;
export const SANDBOX_GAMMA: number = _SIM.kernel_gamma;
export const SANDBOX_NAMED_COMP_MIN_SIMILARITY: number = _SIM.named_comp_min_similarity;
export const SANDBOX_NAMED_COMP_MIN_COUNT: number = _SIM.named_comp_min_count;
export const SANDBOX_MIN_N_EFF: number = _EXTRAP.min_effective_sample_size;
export const SANDBOX_MIN_MAX_SIMILARITY: number = _EXTRAP.min_max_similarity;
export const SANDBOX_MIN_RISK_SET: number = _EXTRAP.min_risk_set_size;
export const SANDBOX_HORIZON: number = _SURV.horizon_months;
export const SANDBOX_PRIOR_STRENGTH: number = _SURV.prior_strength;
export const SANDBOX_DIRICHLET_CONC: number = _SURV.dirichlet_concentration;
export const SANDBOX_BOOTSTRAP_SAMPLES: number = _SURV.bootstrap_samples;
export const SANDBOX_SEED: number = _SURV.seed;
export const SANDBOX_PRIOR_RATES = {
  outcome: _SURV.prior_rates.outcome,
  operating: _SURV.prior_rates.operating,
  closure: _SURV.prior_rates.closure,
} as const;

export const FUND_RESERVE_POOL_M: number = _MC.reserve_pool_m;
export const FUND_MAX_PER_COMPANY_M: number = _MC.max_per_company_m;
export const FUND_ALLOC_STEP_M: number = _MC.alloc_step_m;
export const FUND_MONTE_CARLO_TRIALS: number = _MC.trials;
export const FUND_MONTE_CARLO_SEED: number = _MC.seed;
export const FUND_HURDLE_TVPI: number = _MC.hurdle_tvpi;
export const FUND_DOWNSIDE_TVPI: number = _MC.downside_tvpi;

export type MacroRegime = "tight" | "normal" | "frothy";
export type ReserveSignal = "FOLLOW-ON" | "HOLD" | "WATCHLIST";
export type CompRole = "ceiling" | "typical" | "floor" | "representative";

export const MACRO_REGIME_MULTIPLIERS: Record<MacroRegime, readonly [number, number]> = {
  normal: [_TILTS.normal.outcome_multiplier, _TILTS.normal.closure_multiplier],
  tight: [_TILTS.tight.outcome_multiplier, _TILTS.tight.closure_multiplier],
  frothy: [_TILTS.frothy.outcome_multiplier, _TILTS.frothy.closure_multiplier],
};

export const ROUND_BANDS_B2 = [
  "lt0.5m",
  "0.5m_to_lt2m",
  "2m_to_lt5m",
  "5m_to_lt10m",
  "10m_to_lt25m",
  "25m_to_lt50m",
  "gte50m",
] as const;

export type B2DimensionSpec = {
  name: string;
  weight: number;
  fields: readonly string[];
};

export const DIMENSIONS_B2: readonly B2DimensionSpec[] = _SIM.dimensions.map((d) => ({
  name: d.name,
  weight: d.weight,
  fields: d.fields,
}));

type FamilySpec = {
  nodes: Record<string, string | null>;
  aliases: Record<string, string>;
  flat?: boolean;
};

function buildNodes(families: Record<string, readonly string[]>): Record<string, string | null> {
  const nodes: Record<string, string | null> = {};
  for (const [parent, children] of Object.entries(families)) {
    nodes[parent] = null;
    for (const child of children) nodes[child] = parent;
  }
  return nodes;
}

const B2_VOCABULARY: Record<string, FamilySpec> = {
  product_type: {
    nodes: buildNodes({
      software: ["analytics", "workflow", "marketplace"],
      hardware: ["medical_device", "industrial_equipment"],
      physical_goods: ["food_beverage", "materials"],
      service: ["financial_service", "professional_service"],
    }),
    aliases: {},
  },
  buyer: {
    nodes: buildNodes({
      business: ["small_business", "enterprise"],
      consumer: ["individual", "household"],
      public_sector: ["government", "education"],
      clinician: ["radiologist", "optometrist", "general_practitioner", "surgeon"],
    }),
    aliases: {
      radiologists: "radiologist",
      clinicians: "clinician",
      optometrists: "optometrist",
      surgeons: "surgeon",
      smes: "small_business",
      smbs: "small_business",
    },
  },
  business_model: {
    nodes: buildNodes({
      subscription: ["saas", "membership"],
      transaction: ["marketplace_commission", "retail_margin"],
      sales: ["hardware_sale", "licensing"],
      service_fee: ["professional_fee", "pay_per_use"],
    }),
    aliases: {},
  },
  sector: {
    nodes: buildNodes({
      digital: ["enterprise_software", "fintech", "retail_ecommerce", "media"],
      science: ["healthtech", "biotech", "agritech", "cleantech", "advanced_materials"],
      industrial: ["manufacturing", "aerospace", "energy"],
      consumer: ["food_beverage", "consumer_products"],
    }),
    aliases: {
      "clean technology": "cleantech",
      "healthtech software": "healthtech",
      "health technology": "healthtech",
    },
  },
};

const BINARY_FIELDS = new Set(["prototype", "paid_pilot", "full_time_team"]);
const NONNEGATIVE_NUMERIC_FIELDS = new Set([
  "burn_multiple",
  "yoy_growth",
  "ndr_pct",
  "months_since_founding",
]);
const SIGNED_NUMERIC_FIELDS = new Set(["delta_burn_2q", "growth_accel_2q"]);
const KPI_DISPLAY_FIELDS: readonly string[] = _SIM.kpi_display_fields;

export type B2Value = string | number;
export type B2Snapshot = Record<string, unknown>;

export type B2DimensionScore = {
  dimension: string;
  similarity: number | null;
  coverage: number;
  matched_fields: string[];
  different_fields: string[];
};

export type PairScoreB2 = {
  similarity: number;
  coverage: number;
  adjusted_similarity: number;
  dimensions: B2DimensionScore[];
  fields: Record<string, number>;
  top_kpi_matches: string[];
};

export type TrajectoryPoint = {
  month: number;
  arr_m: number;
  label: string;
  kind: string;
};

export type ProjectedPoint = {
  month: number;
  arr_m: number;
};

export type ArrFanPoint = {
  month: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
};

export type ArrFan = {
  landmark_month: number;
  subject_arr_t0: number;
  points: ArrFanPoint[];
};

export type HistoricalCompSnapshot = {
  month: number;
  snapshot: B2Snapshot;
};

export type HistoricalComp = {
  company_id: string;
  display_name: string;
  cohort_year: number;
  summary: string;
  macro_regime: MacroRegime;
  outcome_cause: "outcome" | "closure" | "censored";
  outcome_rank: number;
  outcome_label: string;
  event_month: number;
  valuation_m: number;
  snapshot: B2Snapshot;
  snapshots?: HistoricalCompSnapshot[];
  trajectory: TrajectoryPoint[];
};

export type DealTerms = {
  initial_check_m: number;
  entry_post_money_m: number;
  follow_on_check_m: number;
  next_post_money_m: number;
  future_dilution: number;
  v_high_m: number;
  v_mid_m: number;
};

export type QuarterSnapshot = {
  quarter: string;
  runway_months: number;
  arr_m: number;
  snapshot: B2Snapshot;
};

export type PortfolioCompany = {
  company_id: string;
  display_name: string;
  tagline: string;
  sector: string;
  stage: string;
  founded_date: string;
  as_of_quarter: string;
  current_month_on_clock: number;
  deal_terms: DealTerms;
  quarters: QuarterSnapshot[];
};

export type StateProbabilities = {
  outcome: number;
  closure: number;
  operating: number;
};

export type ExtrapolationWarning = {
  active: boolean;
  reasons: string[];
  max_similarity: number;
  effective_sample_size: number;
  min_max_similarity: number;
  min_effective_sample_size: number;
  relaxed_named_comps: boolean;
};

export type ReasonCode = {
  code: string;
  category: string;
  polarity: string;
  label: string;
  detail: string;
};

export type ConditionalMoic = {
  p10: number;
  p50: number;
  p90: number;
  mean: number;
  dilution: number;
  expected_years_to_exit: number;
  post_series_a_probs: {
    breakout: number;
    modest_exit: number;
    write_off: number;
  };
};

export type SelectedSandboxComp = {
  role: CompRole;
  company_id: string;
  display_name: string;
  cohort_year: number;
  macro_regime: MacroRegime;
  outcome_cause: string;
  outcome_rank: number;
  outcome_label: string;
  honest_role_label: string;
  event_month: number;
  valuation_m: number;
  similarity: number;
  coverage: number;
  adjusted_similarity: number;
  matched_fields: string[];
  different_fields: string[];
  top_kpi_matches: string[];
  dimensions: B2DimensionScore[];
  summary: string;
  trajectory: TrajectoryPoint[];
  projected_trajectory: ProjectedPoint[];
};

export type QuarterlyDrift = {
  previous_quarter: string;
  current_quarter: string;
  delta_outcome: number;
  delta_closure: number;
  delta_moic: number;
  driver_summary: string;
};

export type SandboxForecast = {
  similarity_version: string;
  macro_regime: MacroRegime;
  landmark_month: number;
  remaining_horizon_months: number;
  horizon_months: number;
  risk_set_count: number;
  base_rates: { outcome: number; operating: number; closure: number };
  effective_sample_size: number;
  max_similarity: number;
  peer_count: number;
  prior_only_states: string[];
  state_estimates: StateProbabilities;
  state_intervals_90: Record<keyof StateProbabilities, [number, number]>;
  p_series_a_from_today: number;
  conditional_follow_on_moic: ConditionalMoic;
  extrapolation_warning: ExtrapolationWarning;
  conditional_moic_mean: number;
  signal: ReserveSignal;
  signal_rationale: string;
  reason_codes: ReasonCode[];
  arr_fan: ArrFan;
  comps: SelectedSandboxComp[];
  top_peers: {
    company_id: string;
    display_name: string;
    similarity: number;
    coverage: number;
    adjusted_similarity: number;
    outcome_cause: string;
    outcome_label: string;
    event_month: number;
    top_kpi_matches: string[];
  }[];
};

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function roundHalfUp(x: number): number {
  const rounded = Math.floor(Math.abs(x) + 0.5);
  return x < 0 ? -rounded : rounded;
}

export function formatProbRounded5(p: number): string {
  return `${Math.round((p * 100) / 5) * 5}%`;
}

export function formatProbWhole(p: number): string {
  return `${roundHalfUp(p * 100)}%`;
}

export function formatSignedPp(delta: number): string {
  const pp = roundHalfUp(delta * 100);
  return `${pp >= 0 ? "+" : ""}${pp} pp`;
}

export function effectiveSampleSize(weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return 0;
  let denom = 0;
  for (const w of weights) {
    const p = w / total;
    denom += p * p;
  }
  return denom > 0 ? 1 / denom : 0;
}

function percentile(ordered: readonly number[], probability: number): number {
  const index = probability * (ordered.length - 1);
  const lower = Math.floor(index);
  const upper = Math.min(ordered.length - 1, lower + 1);
  return ordered[lower] + (index - lower) * (ordered[upper] - ordered[lower]);
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), (1 | state) >>> 0) >>> 0;
    t = ((t + (Math.imul(t ^ (t >>> 7), (61 | t) >>> 0) >>> 0)) ^ t) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function studentTCdf(x: number, df: number): number {
  if (!Number.isInteger(df) || df < 2 || df % 2 !== 0) {
    throw new Error(`studentTCdf requires an even integer df >= 2, got ${df}`);
  }
  const m = df / 2;
  const denom = x * x + df;
  const ratio = df / denom;
  let term = 1;
  let series = 1;
  for (let k = 1; k < m; k += 1) {
    term *= ((2 * k - 1) / (2 * k)) * ratio;
    series += term;
  }
  return 0.5 + (x / (2 * Math.sqrt(denom))) * series;
}

export function solveIrr(cashflows: readonly (readonly [number, number])[]): number {
  let posSum = 0;
  let negSum = 0;
  for (const [, cf] of cashflows) {
    if (cf > 0) posSum += cf;
    else if (cf < 0) negSum += cf;
  }
  if (negSum >= 0) return 0;
  if (posSum <= 0) return -1;

  const npv = (rate: number): number => {
    const base = 1 + rate;
    let total = 0;
    for (const [t, cf] of cashflows) total += cf / base ** t;
    return total;
  };

  let lo = -0.99;
  let hi = 5.0;
  if (npv(lo) <= 0) return -1;
  if (npv(hi) >= 0) return hi;
  for (let i = 0; i < 60; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (npv(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export type DeploymentRule = "deploy_at_a" | "bridge_at_landmark";
export const DEFAULT_DEPLOYMENT_RULE: DeploymentRule = "deploy_at_a";

export function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const erfApprox = 1 - poly * Math.exp(-(z * z));
  return 0.5 * (1 + sign * erfApprox);
}

export function sampleGamma(alpha: number, rng: () => number): number {
  if (alpha <= 0) throw new Error("Gamma shape alpha must be positive");
  if (alpha < 1) {
    const u = Math.max(1e-12, rng());
    return sampleGamma(alpha + 1, rng) * u ** (1 / alpha);
  }
  const d = alpha - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = sampleStandardNormal(rng);
    const vBase = 1 + c * x;
    if (vBase <= 0) continue;
    const v = vBase * vBase * vBase;
    const u = rng();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function sampleDirichlet(alphas: readonly number[], rng: () => number): number[] {
  const draws = alphas.map((a) => sampleGamma(a, rng));
  let total = 0;
  for (const d of draws) total += d;
  if (total <= 0) return alphas.map(() => 1 / alphas.length);
  return draws.map((d) => d / total);
}

export function sampleTruncatedPareto(
  u: number,
  alpha: number,
  xMin: number,
  xMax: number,
): number {
  const lo = Math.max(1e-6, xMin);
  const hi = Math.max(lo * 1.0001, xMax);
  const uClamped = Math.min(1 - 1e-12, Math.max(0, u));
  const ratioPow = (lo / hi) ** alpha;
  return lo * (1 - uClamped * (1 - ratioPow)) ** (-1 / alpha);
}

export function weightedQuantile(
  values: readonly number[],
  weights: readonly number[],
  q: number,
): number {
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < values.length; i += 1) {
    const w = weights[i];
    if (w > 0) pairs.push([values[i], i, w]);
  }
  if (!pairs.length) return 0;
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0;
  for (const item of pairs) total += item[2];
  if (total <= 0) return pairs[0][0];
  const cums: number[] = [];
  let running = 0;
  for (const item of pairs) {
    cums.push((running + 0.5 * item[2]) / total);
    running += item[2];
  }
  if (q <= cums[0]) return pairs[0][0];
  if (q >= cums[cums.length - 1]) return pairs[pairs.length - 1][0];
  for (let idx = 0; idx < pairs.length - 1; idx += 1) {
    if (cums[idx] <= q && q <= cums[idx + 1]) {
      const span = cums[idx + 1] - cums[idx];
      if (span <= 0) return pairs[idx][0];
      const frac = (q - cums[idx]) / span;
      return pairs[idx][0] + frac * (pairs[idx + 1][0] - pairs[idx][0]);
    }
  }
  return pairs[pairs.length - 1][0];
}

export function interpolateArr(
  points: readonly { month: number; arr_m: number }[],
  month: number,
): number {
  if (!points.length) return 0;
  if (month <= points[0].month) return points[0].arr_m;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (month <= curr.month) {
      const span = curr.month - prev.month;
      if (span <= 0) return curr.arr_m;
      const ratio = (month - prev.month) / span;
      return prev.arr_m + ratio * (curr.arr_m - prev.arr_m);
    }
  }
  return points[points.length - 1].arr_m;
}

export function logAgeSimilarity(left: number, right: number): number {
  const maxMonths = _SIM.ranges.months_since_founding_max;
  const a = Math.max(0, left);
  const b = Math.max(0, right);
  return Math.max(0, 1 - Math.abs(Math.log1p(a) - Math.log1p(b)) / Math.log1p(maxMonths));
}

export function confidenceAdjustedSimilarity(similarity: number, coverage: number): number {
  return similarity * Math.sqrt(Math.max(0, coverage));
}

function normaliseBinary(raw: unknown): string | null {
  if (typeof raw === "boolean") return raw ? "yes" : "no";
  if (typeof raw === "string") {
    const cleaned = raw.trim().toLowerCase();
    if (cleaned === "yes" || cleaned === "true") return "yes";
    if (cleaned === "no" || cleaned === "false") return "no";
  }
  return null;
}

function normaliseNumber(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return raw;
}

export function normaliseB2(snapshot: B2Snapshot): {
  known: Record<string, B2Value>;
  unknown: Record<string, unknown>;
} {
  const known: Record<string, B2Value> = {};
  const unknown: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(snapshot)) {
    if (raw == null) continue;
    if (Object.hasOwn(B2_VOCABULARY, name)) {
      const spec = B2_VOCABULARY[name];
      const cleaned = String(raw).toLowerCase().trim().split(/\s+/).filter(Boolean).join(" ");
      const value = spec.aliases[cleaned] ?? cleaned;
      if (!Object.hasOwn(spec.nodes, value)) unknown[name] = raw;
      else known[name] = value;
    } else if (BINARY_FIELDS.has(name)) {
      const binary = normaliseBinary(raw);
      if (binary === null) unknown[name] = raw;
      else known[name] = binary;
    } else if (name === "founder_prior_signal") {
      const num = normaliseNumber(raw);
      if (num === null || (num !== 0 && num !== 1 && num !== 2)) unknown[name] = raw;
      else known[name] = num;
    } else if (name === "round_size_band") {
      const band = String(raw).trim().toLowerCase();
      if (!(ROUND_BANDS_B2 as readonly string[]).includes(band)) unknown[name] = raw;
      else known[name] = band;
    } else if (NONNEGATIVE_NUMERIC_FIELDS.has(name)) {
      const num = normaliseNumber(raw);
      if (num === null || num < 0) unknown[name] = raw;
      else known[name] = num;
    } else if (SIGNED_NUMERIC_FIELDS.has(name)) {
      const num = normaliseNumber(raw);
      if (num === null) unknown[name] = raw;
      else known[name] = num;
    } else {
      unknown[name] = raw;
    }
  }
  return { known, unknown };
}

function categoricalScoreB2(field: string, left: string, right: string): number | undefined {
  const spec = B2_VOCABULARY[field];
  if (!spec || !Object.hasOwn(spec.nodes, left) || !Object.hasOwn(spec.nodes, right))
    return undefined;
  if (left === right) return 1;
  const parentA = spec.nodes[left];
  const parentB = spec.nodes[right];
  if (
    !spec.flat &&
    (parentA === right || parentB === left || (parentA !== null && parentA === parentB))
  ) {
    return 0.5;
  }
  return 0;
}

export function fieldScoreB2(name: string, left: B2Value, right: B2Value): number | undefined {
  const ranges = _SIM.ranges;
  if (Object.hasOwn(B2_VOCABULARY, name))
    return categoricalScoreB2(name, String(left), String(right));
  if (name === "burn_multiple")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / ranges.burn_multiple);
  if (name === "yoy_growth") {
    const a = Math.max(0, Number(left));
    const b = Math.max(0, Number(right));
    return Math.max(
      0,
      1 - Math.abs(Math.log1p(a) - Math.log1p(b)) / Math.log(ranges.yoy_growth_max_ratio),
    );
  }
  if (name === "ndr_pct")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / ranges.ndr_pct);
  if (name === "delta_burn_2q")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / ranges.delta_burn_2q);
  if (name === "growth_accel_2q")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / ranges.growth_accel_2q);
  if (BINARY_FIELDS.has(name)) return Number(String(left) === String(right));
  if (name === "founder_prior_signal")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / ranges.founder_prior_signal);
  if (name === "months_since_founding") return logAgeSimilarity(Number(left), Number(right));
  if (name === "round_size_band") {
    return (
      1 -
      Math.abs(
        (ROUND_BANDS_B2 as readonly string[]).indexOf(String(left)) -
          (ROUND_BANDS_B2 as readonly string[]).indexOf(String(right)),
      ) /
        ranges.round_size_band_steps
    );
  }
  return undefined;
}

function formatKpiChip(name: string, leftVal: number, rightVal: number): string {
  if (name === "burn_multiple") {
    const lR = roundHalfUp(leftVal * 10) / 10;
    const rR = roundHalfUp(rightVal * 10) / 10;
    return `Burn ${lR.toFixed(1)}x vs ${rR.toFixed(1)}x`;
  }
  if (name === "yoy_growth")
    return `YoY ${roundHalfUp(leftVal * 100)}% vs ${roundHalfUp(rightVal * 100)}%`;
  if (name === "ndr_pct") return `NDR ${roundHalfUp(leftVal)}% vs ${roundHalfUp(rightVal)}%`;
  if (name === "delta_burn_2q") {
    const fmt = (v: number) => {
      const r = roundHalfUp(v * 10) / 10;
      return `${r >= 0 && !Object.is(r, -0) ? "+" : "-"}${Math.abs(r).toFixed(1)}x`;
    };
    return `Burn Δ ${fmt(leftVal)} vs ${fmt(rightVal)}`;
  }
  if (name === "growth_accel_2q") {
    const fmt = (v: number) => {
      const n = roundHalfUp(v * 100);
      return `${n >= 0 ? "+" : ""}${n}%`;
    };
    return `Accel ${fmt(leftVal)} vs ${fmt(rightVal)}`;
  }
  if (name === "months_since_founding")
    return `Age ${roundHalfUp(leftVal)}m vs ${roundHalfUp(rightVal)}m`;
  return `${name} ${leftVal.toFixed(2)} vs ${rightVal.toFixed(2)}`;
}

export function scoreB2(leftRaw: B2Snapshot, rightRaw: B2Snapshot): PairScoreB2 {
  const left = normaliseB2(leftRaw).known;
  const right = normaliseB2(rightRaw).known;
  const fieldScores: Record<string, number> = {};
  let coverage = 0;
  let weightedSum = 0;
  let availableWeight = 0;
  const dimensions: B2DimensionScore[] = DIMENSIONS_B2.map(({ name, weight, fields }) => {
    const scores: Record<string, number> = {};
    for (const field of fields) {
      if (Object.hasOwn(left, field) && Object.hasOwn(right, field)) {
        const val = fieldScoreB2(field, left[field], right[field]);
        if (val !== undefined) scores[field] = val;
      }
    }
    const entries = Object.entries(scores);
    const observed = entries.length / fields.length;
    const similarity = entries.length
      ? entries.reduce((sum, [, val]) => sum + val, 0) / entries.length
      : null;
    coverage += weight * observed;
    if (similarity !== null) {
      weightedSum += weight * similarity;
      availableWeight += weight;
    }
    Object.assign(fieldScores, scores);
    return {
      dimension: name,
      similarity,
      coverage: observed,
      matched_fields: entries.filter(([, val]) => val > 0).map(([key]) => key),
      different_fields: entries.filter(([, val]) => val < 1).map(([key]) => key),
    };
  });
  const similarity = availableWeight ? weightedSum / availableWeight : 0;
  const kpiCandidates = KPI_DISPLAY_FIELDS.filter(
    (f) => Object.hasOwn(fieldScores, f) && Object.hasOwn(left, f) && Object.hasOwn(right, f),
  ).sort((a, b) => fieldScores[b] - fieldScores[a] || compareIds(a, b));
  const topKpiMatches = kpiCandidates
    .slice(0, _SIM.top_kpi_matches_count)
    .map((f) => formatKpiChip(f, Number(left[f]), Number(right[f])));
  return {
    similarity,
    coverage,
    adjusted_similarity: confidenceAdjustedSimilarity(similarity, coverage),
    dimensions,
    fields: fieldScores,
    top_kpi_matches: topKpiMatches,
  };
}

export function weightedCif3State(
  comps: readonly HistoricalComp[],
  weights: readonly number[],
  horizon = SANDBOX_HORIZON,
  landmarkMonth = 0.0,
): StateProbabilities {
  let atRisk = 0;
  for (let i = 0; i < comps.length; i += 1) {
    if (Number(comps[i].event_month) > landmarkMonth && weights[i] > 0) {
      atRisk += weights[i];
    }
  }
  if (atRisk <= 0) return { outcome: 0, closure: 0, operating: 1 };
  let survival = 1.0;
  let incOutcome = 0.0;
  let incClosure = 0.0;
  const groups = new Map<number, { outcome: number; closure: number; total: number }>();
  for (let i = 0; i < comps.length; i += 1) {
    const comp = comps[i];
    const weight = weights[i];
    const duration = Number(comp.event_month);
    if (duration > landmarkMonth && duration <= horizon && weight > 0) {
      let bucket = groups.get(duration);
      if (!bucket) {
        bucket = { outcome: 0, closure: 0, total: 0 };
        groups.set(duration, bucket);
      }
      if (comp.outcome_cause === "outcome") bucket.outcome += weight;
      else if (comp.outcome_cause === "closure") bucket.closure += weight;
      bucket.total += weight;
    }
  }
  const durations = [...groups.keys()].sort((a, b) => a - b);
  for (const duration of durations) {
    if (atRisk <= 0) break;
    const group = groups.get(duration)!;
    const stepOut = group.outcome / atRisk;
    const stepClo = group.closure / atRisk;
    incOutcome += survival * stepOut;
    incClosure += survival * stepClo;
    survival *= Math.max(0, 1 - stepOut - stepClo);
    atRisk -= group.total;
  }
  const out = Math.min(1, incOutcome);
  const clo = Math.min(1, incClosure);
  return { outcome: out, closure: clo, operating: Math.max(0, 1 - out - clo) };
}

export function applyScenarioTilt(
  states: StateProbabilities,
  macroRegime: MacroRegime,
): StateProbabilities {
  const [mOut, mClo] = MACRO_REGIME_MULTIPLIERS[macroRegime];
  const out = Math.max(0, states.outcome) * mOut;
  const clo = Math.max(0, states.closure) * mClo;
  const op = Math.max(0, states.operating);
  const total = out + clo + op;
  if (total <= 0) return { outcome: 0, closure: 0, operating: 1 };
  return { outcome: out / total, closure: clo / total, operating: op / total };
}

export function applyMacroRegime(
  states: StateProbabilities,
  macroRegime: MacroRegime,
): StateProbabilities {
  return applyScenarioTilt(states, macroRegime);
}

export type ExitTreeOverrides = Partial<Record<"breakout" | "modest_exit" | "write_off", number>>;

const EXIT_TREE_KEYS = ["breakout", "modest_exit", "write_off"] as const;

export function resolveExitTreeProbs(
  exitTree?: ExitTreeOverrides,
): Record<(typeof EXIT_TREE_KEYS)[number], number> {
  const raw = _ECON.post_series_a_probs;
  const defaults = {
    breakout: Number(raw.breakout),
    modest_exit: Number(raw.modest_exit),
    write_off: Number(raw.write_off),
  };
  if (!exitTree) return defaults;
  const entries = EXIT_TREE_KEYS.filter((k) => exitTree[k] != null).map(
    (k) => [k, Math.max(0, Number(exitTree[k]))] as const,
  );
  if (!entries.length) return defaults;
  const provided = Object.fromEntries(entries) as ExitTreeOverrides;
  const providedSum = entries.reduce((sum, [, v]) => sum + v, 0);
  const missing = EXIT_TREE_KEYS.filter((k) => !(k in provided));
  if (!missing.length) {
    if (providedSum <= 0) return { breakout: 0, modest_exit: 0, write_off: 1 };
    return Object.fromEntries(
      EXIT_TREE_KEYS.map((k) => [k, (provided[k] ?? 0) / providedSum]),
    ) as Record<(typeof EXIT_TREE_KEYS)[number], number>;
  }
  if (providedSum >= 1) {
    return Object.fromEntries(
      EXIT_TREE_KEYS.map((k) => [k, k in provided ? (provided[k] ?? 0) / providedSum : 0]),
    ) as Record<(typeof EXIT_TREE_KEYS)[number], number>;
  }
  const remainder = 1 - providedSum;
  const missSum = missing.reduce((sum, k) => sum + defaults[k], 0);
  return Object.fromEntries(
    EXIT_TREE_KEYS.map((k) => [
      k,
      k in provided
        ? (provided[k] ?? 0)
        : missSum > 0
          ? remainder * (defaults[k] / missSum)
          : remainder / missing.length,
    ]),
  ) as Record<(typeof EXIT_TREE_KEYS)[number], number>;
}

export function computeConditionalMoic(
  dealTerms: DealTerms,
  seed = SANDBOX_SEED,
  exitTree?: ExitTreeOverrides,
): ConditionalMoic {
  const nextPost = Math.max(0.1, Number(dealTerms.next_post_money_m));
  const dilution = minMaxDilution(Number(dealTerms.future_dilution));
  const vHigh = Number(dealTerms.v_high_m);
  const vMid = Number(dealTerms.v_mid_m);

  const probs = resolveExitTreeProbs(exitTree);
  const qBreak = probs.breakout;
  const qModest = probs.modest_exit;
  const qWriteoff = probs.write_off;
  const alpha = _ECON.breakout_pareto_alpha;
  const floorRatio = _ECON.breakout_floor_ratio_of_v_high;
  const maxExitVal = _ECON.breakout_max_exit_val_m;
  const maxMult = _ECON.breakout_max_multiple_on_a_post;
  const modestSd = _ECON.modest_exit_dispersion_log_sd;
  const modestDilFactor = _ECON.modest_exit_dilution_factor;
  const trials = _ECON.conditional_moic_trials;
  const rng = mulberry32(seed + _ECON.conditional_moic_seed_offset);

  const vMax = Math.max(1e-3, Math.min(maxExitVal, nextPost * maxMult));
  const vMin = Math.min(Math.max(nextPost * 1.25, vHigh * floorRatio), vMax / 1.05);

  const moics: number[] = [];
  let totalMoic = 0;
  for (let i = 0; i < trials; i += 1) {
    const uState = rng();
    const uTail = rng();
    const zMod = sampleStandardNormal(rng);
    let moic: number;
    if (uState < qBreak) {
      const exitVal = sampleTruncatedPareto(uTail, alpha, vMin, vMax);
      moic = (exitVal * (1 - dilution)) / nextPost;
    } else if (uState < qBreak + qModest) {
      const exitVal = vMid * Math.exp(modestSd * zMod - 0.5 * modestSd * modestSd);
      moic = (exitVal * (1 - dilution * modestDilFactor)) / nextPost;
    } else {
      moic = 0;
    }
    moics.push(moic);
    totalMoic += moic;
  }
  moics.sort((a, b) => a - b);

  const nonZeroWeight = qBreak + qModest;
  const expectedYears =
    nonZeroWeight > 0
      ? (qBreak * _ECON.expected_years_to_exit_breakout +
          qModest * _ECON.expected_years_to_exit_modest) /
        nonZeroWeight
      : _ECON.expected_years_to_exit_breakout;

  return {
    p10: percentile(moics, 0.1),
    p50: percentile(moics, 0.5),
    p90: percentile(moics, 0.9),
    mean: trials > 0 ? totalMoic / trials : 0,
    dilution,
    expected_years_to_exit: expectedYears,
    post_series_a_probs: {
      breakout: qBreak,
      modest_exit: qModest,
      write_off: qWriteoff,
    },
  };
}

function minMaxDilution(val: number): number {
  return Math.min(0.95, Math.max(0, val));
}

export function reserveSignal(
  states: StateProbabilities,
  conditionalMoic: ConditionalMoic | number,
  dealTerms: DealTerms,
  extrapolationWarning: Pick<ExtrapolationWarning, "active" | "reasons">,
  priorOnlyStates: readonly string[] = [],
): { signal: ReserveSignal; rationale: string; reason_codes: ReasonCode[] } {
  const pOut = states.outcome;
  const pClo = states.closure;
  const meanMoic = typeof conditionalMoic === "number" ? conditionalMoic : conditionalMoic.mean;
  const nextPost = Number(dealTerms.next_post_money_m);
  const followCheck = Number(dealTerms.follow_on_check_m ?? 0);
  const dilution = Number(dealTerms.future_dilution ?? 0);
  const followOwn = followCheck / Math.max(0.1, nextPost);

  const minPA = _SIG.follow_on_min_p_series_a;
  const minMeanMoic = _SIG.follow_on_min_conditional_mean_moic;
  const maxPClo = _SIG.watchlist_max_p_closure;
  const floorMoic = _SIG.watchlist_min_conditional_mean_moic;
  const floorPA = _SIG.watchlist_min_p_series_a;
  const maxDil = _SIG.max_acceptable_dilution;
  const minOwn = _SIG.min_follow_on_ownership_pct;
  const stretchPost = _SIG.valuation_stretch_post_money_m;

  const reasonCodes: ReasonCode[] = [];
  if (pOut >= minPA) {
    reasonCodes.push({
      code: "R1",
      category: "odds",
      polarity: "positive",
      label: "Strong landmarked Series A odds",
      detail: `${roundHalfUp(pOut * 100)}% remaining-horizon Series A probability clears ${roundHalfUp(minPA * 100)}% bar.`,
    });
  } else if (pOut < floorPA) {
    reasonCodes.push({
      code: "R1",
      category: "odds",
      polarity: "negative",
      label: "Low remaining Series A odds",
      detail: `${roundHalfUp(pOut * 100)}% Series A probability sits below ${roundHalfUp(floorPA * 100)}% floor.`,
    });
  }
  if (pClo >= maxPClo) {
    reasonCodes.push({
      code: "R2",
      category: "odds",
      polarity: "negative",
      label: "Elevated landmarked closure risk",
      detail: `${roundHalfUp(pClo * 100)}% remaining-horizon closure risk breaches ${roundHalfUp(maxPClo * 100)}% ceiling.`,
    });
  }
  if (meanMoic >= minMeanMoic) {
    reasonCodes.push({
      code: "R3",
      category: "valuation",
      polarity: "positive",
      label: "Attractive conditional follow-on MOIC",
      detail: `${meanMoic.toFixed(2)}x conditional Series A MOIC clears ${minMeanMoic.toFixed(2)}x hurdle.`,
    });
  } else if (meanMoic < floorMoic) {
    reasonCodes.push({
      code: "R3",
      category: "valuation",
      polarity: "negative",
      label: "Sub-hurdle conditional MOIC",
      detail: `${meanMoic.toFixed(2)}x conditional MOIC sits below ${floorMoic.toFixed(2)}x reserve floor.`,
    });
  }
  if (nextPost >= stretchPost) {
    reasonCodes.push({
      code: "R4",
      category: "valuation",
      polarity: "negative",
      label: `Priced out at $${nextPost}M post`,
      detail: `$${nextPost}M Series A post-money exceeds $${stretchPost}M valuation stretch threshold (assumption) and compresses upside.`,
    });
  }
  if (dilution > maxDil || followOwn < minOwn) {
    reasonCodes.push({
      code: "R5",
      category: "dilution",
      polarity: "negative",
      label: "Thin follow-on ownership or heavy dilution",
      detail: `Post-A dilution ${roundHalfUp(dilution * 100)}% / follow-on stake ${(followOwn * 100).toFixed(1)}%.`,
    });
  }
  if (extrapolationWarning.active) {
    reasonCodes.push({
      code: "R6",
      category: "support",
      polarity: "negative",
      label: "Thin historical peer support",
      detail: extrapolationWarning.reasons.join(" "),
    });
  }
  if (priorOnlyStates.length) {
    reasonCodes.push({
      code: "R7",
      category: "support",
      polarity: "warning",
      label: "Prior-only outcome state",
      detail: `Zero close peer events in (${priorOnlyStates.join(", ")}); anchored to the assumed prior (unverified Carta citation).`,
    });
  }

  if (pClo >= maxPClo || meanMoic < floorMoic || pOut < floorPA) {
    let rationale: string;
    if (pClo >= maxPClo) {
      rationale = `Elevated closure risk (${roundHalfUp(pClo * 100)}%) overrides upside; preserve reserves.`;
    } else if (pOut < floorPA) {
      rationale = `Remaining Series A odds (${roundHalfUp(pOut * 100)}%) fall below reserve floor.`;
    } else {
      rationale = `Conditional Series A MOIC (${meanMoic.toFixed(2)}x) sits below the ${floorMoic.toFixed(2)}x hurdle.`;
    }
    return { signal: "WATCHLIST", rationale, reason_codes: reasonCodes };
  }
  if (extrapolationWarning.active || priorOnlyStates.length > 0) {
    return {
      signal: "HOLD",
      rationale:
        "Profile sits outside close historical support; hold follow-on decision until peer evidence thickens.",
      reason_codes: reasonCodes,
    };
  }
  if (nextPost >= stretchPost) {
    return {
      signal: "HOLD",
      rationale: `Strong Series A odds (${roundHalfUp(pOut * 100)}%), but priced out at $${nextPost}M post-money (${meanMoic.toFixed(2)}x conditional MOIC).`,
      reason_codes: reasonCodes,
    };
  }
  if (pOut >= minPA && meanMoic >= minMeanMoic) {
    return {
      signal: "FOLLOW-ON",
      rationale: `${roundHalfUp(pOut * 100)}% landmarked Series A odds and ${meanMoic.toFixed(2)}x conditional MOIC at $${nextPost}M post-money.`,
      reason_codes: reasonCodes,
    };
  }
  return {
    signal: "HOLD",
    rationale: `Selective pro-rata: ${roundHalfUp(pOut * 100)}% landmarked Series A odds and ${meanMoic.toFixed(2)}x conditional MOIC.`,
    reason_codes: reasonCodes,
  };
}

function fanMonthGrid(landmarkMonth: number, horizon: number): number[] {
  const step = _FAN.step_months;
  const months = [landmarkMonth];
  let m = landmarkMonth + step;
  while (m < horizon - 1e-9) {
    months.push(m);
    m += step;
  }
  if (months[months.length - 1] < horizon - 1e-9) {
    months.push(horizon);
  }
  return months;
}

type RankedCompItem = {
  comp: HistoricalComp;
  pair: PairScoreB2;
  similarity: number;
  coverage: number;
  adjusted_similarity: number;
};

export function projectSubjectArrFan(
  subjectArrT0: number,
  landmarkMonth: number,
  topPool: readonly Pick<RankedCompItem, "comp" | "adjusted_similarity">[],
  horizon = SANDBOX_HORIZON,
  gamma = SANDBOX_GAMMA,
): ArrFan {
  const months = fanMonthGrid(landmarkMonth, horizon);
  const minFloor = _FAN.min_arr_floor_m;
  const subjArr = Math.max(minFloor, subjectArrT0);
  const weightedPeers = topPool
    .filter((item) => item.adjusted_similarity > 0)
    .map((item) => ({
      comp: item.comp,
      weight: item.adjusted_similarity ** gamma,
    }));

  if (!weightedPeers.length) {
    return {
      landmark_month: landmarkMonth,
      subject_arr_t0: subjArr,
      points: months.map((m) => ({
        month: m,
        p10: subjArr,
        p25: subjArr,
        p50: subjArr,
        p75: subjArr,
        p90: subjArr,
      })),
    };
  }
  const weights = weightedPeers.map((p) => p.weight);
  const peerT0 = weightedPeers.map((p) =>
    Math.max(minFloor, interpolateArr(p.comp.trajectory, landmarkMonth)),
  );
  const points: ArrFanPoint[] = months.map((m) => {
    const projected = weightedPeers.map(
      (p, idx) => subjArr * (interpolateArr(p.comp.trajectory, m) / peerT0[idx]),
    );
    return {
      month: m,
      p10: weightedQuantile(projected, weights, 0.1),
      p25: weightedQuantile(projected, weights, 0.25),
      p50: weightedQuantile(projected, weights, 0.5),
      p75: weightedQuantile(projected, weights, 0.75),
      p90: weightedQuantile(projected, weights, 0.9),
    };
  });
  return { landmark_month: landmarkMonth, subject_arr_t0: subjArr, points };
}

function projectCompTrajectory(
  comp: HistoricalComp,
  subjectArrT0: number,
  landmarkMonth: number,
  months: readonly number[],
): ProjectedPoint[] {
  const minFloor = _FAN.min_arr_floor_m;
  const subjArr = Math.max(minFloor, subjectArrT0);
  const baseT0 = Math.max(minFloor, interpolateArr(comp.trajectory, landmarkMonth));
  return months.map((m) => ({
    month: m,
    arr_m: subjArr * (interpolateArr(comp.trajectory, m) / baseT0),
  }));
}

function honestRoleLabel(
  role: CompRole,
  comp: HistoricalComp,
  landmarkMonth: number,
  horizon: number,
): string {
  const minFloor = _FAN.min_arr_floor_m;
  const arrT0 = Math.max(minFloor, interpolateArr(comp.trajectory, landmarkMonth));
  const arr36 = interpolateArr(comp.trajectory, horizon);
  const ratio = arr36 / arrT0;
  const eventM = roundHalfUp(Number(comp.event_month));
  if (comp.outcome_cause === "closure") return `Closed at +${eventM}m`;
  if (comp.outcome_cause === "censored") {
    if (ratio <= 1.35) return "Still at seed at m36, flat ARR";
    return `Still at seed at m36, slow growth (${ratio.toFixed(1)}x ARR)`;
  }
  if (role === "floor") return `Slower Series A at +${eventM}m (no closures in close peers)`;
  return comp.outcome_label;
}

function selectPrimaryComps(
  rankedPool: readonly RankedCompItem[],
  subjectArrT0: number,
  landmarkMonth: number,
  horizon: number,
): { selected: SelectedSandboxComp[]; relaxed: boolean } {
  if (!rankedPool.length) return { selected: [], relaxed: false };
  const qualifying = rankedPool.filter(
    (item) => item.adjusted_similarity >= SANDBOX_NAMED_COMP_MIN_SIMILARITY,
  );
  const relaxed = qualifying.length < SANDBOX_NAMED_COMP_MIN_COUNT;
  const pool = relaxed ? rankedPool : qualifying;
  const ranks = pool.map((item) => item.comp.outcome_rank).sort((a, b) => a - b);
  const months = fanMonthGrid(landmarkMonth, horizon);
  const matchedThresh = _SIM.matched_field_threshold;
  const diffThresh = _SIM.different_field_threshold;

  const summarize = (role: CompRole, item: RankedCompItem): SelectedSandboxComp => {
    const entries = Object.entries(item.pair.fields);
    const matched = [...entries]
      .filter(([key, score]) => !BINARY_FIELDS.has(key) && score >= matchedThresh)
      .sort((a, b) => b[1] - a[1] || compareIds(a[0], b[0]))
      .slice(0, 3)
      .map(([k]) => k);
    const different = [...entries]
      .filter(([key, score]) => !BINARY_FIELDS.has(key) && score < diffThresh)
      .sort((a, b) => a[1] - b[1] || compareIds(a[0], b[0]))
      .slice(0, 2)
      .map(([k]) => k);
    const { comp } = item;
    return {
      role,
      company_id: comp.company_id,
      display_name: comp.display_name,
      cohort_year: comp.cohort_year,
      macro_regime: comp.macro_regime,
      outcome_cause: comp.outcome_cause,
      outcome_rank: comp.outcome_rank,
      outcome_label: comp.outcome_label,
      honest_role_label: honestRoleLabel(role, comp, landmarkMonth, horizon),
      event_month: comp.event_month,
      valuation_m: comp.valuation_m,
      similarity: item.similarity,
      coverage: item.coverage,
      adjusted_similarity: item.adjusted_similarity,
      matched_fields: matched,
      different_fields: different,
      top_kpi_matches: item.pair.top_kpi_matches,
      dimensions: item.pair.dimensions.map((d) => ({
        dimension: d.dimension,
        similarity: d.similarity,
        coverage: d.coverage,
        matched_fields: [...d.matched_fields],
        different_fields: [...d.different_fields],
      })),
      summary: comp.summary,
      trajectory: comp.trajectory,
      projected_trajectory: projectCompTrajectory(comp, subjectArrT0, landmarkMonth, months),
    };
  };

  if (ranks[0] === ranks[ranks.length - 1]) {
    return { selected: [summarize("representative", pool[0])], relaxed };
  }
  let ceiling = pool[0];
  let floor = pool[0];
  for (const item of pool) {
    if (
      item.comp.outcome_rank > ceiling.comp.outcome_rank ||
      (item.comp.outcome_rank === ceiling.comp.outcome_rank &&
        item.adjusted_similarity > ceiling.adjusted_similarity)
    ) {
      ceiling = item;
    }
    if (
      item.comp.outcome_rank < floor.comp.outcome_rank ||
      (item.comp.outcome_rank === floor.comp.outcome_rank &&
        item.adjusted_similarity > floor.adjusted_similarity)
    ) {
      floor = item;
    }
  }
  const remaining = pool.filter(
    (item) =>
      item.comp.company_id !== ceiling.comp.company_id &&
      item.comp.company_id !== floor.comp.company_id,
  );
  const selected: SelectedSandboxComp[] = [summarize("ceiling", ceiling)];
  if (remaining.length) {
    const median = ranks[Math.floor((ranks.length - 1) / 2)];
    let typical = remaining[0];
    let bestDist = Math.abs(typical.comp.outcome_rank - median);
    for (const item of remaining) {
      const dist = Math.abs(item.comp.outcome_rank - median);
      if (
        dist < bestDist ||
        (dist === bestDist && item.adjusted_similarity > typical.adjusted_similarity)
      ) {
        typical = item;
        bestDist = dist;
      }
    }
    selected.push(summarize("typical", typical));
  }
  selected.push(summarize("floor", floor));
  return { selected, relaxed };
}

export type BootstrapScheme =
  "resample_topk_dirichlet" | "fixed_topk_bayesian" | "fixed_topk_bayesian_dirichlet";

export const DEFAULT_BOOTSTRAP_SCHEME: BootstrapScheme = "resample_topk_dirichlet";

export type ForecastOptions = {
  landmarkMonth?: number;
  subjectArrM?: number;
  macroRegime?: MacroRegime;
  horizon?: number;
  gamma?: number;
  priorStrength?: number;
  dirichletConcentration?: number;
  bootstrapSamples?: number;
  bootstrapScheme?: BootstrapScheme;
  seed?: number;
  exitTree?: ExitTreeOverrides;
};

const PRIOR_ONLY_EVENT_LABELS: Record<string, string> = { series_a: "Series A", closed: "closure" };

/**
 * Prior for the remaining window (L, H], given the company is still operating at month L.
 * Mirrors backend/portfolio_sandbox.py landmark_conditional_prior: constant cause-specific hazards
 * over (0, H], so staying operating has probability pOp ** ((H - L) / H) and event mass keeps the
 * L = 0 split. At L = 0 the rates are unchanged; as L approaches H all mass moves to operating.
 */
export function landmarkConditionalPrior(
  landmarkMonth: number,
  horizon: number = SANDBOX_HORIZON,
  rates: StateProbabilities = SANDBOX_PRIOR_RATES,
): StateProbabilities {
  const pOut = rates.outcome;
  const pOp = rates.operating;
  const pClo = rates.closure;
  if (landmarkMonth <= 0 || horizon <= 0) return { outcome: pOut, operating: pOp, closure: pClo };
  const remaining = Math.max(0, (horizon - landmarkMonth) / horizon);
  const stay = pOp ** remaining;
  const eventMass = 1 - stay;
  const eventTotal = pOut + pClo;
  if (eventTotal <= 0) return { outcome: 0, operating: 1, closure: 0 };
  return {
    outcome: (eventMass * pOut) / eventTotal,
    operating: stay,
    closure: (eventMass * pClo) / eventTotal,
  };
}

export function compSnapshotAtLandmark(comp: HistoricalComp, landmarkMonth: number): B2Snapshot {
  const series = comp.snapshots;
  if (series && series.length > 0) {
    let bestEntry: HistoricalCompSnapshot | null = null;
    let bestMonth = -Infinity;
    for (const entry of series) {
      const month = Number(entry.month);
      if (month <= landmarkMonth + 1e-12 && month >= bestMonth) {
        bestMonth = month;
        bestEntry = entry;
      }
    }
    if (!bestEntry) {
      throw new Error(
        `Historical comp ${comp.company_id} has no snapshot at or before month ${landmarkMonth}`,
      );
    }
    return bestEntry.snapshot;
  }
  return comp.snapshot;
}

export function forecastSandboxSnapshot(
  subjectSnapshot: B2Snapshot,
  comps: readonly HistoricalComp[],
  dealTerms: DealTerms,
  options: ForecastOptions = {},
): SandboxForecast {
  const landmarkMonth = options.landmarkMonth ?? 0;
  const macroRegime = options.macroRegime ?? "normal";
  const horizon = options.horizon ?? SANDBOX_HORIZON;
  const gamma = options.gamma ?? SANDBOX_GAMMA;
  const priorStrength = options.priorStrength ?? SANDBOX_PRIOR_STRENGTH;
  const dirichletConc = options.dirichletConcentration ?? SANDBOX_DIRICHLET_CONC;
  const bootstrapSamples = options.bootstrapSamples ?? SANDBOX_BOOTSTRAP_SAMPLES;
  const bootstrapScheme = options.bootstrapScheme ?? DEFAULT_BOOTSTRAP_SCHEME;
  const seed = options.seed ?? SANDBOX_SEED;

  const prior = landmarkConditionalPrior(landmarkMonth, horizon);
  const priorOut = prior.outcome;
  const priorOp = prior.operating;
  const priorClo = prior.closure;

  const riskSet = comps.filter((comp) => Number(comp.event_month) > landmarkMonth);
  const scored: RankedCompItem[] = riskSet
    .map((comp) => {
      const pair = scoreB2(subjectSnapshot, compSnapshotAtLandmark(comp, landmarkMonth));
      return {
        comp,
        pair,
        similarity: pair.similarity,
        coverage: pair.coverage,
        adjusted_similarity: pair.adjusted_similarity,
      };
    })
    .sort(
      (a, b) =>
        b.adjusted_similarity - a.adjusted_similarity ||
        compareIds(a.comp.company_id, b.comp.company_id),
    );
  const topPool = scored.slice(0, SANDBOX_TOP_K);
  const activeComps: HistoricalComp[] = [];
  const weights: number[] = [];
  for (const item of topPool) {
    if (item.adjusted_similarity > 0) {
      activeComps.push(item.comp);
      weights.push(item.adjusted_similarity ** gamma);
    }
  }

  const nEff = weights.length ? effectiveSampleSize(weights) : 0;
  const maxSimilarity = topPool.length ? Math.max(...topPool.map((p) => p.adjusted_similarity)) : 0;

  const shrinkWithPrior = (
    cif: StateProbabilities,
    effN: number,
    pO: number,
    pOp: number,
    pC: number,
  ): StateProbabilities => {
    const denom = effN + priorStrength;
    const out = denom > 0 ? (effN * cif.outcome + priorStrength * pO) / denom : cif.outcome;
    const clo = denom > 0 ? (effN * cif.closure + priorStrength * pC) / denom : cif.closure;
    const op =
      denom > 0 ? (effN * cif.operating + priorStrength * pOp) / denom : Math.max(0, 1 - out - clo);
    return applyScenarioTilt(
      { outcome: out, closure: clo, operating: Math.max(0, op) },
      macroRegime,
    );
  };

  const stateEstimates = activeComps.length
    ? shrinkWithPrior(
        weightedCif3State(activeComps, weights, horizon, landmarkMonth),
        nEff,
        priorOut,
        priorOp,
        priorClo,
      )
    : applyScenarioTilt({ outcome: priorOut, closure: priorClo, operating: priorOp }, macroRegime);

  let stateIntervals90: Record<keyof StateProbabilities, [number, number]>;
  if (bootstrapSamples > 0 && scored.length) {
    const rng = mulberry32(seed);
    const replicates: Record<keyof StateProbabilities, number[]> = {
      outcome: [],
      closure: [],
      operating: [],
    };
    const nRisk = scored.length;
    const alphas = [dirichletConc * priorOut, dirichletConc * priorOp, dirichletConc * priorClo];
    for (let b = 0; b < bootstrapSamples; b += 1) {
      let drawComps: HistoricalComp[];
      let drawWeights: number[];
      let piB: readonly number[];
      if (bootstrapScheme === "resample_topk_dirichlet") {
        const drawnIds: number[] = [];
        for (let j = 0; j < nRisk; j += 1) drawnIds.push(Math.floor(rng() * nRisk));
        drawnIds.sort((a, b2) => a - b2);
        const drawTop = drawnIds.slice(0, SANDBOX_TOP_K).map((idx) => scored[idx]);
        piB = sampleDirichlet(alphas, rng);
        drawComps = [];
        drawWeights = [];
        for (const item of drawTop) {
          if (item.adjusted_similarity > 0) {
            drawComps.push(item.comp);
            drawWeights.push(item.adjusted_similarity ** gamma);
          }
        }
      } else {
        drawComps = activeComps;
        drawWeights = weights.map((w) => w * -Math.log(Math.max(1e-12, 1.0 - rng())));
        piB =
          bootstrapScheme === "fixed_topk_bayesian_dirichlet"
            ? sampleDirichlet(alphas, rng)
            : [priorOut, priorOp, priorClo];
      }
      const rep = drawComps.length
        ? shrinkWithPrior(
            weightedCif3State(drawComps, drawWeights, horizon, landmarkMonth),
            effectiveSampleSize(drawWeights),
            piB[0],
            piB[1],
            piB[2],
          )
        : applyScenarioTilt({ outcome: piB[0], closure: piB[2], operating: piB[1] }, macroRegime);
      replicates.outcome.push(rep.outcome);
      replicates.closure.push(rep.closure);
      replicates.operating.push(rep.operating);
    }
    for (const state of ["outcome", "closure", "operating"] as const) {
      replicates[state].sort((a, b) => a - b);
    }
    stateIntervals90 = {
      outcome: [percentile(replicates.outcome, 0.05), percentile(replicates.outcome, 0.95)],
      closure: [percentile(replicates.closure, 0.05), percentile(replicates.closure, 0.95)],
      operating: [percentile(replicates.operating, 0.05), percentile(replicates.operating, 0.95)],
    };
  } else {
    stateIntervals90 = {
      outcome: [stateEstimates.outcome, stateEstimates.outcome],
      closure: [stateEstimates.closure, stateEstimates.closure],
      operating: [stateEstimates.operating, stateEstimates.operating],
    };
  }

  let nOutEvents = 0;
  let nCloEvents = 0;
  let nOpEvents = 0;
  for (const item of topPool) {
    const evMonth = Number(item.comp.event_month);
    const cause = item.comp.outcome_cause;
    if (cause === "outcome" && evMonth > landmarkMonth && evMonth <= horizon) nOutEvents += 1;
    if (cause === "closure" && evMonth > landmarkMonth && evMonth <= horizon) nCloEvents += 1;
    if (!((cause === "outcome" || cause === "closure") && evMonth <= horizon)) nOpEvents += 1;
  }
  const priorOnlyStates: string[] = [];
  if (nOutEvents === 0) priorOnlyStates.push("series_a");
  if (nOpEvents === 0) priorOnlyStates.push("operating");
  if (nCloEvents === 0) priorOnlyStates.push("closed");

  const subjArrVal = options.subjectArrM ?? _FAN.min_arr_floor_m;
  const { selected: selectedComps, relaxed: relaxedNamedComps } = selectPrimaryComps(
    topPool,
    subjArrVal,
    landmarkMonth,
    horizon,
  );
  const arrFan = projectSubjectArrFan(subjArrVal, landmarkMonth, topPool, horizon, gamma);

  const reasons: string[] = [];
  if (riskSet.length < SANDBOX_MIN_RISK_SET) {
    reasons.push(
      `Fewer than ${SANDBOX_MIN_RISK_SET} historical comps survived past +${roundHalfUp(landmarkMonth)}m.`,
    );
  }
  if (maxSimilarity < SANDBOX_MIN_MAX_SIMILARITY) {
    reasons.push(
      `Closest landmarked peer similarity is below ${roundHalfUp(SANDBOX_MIN_MAX_SIMILARITY * 100)}% — profile sits outside historical support.`,
    );
  }
  if (nEff < SANDBOX_MIN_N_EFF) {
    reasons.push(
      `Effective peer sample size (n_eff = ${nEff.toFixed(1)}) is below ${SANDBOX_MIN_N_EFF.toFixed(1)} — forecast relies on too few close peers.`,
    );
  }
  if (relaxedNamedComps) {
    reasons.push(
      `Fewer than ${SANDBOX_NAMED_COMP_MIN_COUNT} landmarked peers clear ${roundHalfUp(SANDBOX_NAMED_COMP_MIN_SIMILARITY * 100)}% similarity.`,
    );
  }
  const unsupportedEvents = priorOnlyStates
    .filter((state) => state in PRIOR_ONLY_EVENT_LABELS)
    .map((state) => PRIOR_ONLY_EVENT_LABELS[state]);
  if (unsupportedEvents.length) {
    reasons.push(
      `No close peer had a ${unsupportedEvents.join(" or ")} event in (+${roundHalfUp(landmarkMonth)}m, +${roundHalfUp(horizon)}m]; those odds come from the assumed prior alone.`,
    );
  }

  const extrapolationWarning: ExtrapolationWarning = {
    active: reasons.length > 0,
    reasons,
    max_similarity: maxSimilarity,
    effective_sample_size: nEff,
    min_max_similarity: SANDBOX_MIN_MAX_SIMILARITY,
    min_effective_sample_size: SANDBOX_MIN_N_EFF,
    relaxed_named_comps: relaxedNamedComps,
  };
  const conditionalMoic = computeConditionalMoic(dealTerms, seed, options.exitTree);
  const expectedMoic = conditionalMoic.mean;
  const {
    signal,
    rationale,
    reason_codes: reasonCodes,
  } = reserveSignal(
    stateEstimates,
    conditionalMoic,
    dealTerms,
    extrapolationWarning,
    priorOnlyStates,
  );

  return {
    similarity_version: B2_VERSION,
    macro_regime: macroRegime,
    landmark_month: landmarkMonth,
    remaining_horizon_months: Math.max(0, horizon - landmarkMonth),
    horizon_months: horizon,
    risk_set_count: riskSet.length,
    base_rates: { outcome: priorOut, operating: priorOp, closure: priorClo },
    effective_sample_size: nEff,
    max_similarity: maxSimilarity,
    peer_count: topPool.length,
    prior_only_states: priorOnlyStates,
    state_estimates: stateEstimates,
    state_intervals_90: stateIntervals90,
    p_series_a_from_today: stateEstimates.outcome,
    conditional_follow_on_moic: conditionalMoic,
    extrapolation_warning: extrapolationWarning,
    conditional_moic_mean: expectedMoic,
    signal,
    signal_rationale: rationale,
    reason_codes: reasonCodes,
    arr_fan: arrFan,
    comps: selectedComps,
    top_peers: topPool.map((item) => ({
      company_id: item.comp.company_id,
      display_name: item.comp.display_name,
      similarity: item.similarity,
      coverage: item.coverage,
      adjusted_similarity: item.adjusted_similarity,
      outcome_cause: item.comp.outcome_cause,
      outcome_label: item.comp.outcome_label,
      event_month: item.comp.event_month,
      top_kpi_matches: item.pair.top_kpi_matches,
    })),
  };
}

function driftDriver(prevSnap: B2Snapshot, currSnap: B2Snapshot): string {
  const parts: string[] = [];
  if (prevSnap.burn_multiple != null && currSnap.burn_multiple != null) {
    const pBurn = Number(prevSnap.burn_multiple);
    const cBurn = Number(currSnap.burn_multiple);
    if (Math.abs(cBurn - pBurn) >= 0.1) {
      parts.push(`Burn ${pBurn.toFixed(1)}x -> ${cBurn.toFixed(1)}x`);
    }
  }
  if (prevSnap.yoy_growth != null && currSnap.yoy_growth != null) {
    const pGr = Number(prevSnap.yoy_growth);
    const cGr = Number(currSnap.yoy_growth);
    if (Math.abs(cGr - pGr) >= 0.08) {
      parts.push(`YoY ${roundHalfUp(pGr * 100)}% -> ${roundHalfUp(cGr * 100)}%`);
    }
  }
  if (prevSnap.ndr_pct != null && currSnap.ndr_pct != null) {
    const pNdr = Number(prevSnap.ndr_pct);
    const cNdr = Number(currSnap.ndr_pct);
    if (Math.abs(cNdr - pNdr) >= 3) {
      parts.push(`NDR ${roundHalfUp(pNdr)}% -> ${roundHalfUp(cNdr)}%`);
    }
  }
  return parts.length ? parts.slice(0, 2).join(", ") : "Operating KPIs steady vs. prior quarter";
}

export function computeQuarterlyDrift(
  company: PortfolioCompany,
  comps: readonly HistoricalComp[],
  options: ForecastOptions = {},
  currForecast?: SandboxForecast,
): QuarterlyDrift | null {
  if (company.quarters.length < 2) return null;
  const prevQ = company.quarters[company.quarters.length - 2];
  const currQ = company.quarters[company.quarters.length - 1];
  const currClock = Number(company.current_month_on_clock ?? 0);
  const prevClock = Math.max(0, currClock - 3);
  const prevForecast = forecastSandboxSnapshot(prevQ.snapshot, comps, company.deal_terms, {
    ...options,
    landmarkMonth: prevClock,
    subjectArrM: Number(prevQ.arr_m ?? 0.5),
  });
  const current =
    currForecast ??
    forecastSandboxSnapshot(currQ.snapshot, comps, company.deal_terms, {
      ...options,
      landmarkMonth: currClock,
      subjectArrM: Number(currQ.arr_m ?? 0.5),
    });
  return {
    previous_quarter: prevQ.quarter,
    current_quarter: currQ.quarter,
    delta_outcome: current.state_estimates.outcome - prevForecast.state_estimates.outcome,
    delta_closure: current.state_estimates.closure - prevForecast.state_estimates.closure,
    delta_moic: current.conditional_moic_mean - prevForecast.conditional_moic_mean,
    driver_summary: driftDriver(prevQ.snapshot, currQ.snapshot),
  };
}

export type FundPortfolioEntry = {
  company: PortfolioCompany;
  forecast: Pick<SandboxForecast, "state_estimates" | "conditional_moic_mean" | "signal">;
};

export type TvpiBin = {
  start: number;
  end: number;
  label: string;
  count: number;
  pct: number;
};

export type FundSimulationResult = {
  trials: number;
  deployment_rule: DeploymentRule;
  total_initial_m: number;
  reserve_pool_m: number;
  total_allocated_m: number;
  unallocated_cash_m: number;
  total_committed_m: number;
  expected_tvpi: number;
  p10_tvpi: number;
  p50_tvpi: number;
  p90_tvpi: number;
  cvar_10_tvpi: number;
  expected_irr: number;
  p10_irr: number;
  p50_irr: number;
  p90_irr: number;
  expected_dpi: number;
  p50_dpi: number;
  prob_lt_1x: number;
  prob_gte_3x: number;
  bins: TvpiBin[];
};

export type OosMetrics = {
  expected_tvpi: number;
  expected_tvpi_se: number;
  prob_gte_3x: number;
  prob_gte_3x_se: number;
  prob_lt_1x: number;
  prob_lt_1x_se: number;
  cvar_10_tvpi: number;
  cvar_10_tvpi_se: number;
};

export type OosEvaluation = {
  train_seed: number;
  eval_seeds: number[];
  trials_per_seed: number;
  strategies: Record<string, OosMetrics>;
  lift_vs_pro_rata: OosMetrics;
  lift_vs_naive: OosMetrics;
};

export const FUND_OOS_SEED_COUNT = 10;

export function requireEntryPostMoneyM(dealTerms: DealTerms): number {
  const val = dealTerms.entry_post_money_m;
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
    throw new Error("deal_terms.entry_post_money_m is required and must be positive");
  }
  return val;
}

export type FundMcOverrides = {
  rho?: number;
  alpha?: number;
  exit_cap_val_m?: number;
  exit_cap_multiple?: number;
  breakout_prob?: number;
  t_copula_df?: number;
  deployment_rule?: DeploymentRule;
};

type FundTrialMatrix = {
  seedPayoffs: number[][];
  followMults: number[][];
  callFracs: number[][];
  callTimes: number[][];
  exitTimes: number[][];
  realizedFlags: boolean[][];
  rule: DeploymentRule;
};

function buildFundTrialMatrix(
  entries: readonly FundPortfolioEntry[],
  trials: number,
  seed: number,
  overrides?: FundMcOverrides,
  deploymentRule?: DeploymentRule,
): FundTrialMatrix {
  const ruleRaw = deploymentRule ?? overrides?.deployment_rule ?? DEFAULT_DEPLOYMENT_RULE;
  const rule: DeploymentRule =
    ruleRaw === "bridge_at_landmark" ? "bridge_at_landmark" : "deploy_at_a";
  const rho = overrides?.rho ?? _MC.macro_correlation_rho;
  const sqrtRho = Math.sqrt(rho);
  const sqrtOneMinusRho = Math.sqrt(1 - rho);
  const tDf = overrides?.t_copula_df !== undefined ? Math.trunc(overrides.t_copula_df) : null;
  if (tDf !== null && (tDf < 2 || tDf % 2 !== 0)) {
    throw new Error(`t_copula_df must be an even integer >= 2, got ${tDf}`);
  }
  const alpha = overrides?.alpha ?? _MC.pareto_alpha;
  const exitCapVal = overrides?.exit_cap_val_m ?? _MC.exit_cap_val_m;
  const exitCapMult = overrides?.exit_cap_multiple ?? _MC.exit_cap_multiple;
  const dSeedToA = _MC.seed_to_series_a_dilution;
  const dSeedOp = _MC.seed_operating_dilution;
  const opMult = _MC.operating_exit_multiple_on_entry;
  const opSd = _MC.operating_exit_log_sd;
  const preCloLoss = _MC.pre_closure_bridge_loss_fraction;
  const opBridgeFrac = _MC.operating_bridge_deploy_fraction;

  const probs = resolveExitTreeProbs(
    overrides?.breakout_prob !== undefined ? { breakout: overrides.breakout_prob } : undefined,
  );
  const qBreak = probs.breakout;
  const qModest = probs.modest_exit;
  const floorRatio = _ECON.breakout_floor_ratio_of_v_high;
  const modestSd = _ECON.modest_exit_dispersion_log_sd;
  const modestDilFactor = _ECON.modest_exit_dilution_factor;
  const yBreak = _ECON.expected_years_to_exit_breakout;
  const yModest = _ECON.expected_years_to_exit_modest;
  const timeSd = 0.22;

  const rng = mulberry32(seed);
  const rngTime = mulberry32((seed ^ 0x51a7e3) >>> 0);
  const rngCopula = mulberry32((seed ^ 0x7c09a1) >>> 0);
  const nCompanies = entries.length;
  const seedPayoffs: number[][] = [];
  const followMults: number[][] = [];
  const callFracs: number[][] = [];
  const callTimes: number[][] = [];
  const exitTimes: number[][] = [];
  const realizedFlags: boolean[][] = [];

  const precomputed = entries.map((entry) => {
    const terms = entry.company.deal_terms;
    const entryPost = requireEntryPostMoneyM(terms);
    const initialCheck = Number(terms.initial_check_m);
    const nextPost = Math.max(0.1, Number(terms.next_post_money_m));
    const dPostA = minMaxDilution(Number(terms.future_dilution));
    const vHigh = Number(terms.v_high_m);
    const vMid = Number(terms.v_mid_m);
    const vMax = Math.max(1e-3, Math.min(exitCapVal, nextPost * exitCapMult));
    const vMin = Math.min(Math.max(nextPost * 1.25, vHigh * floorRatio), vMax / 1.05);
    const landmarkYrs = Number(entry.company.current_month_on_clock ?? 0) / 12;
    const states = entry.forecast.state_estimates;
    return {
      entryPost,
      seedOwn: initialCheck / entryPost,
      nextPost,
      dPostA,
      vMin,
      vMax,
      vMid,
      landmarkYrs,
      pOut: Number(states.outcome),
      pOp: Number(states.operating),
    };
  });

  for (let t = 0; t < trials; t += 1) {
    const zMacro = sampleStandardNormal(rng);
    const tScale = tDf !== null ? Math.sqrt((2 * sampleGamma(tDf / 2, rngCopula)) / tDf) : 1;
    const rowSeed = new Array<number>(nCompanies).fill(0);
    const rowFollow = new Array<number>(nCompanies).fill(0);
    const rowCallFrac = new Array<number>(nCompanies).fill(0);
    const rowCallTime = new Array<number>(nCompanies).fill(0);
    const rowExitTime = new Array<number>(nCompanies).fill(10);
    const rowRealized = new Array<boolean>(nCompanies).fill(false);
    for (let idx = 0; idx < nCompanies; idx += 1) {
      const spec = precomputed[idx];
      const eps = sampleStandardNormal(rng);
      const uExit = rng();
      const uTail = rng();
      const zOp = sampleStandardNormal(rng);
      const zTime = sampleStandardNormal(rngTime);
      const latent = sqrtRho * zMacro + sqrtOneMinusRho * eps;
      const uCorr = 1 - (tDf !== null ? studentTCdf(latent / tScale, tDf) : normalCdf(latent));
      const lYrs = spec.landmarkYrs;

      if (uCorr < spec.pOut) {
        const tCall =
          rule === "bridge_at_landmark" ? Math.max(0.25, lYrs) : Math.max(0.5, lYrs + 0.75);
        rowCallFrac[idx] = 1;
        rowCallTime[idx] = tCall;
        let exitVal: number;
        let dilEff: number;
        if (uExit < qBreak) {
          exitVal = sampleTruncatedPareto(uTail, alpha, spec.vMin, spec.vMax);
          dilEff = spec.dPostA;
          const rawT = tCall + yBreak * Math.exp(timeSd * zTime - 0.5 * timeSd * timeSd);
          rowExitTime[idx] = Math.min(12, Math.max(tCall + 2, rawT));
          rowRealized[idx] = true;
        } else if (uExit < qBreak + qModest) {
          exitVal = spec.vMid * Math.exp(modestSd * zOp - 0.5 * modestSd * modestSd);
          dilEff = spec.dPostA * modestDilFactor;
          const rawT = tCall + yModest * Math.exp(timeSd * zTime - 0.5 * timeSd * timeSd);
          rowExitTime[idx] = Math.min(10, Math.max(tCall + 1.5, rawT));
          rowRealized[idx] = true;
        } else {
          exitVal = 0;
          dilEff = spec.dPostA;
          rowExitTime[idx] = Math.min(10, tCall + 2);
          rowRealized[idx] = false;
        }
        rowSeed[idx] = spec.seedOwn * (1 - dSeedToA) * (1 - dilEff) * exitVal;
        rowFollow[idx] = ((1 - dilEff) * exitVal) / spec.nextPost;
      } else if (uCorr < spec.pOut + spec.pOp) {
        const opVal = spec.entryPost * opMult * Math.exp(opSd * zOp - 0.5 * opSd * opSd);
        rowSeed[idx] = spec.seedOwn * (1 - dSeedOp) * opVal;
        if (rule === "bridge_at_landmark") {
          rowFollow[idx] = opVal / spec.entryPost;
          rowCallFrac[idx] = 1;
          rowCallTime[idx] = Math.max(0.25, lYrs);
        } else {
          rowFollow[idx] = opBridgeFrac * (opVal / spec.entryPost) + (1 - opBridgeFrac);
          rowCallFrac[idx] = opBridgeFrac;
          rowCallTime[idx] = Math.max(0.5, lYrs + 0.5);
        }
        rowExitTime[idx] = 10;
        rowRealized[idx] = false;
      } else {
        rowSeed[idx] = 0;
        if (rule === "bridge_at_landmark") {
          rowFollow[idx] = 0;
          rowCallFrac[idx] = 1;
          rowCallTime[idx] = Math.max(0.25, lYrs);
        } else {
          rowFollow[idx] = 1 - preCloLoss;
          rowCallFrac[idx] = preCloLoss;
          rowCallTime[idx] = Math.max(0.25, lYrs + 0.25);
        }
        rowExitTime[idx] = Math.min(10, rowCallTime[idx] + 1);
        rowRealized[idx] = false;
      }
    }
    seedPayoffs.push(rowSeed);
    followMults.push(rowFollow);
    callFracs.push(rowCallFrac);
    callTimes.push(rowCallTime);
    exitTimes.push(rowExitTime);
    realizedFlags.push(rowRealized);
  }
  return { seedPayoffs, followMults, callFracs, callTimes, exitTimes, realizedFlags, rule };
}

function evaluateFundMatrix(
  entries: readonly FundPortfolioEntry[],
  allocations: Readonly<Record<string, number>>,
  seedPayoffs: readonly (readonly number[])[],
  followMults: readonly (readonly number[])[],
  reservePoolM: number,
  hurdleTvpi: number,
  downsideTvpi: number,
  includeBins: boolean,
  cf?: {
    callFracs: readonly (readonly number[])[];
    callTimes: readonly (readonly number[])[];
    exitTimes: readonly (readonly number[])[];
    realizedFlags: readonly (readonly boolean[])[];
    rule: DeploymentRule;
  },
): FundSimulationResult {
  const trials = seedPayoffs.length;
  const totalInitialM = entries.reduce(
    (sum, { company }) => sum + Number(company.deal_terms.initial_check_m),
    0,
  );
  let totalAllocatedM = 0;
  const normalizedAlloc = entries.map(({ company }) => {
    const requested = Math.max(0, Number(allocations[company.company_id] ?? 0));
    const granted = Math.min(requested, Math.max(0, reservePoolM - totalAllocatedM));
    totalAllocatedM += granted;
    return granted;
  });
  const unallocatedCashM = Math.max(0, reservePoolM - totalAllocatedM);
  const totalCommittedM = Math.max(0.1, totalInitialM + reservePoolM);

  const binCount = _MC.histogram_bin_count;
  const binWidth = _MC.histogram_bin_width;
  const counts = new Array<number>(binCount).fill(0);
  const tvpis: number[] = [];
  const dpis: number[] = [];
  const irrs: number[] = [];
  let sumTvpi = 0;
  let sumDpi = 0;
  let sumIrr = 0;
  let hurdleHits = 0;
  let downsideHits = 0;
  const nCompanies = entries.length;

  for (let t = 0; t < trials; t += 1) {
    const sRow = seedPayoffs[t];
    const fRow = followMults[t];
    let proceeds = unallocatedCashM;
    let realizedProceeds = 0;
    const cfs: [number, number][] = cf ? [[0, -totalInitialM]] : [];
    for (let idx = 0; idx < nCompanies; idx += 1) {
      const alloc = normalizedAlloc[idx];
      const gross = sRow[idx] + alloc * fRow[idx];
      proceeds += gross;
      if (cf) {
        const cfFrac = cf.callFracs[t][idx];
        const tCall = cf.callTimes[t][idx];
        const tExit = cf.exitTimes[t][idx];
        const isReal = cf.realizedFlags[t][idx];
        const calledAmt = alloc * cfFrac;
        if (calledAmt > 0) cfs.push([tCall, -calledAmt]);
        if (isReal) {
          realizedProceeds += gross;
          if (gross > 0) cfs.push([tExit, gross]);
        } else {
          const uncalledRefund = alloc * (1 - cfFrac);
          const terminalNav = Math.max(0, gross - uncalledRefund);
          if (terminalNav > 0) cfs.push([tExit, terminalNav]);
        }
      }
    }
    const tvpi = proceeds / totalCommittedM;
    tvpis.push(tvpi);
    sumTvpi += tvpi;
    if (cf) {
      const dpi = realizedProceeds / totalCommittedM;
      const irr = solveIrr(cfs);
      dpis.push(dpi);
      irrs.push(irr);
      sumDpi += dpi;
      sumIrr += irr;
    }
    if (tvpi >= hurdleTvpi) hurdleHits += 1;
    if (tvpi < downsideTvpi) downsideHits += 1;
    if (includeBins) {
      const binIdx = Math.min(binCount - 1, Math.max(0, Math.floor(tvpi / binWidth)));
      counts[binIdx] += 1;
    }
  }

  tvpis.sort((a, b) => a - b);
  dpis.sort((a, b) => a - b);
  irrs.sort((a, b) => a - b);
  const tailCount = tvpis.length ? Math.max(1, Math.floor(0.1 * tvpis.length)) : 0;
  let tailSum = 0;
  for (let i = 0; i < tailCount; i += 1) tailSum += tvpis[i];
  const cvar10Tvpi = tailCount ? tailSum / tailCount : 0;
  const bins: TvpiBin[] = includeBins
    ? counts.map((count, idx) => {
        const start = Number((idx * binWidth).toFixed(1));
        const end = Number(((idx + 1) * binWidth).toFixed(1));
        return {
          start,
          end,
          label:
            idx === binCount - 1
              ? `${start.toFixed(1)}x+`
              : `${start.toFixed(1)}–${end.toFixed(1)}x`,
          count,
          pct: trials ? count / trials : 0,
        };
      })
    : [];

  return {
    trials,
    deployment_rule: cf?.rule ?? DEFAULT_DEPLOYMENT_RULE,
    total_initial_m: totalInitialM,
    reserve_pool_m: reservePoolM,
    total_allocated_m: totalAllocatedM,
    unallocated_cash_m: unallocatedCashM,
    total_committed_m: totalCommittedM,
    expected_tvpi: trials ? sumTvpi / trials : 0,
    p10_tvpi: tvpis.length ? percentile(tvpis, 0.1) : 0,
    p50_tvpi: tvpis.length ? percentile(tvpis, 0.5) : 0,
    p90_tvpi: tvpis.length ? percentile(tvpis, 0.9) : 0,
    cvar_10_tvpi: cvar10Tvpi,
    expected_irr: irrs.length ? sumIrr / irrs.length : 0,
    p10_irr: irrs.length ? percentile(irrs, 0.1) : 0,
    p50_irr: irrs.length ? percentile(irrs, 0.5) : 0,
    p90_irr: irrs.length ? percentile(irrs, 0.9) : 0,
    expected_dpi: dpis.length ? sumDpi / dpis.length : 0,
    p50_dpi: dpis.length ? percentile(dpis, 0.5) : 0,
    prob_lt_1x: trials ? downsideHits / trials : 0,
    prob_gte_3x: trials ? hurdleHits / trials : 0,
    bins,
  };
}

const OOS_METRICS = ["expected_tvpi", "prob_gte_3x", "prob_lt_1x", "cvar_10_tvpi"] as const;

function meanSe(values: readonly number[]): [number, number] {
  const n = values.length;
  if (!n) return [0, 0];
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / n;
  if (n === 1) return [mean, 0];
  let sq = 0;
  for (const v of values) sq += (v - mean) ** 2;
  return [mean, Math.sqrt(sq / (n - 1) / n)];
}

function summarizeOos(runs: readonly Record<(typeof OOS_METRICS)[number], number>[]): OosMetrics {
  const out = {} as OosMetrics;
  for (const m of OOS_METRICS) {
    const [mean, se] = meanSe(runs.map((r) => r[m]));
    out[m] = mean;
    out[`${m}_se`] = se;
  }
  return out;
}

export function evaluateOptimizerOos(
  entries: readonly FundPortfolioEntry[],
  optimalAlloc: Readonly<Record<string, number>>,
  proRataAlloc: Readonly<Record<string, number>>,
  naiveAlloc: Readonly<Record<string, number>>,
  options: {
    trainSeed?: number;
    evalSeeds?: readonly number[];
    trials?: number;
    reservePoolM?: number;
    hurdleTvpi?: number;
    downsideTvpi?: number;
    deploymentRule?: DeploymentRule;
  } = {},
): OosEvaluation {
  const trainSeed = options.trainSeed ?? FUND_MONTE_CARLO_SEED;
  const evalSeeds = options.evalSeeds
    ? [...options.evalSeeds]
    : Array.from({ length: FUND_OOS_SEED_COUNT }, (_, i) => trainSeed + i + 1);
  const trials = options.trials ?? FUND_MONTE_CARLO_TRIALS;
  const reservePoolM = options.reservePoolM ?? FUND_RESERVE_POOL_M;
  const hurdleTvpi = options.hurdleTvpi ?? FUND_HURDLE_TVPI;
  const downsideTvpi = options.downsideTvpi ?? FUND_DOWNSIDE_TVPI;
  const deploymentRule = options.deploymentRule ?? DEFAULT_DEPLOYMENT_RULE;
  const allocMap: Record<string, Readonly<Record<string, number>>> = {
    optimal_crn: optimalAlloc,
    equal_pro_rata: proRataAlloc,
    naive_top_odds: naiveAlloc,
  };
  const runs: Record<string, Record<(typeof OOS_METRICS)[number], number>[]> = {
    optimal_crn: [],
    equal_pro_rata: [],
    naive_top_odds: [],
  };
  for (const seed of evalSeeds) {
    const { seedPayoffs, followMults } = buildFundTrialMatrix(
      entries,
      trials,
      seed,
      undefined,
      deploymentRule,
    );
    for (const [name, alloc] of Object.entries(allocMap)) {
      const sim = evaluateFundMatrix(
        entries,
        alloc,
        seedPayoffs,
        followMults,
        reservePoolM,
        hurdleTvpi,
        downsideTvpi,
        false,
      );
      runs[name].push({
        expected_tvpi: sim.expected_tvpi,
        prob_gte_3x: sim.prob_gte_3x,
        prob_lt_1x: sim.prob_lt_1x,
        cvar_10_tvpi: sim.cvar_10_tvpi,
      });
    }
  }
  const pairedLift = (baseName: string): OosMetrics =>
    summarizeOos(
      evalSeeds.map((_, i) => ({
        expected_tvpi: runs.optimal_crn[i].expected_tvpi - runs[baseName][i].expected_tvpi,
        prob_gte_3x: runs.optimal_crn[i].prob_gte_3x - runs[baseName][i].prob_gte_3x,
        prob_lt_1x: runs.optimal_crn[i].prob_lt_1x - runs[baseName][i].prob_lt_1x,
        cvar_10_tvpi: runs.optimal_crn[i].cvar_10_tvpi - runs[baseName][i].cvar_10_tvpi,
      })),
    );
  return {
    train_seed: trainSeed,
    eval_seeds: evalSeeds,
    trials_per_seed: trials,
    strategies: Object.fromEntries(
      Object.entries(runs).map(([name, items]) => [name, summarizeOos(items)]),
    ),
    lift_vs_pro_rata: pairedLift("equal_pro_rata"),
    lift_vs_naive: pairedLift("naive_top_odds"),
  };
}

export function simulateFundTvpi(
  entries: readonly FundPortfolioEntry[],
  allocations: Readonly<Record<string, number>>,
  options: {
    trials?: number;
    seed?: number;
    reservePoolM?: number;
    hurdleTvpi?: number;
    downsideTvpi?: number;
    overrides?: FundMcOverrides;
    deploymentRule?: DeploymentRule;
    includeBins?: boolean;
  } = {},
): FundSimulationResult {
  const trials = options.trials ?? FUND_MONTE_CARLO_TRIALS;
  const seed = options.seed ?? FUND_MONTE_CARLO_SEED;
  const reservePoolM = options.reservePoolM ?? FUND_RESERVE_POOL_M;
  const hurdleTvpi = options.hurdleTvpi ?? FUND_HURDLE_TVPI;
  const downsideTvpi = options.downsideTvpi ?? FUND_DOWNSIDE_TVPI;
  const includeBins = options.includeBins ?? true;
  const matrix = buildFundTrialMatrix(
    entries,
    trials,
    seed,
    options.overrides,
    options.deploymentRule,
  );
  return evaluateFundMatrix(
    entries,
    allocations,
    matrix.seedPayoffs,
    matrix.followMults,
    reservePoolM,
    hurdleTvpi,
    downsideTvpi,
    includeBins,
    {
      callFracs: matrix.callFracs,
      callTimes: matrix.callTimes,
      exitTimes: matrix.exitTimes,
      realizedFlags: matrix.realizedFlags,
      rule: matrix.rule,
    },
  );
}

export function equalProRataAllocations(
  entries: readonly FundPortfolioEntry[],
  reservePoolM = FUND_RESERVE_POOL_M,
  maxPerCompanyM = FUND_MAX_PER_COMPANY_M,
): Record<string, number> {
  if (!entries.length) return {};
  const perCompany = Math.min(maxPerCompanyM, reservePoolM / entries.length);
  const rounded = Math.round(perCompany * 100) / 100;
  return Object.fromEntries(entries.map(({ company }) => [company.company_id, rounded]));
}

export function naiveTopOddsAllocations(
  entries: readonly FundPortfolioEntry[],
  reservePoolM = FUND_RESERVE_POOL_M,
  maxPerCompanyM = FUND_MAX_PER_COMPANY_M,
  stepM = FUND_ALLOC_STEP_M,
): Record<string, number> {
  const allocations: Record<string, number> = Object.fromEntries(
    entries.map(({ company }) => [company.company_id, 0]),
  );
  const ordered = [...entries].sort(
    (a, b) =>
      b.forecast.state_estimates.outcome - a.forecast.state_estimates.outcome ||
      compareIds(a.company.company_id, b.company.company_id),
  );
  let remaining = reservePoolM;
  for (const { company } of ordered) {
    while (
      remaining >= stepM - 1e-9 &&
      allocations[company.company_id] + stepM <= maxPerCompanyM + 1e-9
    ) {
      allocations[company.company_id] =
        Math.round((allocations[company.company_id] + stepM) * 100) / 100;
      remaining = Math.round((remaining - stepM) * 100) / 100;
    }
  }
  return allocations;
}

type ScoreTuple = [number, number, number, number];

function betterScore(a: ScoreTuple, b: ScoreTuple): boolean {
  for (let i = 0; i < 4; i += 1) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

export function optimizeReserves(
  entries: readonly FundPortfolioEntry[],
  reservePoolM = FUND_RESERVE_POOL_M,
  maxPerCompanyM = FUND_MAX_PER_COMPANY_M,
  stepM = FUND_ALLOC_STEP_M,
  options: {
    trials?: number;
    seed?: number;
    hurdleTvpi?: number;
    downsideTvpi?: number;
    maxDownsideProbGuardrail?: number;
    deploymentRule?: DeploymentRule;
  } = {},
): Record<string, number> {
  const allocations: Record<string, number> = Object.fromEntries(
    entries.map(({ company }) => [company.company_id, 0]),
  );
  if (!entries.length || reservePoolM <= 0) return allocations;

  const trials = options.trials ?? FUND_MONTE_CARLO_TRIALS;
  const seed = options.seed ?? FUND_MONTE_CARLO_SEED;
  const hurdleTvpi = options.hurdleTvpi ?? FUND_HURDLE_TVPI;
  const downsideTvpi = options.downsideTvpi ?? FUND_DOWNSIDE_TVPI;
  const guardrail = options.maxDownsideProbGuardrail ?? _MC.max_downside_prob_guardrail;
  const deploymentRule = options.deploymentRule ?? DEFAULT_DEPLOYMENT_RULE;
  const { seedPayoffs, followMults } = buildFundTrialMatrix(
    entries,
    trials,
    seed,
    undefined,
    deploymentRule,
  );

  const scoreAlloc = (cand: Readonly<Record<string, number>>): ScoreTuple => {
    const res = evaluateFundMatrix(
      entries,
      cand,
      seedPayoffs,
      followMults,
      reservePoolM,
      hurdleTvpi,
      downsideTvpi,
      false,
    );
    const inGuardrail = res.prob_lt_1x <= guardrail + 1e-12 ? 1 : 0;
    return [inGuardrail, res.prob_gte_3x, res.expected_tvpi, -res.prob_lt_1x];
  };

  const cids = Object.keys(allocations).sort(compareIds);
  let remaining = reservePoolM;
  let currentScore = scoreAlloc(allocations);

  while (remaining >= stepM - 1e-9) {
    let bestCid: string | null = null;
    let bestScore = currentScore;
    for (const cid of cids) {
      if (allocations[cid] + stepM > maxPerCompanyM + 1e-9) continue;
      const cand = { ...allocations, [cid]: Math.round((allocations[cid] + stepM) * 100) / 100 };
      const candScore = scoreAlloc(cand);
      if (betterScore(candScore, bestScore)) {
        bestScore = candScore;
        bestCid = cid;
      }
    }
    if (bestCid === null) break;
    allocations[bestCid] = Math.round((allocations[bestCid] + stepM) * 100) / 100;
    remaining = Math.round((remaining - stepM) * 100) / 100;
    currentScore = bestScore;
  }

  let improved = true;
  while (improved) {
    improved = false;
    let bestSwap: [string, string] | null = null;
    let bestScore = currentScore;
    for (const src of cids) {
      if (allocations[src] < stepM - 1e-9) continue;
      for (const dst of cids) {
        if (src === dst || allocations[dst] + stepM > maxPerCompanyM + 1e-9) continue;
        const cand = {
          ...allocations,
          [src]: Math.round((allocations[src] - stepM) * 100) / 100,
          [dst]: Math.round((allocations[dst] + stepM) * 100) / 100,
        };
        const candScore = scoreAlloc(cand);
        if (betterScore(candScore, bestScore)) {
          bestScore = candScore;
          bestSwap = [src, dst];
        }
      }
    }
    if (bestSwap !== null) {
      const [src, dst] = bestSwap;
      allocations[src] = Math.round((allocations[src] - stepM) * 100) / 100;
      allocations[dst] = Math.round((allocations[dst] + stepM) * 100) / 100;
      currentScore = bestScore;
      improved = true;
    }
  }
  return allocations;
}
