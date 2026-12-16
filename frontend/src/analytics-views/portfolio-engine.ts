export const B2_VERSION = "general-gower-b2:1";

export const SANDBOX_TOP_K = 12;
export const SANDBOX_MIN_N_EFF = 7.5;
export const SANDBOX_MIN_MAX_SIMILARITY = 0.6;
export const SANDBOX_HORIZON = 36.0;
export const SANDBOX_GAMMA = 2.0;
export const SANDBOX_PRIOR_STRENGTH = 4.0;
export const SANDBOX_BOOTSTRAP_SAMPLES = 300;
export const SANDBOX_SEED = 42;

export type MacroRegime = "tight" | "normal" | "frothy";
export type ReserveSignal = "FOLLOW-ON" | "HOLD" | "WATCHLIST";
export type CompRole = "ceiling" | "typical" | "floor" | "representative";

export const MACRO_REGIME_MULTIPLIERS: Record<MacroRegime, readonly [number, number]> = {
  normal: [1.0, 1.0],
  tight: [0.78, 1.2],
  frothy: [1.25, 0.85],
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

export const MARKET_REGIMES = ["tight", "normal", "frothy"] as const;

export type B2DimensionSpec = {
  name: string;
  weight: number;
  fields: readonly string[];
};

export const DIMENSIONS_B2: readonly B2DimensionSpec[] = [
  {
    name: "Product and customer",
    weight: 0.25,
    fields: ["product_type", "buyer", "business_model"],
  },
  {
    name: "Traction and efficiency",
    weight: 0.3,
    fields: ["burn_multiple", "yoy_growth", "ndr_pct"],
  },
  { name: "Trajectory momentum", weight: 0.15, fields: ["delta_burn_2q", "growth_accel_2q"] },
  {
    name: "Stage and team signal",
    weight: 0.15,
    fields: ["prototype", "paid_pilot", "full_time_team", "founder_prior_signal"],
  },
  {
    name: "Funding context and market",
    weight: 0.15,
    fields: ["months_since_founding", "round_size_band", "sector", "market_regime"],
  },
];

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
};

export type TrajectoryPoint = {
  month: number;
  arr_m: number;
  label: string;
  kind: string;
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
  trajectory: TrajectoryPoint[];
};

export type DealTerms = {
  initial_check_m: number;
  initial_post_money_m?: number;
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
  event_month: number;
  valuation_m: number;
  similarity: number;
  coverage: number;
  adjusted_similarity: number;
  matched_fields: string[];
  different_fields: string[];
  summary: string;
  trajectory: TrajectoryPoint[];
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
  horizon_months: number;
  base_rates: { outcome: number; closure: number };
  effective_sample_size: number;
  max_similarity: number;
  peer_count: number;
  state_estimates: StateProbabilities;
  state_intervals_90: Record<keyof StateProbabilities, [number, number]>;
  extrapolation_warning: ExtrapolationWarning;
  marginal_moic: number;
  signal: ReserveSignal;
  signal_rationale: string;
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
  }[];
};

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function logAgeSimilarity(left: number, right: number): number {
  const a = Math.max(0, left);
  const b = Math.max(0, right);
  return Math.max(0, 1 - Math.abs(Math.log1p(a) - Math.log1p(b)) / Math.log1p(120));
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
    } else if (name === "market_regime") {
      const regime = String(raw).trim().toLowerCase();
      if (!(MARKET_REGIMES as readonly string[]).includes(regime)) unknown[name] = raw;
      else known[name] = regime;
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
  if (Object.hasOwn(B2_VOCABULARY, name))
    return categoricalScoreB2(name, String(left), String(right));
  if (name === "burn_multiple")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / 3.5);
  if (name === "yoy_growth") {
    const a = Math.max(0, Number(left));
    const b = Math.max(0, Number(right));
    return Math.max(0, 1 - Math.abs(Math.log1p(a) - Math.log1p(b)) / Math.log(6));
  }
  if (name === "ndr_pct") return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / 70);
  if (name === "delta_burn_2q") return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / 2);
  if (name === "growth_accel_2q")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / 1);
  if (BINARY_FIELDS.has(name)) return Number(String(left) === String(right));
  if (name === "founder_prior_signal")
    return Math.max(0, 1 - Math.abs(Number(left) - Number(right)) / 2);
  if (name === "months_since_founding") return logAgeSimilarity(Number(left), Number(right));
  if (name === "round_size_band") {
    return (
      1 -
      Math.abs(
        (ROUND_BANDS_B2 as readonly string[]).indexOf(String(left)) -
          (ROUND_BANDS_B2 as readonly string[]).indexOf(String(right)),
      ) /
        6
    );
  }
  if (name === "market_regime") {
    return (
      1 -
      Math.abs(
        (MARKET_REGIMES as readonly string[]).indexOf(String(left)) -
          (MARKET_REGIMES as readonly string[]).indexOf(String(right)),
      ) /
        2
    );
  }
  return undefined;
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
  return {
    similarity,
    coverage,
    adjusted_similarity: confidenceAdjustedSimilarity(similarity, coverage),
    dimensions,
    fields: fieldScores,
  };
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

