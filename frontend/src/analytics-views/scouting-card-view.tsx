import { useEffect, useMemo, useState } from "react";
import {
  formatFieldName,
  vocabularyLabel,
  type PortfolioSandboxPayload,
  type SandboxCompany,
  type SandboxHistoricalComp,
  type SandboxSelectedComp,
} from "./data";
import { useDetail } from "./details";
import { MetricGaugeGrid } from "./metric-gauge";
import {
  forecastSandboxSnapshot,
  type B2Snapshot,
  type MacroRegime,
  type ReserveSignal,
} from "./portfolio-engine";
import { TrajectoryFanChart } from "./trajectory-fan-chart";

function signalClass(signal: ReserveSignal): string {
  if (signal === "FOLLOW-ON") return "follow-on";
  if (signal === "WATCHLIST") return "watchlist";
  return "hold";
}

function roleTitle(role: string): string {
  if (role === "ceiling") return "Ceiling Comp";
  if (role === "floor") return "Floor Comp";
  if (role === "representative") return "Representative Comp";
  return "Typical Comp";
}

function ratioWord(p: number): string {
  const tenths = Math.round(p * 10);
  if (tenths <= 0) return "fewer than 1 in 10";
  if (tenths >= 10) return "nearly all";
  if (tenths === 5) return "roughly 1 in 2";
  if (tenths === 2) return "roughly 1 in 5";
  return `roughly ${tenths} in 10`;
}

function SimilarityRing({ value, role }: { value: number; role: string }) {
  const pct = Math.round(value * 100);
  const r = 19;
  const circ = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, pct)) / 100) * circ;
  const stroke = role === "ceiling" ? "#0f766e" : role === "floor" ? "#c2410c" : "#1d4ed8";
  return (
    <div className="vee-sb-ring" aria-label={`${pct}% similarity`}>
      <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#e5e0d8" strokeWidth="4.5" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="4.5"
          strokeDasharray={`${dash.toFixed(1)} ${circ.toFixed(1)}`}
          strokeLinecap="round"
          transform="rotate(-90 24 24)"
        />
      </svg>
      <span>{pct}%</span>
    </div>
  );
}

type WhatIfState = {
  burn_multiple?: number;
  yoy_growth?: number;
  ndr_pct?: number;
  delta_burn_2q?: number;
  buyer?: string;
  business_model?: string;
  next_post_money_m?: number;
  macro_regime: MacroRegime;
};

const BUYER_OPTIONS = [
  "clinician",
  "enterprise",
  "small_business",
  "household",
  "individual",
  "government",
];

const MODEL_OPTIONS = [
  "saas",
  "subscription",
  "marketplace_commission",
  "hardware_sale",
  "licensing",
];

