import {
  DEFAULT_DEPLOYMENT_RULE,
  FUND_MONTE_CARLO_SEED,
  FUND_MONTE_CARLO_TRIALS,
  simulateFundTvpi,
  type DeploymentRule,
  type FundMcOverrides,
  type FundPortfolioEntry,
} from "./portfolio-engine.ts";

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

const SENSITIVITY_SPECS: ReadonlyArray<{
  id: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  baseLabel: string;
  low: FundMcOverrides;
  high: FundMcOverrides;
}> = [
  {
    id: "breakout",
    label: "Post-A breakout share",
    lowLabel: "26%",
    highLabel: "46%",
    baseLabel: "36%",
    low: { breakout_prob: 0.26 },
    high: { breakout_prob: 0.46 },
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
    low: { exit_cap_val_m: 2500, exit_cap_multiple: 50 },
    high: { exit_cap_val_m: 10000, exit_cap_multiple: 200 },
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
  {
    id: "copula_df",
    label: "Copula tail (Student-t ν)",
    lowLabel: "ν = 4 (heavy tails)",
    highLabel: "ν = 12 (moderate)",
    baseLabel: "Gaussian (ν = ∞)",
    low: { t_copula_df: 4 },
    high: { t_copula_df: 12 },
  },
];

export function computeFundSensitivity(
  entries: readonly FundPortfolioEntry[],
  allocations: Readonly<Record<string, number>>,
  trials = Math.min(800, FUND_MONTE_CARLO_TRIALS),
  seed = FUND_MONTE_CARLO_SEED,
  deploymentRule: DeploymentRule = DEFAULT_DEPLOYMENT_RULE,
): SensitivityRow[] {
  const base = simulateFundTvpi(entries, allocations, {
    trials,
    seed,
    deploymentRule,
    includeBins: false,
  });
  return SENSITIVITY_SPECS.map((spec) => {
    const lowRes = simulateFundTvpi(entries, allocations, {
      trials,
      seed,
      overrides: spec.low,
      deploymentRule,
      includeBins: false,
    });
    const highRes = simulateFundTvpi(entries, allocations, {
      trials,
      seed,
      overrides: spec.high,
      deploymentRule,
      includeBins: false,
    });
    const spread = Math.max(
      Math.abs(highRes.p50_tvpi - lowRes.p50_tvpi),
      Math.abs(highRes.p50_tvpi - base.p50_tvpi),
      Math.abs(lowRes.p50_tvpi - base.p50_tvpi),
    );
    return {
      id: spec.id,
      label: spec.label,
      lowLabel: spec.lowLabel,
      highLabel: spec.highLabel,
      baseLabel: spec.baseLabel,
      lowTvpi: lowRes.p50_tvpi,
      highTvpi: highRes.p50_tvpi,
      baseTvpi: base.p50_tvpi,
      lowDownside: lowRes.prob_lt_1x,
      highDownside: highRes.prob_lt_1x,
      baseDownside: base.prob_lt_1x,
      spread,
    };
  }).sort((a, b) => b.spread - a.spread || a.id.localeCompare(b.id));
}
