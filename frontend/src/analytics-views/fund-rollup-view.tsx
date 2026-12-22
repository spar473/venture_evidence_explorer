import { useMemo, useState } from "react";
import { TierBadge } from "./tier";
import type { PortfolioSandboxPayload, SandboxReasonCode } from "./data";
import {
  FUND_ALLOC_STEP_M,
  FUND_HURDLE_TVPI,
  FUND_MAX_PER_COMPANY_M,
  FUND_RESERVE_POOL_M,
  SANDBOX_PARAMS,
  equalProRataAllocations,
  evaluateOptimizerOos,
  forecastSandboxSnapshot,
  formatProbWhole,
  formatSignedPp,
  naiveTopOddsAllocations,
  optimizeReserves,
  simulateFundTvpi,
  type DeploymentRule,
  type FundPortfolioEntry,
  type MacroRegime,
  type ReserveSignal,
} from "./portfolio-engine";
import { computeFundSensitivity } from "./fund-sensitivity";

function formatPct1(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function signalClass(signal: ReserveSignal): string {
  if (signal === "FOLLOW-ON") return "follow-on";
  if (signal === "WATCHLIST") return "watchlist";
  return "hold";
}

function signalColor(signal: ReserveSignal): string {
  if (signal === "FOLLOW-ON") return "#1240e0";
  if (signal === "WATCHLIST") return "#e8590c";
  return "#0f1b2d";
}

function formatSignedPp1(delta: number): string {
  const pp = delta * 100;
  return `${pp >= 0 ? "+" : ""}${pp.toFixed(1)} pp`;
}

// A gap that rounds to 0.00x is a tie, not a win.
function compareCvar(lift: number): string {
  if (Math.abs(lift) < 0.005) return "about the same";
  return lift > 0 ? "a better" : "a worse";
}

function formatSignedDelta(value: number, suffix: string, digits = 2): string {
  const sign = value >= 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}${suffix}`;
}

export function FundRollupView({
  payload,
  showSignals,
  onSelectCompany,
}: {
  payload: PortfolioSandboxPayload;
  /** False for imported companies, which may be real (docs/decisions.md, items 12 and 17). */
  showSignals: boolean;
  onSelectCompany: (companyId: string) => void;
}) {
  const [macroRegime, setMacroRegime] = useState<MacroRegime>("normal");
  const [deploymentRule, setDeploymentRule] = useState<DeploymentRule>("deploy_at_a");

  const entries: (FundPortfolioEntry & { reasonCodes: SandboxReasonCode[] })[] = useMemo(() => {
    return payload.portfolio.map((company) => {
      const latest = company.quarters[company.quarters.length - 1];
      const forecast =
        macroRegime === "normal"
          ? payload.forecasts[company.company_id]
          : forecastSandboxSnapshot(
              latest.snapshot,
              payload.historical_comps as unknown as Parameters<typeof forecastSandboxSnapshot>[1],
              company.deal_terms,
              {
                landmarkMonth: company.current_month_on_clock,
                subjectArrM: latest.arr_m,
                macroRegime,
              },
            );
      return {
        company: company as unknown as FundPortfolioEntry["company"],
        forecast: {
          state_estimates: {
            outcome: forecast.state_estimates.outcome ?? 0,
            closure: forecast.state_estimates.closure ?? 0,
            operating: forecast.state_estimates.operating ?? 0,
          },
          conditional_moic_mean: forecast.conditional_moic_mean,
          signal: forecast.signal as ReserveSignal,
        },
        reasonCodes: forecast.reason_codes,
      };
    });
  }, [macroRegime, payload]);

  const optimalAllocations = useMemo(
    () =>
      macroRegime === "normal" && deploymentRule === "deploy_at_a"
        ? payload.fund_benchmarks.optimal_crn.allocations
        : optimizeReserves(
            entries,
            FUND_RESERVE_POOL_M,
            FUND_MAX_PER_COMPANY_M,
            FUND_ALLOC_STEP_M,
            { deploymentRule },
          ),
    [deploymentRule, entries, macroRegime, payload],
  );

  const proRataAllocations = useMemo(
    () => equalProRataAllocations(entries, FUND_RESERVE_POOL_M, FUND_MAX_PER_COMPANY_M),
    [entries],
  );

  const naiveAllocations = useMemo(
    () =>
      naiveTopOddsAllocations(
        entries,
        FUND_RESERVE_POOL_M,
        FUND_MAX_PER_COMPANY_M,
        FUND_ALLOC_STEP_M,
      ),
    [entries],
  );

  const [allocations, setAllocations] = useState<Record<string, number>>(() => optimalAllocations);

  const sim = useMemo(
    () => simulateFundTvpi(entries, allocations, { deploymentRule }),
    [allocations, deploymentRule, entries],
  );
  const proRataSim = useMemo(
    () => simulateFundTvpi(entries, proRataAllocations, { deploymentRule }),
    [deploymentRule, entries, proRataAllocations],
  );
  const naiveSim = useMemo(
    () => simulateFundTvpi(entries, naiveAllocations, { deploymentRule }),
    [deploymentRule, entries, naiveAllocations],
  );
  const optimalSim = useMemo(
    () => simulateFundTvpi(entries, optimalAllocations, { deploymentRule }),
    [deploymentRule, entries, optimalAllocations],
  );
  const oos = useMemo(
    () =>
      macroRegime === "normal" && deploymentRule === "deploy_at_a"
        ? payload.optimizer_oos
        : evaluateOptimizerOos(entries, optimalAllocations, proRataAllocations, naiveAllocations, {
            deploymentRule,
          }),
    [
      deploymentRule,
      entries,
      macroRegime,
      naiveAllocations,
      optimalAllocations,
      payload,
      proRataAllocations,
    ],
  );

  const totalAllocated = useMemo(
    () =>
      Math.round(
        entries.reduce((sum, { company }) => sum + (allocations[company.company_id] ?? 0), 0) * 100,
      ) / 100,
    [allocations, entries],
  );
  const remainingBudget = Math.max(
    0,
    Math.round((FUND_RESERVE_POOL_M - totalAllocated) * 100) / 100,
  );

  const isOptimal = entries.every(
    ({ company }) =>
      Math.abs(
        (allocations[company.company_id] ?? 0) - (optimalAllocations[company.company_id] ?? 0),
      ) < 0.01,
  );

  const sortedEntries = useMemo(
    () =>
      [...entries].sort(
        (a, b) =>
          b.forecast.conditional_moic_mean - a.forecast.conditional_moic_mean ||
          a.company.company_id.localeCompare(b.company.company_id),
      ),
    [entries],
  );

  function setAllocation(companyId: string, desired: number) {
    setAllocations((prev) => {
      const otherTotal = entries.reduce(
        (sum, { company }) =>
          company.company_id === companyId ? sum : sum + (prev[company.company_id] ?? 0),
        0,
      );
      const maxAllowed = Math.min(
        FUND_MAX_PER_COMPANY_M,
        Math.max(0, FUND_RESERVE_POOL_M - otherTotal),
      );
      const clamped = Math.max(0, Math.min(maxAllowed, Math.round(desired * 2) / 2));
      return { ...prev, [companyId]: clamped };
    });
  }

  const liftExpected = sim.expected_tvpi - proRataSim.expected_tvpi;
  const liftP50 = sim.p50_tvpi - proRataSim.p50_tvpi;
  const liftHurdle = sim.prob_gte_3x - proRataSim.prob_gte_3x;
  const liftDownside = sim.prob_lt_1x - proRataSim.prob_lt_1x;

  // Histogram SVG geometry
  const histW = 640;
  const histH = 275;
  const hMargin = { top: 24, right: 20, bottom: 38, left: 46 };
  const hPlotW = histW - hMargin.left - hMargin.right;
  const hPlotH = histH - hMargin.top - hMargin.bottom;
  const maxBinPct = Math.max(0.12, ...sim.bins.map((b) => b.pct * 1.15));
  const maxTvpiAxis = 8.0;
  const hx = (tvpi: number) =>
    hMargin.left + (Math.max(0, Math.min(maxTvpiAxis, tvpi)) / maxTvpiAxis) * hPlotW;
  const hy = (pct: number) =>
    hMargin.top + hPlotH - (Math.max(0, Math.min(maxBinPct, pct)) / maxBinPct) * hPlotH;

  // Scatter Plot SVG geometry
  const scatW = 600;
  const scatH = 300;
  const sMargin = { top: 24, right: 28, bottom: 44, left: 56 };
  const sPlotW = scatW - sMargin.left - sMargin.right;
  const sPlotH = scatH - sMargin.top - sMargin.bottom;
  const maxClosure = 0.7;
  const maxOutcome = 0.8;
  const sx = (clo: number) =>
    sMargin.left + (Math.max(0, Math.min(maxClosure, clo)) / maxClosure) * sPlotW;
  const sy = (out: number) =>
    sMargin.top + sPlotH - (Math.max(0, Math.min(maxOutcome, out)) / maxOutcome) * sPlotH;

  const sensitivityRows = useMemo(
    () => computeFundSensitivity(entries, allocations, undefined, undefined, deploymentRule),
    [allocations, deploymentRule, entries],
  );
  const tornadoBounds = useMemo(() => {
    const vals = sensitivityRows.flatMap((r) => [r.lowTvpi, r.highTvpi, r.baseTvpi]);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const pad = Math.max(0.15, (maxVal - minVal) * 0.2);
    return { min: Math.max(0, minVal - pad), max: maxVal + pad };
  }, [sensitivityRows]);

  const bubbleNodes = useMemo(() => {
    const raw = entries
      .map(({ company, forecast, reasonCodes }) => {
        const alloc = allocations[company.company_id] ?? 0;
        const cx = sx(forecast.state_estimates.closure);
        const cy = sy(forecast.state_estimates.outcome);
        const r = alloc <= 0 ? 9 : 11 + (alloc / FUND_MAX_PER_COMPANY_M) * 12;
        const pricedOut = showSignals && reasonCodes.some((rc) => rc.code === "R4");
        return { company, forecast, alloc, cx, cy, r, pricedOut };
      })
      .sort((a, b) => a.cy - b.cy || a.cx - b.cx);

    for (let pass = 0; pass < 6; pass += 1) {
      for (let i = 0; i < raw.length; i += 1) {
        for (let j = i + 1; j < raw.length; j += 1) {
          const a = raw[i];
          const b = raw[j];
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.hypot(dx, dy);
          const minSep = Math.max(a.r, b.r) + 14;
          if (dist < minSep) {
            const angle = dist > 0.5 ? Math.atan2(dy, dx) : (j - i) * 0.9;
            const push = (minSep - dist) / 2;
            a.cx = Math.max(
              sMargin.left + a.r,
              Math.min(scatW - sMargin.right - a.r, a.cx - Math.cos(angle) * push),
            );
            a.cy = Math.max(
              sMargin.top + a.r,
              Math.min(scatH - sMargin.bottom - a.r, a.cy - Math.sin(angle) * push),
            );
            b.cx = Math.max(
              sMargin.left + b.r,
              Math.min(scatW - sMargin.right - b.r, b.cx + Math.cos(angle) * push),
            );
            b.cy = Math.max(
              sMargin.top + b.r,
              Math.min(scatH - sMargin.bottom - b.r, b.cy + Math.sin(angle) * push),
            );
          }
        }
      }
    }

    const placed: {
      company: FundPortfolioEntry["company"];
      forecast: FundPortfolioEntry["forecast"];
      alloc: number;
      cx: number;
      cy: number;
      r: number;
      pricedOut: boolean;
      lx: number;
      ly: number;
      anchor: "start" | "end";
    }[] = [];

    for (const node of raw) {
      const preferLeft = node.cx > scatW - 180;
      let lx = preferLeft ? node.cx - node.r - 8 : node.cx + node.r + 8;
      let ly = node.cy + 4;
      const anchor: "start" | "end" = preferLeft ? "end" : "start";
      const minGap = node.pricedOut ? 28 : 20;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const collides = placed.some(
          (other) => Math.abs(other.ly - ly) < minGap && Math.abs(other.lx - lx) < 130,
        );
        if (!collides) break;
        const offset = (attempt % 2 === 0 ? -1 : 1) * (Math.floor(attempt / 2) + 1) * 20;
        ly = Math.max(
          sMargin.top + 14,
          Math.min(scatH - sMargin.bottom - 14, node.cy + 4 + offset),
        );
      }
      lx = Math.max(sMargin.left + 4, Math.min(scatW - 8, lx));
      placed.push({ ...node, lx, ly, anchor });
    }
    return placed.sort((a, b) => b.r - a.r || a.cy - b.cy);
  }, [allocations, entries, showSignals]);

  const loo = payload.backtest_metrics;

  return (
    <div className="vee-sandbox-surface">
      <section className="vee-sb-hero-card">
        <div className="vee-sb-rollup-head">
          <div>
            <div className="vee-sb-meta-row">
              <span className="vee-sb-stage-badge">
                ${sim.total_initial_m.toFixed(1)}M Seed Deployed
              </span>
              <span className="vee-sb-sector-badge">
                ${sim.reserve_pool_m.toFixed(1)}M Reserve Pool
              </span>
              <span className="vee-sb-clock-badge">
                ${sim.total_committed_m.toFixed(1)}M Total Committed ·{" "}
                {sim.trials.toLocaleString("en-NZ")} Trials (ρ = 0.35, Pareto α = 1.45)
              </span>
            </div>
            <h1>Fund Reserve Rollup</h1>
            <p className="vee-sb-tagline">
              Correlated Gaussian copula &amp; right-truncated Pareto Monte Carlo over landmarked
              survival odds and conditional Series A valuations.
            </p>
          </div>

          <div
            className="vee-sb-regime-toggle"
            role="group"
            aria-label="Fund scenario tilt stress test"
          >
            <span className="vee-sb-regime-label">Scenario Tilt (illustrative assumption)</span>
            <div className="vee-sb-regime-buttons">
              {(
                [
                  ["normal", "Baseline (1.0x)"],
                  ["tight", "Tight Market Tilt"],
                  ["frothy", "Frothy Market Tilt"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={macroRegime === key}
                  className={macroRegime === key ? "active" : undefined}
                  onClick={() => setMacroRegime(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              className="vee-sb-regime-buttons"
              role="group"
              aria-label="Reserve deployment rule"
            >
              {(
                [
                  ["deploy_at_a", "Deploy at Series A"],
                  ["bridge_at_landmark", "Bridge at landmark L (100% loss on closure)"],
                ] as const
              ).map(([rule, label]) => (
                <button
                  key={rule}
                  type="button"
                  aria-pressed={deploymentRule === rule}
                  className={deploymentRule === rule ? "active" : undefined}
                  onClick={() => {
                    setDeploymentRule(rule);
                    setAllocations(
                      rule === "deploy_at_a" && macroRegime === "normal"
                        ? payload.fund_benchmarks.optimal_crn.allocations
                        : optimizeReserves(
                            entries,
                            FUND_RESERVE_POOL_M,
                            FUND_MAX_PER_COMPANY_M,
                            FUND_ALLOC_STEP_M,
                            { deploymentRule: rule },
                          ),
                    );
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="vee-sb-fund-kpis">
          <div className="vee-sb-fund-kpi">
            <span>
              Expected TVPI <TierBadge tier="simulated" compact />
            </span>
            <strong>{sim.expected_tvpi.toFixed(2)}x</strong>
            <small className={liftExpected >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(liftExpected, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi">
            <span>
              P(TVPI &lt; 1.0x) <TierBadge tier="simulated" compact />
            </span>
            <strong>{formatProbWhole(sim.prob_lt_1x)}</strong>
            <small className={liftDownside <= 0 ? "pos" : "neg"}>
              {formatSignedPp(liftDownside)} vs. pro-rata · CVaR 10%: {sim.cvar_10_tvpi.toFixed(2)}x
            </small>
          </div>
          <div className="vee-sb-fund-kpi">
            <span>
              P50 Median <TierBadge tier="simulated" compact />
            </span>
            <strong>{sim.p50_tvpi.toFixed(2)}x</strong>
            <small className={liftP50 >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(liftP50, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi">
            <span>
              P90 Power-Law <TierBadge tier="simulated" compact />
            </span>
            <strong>{sim.p90_tvpi.toFixed(2)}x</strong>
            <small className={sim.p90_tvpi - proRataSim.p90_tvpi >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(sim.p90_tvpi - proRataSim.p90_tvpi, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi highlight">
            <span>
              P(TVPI &ge; 3.0x) <TierBadge tier="simulated" compact />
            </span>
            <strong>{formatProbWhole(sim.prob_gte_3x)}</strong>
            <small className={liftHurdle >= 0 ? "pos" : "neg"}>
              {formatSignedPp(liftHurdle)} vs. pro-rata
            </small>
          </div>
        </div>

        <div className="vee-sb-bench-strip" aria-label="Reserve strategy benchmark comparison">
          <div className="vee-sb-bench-card">
            <strong title="Reserves chosen by the optimiser, scored on the same simulated draws as the other splits (common random numbers).">
              Optimised split (guardrail &le;24% below 1x)
            </strong>
            <span>
              P(&ge;3x): {formatProbWhole(optimalSim.prob_gte_3x)} · P(&lt;1x):{" "}
              {formatProbWhole(optimalSim.prob_lt_1x)} · P50: {optimalSim.p50_tvpi.toFixed(2)}x ·
              CVaR 10%: {optimalSim.cvar_10_tvpi.toFixed(2)}x · Median IRR:{" "}
              {formatPct1(optimalSim.p50_irr)} · E[DPI]: {optimalSim.expected_dpi.toFixed(2)}x
            </span>
          </div>
          <div className="vee-sb-bench-card">
            <strong>
              Equal Pro-Rata ($
              {(proRataAllocations[payload.portfolio[0]?.company_id ?? ""] ?? 0).toFixed(1)}M each)
            </strong>
            <span>
              P(&ge;3x): {formatProbWhole(proRataSim.prob_gte_3x)} · P(&lt;1x):{" "}
              {formatProbWhole(proRataSim.prob_lt_1x)} · P50: {proRataSim.p50_tvpi.toFixed(2)}x ·
              CVaR 10%: {proRataSim.cvar_10_tvpi.toFixed(2)}x · Median IRR:{" "}
              {formatPct1(proRataSim.p50_irr)} · E[DPI]: {proRataSim.expected_dpi.toFixed(2)}x
            </span>
          </div>
          <div className="vee-sb-bench-card">
            <strong>Naive Top-Odds (Ignores Valuation)</strong>
            <span>
              P(&ge;3x): {formatProbWhole(naiveSim.prob_gte_3x)} · P(&lt;1x):{" "}
              {formatProbWhole(naiveSim.prob_lt_1x)} · P50: {naiveSim.p50_tvpi.toFixed(2)}x · CVaR
              10%: {naiveSim.cvar_10_tvpi.toFixed(2)}x · Median IRR: {formatPct1(naiveSim.p50_irr)}{" "}
              · E[DPI]: {naiveSim.expected_dpi.toFixed(2)}x
            </span>
          </div>
        </div>

        <section
          className="vee-sb-oos-strip vee-sb-time-strip"
          aria-label="Time-adjusted return metrics"
        >
          <strong>
            Time &amp; realization (
            {deploymentRule === "bridge_at_landmark"
              ? "Bridge at landmark L · 100% loss on closure"
              : "Deploy at Series A · uncalled reserve returned"}
            )
          </strong>
          <span>
            Median IRR (higher is better): <strong>{formatPct1(sim.p50_irr)}</strong> (P10{" "}
            {formatPct1(sim.p10_irr)} – P90 {formatPct1(sim.p90_irr)}) · Expected DPI (realized
            exits only, higher is better): <strong>{sim.expected_dpi.toFixed(2)}x</strong> (excludes
            illiquid still-operating companies). IRR counts still-operating companies at their
            assumed value in year 10; exit timing is an unsourced assumption.
          </span>
        </section>

        <div className="vee-sb-oos-strip" aria-label="Fresh-draw optimiser check">
          <strong>
            Fresh-draw check (optimised on seed {oos.train_seed}, evaluated on{" "}
            {oos.eval_seeds.length} fresh seeds {oos.eval_seeds[0]}–
            {oos.eval_seeds[oos.eval_seeds.length - 1]})
          </strong>
          <span>
            Fresh simulation draws from the same assumed model. This checks the optimiser isn&apos;t
            fitting simulation noise; it does not test whether the assumptions are right.
          </span>
          <span>
            vs. Equal Pro-Rata: P(&ge;3x) {formatSignedPp1(oos.lift_vs_pro_rata.prob_gte_3x)} ±{" "}
            {(oos.lift_vs_pro_rata.prob_gte_3x_se * 100).toFixed(1)} pp · E[TVPI]{" "}
            {formatSignedDelta(oos.lift_vs_pro_rata.expected_tvpi, "x")} ±{" "}
            {oos.lift_vs_pro_rata.expected_tvpi_se.toFixed(2)}x · CVaR 10% (higher is better){" "}
            {formatSignedDelta(oos.lift_vs_pro_rata.cvar_10_tvpi, "x")} ±{" "}
            {oos.lift_vs_pro_rata.cvar_10_tvpi_se.toFixed(2)}x
          </span>
          <span>
            vs. Naive Top-Odds: P(&ge;3x) {formatSignedPp1(oos.lift_vs_naive.prob_gte_3x)} ±{" "}
            {(oos.lift_vs_naive.prob_gte_3x_se * 100).toFixed(1)} pp · E[TVPI]{" "}
            {formatSignedDelta(oos.lift_vs_naive.expected_tvpi, "x")} ±{" "}
            {oos.lift_vs_naive.expected_tvpi_se.toFixed(2)}x · CVaR 10%{" "}
            {formatSignedDelta(oos.lift_vs_naive.cvar_10_tvpi, "x")} ±{" "}
            {oos.lift_vs_naive.cvar_10_tvpi_se.toFixed(2)}x
          </span>
        </div>

        <p className="vee-sb-fund-takeaway">
          {(() => {
            const optCvar = oos.strategies.optimal_crn.cvar_10_tvpi;
            const proCvar = oos.strategies.equal_pro_rata.cvar_10_tvpi;
            const naiveCvar = oos.strategies.naive_top_odds.cvar_10_tvpi;
            const cvarDirPro = compareCvar(oos.lift_vs_pro_rata.cvar_10_tvpi);
            const cvarDirNaive = compareCvar(oos.lift_vs_naive.cvar_10_tvpi);
            const naiveNote =
              Math.abs(oos.lift_vs_naive.prob_gte_3x) < 0.01
                ? " — practically no better than backing the highest-odds companies."
                : ".";
            return `On ${oos.eval_seeds.length} fresh simulation seeds, the optimised split scores ${formatSignedPp1(oos.lift_vs_pro_rata.prob_gte_3x)} ± ${(oos.lift_vs_pro_rata.prob_gte_3x_se * 100).toFixed(1)} pp vs. Equal Pro-Rata on P(≥3x) and ${formatSignedDelta(oos.lift_vs_pro_rata.expected_tvpi, "x")} E[TVPI], with ${cvarDirPro} worst-10% average (CVaR 10% ${optCvar.toFixed(2)}x vs ${proCvar.toFixed(2)}x), and sits ${formatSignedPp1(oos.lift_vs_naive.prob_gte_3x)} ± ${(oos.lift_vs_naive.prob_gte_3x_se * 100).toFixed(1)} pp vs. Naive Top-Odds with ${cvarDirNaive} worst-10% average (${optCvar.toFixed(2)}x vs ${naiveCvar.toFixed(2)}x)${naiveNote}`;
          })()}
        </p>
      </section>

      <div className="vee-sb-rollup-charts">
        <section className="vee-sb-card" aria-label="Fund TVPI distribution histogram">
          <div className="vee-sb-card-head">
            <div>
              <h2>
                TVPI Distribution (2,000 Correlated Pareto Trials)
                <TierBadge tier="simulated" compact />
              </h2>
              <p className="vee-sb-subtext">
                Orange &lt; 1.0x loss · Cobalt 1.0–3.0x · Navy &ge; 3.0x hurdle. Dashed marker shows
                Equal Pro-Rata P50.
              </p>
            </div>
          </div>

          <div className="vee-sb-svg-wrap">
            <svg
              viewBox={`0 0 ${histW} ${histH}`}
              role="group"
              aria-label={`Fund TVPI distribution histogram. Median ${sim.p50_tvpi.toFixed(2)}x, P90 ${sim.p90_tvpi.toFixed(2)}x.`}
            >
              <rect
                x={hx(sim.p10_tvpi)}
                y={hMargin.top}
                width={Math.max(2, hx(sim.p90_tvpi) - hx(sim.p10_tvpi))}
                height={hPlotH}
                fill="#1240e0"
                fillOpacity="0.06"
              />
              {[0, 0.05, 0.1, 0.15, 0.2]
                .filter((v) => v <= maxBinPct)
                .map((tick) => (
                  <g key={tick}>
                    <line
                      x1={hMargin.left}
                      x2={histW - hMargin.right}
                      y1={hy(tick)}
                      y2={hy(tick)}
                      stroke="#dbe3ef"
                    />
                    <text
                      x={hMargin.left - 8}
                      y={hy(tick) + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="#465976"
                    >
                      {Math.round(tick * 100)}%
                    </text>
                  </g>
                ))}
              {sim.bins.map((bin) => {
                const x1 = hx(bin.start) + 1.5;
                const x2 = hx(Math.min(maxTvpiAxis, bin.end)) - 1.5;
                const barH = Math.max(0, hMargin.top + hPlotH - hy(bin.pct));
                const fill =
                  bin.end <= 1.0
                    ? "#e8590c"
                    : bin.start >= FUND_HURDLE_TVPI
                      ? "#0f1b2d"
                      : "#1240e0";
                return (
                  <rect
                    key={bin.label}
                    x={x1}
                    y={hy(bin.pct)}
                    width={Math.max(2, x2 - x1)}
                    height={barH}
                    rx="2"
                    fill={fill}
                    fillOpacity={bin.start >= FUND_HURDLE_TVPI ? 0.9 : 0.78}
                  >
                    <title>
                      {bin.label}: {formatProbWhole(bin.pct)} ({bin.count} trials)
                    </title>
                  </rect>
                );
              })}
              {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((tick) => (
                <text
                  key={tick}
                  x={hx(tick)}
                  y={histH - 12}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#465976"
                >
                  {tick}x
                </text>
              ))}

              {/* Equal Pro-Rata P50 reference */}
              <line
                x1={hx(proRataSim.p50_tvpi)}
                x2={hx(proRataSim.p50_tvpi)}
                y1={hMargin.top + 8}
                y2={hMargin.top + hPlotH}
                stroke="#64748b"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              {/* 3.0x Target Hurdle */}
              <line
                x1={hx(FUND_HURDLE_TVPI)}
                x2={hx(FUND_HURDLE_TVPI)}
                y1={hMargin.top}
                y2={hMargin.top + hPlotH}
                stroke="#0f1b2d"
                strokeWidth="2"
                strokeDasharray="5 3"
              />
              <text
                x={
                  sim.p50_tvpi < FUND_HURDLE_TVPI
                    ? hx(FUND_HURDLE_TVPI) + 4
                    : hx(FUND_HURDLE_TVPI) - 4
                }
                y={hMargin.top + 11}
                textAnchor={sim.p50_tvpi < FUND_HURDLE_TVPI ? "start" : "end"}
                fontSize="11"
                fontWeight="700"
                fill="#0f1b2d"
              >
                3.0x Hurdle
              </text>

              {/* P10, P50, P90 markers */}
              {[
                {
                  label: `P10 ${sim.p10_tvpi.toFixed(1)}x`,
                  val: sim.p10_tvpi,
                  color: "#9a3412",
                  y: hMargin.top + 25,
                  anchor: "middle" as const,
                  dx: 0,
                },
                {
                  label: `P50 ${sim.p50_tvpi.toFixed(1)}x`,
                  val: sim.p50_tvpi,
                  color: "#0f1b2d",
                  y: hMargin.top + 11,
                  anchor: sim.p50_tvpi < FUND_HURDLE_TVPI ? ("end" as const) : ("start" as const),
                  dx: sim.p50_tvpi < FUND_HURDLE_TVPI ? -4 : 4,
                },
                {
                  label: `P90 ${sim.p90_tvpi.toFixed(1)}x`,
                  val: sim.p90_tvpi,
                  color: "#1240e0",
                  y: hMargin.top + 25,
                  anchor: "middle" as const,
                  dx: 0,
                },
              ].map((m) => (
                <g key={m.label}>
                  <line
                    x1={hx(m.val)}
                    x2={hx(m.val)}
                    y1={m.y + 4}
                    y2={hMargin.top + hPlotH}
                    stroke={m.color}
                    strokeWidth="1.8"
                  />
                  <text
                    x={hx(m.val) + m.dx}
                    y={m.y}
                    textAnchor={m.anchor}
                    fontSize="11"
                    fontWeight="700"
                    fill={m.color}
                  >
                    {m.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </section>

        <section className="vee-sb-card" aria-label="Portfolio risk and return scatter plot">
          <div className="vee-sb-card-head">
            <div>
              <h2>Portfolio Risk / Return Map</h2>
              <p className="vee-sb-subtext">
                Bubble size = reserve allocated.
                {showSignals && " Priced-out startups (R4) are annotated explicitly."}
              </p>
            </div>
          </div>

          <div className="vee-sb-svg-wrap">
            <svg
              viewBox={`0 0 ${scatW} ${scatH}`}
              role="group"
              aria-label="Portfolio risk versus return scatter plot"
            >
              {[0, 0.25, 0.5, 0.75].map((tick) => (
                <g key={tick}>
                  <line
                    x1={sMargin.left}
                    x2={scatW - sMargin.right}
                    y1={sy(tick)}
                    y2={sy(tick)}
                    stroke="#dbe3ef"
                  />
                  <text
                    x={sMargin.left - 8}
                    y={sy(tick) + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#465976"
                  >
                    {Math.round(tick * 100)}%
                  </text>
                </g>
              ))}
              {[0, 0.2, 0.4, 0.6].map((tick) => (
                <g key={tick}>
                  <line
                    x1={sx(tick)}
                    x2={sx(tick)}
                    y1={sMargin.top}
                    y2={scatH - sMargin.bottom}
                    stroke="#dbe3ef"
                  />
                  <text
                    x={sx(tick)}
                    y={scatH - 14}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#465976"
                  >
                    {Math.round(tick * 100)}%
                  </text>
                </g>
              ))}
              <line
                x1={sx(0.42)}
                x2={sx(0.42)}
                y1={sMargin.top}
                y2={scatH - sMargin.bottom}
                stroke="#e8590c"
                strokeDasharray="4 4"
                strokeOpacity="0.6"
              />
              <line
                x1={sMargin.left}
                x2={scatW - sMargin.right}
                y1={sy(0.3)}
                y2={sy(0.3)}
                stroke="#1240e0"
                strokeDasharray="4 4"
                strokeOpacity="0.6"
              />
              <text
                x={sMargin.left + sPlotW / 2}
                y={scatH - 2}
                textAnchor="middle"
                fontSize="11"
                fill="#465976"
              >
                Landmarked Closure Risk P(Closure) →
              </text>
              <text
                x={14}
                y={sMargin.top + sPlotH / 2}
                textAnchor="middle"
                fontSize="11"
                fill="#465976"
                transform={`rotate(-90 14 ${sMargin.top + sPlotH / 2})`}
              >
                Remaining Series A Odds ↑
              </text>

              {bubbleNodes.map(
                ({ company, forecast, alloc, cx, cy, r, pricedOut, lx, ly, anchor }) => {
                  const color = showSignals ? signalColor(forecast.signal) : "#0f1b2d";
                  const hollow = alloc <= 0;
                  return (
                    <g key={company.company_id}>
                      <line
                        x1={cx}
                        y1={cy}
                        x2={lx}
                        y2={ly - 3}
                        stroke="#94a3b8"
                        strokeWidth="1"
                        strokeOpacity="0.65"
                        style={{ pointerEvents: "none" }}
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r}
                        fill={hollow ? "#ffffff" : color}
                        fillOpacity={hollow ? 0.92 : 0.24}
                        stroke={color}
                        strokeWidth={hollow ? 2 : 2.5}
                        strokeDasharray={hollow ? "3 2" : undefined}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open ${company.display_name} Scouting Card (${showSignals ? `${forecast.signal}, ` : ""}$${alloc.toFixed(1)}M reserve, ${formatProbWhole(forecast.state_estimates.outcome)} Series A odds${pricedOut ? `, priced out at $${company.deal_terms.next_post_money_m}M post` : ""})`}
                        onClick={() => onSelectCompany(company.company_id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectCompany(company.company_id);
                          }
                        }}
                        style={{ cursor: "pointer" }}
                      />
                      <text
                        x={lx}
                        y={ly}
                        textAnchor={anchor}
                        fontSize="11.5"
                        fontWeight="700"
                        fill="#0f1b2d"
                        style={{ pointerEvents: "none" }}
                      >
                        {company.display_name} ({alloc > 0 ? `$${alloc.toFixed(1)}M` : "$0M"})
                      </text>
                      {pricedOut && (
                        <text
                          x={lx}
                          y={ly + 12.5}
                          textAnchor={anchor}
                          fontSize="10.2"
                          fontWeight="650"
                          fill="#9a3412"
                          style={{ pointerEvents: "none" }}
                        >
                          priced out at ${company.deal_terms.next_post_money_m}M post
                        </text>
                      )}
                    </g>
                  );
                },
              )}
            </svg>
          </div>
        </section>
      </div>

      <section className="vee-sb-card" aria-label="Interactive reserve allocator pool">
        <div className="vee-sb-card-head vee-sb-allocator-head">
          <div>
            <h2>Reserve Allocator Pool ($5.0M Cap · $2.0M Max / Startup)</h2>
            <p className="vee-sb-subtext">
              Allocated: <strong>${totalAllocated.toFixed(1)}M</strong> · Unallocated cash (1.0x):{" "}
              <strong>${remainingBudget.toFixed(1)}M</strong>
              {!isOptimal && " · Tip: Auto-optimise reserves rebalances for this Scenario Tilt."}
            </p>
          </div>
          <div className="vee-sb-fan-controls">
            <button
              type="button"
              className="vee-sb-btn-primary"
              onClick={() => setAllocations(optimalAllocations)}
            >
              Auto-optimise reserves
            </button>
            <button
              type="button"
              className="vee-sb-btn-ghost"
              onClick={() => setAllocations(proRataAllocations)}
            >
              Equal Pro-Rata ($1M each)
            </button>
            <button
              type="button"
              className="vee-sb-btn-ghost"
              onClick={() => setAllocations(naiveAllocations)}
            >
              Naive Top-Odds
            </button>
          </div>
        </div>

        <div className="vee-sb-alloc-list">
          {sortedEntries.map(({ company, forecast, reasonCodes }) => {
            const alloc = allocations[company.company_id] ?? 0;
            const canDec = alloc >= FUND_ALLOC_STEP_M;
            const canInc =
              alloc + FUND_ALLOC_STEP_M <= FUND_MAX_PER_COMPANY_M + 1e-9 &&
              remainingBudget >= FUND_ALLOC_STEP_M - 1e-9;
            const pricedOut = showSignals && reasonCodes.some((rc) => rc.code === "R4");
            return (
              <div className="vee-sb-alloc-row" key={company.company_id}>
                <div className="vee-sb-alloc-info">
                  <button
                    type="button"
                    className="vee-sb-alloc-company-btn"
                    onClick={() => onSelectCompany(company.company_id)}
                  >
                    {company.display_name}
                  </button>
                  {showSignals && (
                    <span className={`vee-sb-pill-tag ${signalClass(forecast.signal)}`}>
                      {forecast.signal}
                    </span>
                  )}
                  <span className="vee-sb-alloc-metrics">
                    Cond. MOIC <strong>{forecast.conditional_moic_mean.toFixed(2)}x</strong> ·{" "}
                    {formatProbWhole(forecast.state_estimates.outcome)} A+ ·{" "}
                    {formatProbWhole(forecast.state_estimates.closure)} Closed
                    {pricedOut ? ` · $${company.deal_terms.next_post_money_m}M post` : ""}
                  </span>
                </div>

                <div className="vee-sb-alloc-controls">
                  <button
                    type="button"
                    className="vee-sb-step-btn"
                    disabled={!canDec}
                    aria-label={`-$0.5M reserve for ${company.display_name}`}
                    onClick={() => setAllocation(company.company_id, alloc - FUND_ALLOC_STEP_M)}
                  >
                    -$0.5M
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={FUND_MAX_PER_COMPANY_M}
                    step={FUND_ALLOC_STEP_M}
                    value={alloc}
                    aria-label={`Reserve allocation for ${company.display_name}`}
                    aria-valuetext={`$${alloc.toFixed(1)}M`}
                    onChange={(e) =>
                      setAllocation(company.company_id, Number(e.currentTarget.value))
                    }
                  />
                  <button
                    type="button"
                    className="vee-sb-step-btn"
                    disabled={!canInc}
                    aria-label={`+$0.5M reserve for ${company.display_name}`}
                    onClick={() => setAllocation(company.company_id, alloc + FUND_ALLOC_STEP_M)}
                  >
                    +$0.5M
                  </button>
                  <strong className="vee-sb-alloc-amount">${alloc.toFixed(1)}M</strong>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section
        className="vee-sb-card vee-sb-sensitivity"
        aria-label="Assumption sensitivity tornado"
      >
        <div className="vee-sb-card-head">
          <div>
            <h2>
              Assumption sensitivity (median TVPI) <TierBadge tier="simulated" compact />
            </h2>
            <p className="vee-sb-subtext">
              One-at-a-time shifts on the current reserve split (800 matched draws), including
              heavy-tailed Student-t copula (ν = 4, 12 vs. Gaussian). All figures are simulated
              under assumed parameters, not a forecast.
            </p>
          </div>
        </div>
        <div
          className="vee-tornado-list"
          role="img"
          aria-label="Sensitivity tornado chart for median TVPI"
        >
          {sensitivityRows.map((row) => {
            const span = Math.max(0.01, tornadoBounds.max - tornadoBounds.min);
            const pct = (v: number) =>
              `${Math.max(0, Math.min(100, ((v - tornadoBounds.min) / span) * 100)).toFixed(2)}%`;
            const leftVal = Math.min(row.lowTvpi, row.highTvpi);
            const rightVal = Math.max(row.lowTvpi, row.highTvpi);
            return (
              <div className="vee-tornado-row" key={row.id}>
                <div className="vee-tornado-meta">
                  <strong>{row.label}</strong>
                  <span>
                    {row.lowLabel}: {row.lowTvpi.toFixed(2)}x · base {row.baseLabel}:{" "}
                    {row.baseTvpi.toFixed(2)}x · {row.highLabel}: {row.highTvpi.toFixed(2)}x
                  </span>
                </div>
                <div className="vee-tornado-track">
                  <span
                    className="vee-tornado-bar"
                    style={{
                      insetInlineStart: pct(leftVal),
                      inlineSize: `calc(${pct(rightVal)} - ${pct(leftVal)})`,
                    }}
                  />
                  <span
                    className="vee-tornado-base"
                    style={{ insetInlineStart: pct(row.baseTvpi) }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div
          className="vee-table-scroll"
          role="region"
          aria-label="Scroll sensitivity table"
          tabIndex={0}
        >
          <table className="vee-cohort-table vee-sensitivity-table">
            <thead>
              <tr>
                <th scope="col">Assumption</th>
                <th scope="col" className="num">
                  Low median TVPI
                </th>
                <th scope="col" className="num">
                  Base median TVPI
                </th>
                <th scope="col" className="num">
                  High median TVPI
                </th>
                <th scope="col" className="num">
                  Low–high P(&lt;1.0x)
                </th>
              </tr>
            </thead>
            <tbody>
              {sensitivityRows.map((row) => (
                <tr key={`t-${row.id}`}>
                  <th scope="row">{row.label}</th>
                  <td className="num">{row.lowTvpi.toFixed(2)}x</td>
                  <td className="num">{row.baseTvpi.toFixed(2)}x</td>
                  <td className="num">{row.highTvpi.toFixed(2)}x</td>
                  <td className="num">
                    {formatProbWhole(row.lowDownside)}–{formatProbWhole(row.highDownside)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="vee-sb-card vee-sb-trust-card" aria-label="Parameter recovery check">
        <div className="vee-sb-card-head">
          <div>
            <h2>Parameter recovery (synthetic engine check)</h2>
            <p className="vee-sb-subtext">
              {payload.recovery_summary.replicates} simulated replicates at n=32 with
              covariate-linked hazards at landmarks L=0, 12 and 24 months (
              <code>{payload.recovery_summary.chosen_bootstrap_scheme}</code>). This tests recovery
              of a known simulated truth; it is not evidence of predictive skill on real companies (
              {payload.params_version}).
            </p>
          </div>
        </div>
        <div className="vee-sb-diag-grid">
          <div>
            <span>Recovery RMSE at n=32 (lower is better · L=0/12/24)</span>
            <strong>
              {["0", "12", "24"]
                .map((l) => payload.recovery_summary.n32_highlights[l].rmse_estimator.toFixed(2))
                .join(" / ")}
            </strong>
          </div>
          <div>
            <span>90% interval coverage (90% target · L=0/12/24)</span>
            <strong>
              {["0", "12", "24"]
                .map((l) => formatProbWhole(payload.recovery_summary.n32_highlights[l].coverage_90))
                .join(" / ")}
            </strong>
          </div>
          <div>
            <span>80% ARR Fan Coverage</span>
            <strong>{formatProbWhole(loo.arr_fan_80_coverage)}</strong>
          </div>
          <div>
            <span>Simulation Kernel</span>
            <strong>Gaussian Copula ρ=0.35 · Pareto α=1.45</strong>
          </div>
        </div>
        <p className="vee-sb-trust-note">{SANDBOX_PARAMS.fund_monte_carlo.source}.</p>
      </section>
    </div>
  );
}