export function ScoutingCardView({
  payload,
  initialCompanyId,
  onSelectCompany,
}: {
  payload: PortfolioSandboxPayload;
  initialCompanyId?: string | null;
  onSelectCompany?: (companyId: string) => void;
}) {
  const open = useDetail();
  const validInitial =
    initialCompanyId && payload.portfolio.some((c) => c.company_id === initialCompanyId)
      ? initialCompanyId
      : (payload.portfolio[0]?.company_id ?? "");
  const [selectedId, setSelectedId] = useState<string>(validInitial);
  const [highlightedCompId, setHighlightedCompId] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [whatIf, setWhatIf] = useState<WhatIfState>({ macro_regime: "normal" });

  useEffect(() => {
    if (
      initialCompanyId &&
      payload.portfolio.some((c) => c.company_id === initialCompanyId) &&
      initialCompanyId !== selectedId
    ) {
      setSelectedId(initialCompanyId);
      setHighlightedCompId(null);
      setActivePreset(null);
      setWhatIf({ macro_regime: "normal" });
    }
  }, [initialCompanyId, payload.portfolio, selectedId]);

  const company: SandboxCompany =
    payload.portfolio.find((c) => c.company_id === selectedId) ?? payload.portfolio[0];
  const latestQuarter = company.quarters[company.quarters.length - 1];
  const baselineForecast = payload.forecasts[company.company_id];
  const compsById = useMemo(
    () => new Map(payload.historical_comps.map((c) => [c.company_id, c])),
    [payload.historical_comps],
  );

  const hasWhatIf =
    whatIf.macro_regime !== "normal" ||
    whatIf.burn_multiple !== undefined ||
    whatIf.yoy_growth !== undefined ||
    whatIf.ndr_pct !== undefined ||
    whatIf.delta_burn_2q !== undefined ||
    whatIf.buyer !== undefined ||
    whatIf.business_model !== undefined ||
    whatIf.next_post_money_m !== undefined;

  const activeSnapshot: B2Snapshot = useMemo(() => {
    const base = latestQuarter.snapshot;
    return {
      ...base,
      ...(whatIf.burn_multiple !== undefined ? { burn_multiple: whatIf.burn_multiple } : {}),
      ...(whatIf.yoy_growth !== undefined ? { yoy_growth: whatIf.yoy_growth } : {}),
      ...(whatIf.ndr_pct !== undefined ? { ndr_pct: whatIf.ndr_pct } : {}),
      ...(whatIf.delta_burn_2q !== undefined ? { delta_burn_2q: whatIf.delta_burn_2q } : {}),
      ...(whatIf.buyer !== undefined ? { buyer: whatIf.buyer } : {}),
      ...(whatIf.business_model !== undefined ? { business_model: whatIf.business_model } : {}),
    };
  }, [latestQuarter.snapshot, whatIf]);

  const activeDealTerms = useMemo(
    () => ({
      ...company.deal_terms,
      ...(whatIf.next_post_money_m !== undefined
        ? { next_post_money_m: whatIf.next_post_money_m }
        : {}),
    }),
    [company.deal_terms, whatIf.next_post_money_m],
  );

  const activeForecast = useMemo(() => {
    if (!hasWhatIf) return baselineForecast;
    return forecastSandboxSnapshot(
      activeSnapshot,
      payload.historical_comps as unknown as Parameters<typeof forecastSandboxSnapshot>[1],
      activeDealTerms,
      {
        macroRegime: whatIf.macro_regime,
        baseRate: payload.base_rates.outcome,
        closureBaseRate: payload.base_rates.closure,
      },
    );
  }, [
    activeDealTerms,
    activeSnapshot,
    baselineForecast,
    hasWhatIf,
    payload.base_rates.closure,
    payload.base_rates.outcome,
    payload.historical_comps,
    whatIf.macro_regime,
  ]);

  const topPeerComps: SandboxHistoricalComp[] = useMemo(
    () =>
      activeForecast.top_peers
        .map((p) => compsById.get(p.company_id))
        .filter((c): c is SandboxHistoricalComp => Boolean(c)),
    [activeForecast.top_peers, compsById],
  );

  function selectCompany(companyId: string) {
    setSelectedId(companyId);
    setHighlightedCompId(null);
    setActivePreset(null);
    setWhatIf({ macro_regime: "normal" });
    onSelectCompany?.(companyId);
  }

  function resetWhatIf() {
    setActivePreset(null);
    setWhatIf({ macro_regime: "normal" });
  }

  function applyPreset(presetId: string) {
    setActivePreset(presetId);
    const baseBurn = Number(latestQuarter.snapshot.burn_multiple ?? 1.8);
    const baseDelta = Number(latestQuarter.snapshot.delta_burn_2q ?? 0);
    if (presetId === "cut_burn") {
      setWhatIf({
        macro_regime: "normal",
        burn_multiple: Number(Math.max(0.6, baseBurn * 0.75).toFixed(1)),
        delta_burn_2q: Number(Math.max(-1.5, baseDelta - 0.35).toFixed(2)),
      });
    } else if (presetId === "tight_2026") {
      setWhatIf({ macro_regime: "tight" });
    } else if (presetId === "rich_valuation") {
      setWhatIf({ macro_regime: "normal", next_post_money_m: 35 });
    } else if (presetId === "up_market") {
      setWhatIf({ macro_regime: "normal", buyer: "enterprise", business_model: "saas" });
    }
  }

  const currentBurn = Number(activeSnapshot.burn_multiple ?? 1.8);
  const currentYoyPct = Math.round(Number(activeSnapshot.yoy_growth ?? 1.0) * 100);
  const currentNdr = Math.round(Number(activeSnapshot.ndr_pct ?? 105));
  const currentBuyer = String(activeSnapshot.buyer ?? "enterprise");
  const currentModel = String(activeSnapshot.business_model ?? "saas");
  const currentPostMoney = Number(activeDealTerms.next_post_money_m);

  const drift = baselineForecast.quarterly_drift;
  const pOutcome = activeForecast.state_estimates.outcome;
  const pOperating = activeForecast.state_estimates.operating;
  const pClosure = activeForecast.state_estimates.closure;

  const deltaOutcome = pOutcome - baselineForecast.state_estimates.outcome;
  const deltaMoic = activeForecast.marginal_moic - baselineForecast.marginal_moic;
  const signalFlipped = activeForecast.signal !== baselineForecast.signal;
  const baseCeiling = baselineForecast.comps.find((c) => c.role === "ceiling")?.display_name;
  const newCeiling = activeForecast.comps.find((c) => c.role === "ceiling")?.display_name;
  const ceilingChanged = baseCeiling && newCeiling && baseCeiling !== newCeiling;

  const probabilityRows = [
    {
      key: "outcome" as const,
      label: "Series A+ / Exit",
      tone: "ceiling",
      value: pOutcome,
      ci: activeForecast.state_intervals_90.outcome,
    },
    {
      key: "operating" as const,
      label: "Operating on Seed",
      tone: "typical",
      value: pOperating,
      ci: activeForecast.state_intervals_90.operating,
    },
    {
      key: "closure" as const,
      label: "Verified Closure",
      tone: "floor",
      value: pClosure,
      ci: activeForecast.state_intervals_90.closure,
    },
  ];

  function openCompDrawer(comp: SandboxSelectedComp) {
    open({
      heading: `${comp.display_name} · ${comp.outcome_label}`,
      hint: `${roleTitle(comp.role)} · Cohort ${comp.cohort_year} (${vocabularyLabel(comp.macro_regime)} market)`,
      content: (
        <div className="vee-sb-drawer-body">
          <p>{comp.summary}</p>
          <div className="vee-sb-drawer-stats">
            <span>
              Similarity: <strong>{Math.round(comp.similarity * 100)}%</strong>
            </span>
            <span>
              Adjusted: <strong>{Math.round(comp.adjusted_similarity * 100)}%</strong>
            </span>
            <span>
              Valuation: <strong>${comp.valuation_m}M</strong>
            </span>
          </div>
          <h3>Key trajectory milestones</h3>
          <ul className="vee-link-list">
            {comp.trajectory.map((pt) => (
              <li key={`${comp.company_id}-${pt.month}`}>
                <strong>+{pt.month}m</strong> · {pt.label} (${pt.arr_m.toFixed(2)}M ARR)
              </li>
            ))}
          </ul>
        </div>
      ),
    });
  }

  return (
    <div className="vee-sandbox-surface">
      <div className="vee-sb-company-pills" role="tablist" aria-label="Portfolio startups">
        {payload.portfolio.map((item) => {
          const fc = payload.forecasts[item.company_id];
          const active = item.company_id === company.company_id;
          return (
            <button
              key={item.company_id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`vee-sb-company-pill ${active ? "active" : ""}`}
              onClick={() => selectCompany(item.company_id)}
            >
              <span
                className={`vee-sb-signal-dot ${signalClass(fc.signal as ReserveSignal)}`}
                aria-hidden="true"
              />
              <span className="vee-sb-pill-name">{item.display_name}</span>
              <span className={`vee-sb-pill-tag ${signalClass(fc.signal as ReserveSignal)}`}>
                {fc.signal}
              </span>
            </button>
          );
        })}
      </div>

      <section className="vee-sb-hero-card">
        <div className="vee-sb-hero-top">
          <div className="vee-sb-title-col">
            <div className="vee-sb-meta-row">
              <span className="vee-sb-stage-badge">{company.stage}</span>
              <span className="vee-sb-sector-badge">{vocabularyLabel(company.sector)}</span>
              <span className="vee-sb-clock-badge">
                +{company.current_month_on_clock}m post-seed · ${latestQuarter.arr_m.toFixed(2)}M
                ARR
              </span>
            </div>
            <h1>{company.display_name}</h1>
            <p className="vee-sb-tagline">{company.tagline}</p>
            {drift && (
              <div
                className={`vee-sb-drift-pill ${drift.delta_outcome >= 0 ? "up" : "down"}`}
                aria-label="Quarterly odds drift"
              >
                <span>
                  {drift.delta_outcome >= 0 ? "▲" : "▼"} {drift.delta_outcome >= 0 ? "+" : ""}
                  {(drift.delta_outcome * 100).toFixed(1)}% Series A+ odds vs.{" "}
                  {drift.previous_quarter}
                </span>
                <span className="vee-sb-drift-sep" aria-hidden="true">
                  ·
                </span>
                <span>{drift.driver_summary}</span>
              </div>
            )}
          </div>

          <div
            className={`vee-sb-decision-box ${signalClass(activeForecast.signal as ReserveSignal)}`}
          >
            <div className="vee-sb-decision-head">
              <span
                className={`vee-sb-signal-badge ${signalClass(activeForecast.signal as ReserveSignal)}`}
              >
                {activeForecast.signal}
              </span>
              <div className="vee-sb-moic-block">
                <span className="vee-sb-moic-label">Next-Dollar MOIC</span>
                <strong className="vee-sb-moic-value">
                  {activeForecast.marginal_moic.toFixed(2)}x
                </strong>
              </div>
            </div>
            <p className="vee-sb-decision-rationale">{activeForecast.signal_rationale}</p>
            <div className="vee-sb-deal-meta">
              <span>Check: ${company.deal_terms.follow_on_check_m}M</span>
              <span>Post-Money: ${currentPostMoney}M</span>
              <span>Dilution: {Math.round(company.deal_terms.future_dilution * 100)}%</span>
            </div>
          </div>
        </div>

        <MetricGaugeGrid
          snapshot={activeSnapshot}
          runwayMonths={latestQuarter.runway_months}
          peerComps={topPeerComps}
        />
      </section>

      {activeForecast.extrapolation_warning.active && (
        <aside className="vee-sb-warning-banner" role="alert">
          <strong>Out-of-Support Guardrail Active</strong>
          <span>{activeForecast.extrapolation_warning.reasons.join(" ")}</span>
        </aside>
      )}

      <section aria-label="Sports-analytics scouting comps">
        <div className="vee-sb-section-bar">
          <div>
            <h2>Scouting Comps (Ceiling / Typical / Floor)</h2>
            <p className="vee-sb-subtext">
              Click a comp card to spotlight its growth path on the Trajectory Fan below.
            </p>
          </div>
          {highlightedCompId && (
            <button
              type="button"
              className="vee-sb-btn-ghost"
              onClick={() => setHighlightedCompId(null)}
            >
              Clear spotlight
            </button>
          )}
        </div>
        <div className="vee-sb-comp-grid">
          {activeForecast.comps.map((comp) => {
            const isHighlighted = highlightedCompId === comp.company_id;
            return (
              <article
                key={comp.company_id}
                className={`vee-sb-comp-card ${comp.role} ${isHighlighted ? "highlighted" : ""}`}
                onClick={() => setHighlightedCompId(isHighlighted ? null : comp.company_id)}
              >
                <div className="vee-sb-comp-head">
                  <div>
                    <span className={`vee-sb-role-tag ${comp.role}`}>{roleTitle(comp.role)}</span>
                    <h3>{comp.display_name}</h3>
                  </div>
                  <SimilarityRing value={comp.similarity} role={comp.role} />
                </div>

                <div className="vee-sb-outcome-row">
                  <span className={`vee-sb-outcome-pill ${comp.role}`}>{comp.outcome_label}</span>
                  <span className="vee-sb-regime-note">
                    {comp.cohort_year} · {vocabularyLabel(comp.macro_regime)}
                  </span>
                </div>

                <p className="vee-sb-comp-summary">{comp.summary}</p>

                <div className="vee-sb-chip-row">
                  {comp.matched_fields.map((field) => (
                    <span className="vee-sb-chip match" key={`m-${field}`}>
                      ✓ {formatFieldName(field)}
                    </span>
                  ))}
                  {comp.different_fields.map((field) => (
                    <span className="vee-sb-chip diff" key={`d-${field}`}>
                      ≠ {formatFieldName(field)}
                    </span>
                  ))}
                </div>

                <div className="vee-sb-comp-foot">
                  <button
                    type="button"
                    className="vee-sb-btn-link"
                    onClick={(event) => {
                      event.stopPropagation();
                      openCompDrawer(comp);
                    }}
                  >
                    Inspect milestones & evidence
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="vee-sb-main-grid">
        <TrajectoryFanChart
          subjectName={company.display_name}
          currentMonth={company.current_month_on_clock}
          currentArrM={latestQuarter.arr_m}
          comps={activeForecast.comps}
          topPeerComps={topPeerComps}
          highlightedCompId={highlightedCompId}
          onHighlightComp={setHighlightedCompId}
        />

        <section
          className="vee-sb-card vee-sb-prob-card"
          aria-label="36-month outcome probabilities"
        >
          <div className="vee-sb-card-head">
            <div>
              <h2>36-Month Outcome Odds</h2>
              <p className="vee-sb-subtext">
                Kernel-weighted competing risks with 90% bootstrap confidence intervals.
              </p>
            </div>
            <span className="vee-sb-regime-badge">
              {vocabularyLabel(activeForecast.macro_regime)} market
            </span>
          </div>

          <div className="vee-sb-prob-bars">
            {probabilityRows.map((row) => {
              const pct = Math.round(row.value * 100);
              const ciLow = Math.round(row.ci[0] * 100);
              const ciHigh = Math.round(row.ci[1] * 100);
              return (
                <div className="vee-sb-prob-row" key={row.key}>
                  <div className="vee-sb-prob-label-line">
                    <span>{row.label}</span>
                    <strong>
                      {pct}%{" "}
                      <small>
                        ({ciLow}%–{ciHigh}% 90% CI)
                      </small>
                    </strong>
                  </div>
                  <div className="vee-sb-prob-track" aria-hidden="true">
                    <div
                      className={`vee-sb-prob-fill ${row.tone}`}
                      style={{ width: `${Math.max(2, row.value * 100)}%` }}
                    />
                    <div
                      className="vee-sb-prob-whisker"
                      style={{
                        left: `${Math.max(0, row.ci[0] * 100)}%`,
                        width: `${Math.max(1.5, (row.ci[1] - row.ci[0]) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="vee-sb-verdict-box">
            <strong>Plain-English Verdict:</strong> Based on {activeForecast.peer_count} closely
            matched historical startups (effective sample{" "}
            <code>n_eff = {activeForecast.effective_sample_size.toFixed(1)}</code>),{" "}
            <strong>{ratioWord(pOutcome)}</strong> reached Series A+ or Exit within 36 months, while{" "}
            <strong>{ratioWord(pClosure)}</strong> closed.
          </div>

          <details className="vee-sb-diagnostics">
            <summary>Inspect Math & Top-12 Peers</summary>
            <div className="vee-sb-diagnostics-body">
              <div className="vee-sb-diag-grid">
                <div>
                  <span>Effective Sample (n_eff)</span>
                  <strong>{activeForecast.effective_sample_size.toFixed(2)}</strong>
                </div>
                <div>
                  <span>Kernel / Shrinkage</span>
                  <strong>γ = 2.0 · m = 4.0</strong>
                </div>
                <div>
                  <span>Cohort Base Rates</span>
                  <strong>
                    {Math.round(activeForecast.base_rates.outcome * 100)}% A+ ·{" "}
                    {Math.round(activeForecast.base_rates.closure * 100)}% Closed
                  </strong>
                </div>
                <div>
                  <span>Max Peer Similarity</span>
                  <strong>{Math.round(activeForecast.max_similarity * 100)}%</strong>
                </div>
              </div>
              <div
                className="vee-table-scroll"
                role="region"
                aria-label="Top-12 matched peers"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Peer</th>
                      <th scope="col">Match</th>
                      <th scope="col">Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeForecast.top_peers.map((peer) => (
                      <tr key={peer.company_id}>
                        <td>{peer.display_name}</td>
                        <td>{Math.round(peer.similarity * 100)}%</td>
                        <td>{peer.outcome_label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </section>
      </div>

      <section
        className="vee-sb-card vee-sb-whatif-card"
        aria-label="Interactive What-If playground"
      >
        <div className="vee-sb-card-head">
          <div>
            <h2>Interactive What-If & Reserve Pricing Playground</h2>
            <p className="vee-sb-subtext">
              Test operating improvements, macro shifts, or round pricing — rescored live in your
              browser.
            </p>
          </div>
          {hasWhatIf && (
            <button type="button" className="vee-sb-btn-ghost" onClick={resetWhatIf}>
              Reset to Q4 baseline
            </button>
          )}
        </div>

        <div className="vee-sb-presets" role="group" aria-label="Quick scenario presets">
          <button
            type="button"
            className={`vee-sb-preset-chip ${activePreset === "cut_burn" ? "active" : ""}`}
            onClick={() => applyPreset("cut_burn")}
          >
            Cut Burn 25%
          </button>
          <button
            type="button"
            className={`vee-sb-preset-chip ${activePreset === "tight_2026" ? "active" : ""}`}
            onClick={() => applyPreset("tight_2026")}
          >
            Tight 2026 Market
          </button>
          <button
            type="button"
            className={`vee-sb-preset-chip ${activePreset === "rich_valuation" ? "active" : ""}`}
            onClick={() => applyPreset("rich_valuation")}
          >
            Rich Valuation ($35M Post)
          </button>
          <button
            type="button"
            className={`vee-sb-preset-chip ${activePreset === "up_market" ? "active" : ""}`}
            onClick={() => applyPreset("up_market")}
          >
            Move Up-Market (Enterprise)
          </button>
        </div>

        {hasWhatIf && (
          <div className="vee-sb-delta-banner" role="status" aria-live="polite">
            <div className="vee-sb-delta-items">
              <span>
                Series A+ shift:{" "}
                <strong className={deltaOutcome >= 0 ? "pos" : "neg"}>
                  {deltaOutcome >= 0 ? "+" : ""}
                  {(deltaOutcome * 100).toFixed(1)}%
                </strong>
              </span>
              <span>
                Next-Dollar MOIC:{" "}
                <strong className={deltaMoic >= 0 ? "pos" : "neg"}>
                  {deltaMoic >= 0 ? "+" : ""}
                  {deltaMoic.toFixed(2)}x
                </strong>
              </span>
              {signalFlipped && (
                <span className="vee-sb-flip-pill">
                  Signal flipped: {baselineForecast.signal} → {activeForecast.signal}
                </span>
              )}
              {ceilingChanged && (
                <span>
                  Ceiling comp:{" "}
                  <strong>
                    {baseCeiling} → {newCeiling}
                  </strong>
                </span>
              )}
            </div>
          </div>
        )}

        <div className="vee-sb-controls-grid">
          <label className="vee-sb-slider-field">
            <span>
              Burn Multiple <strong>{currentBurn.toFixed(1)}x</strong>
            </span>
            <input
              type="range"
              aria-label="What-If Burn Multiple"
              min={0.6}
              max={4.0}
              step={0.1}
              value={currentBurn}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({
                  ...prev,
                  burn_multiple: Number(e.currentTarget.value),
                }));
              }}
            />
          </label>

          <label className="vee-sb-slider-field">
            <span>
              YoY ARR Growth <strong>{currentYoyPct}%</strong>
            </span>
            <input
              type="range"
              aria-label="What-If YoY ARR Growth"
              min={20}
              max={250}
              step={5}
              value={currentYoyPct}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({
                  ...prev,
                  yoy_growth: Number(e.currentTarget.value) / 100,
                }));
              }}
            />
          </label>

          <label className="vee-sb-slider-field">
            <span>
              Net Dollar Retention <strong>{currentNdr}%</strong>
            </span>
            <input
              type="range"
              aria-label="What-If Net Dollar Retention"
              min={75}
              max={140}
              step={1}
              value={currentNdr}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({
                  ...prev,
                  ndr_pct: Number(e.currentTarget.value),
                }));
              }}
            />
          </label>

          <label className="vee-sb-slider-field">
            <span>
              Next-Round Post-Money <strong>${currentPostMoney}M</strong>
            </span>
            <input
              type="range"
              aria-label="What-If Next-Round Post-Money"
              min={8}
              max={45}
              step={0.5}
              value={currentPostMoney}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({
                  ...prev,
                  next_post_money_m: Number(e.currentTarget.value),
                }));
              }}
            />
          </label>

          <label className="vee-sb-select-field">
            <span>Buyer</span>
            <select
              aria-label="What-If Buyer"
              value={currentBuyer}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({ ...prev, buyer: e.currentTarget.value }));
              }}
            >
              {BUYER_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {vocabularyLabel(opt)}
                </option>
              ))}
            </select>
          </label>

          <label className="vee-sb-select-field">
            <span>Business Model</span>
            <select
              aria-label="What-If Business Model"
              value={currentModel}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({ ...prev, business_model: e.currentTarget.value }));
              }}
            >
              {MODEL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {vocabularyLabel(opt)}
                </option>
              ))}
            </select>
          </label>

          <label className="vee-sb-select-field">
            <span>Macro Regime</span>
            <select
              aria-label="What-If Macro Regime"
              value={whatIf.macro_regime}
              onChange={(e) => {
                setActivePreset(null);
                setWhatIf((prev) => ({
                  ...prev,
                  macro_regime: e.currentTarget.value as MacroRegime,
                }));
              }}
            >
              <option value="normal">Normal Market (1.0x)</option>
              <option value="tight">Tight 2026 Market (0.78x A+ / 1.20x Closure)</option>
              <option value="frothy">Frothy 2021 Market (1.25x A+ / 0.85x Closure)</option>
            </select>
          </label>
        </div>
      </section>
    </div>
  );
}
