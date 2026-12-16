import { useMemo, useState } from "react";
import type { PortfolioSandboxPayload } from "./data";
import {
  FUND_ALLOC_STEP_M,
  FUND_HURDLE_TVPI,
  FUND_MAX_PER_COMPANY_M,
  FUND_RESERVE_POOL_M,
  equalProRataAllocations,
  forecastSandboxSnapshot,
  optimizeReserves,
  simulateFundTvpi,
  type FundPortfolioEntry,
  type MacroRegime,
  type ReserveSignal,
} from "./portfolio-engine";

function signalClass(signal: ReserveSignal): string {
  if (signal === "FOLLOW-ON") return "follow-on";
  if (signal === "WATCHLIST") return "watchlist";
  return "hold";
}

function signalColor(signal: ReserveSignal): string {
  if (signal === "FOLLOW-ON") return "#0f766e";
  if (signal === "WATCHLIST") return "#c2410c";
  return "#b45309";
}

function formatSignedDelta(value: number, suffix: string, digits = 2): string {
  const sign = value >= 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}${suffix}`;
}

export function FundRollupView({
  payload,
  onSelectCompany,
}: {
  payload: PortfolioSandboxPayload;
  onSelectCompany: (companyId: string) => void;
}) {
  const [macroRegime, setMacroRegime] = useState<MacroRegime>("normal");

  const entries: FundPortfolioEntry[] = useMemo(() => {
    return payload.portfolio.map((company) => {
      const latestSnap = company.quarters[company.quarters.length - 1].snapshot;
      const forecast =
        macroRegime === "normal"
          ? payload.forecasts[company.company_id]
          : forecastSandboxSnapshot(
              latestSnap,
              payload.historical_comps as unknown as Parameters<typeof forecastSandboxSnapshot>[1],
              company.deal_terms,
              {
                macroRegime,
                baseRate: payload.base_rates.outcome,
                closureBaseRate: payload.base_rates.closure,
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
          marginal_moic: forecast.marginal_moic,
          signal: forecast.signal as ReserveSignal,
        },
      };
    });
  }, [macroRegime, payload]);

  const optimalAllocations = useMemo(
    () => optimizeReserves(entries, FUND_RESERVE_POOL_M, FUND_MAX_PER_COMPANY_M, FUND_ALLOC_STEP_M),
    [entries],
  );

  const proRataAllocations = useMemo(
    () => equalProRataAllocations(entries, FUND_RESERVE_POOL_M, FUND_MAX_PER_COMPANY_M),
    [entries],
  );

  const [allocations, setAllocations] = useState<Record<string, number>>(() => optimalAllocations);

  const sim = useMemo(() => simulateFundTvpi(entries, allocations), [entries, allocations]);
  const proRataSim = useMemo(
    () => simulateFundTvpi(entries, proRataAllocations),
    [entries, proRataAllocations],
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
          b.forecast.marginal_moic - a.forecast.marginal_moic ||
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

  // Histogram SVG geometry
  const histW = 640;
  const histH = 270;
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
  const scatH = 290;
  const sMargin = { top: 22, right: 26, bottom: 42, left: 56 };
  const sPlotW = scatW - sMargin.left - sMargin.right;
  const sPlotH = scatH - sMargin.top - sMargin.bottom;
  const maxClosure = 0.7;
  const maxOutcome = 0.9;
  const sx = (clo: number) =>
    sMargin.left + (Math.max(0, Math.min(maxClosure, clo)) / maxClosure) * sPlotW;
  const sy = (out: number) =>
    sMargin.top + sPlotH - (Math.max(0, Math.min(maxOutcome, out)) / maxOutcome) * sPlotH;

  const bubbleNodes = useMemo(() => {
    const raw = entries
      .map(({ company, forecast }) => {
        const alloc = allocations[company.company_id] ?? 0;
        const cx = sx(forecast.state_estimates.closure);
        const cy = sy(forecast.state_estimates.outcome);
        const r = alloc <= 0 ? 9 : 11 + (alloc / FUND_MAX_PER_COMPANY_M) * 12;
        return { company, forecast, alloc, cx, cy, r };
      })
      .sort((a, b) => a.cy - b.cy || a.cx - b.cx);

    // Deterministic collision separation so clustered startups stay individually visible and clickable.
    for (let pass = 0; pass < 6; pass += 1) {
      for (let i = 0; i < raw.length; i += 1) {
        for (let j = i + 1; j < raw.length; j += 1) {
          const a = raw[i];
          const b = raw[j];
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.hypot(dx, dy);
          const minSep = Math.max(a.r, b.r) + 12;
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
      lx: number;
      ly: number;
      anchor: "start" | "end";
    }[] = [];

    for (const node of raw) {
      const preferLeft = node.cx > scatW - 150;
      let lx = preferLeft ? node.cx - node.r - 8 : node.cx + node.r + 8;
      let ly = node.cy + 4;
      const anchor: "start" | "end" = preferLeft ? "end" : "start";
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const collides = placed.some(
          (other) => Math.abs(other.ly - ly) < 18 && Math.abs(other.lx - lx) < 120,
        );
        if (!collides) break;
        const offset = (attempt % 2 === 0 ? -1 : 1) * (Math.floor(attempt / 2) + 1) * 18;
        ly = Math.max(sMargin.top + 12, Math.min(scatH - sMargin.bottom - 6, node.cy + 4 + offset));
      }
      lx = Math.max(sMargin.left + 4, Math.min(scatW - 8, lx));
      placed.push({ ...node, lx, ly, anchor });
    }
    return placed.sort((a, b) => b.r - a.r || a.cy - b.cy);
  }, [allocations, entries]);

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
                {sim.trials.toLocaleString("en-NZ")} Trials
              </span>
            </div>
            <h1>Fund Reserve Rollup</h1>
            <p className="vee-sb-tagline">
              Power-law Monte Carlo simulation over competing-risk survival odds and follow-on
              valuation dispersion.
            </p>
          </div>

          <div
            className="vee-sb-regime-toggle"
            role="group"
            aria-label="Fund macro regime stress test"
          >
            <span className="vee-sb-regime-label">Market stress test</span>
            <div className="vee-sb-regime-buttons">
              {(
                [
                  ["normal", "Normal (1.0x)"],
                  ["tight", "Tight 2026"],
                  ["frothy", "Frothy 2021"],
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
          </div>
        </div>

        <div className="vee-sb-fund-kpis">
          <div className="vee-sb-fund-kpi">
            <span>Expected TVPI</span>
            <strong>{sim.expected_tvpi.toFixed(2)}x</strong>
            <small className={liftExpected >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(liftExpected, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi">
            <span>P10 Downside</span>
            <strong>{sim.p10_tvpi.toFixed(2)}x</strong>
            <small className={sim.p10_tvpi - proRataSim.p10_tvpi >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(sim.p10_tvpi - proRataSim.p10_tvpi, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi">
            <span>P50 Median</span>
            <strong>{sim.p50_tvpi.toFixed(2)}x</strong>
            <small className={liftP50 >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(liftP50, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi">
            <span>P90 Power-Law</span>
            <strong>{sim.p90_tvpi.toFixed(2)}x</strong>
            <small className={sim.p90_tvpi - proRataSim.p90_tvpi >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(sim.p90_tvpi - proRataSim.p90_tvpi, "x")} vs. pro-rata
            </small>
          </div>
          <div className="vee-sb-fund-kpi highlight">
            <span>P(TVPI &gt;= 3.0x)</span>
            <strong>{Math.round(sim.prob_gte_3x * 100)}%</strong>
            <small className={liftHurdle >= 0 ? "pos" : "neg"}>
              {formatSignedDelta(liftHurdle * 100, "%", 1)} vs. pro-rata
            </small>
          </div>
        </div>

        <p className="vee-sb-fund-takeaway">
          {liftExpected >= 0.01
            ? `Concentrating reserves into top-MOIC startups lifts Expected TVPI by ${formatSignedDelta(liftExpected, "x")} and adds ${formatSignedDelta(liftHurdle * 100, "%", 1)} odds of clearing 3.0x vs. equal pro-rata.`
            : "Adjust the $5.0M reserve pool below or click Auto-Optimize Reserves to compare concentrated follow-ons against equal pro-rata."}
        </p>
      </section>

      <div className="vee-sb-rollup-charts">
        <section className="vee-sb-card" aria-label="Fund TVPI distribution histogram">
          <div className="vee-sb-card-head">
            <div>
              <h2>TVPI Distribution (2,000 Power-Law Trials)</h2>
              <p className="vee-sb-subtext">
                Bars &gt;= 3.0x hurdle shaded teal. Dashed markers show 3.0x target and Equal
                Pro-Rata P50.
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
                fill="#1d4ed8"
                fillOpacity="0.06"
              />
              {[0, 0.05, 0.1, 0.15]
                .filter((v) => v <= maxBinPct)
                .map((tick) => (
                  <g key={tick}>
                    <line
                      x1={hMargin.left}
                      x2={histW - hMargin.right}
                      y1={hy(tick)}
                      y2={hy(tick)}
                      stroke="#e8e2d9"
                    />
                    <text
                      x={hMargin.left - 8}
                      y={hy(tick) + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="#4e5663"
                    >
                      {Math.round(tick * 100)}%
                    </text>
                  </g>
                ))}
              {sim.bins.map((bin) => {
                const x1 = hx(bin.start) + 1.5;
                const x2 = hx(Math.min(maxTvpiAxis, bin.end)) - 1.5;
                const barH = Math.max(0, hMargin.top + hPlotH - hy(bin.pct));
                const aboveHurdle = bin.start >= FUND_HURDLE_TVPI;
                return (
                  <rect
                    key={bin.label}
                    x={x1}
                    y={hy(bin.pct)}
                    width={Math.max(2, x2 - x1)}
                    height={barH}
                    rx="2"
                    fill={aboveHurdle ? "#0f766e" : "#1d4ed8"}
                    fillOpacity={aboveHurdle ? 0.85 : 0.65}
                  >
                    <title>
                      {bin.label}: {(bin.pct * 100).toFixed(1)}% ({bin.count} trials)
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
                  fill="#4e5663"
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
                stroke="#0b5c56"
                strokeWidth="2"
                strokeDasharray="5 3"
              />
              <text
                x={hx(FUND_HURDLE_TVPI) - 4}
                y={hMargin.top + 11}
                textAnchor="end"
                fontSize="11"
                fontWeight="700"
                fill="#0b5c56"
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
                  color: "#141923",
                  y:
                    Math.abs(sim.p50_tvpi - FUND_HURDLE_TVPI) < 0.7
                      ? hMargin.top + 11
                      : hMargin.top + 11,
                  anchor:
                    sim.p50_tvpi >= FUND_HURDLE_TVPI - 0.1
                      ? ("start" as const)
                      : ("middle" as const),
                  dx: sim.p50_tvpi >= FUND_HURDLE_TVPI - 0.1 ? 4 : 0,
                },
                {
                  label: `P90 ${sim.p90_tvpi.toFixed(1)}x`,
                  val: sim.p90_tvpi,
                  color: "#1d4ed8",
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
                Bubble size = follow-on reserve. Click any startup to open its Scouting Card.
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
                    stroke="#e8e2d9"
                  />
                  <text
                    x={sMargin.left - 8}
                    y={sy(tick) + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#4e5663"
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
                    stroke="#e8e2d9"
                  />
                  <text
                    x={sx(tick)}
                    y={scatH - 14}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#4e5663"
                  >
                    {Math.round(tick * 100)}%
                  </text>
                </g>
              ))}
              {/* Threshold guides */}
              <line
                x1={sx(0.3)}
                x2={sx(0.3)}
                y1={sMargin.top}
                y2={scatH - sMargin.bottom}
                stroke="#c2410c"
                strokeDasharray="4 4"
                strokeOpacity="0.55"
              />
              <line
                x1={sMargin.left}
                x2={scatW - sMargin.right}
                y1={sy(0.45)}
                y2={sy(0.45)}
                stroke="#0f766e"
                strokeDasharray="4 4"
                strokeOpacity="0.55"
              />
              <text
                x={sMargin.left + sPlotW / 2}
                y={scatH - 2}
                textAnchor="middle"
                fontSize="11"
                fill="#4e5663"
              >
                Closure Risk P(Closure) →
              </text>
              <text
                x={14}
                y={sMargin.top + sPlotH / 2}
                textAnchor="middle"
                fontSize="11"
                fill="#4e5663"
                transform={`rotate(-90 14 ${sMargin.top + sPlotH / 2})`}
              >
                Series A+ Odds ↑
              </text>

              {bubbleNodes.map(({ company, forecast, alloc, cx, cy, r, lx, ly, anchor }) => {
                const color = signalColor(forecast.signal);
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
                      fillOpacity={hollow ? 0.9 : 0.24}
                      stroke={color}
                      strokeWidth={hollow ? 2 : 2.5}
                      strokeDasharray={hollow ? "3 2" : undefined}
                      role="button"
                      tabIndex={0}
                      aria-label={`Open ${company.display_name} Scouting Card (${forecast.signal}, $${alloc.toFixed(1)}M reserve, ${Math.round(forecast.state_estimates.outcome * 100)}% Series A+ odds)`}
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
                      fill="#141923"
                      style={{ pointerEvents: "none" }}
                    >
                      {company.display_name} ({alloc > 0 ? `$${alloc.toFixed(1)}M` : "$0M"})
                    </text>
                  </g>
                );
              })}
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
              {!isOptimal && " · Tip: Auto-Optimize rebalances for this market regime."}
            </p>
          </div>
          <div className="vee-sb-fan-controls">
            <button
              type="button"
              className="vee-sb-btn-primary"
              onClick={() => setAllocations(optimalAllocations)}
            >
              Auto-Optimize Reserves
            </button>
            <button
              type="button"
              className="vee-sb-btn-ghost"
              onClick={() => setAllocations(proRataAllocations)}
            >
              Equal Pro-Rata ($1M each)
            </button>
          </div>
        </div>

        <div className="vee-sb-alloc-list">
          {sortedEntries.map(({ company, forecast }) => {
            const alloc = allocations[company.company_id] ?? 0;
            const canDec = alloc >= FUND_ALLOC_STEP_M;
            const canInc =
              alloc + FUND_ALLOC_STEP_M <= FUND_MAX_PER_COMPANY_M + 1e-9 &&
              remainingBudget >= FUND_ALLOC_STEP_M - 1e-9;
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
                  <span className={`vee-sb-pill-tag ${signalClass(forecast.signal)}`}>
                    {forecast.signal}
                  </span>
                  <span className="vee-sb-alloc-metrics">
                    MOIC <strong>{forecast.marginal_moic.toFixed(2)}x</strong> ·{" "}
                    {Math.round(forecast.state_estimates.outcome * 100)}% A+ ·{" "}
                    {Math.round(forecast.state_estimates.closure * 100)}% Closed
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
    </div>
  );
}