function effectiveSampleSize(weights: readonly number[]): number {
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

export function weightedCif3State(
  comps: readonly HistoricalComp[],
  weights: readonly number[],
  horizon = SANDBOX_HORIZON,
): { outcome: number; closure: number } {
  let atRisk = 0;
  for (const w of weights) atRisk += w;
  let survival = 1.0;
  let incOutcome = 0.0;
  let incClosure = 0.0;
  const groups = new Map<number, { outcome: number; closure: number; total: number }>();
  for (let i = 0; i < comps.length; i += 1) {
    const comp = comps[i];
    const weight = weights[i];
    const duration = Number(comp.event_month);
    if (duration <= horizon && weight > 0) {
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
  return { outcome: Math.min(1, incOutcome), closure: Math.min(1, incClosure) };
}

export function applyMacroRegime(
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

export function computeCohortBaseRates(
  comps: readonly HistoricalComp[],
  horizon = SANDBOX_HORIZON,
): { outcome: number; closure: number } {
  if (!comps.length) return { outcome: 0, closure: 0 };
  return weightedCif3State(
    comps,
    comps.map(() => 1.0),
    horizon,
  );
}

export function computeMarginalMoic(states: StateProbabilities, dealTerms: DealTerms): number {
  const nextPost = Math.max(0.1, Number(dealTerms.next_post_money_m));
  const dilution = Math.min(0.95, Math.max(0, Number(dealTerms.future_dilution)));
  const vHigh = Number(dealTerms.v_high_m);
  const vMid = Number(dealTerms.v_mid_m);
  const numerator =
    states.outcome * vHigh * (1 - dilution) + states.operating * vMid * (1 - 0.5 * dilution);
  return numerator / nextPost;
}

export function reserveSignal(
  states: StateProbabilities,
  expectedMoic: number,
  dealTerms: DealTerms,
  extrapolationWarning: ExtrapolationWarning,
): { signal: ReserveSignal; rationale: string } {
  const pOut = states.outcome;
  const pClo = states.closure;
  const nextPost = Number(dealTerms.next_post_money_m);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  if (pClo >= 0.3 || expectedMoic < 1.6) {
    let rationale: string;
    if (pClo >= 0.3 && expectedMoic < 1.6) {
      rationale = `Elevated closure risk (${pct(pClo)}) and ${expectedMoic.toFixed(2)}x follow-on MOIC breach reserve floor.`;
    } else if (pClo >= 0.3) {
      rationale = `Elevated closure risk (${pct(pClo)} >= 30%) overrides upside; preserve reserves.`;
    } else {
      rationale = `Next-dollar MOIC (${expectedMoic.toFixed(2)}x) sits below the 1.60x follow-on hurdle.`;
    }
    return { signal: "WATCHLIST", rationale };
  }
  if (expectedMoic >= 2.5 && pOut >= 0.45 && !extrapolationWarning.active) {
    return {
      signal: "FOLLOW-ON",
      rationale: `${pct(pOut)} Series A+ odds and ${expectedMoic.toFixed(2)}x next-dollar MOIC at $${nextPost}M post-money.`,
    };
  }
  if (extrapolationWarning.active) {
    return {
      signal: "HOLD",
      rationale:
        "Profile sits outside historical peer support; cap reserve posture at HOLD until verified.",
    };
  }
  if (pOut >= 0.45 && expectedMoic < 2.5) {
    return {
      signal: "HOLD",
      rationale: `Strong comps (${pct(pOut)} Series A+ odds), but $${nextPost}M post-money compresses next-dollar upside to ${expectedMoic.toFixed(2)}x.`,
    };
  }
  return {
    signal: "HOLD",
    rationale: `Selective pro-rata: ${pct(pOut)} Series A+ odds and ${expectedMoic.toFixed(2)}x follow-on MOIC.`,
  };
}

type RankedCompItem = {
  comp: HistoricalComp;
  pair: PairScoreB2;
  similarity: number;
  coverage: number;
  adjusted_similarity: number;
};

function selectPrimaryComps(rankedPool: readonly RankedCompItem[]): SelectedSandboxComp[] {
  if (!rankedPool.length) return [];
  const ranks = rankedPool.map((item) => item.comp.outcome_rank).sort((a, b) => a - b);

  const summarize = (role: CompRole, item: RankedCompItem): SelectedSandboxComp => {
    const entries = Object.entries(item.pair.fields);
    const matched = [...entries]
      .filter(([, score]) => score >= 0.75)
      .sort((a, b) => b[1] - a[1] || compareIds(a[0], b[0]))
      .slice(0, 3)
      .map(([k]) => k);
    const different = [...entries]
      .filter(([, score]) => score < 0.5)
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
      event_month: comp.event_month,
      valuation_m: comp.valuation_m,
      similarity: item.similarity,
      coverage: item.coverage,
      adjusted_similarity: item.adjusted_similarity,
      matched_fields: matched,
      different_fields: different,
      summary: comp.summary,
      trajectory: comp.trajectory,
    };
  };

  if (ranks[0] === ranks[ranks.length - 1]) {
    return [summarize("representative", rankedPool[0])];
  }
  let ceiling = rankedPool[0];
  let floor = rankedPool[0];
  for (const item of rankedPool) {
    if (item.comp.outcome_rank > ceiling.comp.outcome_rank) ceiling = item;
    if (item.comp.outcome_rank < floor.comp.outcome_rank) floor = item;
  }
  const remaining = rankedPool.filter(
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
      if (dist < bestDist) {
        typical = item;
        bestDist = dist;
      }
    }
    selected.push(summarize("typical", typical));
  }
  selected.push(summarize("floor", floor));
  return selected;
}

export type ForecastOptions = {
  macroRegime?: MacroRegime;
  baseRate?: number;
  closureBaseRate?: number;
  horizon?: number;
  gamma?: number;
  priorStrength?: number;
  bootstrapSamples?: number;
  seed?: number;
};

export function forecastSandboxSnapshot(
  subjectSnapshot: B2Snapshot,
  comps: readonly HistoricalComp[],
  dealTerms: DealTerms,
  options: ForecastOptions = {},
): SandboxForecast {
  const macroRegime = options.macroRegime ?? "normal";
  const horizon = options.horizon ?? SANDBOX_HORIZON;
  const gamma = options.gamma ?? SANDBOX_GAMMA;
  const priorStrength = options.priorStrength ?? SANDBOX_PRIOR_STRENGTH;
  const bootstrapSamples = options.bootstrapSamples ?? SANDBOX_BOOTSTRAP_SAMPLES;
  const seed = options.seed ?? SANDBOX_SEED;

  let baseRate = options.baseRate;
  let closureBaseRate = options.closureBaseRate;
  if (baseRate == null || closureBaseRate == null) {
    const coh = computeCohortBaseRates(comps, horizon);
    if (baseRate == null) baseRate = coh.outcome;
    if (closureBaseRate == null) closureBaseRate = coh.closure;
  }

  const scored: RankedCompItem[] = comps
    .map((comp) => {
      const pair = scoreB2(subjectSnapshot, comp.snapshot);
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
    if (item.similarity > 0) {
      activeComps.push(item.comp);
      weights.push(item.similarity ** gamma);
    }
  }

  const nEff = weights.length ? effectiveSampleSize(weights) : 0;
  const maxSimilarity = topPool.length ? Math.max(...topPool.map((p) => p.similarity)) : 0;

  const shrunkVector = (
    cif: { outcome: number; closure: number },
    effN: number,
  ): StateProbabilities => {
    const denom = effN + priorStrength;
    const out = denom > 0 ? (effN * cif.outcome + priorStrength * baseRate!) / denom : cif.outcome;
    const clo =
      denom > 0 ? (effN * cif.closure + priorStrength * closureBaseRate!) / denom : cif.closure;
    const op = Math.max(0, 1 - out - clo);
    return applyMacroRegime({ outcome: out, closure: clo, operating: op }, macroRegime);
  };

  let stateEstimates: StateProbabilities;
  let stateIntervals90: Record<keyof StateProbabilities, [number, number]>;
  if (activeComps.length) {
    const pointCif = weightedCif3State(activeComps, weights, horizon);
    stateEstimates = shrunkVector(pointCif, nEff);
    const rng = mulberry32(seed);
    const replicates: Record<keyof StateProbabilities, number[]> = {
      outcome: [],
      closure: [],
      operating: [],
    };
    const count = activeComps.length;
    for (let b = 0; b < bootstrapSamples; b += 1) {
      const sampleComps: HistoricalComp[] = [];
      const sampleWeights: number[] = [];
      for (let j = 0; j < count; j += 1) {
        const idx = Math.floor(rng() * count);
        sampleComps.push(activeComps[idx]);
        sampleWeights.push(weights[idx]);
      }
      const sampleCif = weightedCif3State(sampleComps, sampleWeights, horizon);
      const rep = shrunkVector(sampleCif, effectiveSampleSize(sampleWeights));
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
    stateEstimates = applyMacroRegime(
      {
        outcome: baseRate,
        closure: closureBaseRate,
        operating: Math.max(0, 1 - baseRate - closureBaseRate),
      },
      macroRegime,
    );
    stateIntervals90 = {
      outcome: [stateEstimates.outcome, stateEstimates.outcome],
      closure: [stateEstimates.closure, stateEstimates.closure],
      operating: [stateEstimates.operating, stateEstimates.operating],
    };
  }

  const reasons: string[] = [];
  if (maxSimilarity < SANDBOX_MIN_MAX_SIMILARITY) {
    reasons.push(
      "Closest historical peer similarity is below 60% — profile sits outside historical support.",
    );
  }
  if (nEff < SANDBOX_MIN_N_EFF) {
    reasons.push(
      "Effective peer sample size (n_eff) is below 7.5 — forecast relies on too few close peers.",
    );
  }
  const extrapolationWarning: ExtrapolationWarning = {
    active: reasons.length > 0,
    reasons,
    max_similarity: maxSimilarity,
    effective_sample_size: nEff,
    min_max_similarity: SANDBOX_MIN_MAX_SIMILARITY,
    min_effective_sample_size: SANDBOX_MIN_N_EFF,
  };
  const expectedMoic = computeMarginalMoic(stateEstimates, dealTerms);
  const { signal, rationale } = reserveSignal(
    stateEstimates,
    expectedMoic,
    dealTerms,
    extrapolationWarning,
  );
  const selectedComps = selectPrimaryComps(topPool);

  return {
    similarity_version: B2_VERSION,
    macro_regime: macroRegime,
    horizon_months: horizon,
    base_rates: { outcome: base_rate_value(baseRate), closure: base_rate_value(closureBaseRate) },
    effective_sample_size: nEff,
    max_similarity: maxSimilarity,
    peer_count: topPool.length,
    state_estimates: stateEstimates,
    state_intervals_90: stateIntervals90,
    extrapolation_warning: extrapolationWarning,
    marginal_moic: expectedMoic,
    signal,
    signal_rationale: rationale,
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
    })),
  };
}

function base_rate_value(val: number): number {
  return val;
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
      parts.push(`YoY ${Math.round(pGr * 100)}% -> ${Math.round(cGr * 100)}%`);
    }
  }
  if (prevSnap.ndr_pct != null && currSnap.ndr_pct != null) {
    const pNdr = Number(prevSnap.ndr_pct);
    const cNdr = Number(currSnap.ndr_pct);
    if (Math.abs(cNdr - pNdr) >= 3) {
      parts.push(`NDR ${Math.round(pNdr)}% -> ${Math.round(cNdr)}%`);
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
  const prevForecast = forecastSandboxSnapshot(prevQ.snapshot, comps, company.deal_terms, options);
  const current =
    currForecast ?? forecastSandboxSnapshot(currQ.snapshot, comps, company.deal_terms, options);
  return {
    previous_quarter: prevQ.quarter,
    current_quarter: currQ.quarter,
    delta_outcome: current.state_estimates.outcome - prevForecast.state_estimates.outcome,
    delta_closure: current.state_estimates.closure - prevForecast.state_estimates.closure,
    delta_moic: current.marginal_moic - prevForecast.marginal_moic,
    driver_summary: driftDriver(prevQ.snapshot, currQ.snapshot),
  };
}

export const FUND_RESERVE_POOL_M = 5.0;
export const FUND_MAX_PER_COMPANY_M = 2.0;
export const FUND_ALLOC_STEP_M = 0.5;
export const FUND_MONTE_CARLO_TRIALS = 2000;
export const FUND_MONTE_CARLO_SEED = 2026;
export const FUND_HURDLE_TVPI = 3.0;

export type FundPortfolioEntry = {
  company: PortfolioCompany;
  forecast: Pick<SandboxForecast, "state_estimates" | "marginal_moic" | "signal">;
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
  total_initial_m: number;
  reserve_pool_m: number;
  total_allocated_m: number;
  unallocated_cash_m: number;
  total_committed_m: number;
  expected_tvpi: number;
  p10_tvpi: number;
  p50_tvpi: number;
  p90_tvpi: number;
  prob_gte_3x: number;
  bins: TvpiBin[];
};

export function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function seedEntryPostMoneyM(dealTerms: DealTerms): number {
  if (dealTerms.initial_post_money_m != null && dealTerms.initial_post_money_m > 0) {
    return dealTerms.initial_post_money_m;
  }
  return Math.max(4.5, Math.min(10.0, dealTerms.next_post_money_m * 0.42));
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

export function optimizeReserves(
  entries: readonly FundPortfolioEntry[],
  reservePoolM = FUND_RESERVE_POOL_M,
  maxPerCompanyM = FUND_MAX_PER_COMPANY_M,
  stepM = FUND_ALLOC_STEP_M,
): Record<string, number> {
  const allocations: Record<string, number> = Object.fromEntries(
    entries.map(({ company }) => [company.company_id, 0]),
  );
  const eligible = [...entries]
    .filter(({ forecast }) => forecast.signal !== "WATCHLIST" && forecast.marginal_moic > 1.0)
    .sort((a, b) => {
      const scoreA = a.forecast.marginal_moic * (a.forecast.signal === "FOLLOW-ON" ? 1.05 : 1.0);
      const scoreB = b.forecast.marginal_moic * (b.forecast.signal === "FOLLOW-ON" ? 1.05 : 1.0);
      return (
        scoreB - scoreA ||
        b.forecast.marginal_moic - a.forecast.marginal_moic ||
        compareIds(a.company.company_id, b.company.company_id)
      );
    });
  let remaining = reservePoolM;
  for (const { company } of eligible) {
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

export function simulateFundTvpi(
  entries: readonly FundPortfolioEntry[],
  allocations: Readonly<Record<string, number>>,
  options: {
    trials?: number;
    seed?: number;
    reservePoolM?: number;
    hurdleTvpi?: number;
  } = {},
): FundSimulationResult {
  const trials = options.trials ?? FUND_MONTE_CARLO_TRIALS;
  const seed = options.seed ?? FUND_MONTE_CARLO_SEED;
  const reservePoolM = options.reservePoolM ?? FUND_RESERVE_POOL_M;
  const hurdleTvpi = options.hurdleTvpi ?? FUND_HURDLE_TVPI;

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

  const rng = mulberry32(seed);
  const tvpis: number[] = [];
  let sumTvpi = 0;
  let hurdleHits = 0;

  const binCount = 20;
  const binWidth = 0.4;
  const counts = new Array<number>(binCount).fill(0);

  for (let t = 0; t < trials; t += 1) {
    let proceeds = unallocatedCashM;
    for (let i = 0; i < entries.length; i += 1) {
      const { company, forecast } = entries[i];
      const u = rng();
      const z = sampleStandardNormal(rng);
      const terms = company.deal_terms;
      const dilution = Math.min(0.95, Math.max(0, Number(terms.future_dilution)));
      const seedOwn = Number(terms.initial_check_m) / seedEntryPostMoneyM(terms);
      const followOwn = normalizedAlloc[i] / Math.max(0.1, Number(terms.next_post_money_m));
      const pOut = forecast.state_estimates.outcome;
      const pOp = forecast.state_estimates.operating;

      if (u < pOut) {
        const mult = Math.min(4.5, Math.max(0.35, Math.exp(0.55 * z - 0.5 * 0.55 * 0.55)));
        const exitVal = Number(terms.v_high_m) * mult;
        proceeds += (seedOwn * 0.78 + followOwn) * (1 - dilution) * exitVal;
      } else if (u < pOut + pOp) {
        const mult = Math.min(1.8, Math.max(0.55, Math.exp(0.22 * z - 0.5 * 0.22 * 0.22)));
        const opVal = Number(terms.v_mid_m) * mult;
        proceeds += (seedOwn * 0.88 + followOwn) * (1 - 0.5 * dilution) * opVal;
      }
    }
    const tvpi = proceeds / totalCommittedM;
    tvpis.push(tvpi);
    sumTvpi += tvpi;
    if (tvpi >= hurdleTvpi) hurdleHits += 1;
    const binIdx = Math.min(binCount - 1, Math.max(0, Math.floor(tvpi / binWidth)));
    counts[binIdx] += 1;
  }

  tvpis.sort((a, b) => a - b);
  const bins: TvpiBin[] = counts.map((count, idx) => {
    const start = Number((idx * binWidth).toFixed(1));
    const end = Number(((idx + 1) * binWidth).toFixed(1));
    return {
      start,
      end,
      label:
        idx === binCount - 1 ? `${start.toFixed(1)}x+` : `${start.toFixed(1)}–${end.toFixed(1)}x`,
      count,
      pct: trials ? count / trials : 0,
    };
  });

  return {
    trials,
    total_initial_m: totalInitialM,
    reserve_pool_m: reservePoolM,
    total_allocated_m: totalAllocatedM,
    unallocated_cash_m: unallocatedCashM,
    total_committed_m: totalCommittedM,
    expected_tvpi: trials ? sumTvpi / trials : 0,
    p10_tvpi: percentile(tvpis, 0.1),
    p50_tvpi: percentile(tvpis, 0.5),
    p90_tvpi: percentile(tvpis, 0.9),
    prob_gte_3x: trials ? hurdleHits / trials : 0,
    bins,
  };
}
