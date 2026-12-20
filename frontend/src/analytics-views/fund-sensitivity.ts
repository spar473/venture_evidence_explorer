import {
  FUND_DOWNSIDE_TVPI,
  FUND_MONTE_CARLO_SEED,
  FUND_MONTE_CARLO_TRIALS,
  FUND_RESERVE_POOL_M,
  SANDBOX_PARAMS,
  mulberry32,
  normalCdf,
  requireEntryPostMoneyM,
  sampleStandardNormal,
  sampleTruncatedPareto,
  type FundPortfolioEntry,
} from "./portfolio-engine";

export type SensitivityRow = {
  id: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  baseLabel: string;
  lowTvpi: number;
  highTvpi: number;
  baseTvpi: number;
  lowDownside: number;
  highDownside: number;
  baseDownside: number;
  spread: number;
};

type McOverrides = {
  rho?: number;
  alpha?: number;
  exitCapValM?: number;
  exitCapMultiple?: number;
  breakoutProb?: number;
};

function clampDilution(val: number): number {
  return Math.max(0, Math.min(0.95, val));
}

function medianOf(sorted: readonly number[]): number {
  const n = sorted.length;
  if (!n) return 0;
  const pos = (n - 1) * 0.5;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function runScenario(
  entries: readonly FundPortfolioEntry[],
  allocations: Readonly<Record<string, number>>,
  overrides: McOverrides,
  trials: number,
  seed: number,
): { p50Tvpi: number; probLt1x: number } {
  const mc = SANDBOX_PARAMS.fund_monte_carlo;
  const econ = SANDBOX_PARAMS.follow_on_economics;

  const rho = overrides.rho ?? mc.macro_correlation_rho;
  const sqrtRho = Math.sqrt(rho);
  const sqrtOneMinusRho = Math.sqrt(1 - rho);
  const alpha = overrides.alpha ?? mc.pareto_alpha;
  const exitCapVal = overrides.exitCapValM ?? mc.exit_cap_val_m;
  const exitCapMult = overrides.exitCapMultiple ?? mc.exit_cap_multiple;
  const qBreak = overrides.breakoutProb ?? econ.post_series_a_probs.breakout;
  const qModest = Math.max(0, Math.min(1 - qBreak, econ.post_series_a_probs.modest_exit));

  const dSeedToA = mc.seed_to_series_a_dilution;
  const dSeedOp = mc.seed_operating_dilution;
  const opMult = mc.operating_exit_multiple_on_entry;
  const opSd = mc.operating_exit_log_sd;
  const preCloLoss = mc.pre_closure_bridge_loss_fraction;
  const opBridgeFrac = mc.operating_bridge_deploy_fraction;
  const floorRatio = econ.breakout_floor_ratio_of_v_high;
  const modestSd = econ.modest_exit_dispersion_log_sd;
  const modestDilFactor = econ.modest_exit_dilution_factor;

  const totalInitialM = entries.reduce(
    (sum, { company }) => sum + Number(company.deal_terms.initial_check_m),
    0,
  );
  let totalAllocatedM = 0;
  const normalizedAlloc = entries.map(({ company }) => {
    const requested = Math.max(0, Number(allocations[company.company_id] ?? 0));
    const granted = Math.min(requested, Math.max(0, FUND_RESERVE_POOL_M - totalAllocatedM));
    totalAllocatedM += granted;
    return granted;
  });
  const unallocatedCashM = Math.max(0, FUND_RESERVE_POOL_M - totalAllocatedM);
  const totalCommittedM = Math.max(0.1, totalInitialM + FUND_RESERVE_POOL_M);

  const precomputed = entries.map((entry) => {
    const terms = entry.company.deal_terms;
    const entryPost = requireEntryPostMoneyM(terms);
    const initialCheck = Number(terms.initial_check_m);
    const nextPost = Math.max(0.1, Number(terms.next_post_money_m));
    const dPostA = clampDilution(Number(terms.future_dilution));
    const vHigh = Number(terms.v_high_m);
    const vMid = Number(terms.v_mid_m);
    const vMax = Math.max(1e-3, Math.min(exitCapVal, nextPost * exitCapMult));
    const vMin = Math.min(Math.max(nextPost * 1.25, vHigh * floorRatio), vMax / 1.05);
    const states = entry.forecast.state_estimates;
    return {
      entryPost,
      seedOwn: initialCheck / entryPost,
      nextPost,
      dPostA,
      vMin,
      vMax,
      vMid,
      pOut: Number(states.outcome),
      pOp: Number(states.operating),
    };
  });

  const rng = mulberry32(seed);
  const tvpis = new Array<number>(trials);
  let downsideHits = 0;
  for (let t = 0; t < trials; t += 1) {
    const zMacro = sampleStandardNormal(rng);
    let proceeds = unallocatedCashM;
    for (let idx = 0; idx < precomputed.length; idx += 1) {
      const spec = precomputed[idx];
      const eps = sampleStandardNormal(rng);
      const uExit = rng();
      const uTail = rng();
      const zOp = sampleStandardNormal(rng);
      const latent = sqrtRho * zMacro + sqrtOneMinusRho * eps;
      const uCorr = 1 - normalCdf(latent);

      let seedPayoff = 0;
      let followMult = 0;
      if (uCorr < spec.pOut) {
        let exitVal: number;
        let dilEff: number;
        if (uExit < qBreak) {
          exitVal = sampleTruncatedPareto(uTail, alpha, spec.vMin, spec.vMax);
          dilEff = spec.dPostA;
        } else if (uExit < qBreak + qModest) {
          exitVal = spec.vMid * Math.exp(modestSd * zOp - 0.5 * modestSd * modestSd);
          dilEff = spec.dPostA * modestDilFactor;
        } else {
          exitVal = 0;
          dilEff = spec.dPostA;
        }
        seedPayoff = spec.seedOwn * (1 - dSeedToA) * (1 - dilEff) * exitVal;
        followMult = ((1 - dilEff) * exitVal) / spec.nextPost;
      } else if (uCorr < spec.pOut + spec.pOp) {
        const opVal = spec.entryPost * opMult * Math.exp(opSd * zOp - 0.5 * opSd * opSd);
        seedPayoff = spec.seedOwn * (1 - dSeedOp) * opVal;
        followMult = opBridgeFrac * (opVal / spec.entryPost) + (1 - opBridgeFrac);
      } else {
        seedPayoff = 0;
        followMult = 1 - preCloLoss;
      }
      proceeds += seedPayoff + normalizedAlloc[idx] * followMult;
    }
    const tvpi = proceeds / totalCommittedM;
    tvpis[t] = tvpi;
    if (tvpi < FUND_DOWNSIDE_TVPI) downsideHits += 1;
  }
  tvpis.sort((a, b) => a - b);
  return { p50Tvpi: medianOf(tvpis), probLt1x: trials ? downsideHits / trials : 0 };
}

export function computeFundSensitivity(
  entries: readonly FundPortfolioEntry[],
  allocations: Readonly<Record<string, number>>,
  trials = Math.min(800, FUND_MONTE_CARLO_TRIALS),
  seed = FUND_MONTE_CARLO_SEED,
): SensitivityRow[] {
  const base = runScenario(entries, allocations, {}, trials, seed);
  const specs: Array<{
    id: string;
    label: string;
    lowLabel: string;
    highLabel: string;
    baseLabel: string;
    low: McOverrides;
    high: McOverrides;
  }> = [
    {
      id: "breakout",
      label: "Post-A breakout share",
      lowLabel: "26%",
      highLabel: "46%",
      baseLabel: "36%",
      low: { breakoutProb: 0.26 },
      high: { breakoutProb: 0.46 },
    },
    {
      id: "alpha",
      label: "Pareto tail shape (α)",
      lowLabel: "1.80 (lighter)",
      highLabel: "1.20 (heavier)",
      baseLabel: "1.45",
      low: { alpha: 1.8 },
      high: { alpha: 1.2 },
    },
    {
      id: "cap",
      label: "Exit valuation cap",
      lowLabel: "$2.5B / 50x",
      highLabel: "$10B / 200x",
      baseLabel: "$5B / 100x",
      low: { exitCapValM: 2500, exitCapMultiple: 50 },
      high: { exitCapValM: 10000, exitCapMultiple: 200 },
    },
    {
      id: "rho",
      label: "Cross-deal correlation (ρ)",
      lowLabel: "0.00",
      highLabel: "0.50",
      baseLabel: "0.35",
      low: { rho: 0.0 },
      high: { rho: 0.5 },
    },
  ];
  return specs
    .map((spec) => {
      const lowRes = runScenario(entries, allocations, spec.low, trials, seed);
      const highRes = runScenario(entries, allocations, spec.high, trials, seed);
      const spread = Math.max(
        Math.abs(highRes.p50Tvpi - lowRes.p50Tvpi),
        Math.abs(highRes.p50Tvpi - base.p50Tvpi),
        Math.abs(lowRes.p50Tvpi - base.p50Tvpi),
      );
      return {
        id: spec.id,
        label: spec.label,
        lowLabel: spec.lowLabel,
        highLabel: spec.highLabel,
        baseLabel: spec.baseLabel,
        lowTvpi: lowRes.p50Tvpi,
        highTvpi: highRes.p50Tvpi,
        baseTvpi: base.p50Tvpi,
        lowDownside: lowRes.probLt1x,
        highDownside: highRes.probLt1x,
        baseDownside: base.probLt1x,
        spread,
      };
    })
    .sort((a, b) => b.spread - a.spread);
}
