import { useEffect, useMemo, useState } from "react";
import { TierBadge } from "./tier";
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
  SANDBOX_PARAMS,
  forecastSandboxSnapshot,
  formatProbWhole,
  formatSignedPp,
  optimizeReserves,
  simulateFundTvpi,
  type B2Snapshot,
  type FundPortfolioEntry,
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

const PRIOR_STATE_META: Record<string, { label: string; verb: string; oddsLabel: string }> = {
  series_a: { label: "Series A", verb: "reached Series A", oddsLabel: "Series A odds" },
  closed: { label: "Closed / Inactive", verb: "closed", oddsLabel: "closure odds" },
  operating: {
    label: "Still Operating",
    verb: "remained operating at seed",
    oddsLabel: "still-operating odds",
  },
};

function formatHumanList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export function formatPriorOnlyNotice(states: readonly string[], landmarkMonth: number): string {
  if (states.length === 1) {
    const meta = PRIOR_STATE_META[states[0]];
    if (meta) {
      return `None of the nearest peers ${meta.verb} in (+${landmarkMonth}m, +36m], so ${meta.oddsLabel} come from the assumed prior alone. Its range is an assumption range, not a 90% interval.`;
    }
  }
  const labels = states.map((state) => PRIOR_STATE_META[state]?.label ?? state);
  return `None of the nearest peers experienced ${formatHumanList(labels)} in (+${landmarkMonth}m, +36m], so those state odds come from the assumed prior alone. Their ranges are assumption ranges, not 90% intervals.`;
}

function SimilarityRing({ value, role }: { value: number; role: string }) {
  const pct = Math.round(value * 100);
  const r = 19;
  const circ = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, pct)) / 100) * circ;
  const stroke = role === "ceiling" ? "#0f1b2d" : role === "floor" ? "#e8590c" : "#1240e0";
  return (
    <div className="vee-sb-ring" aria-label={`${pct}% adjusted similarity`}>
      <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#dbe3ef" strokeWidth="4.5" />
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

type ExitTreeKey = "breakout" | "modest_exit" | "write_off";
type ExitTreeProbsPct = Record<ExitTreeKey, number>;
type ExitTreeEdits = {
  probsPct?: ExitTreeProbsPct;
  v_high_m?: number;
  v_mid_m?: number;
  future_dilution?: number;
};

const EXIT_TREE_KEYS: readonly ExitTreeKey[] = ["breakout", "modest_exit", "write_off"];

const DEFAULT_EXIT_PROBS_PCT: ExitTreeProbsPct = {
  breakout: Math.round(SANDBOX_PARAMS.follow_on_economics.post_series_a_probs.breakout * 100),
  modest_exit: Math.round(SANDBOX_PARAMS.follow_on_economics.post_series_a_probs.modest_exit * 100),
  write_off: Math.round(SANDBOX_PARAMS.follow_on_economics.post_series_a_probs.write_off * 100),
};

function rebalanceExitProbsPct(
  current: ExitTreeProbsPct,
  changed: ExitTreeKey,
  rawPct: number,
): ExitTreeProbsPct {
  const value = Math.max(0, Math.min(100, Math.round(rawPct)));
  const [first, second] = EXIT_TREE_KEYS.filter((k) => k !== changed);
  const remainder = 100 - value;
  const otherSum = current[first] + current[second];
  const firstShare =
    otherSum > 0 ? Math.round((remainder * current[first]) / otherSum) : Math.round(remainder / 2);
  return {
    ...current,
    [changed]: value,
    [first]: firstShare,
    [second]: remainder - firstShare,
  };
}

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

function buildFindingHeadline(
  company: SandboxCompany,
  signal: ReserveSignal,
  pSeriesA: number,
  pClosure: number,
  meanMoic: number,
  nextPostMoney: number,
  extrapActive: boolean,
  showSignals: boolean,
): string {
  // Whole percentages match the figures shown elsewhere on the card (for example 47%).
  const odds = formatProbWhole(pSeriesA);
  const clo = formatProbWhole(pClosure);
  if (!showSignals) {
    return `Simulated: ~${odds} Series A odds over the next ${36 - company.current_month_on_clock}m, ~${clo} closure risk and ${meanMoic.toFixed(1)}x conditional MOIC at $${nextPostMoney}M post-money.`;
  }
  if (signal === "FOLLOW-ON") {
    return `Follow-on candidate: ~${odds} Series A odds over the next ${36 - company.current_month_on_clock}m with ${meanMoic.toFixed(1)}x conditional MOIC.`;
  }
  if (signal === "WATCHLIST") {
    return `Watchlist posture: ~${clo} closure risk and ~${odds} Series A odds compress follow-on returns (${meanMoic.toFixed(1)}x).`;
  }
  if (extrapActive) {
    return `Hold posture: thin historical peer support outside corpus — verify milestone traction before reserving.`;
  }
  if (nextPostMoney >= SANDBOX_PARAMS.reserve_signal.valuation_stretch_post_money_m) {
    return `Priced out at $${nextPostMoney}M post-money: ~${odds} Series A odds yield ${meanMoic.toFixed(1)}x conditional MOIC.`;
  }
  return `Selective hold: ~${odds} Series A odds and ${meanMoic.toFixed(1)}x conditional MOIC at $${nextPostMoney}M post-money.`;
}

export function ScoutingCardView({
  payload,
  showSignals,
  initialCompanyId,
  onSelectCompany,
  onOpenRollup,
}: {
  payload: PortfolioSandboxPayload;
  /** False for imported companies, which may be real (docs/decisions.md, items 12 and 17). */
  showSignals: boolean;
  initialCompanyId?: string | null;
  onSelectCompany?: (companyId: string) => void;
  onOpenRollup?: () => void;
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
  const [exitTreeEdits, setExitTreeEdits] = useState<ExitTreeEdits>({});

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
      setExitTreeEdits({});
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

  const hasExitTreeEdits =
    exitTreeEdits.probsPct !== undefined ||
    exitTreeEdits.v_high_m !== undefined ||
    exitTreeEdits.v_mid_m !== undefined ||
    exitTreeEdits.future_dilution !== undefined;
  const hasAnyOverride = hasWhatIf || hasExitTreeEdits;
  const currentExitProbsPct = exitTreeEdits.probsPct ?? DEFAULT_EXIT_PROBS_PCT;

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
      ...(exitTreeEdits.v_high_m !== undefined ? { v_high_m: exitTreeEdits.v_high_m } : {}),
      ...(exitTreeEdits.v_mid_m !== undefined ? { v_mid_m: exitTreeEdits.v_mid_m } : {}),
      ...(exitTreeEdits.future_dilution !== undefined
        ? { future_dilution: exitTreeEdits.future_dilution }
        : {}),
    }),
    [
      company.deal_terms,
      exitTreeEdits.future_dilution,
      exitTreeEdits.v_high_m,
      exitTreeEdits.v_mid_m,
      whatIf.next_post_money_m,
    ],
  );

  const activeForecast = useMemo(() => {
    if (!hasAnyOverride) return baselineForecast;
    return forecastSandboxSnapshot(
      activeSnapshot,
      payload.historical_comps as unknown as Parameters<typeof forecastSandboxSnapshot>[1],
      activeDealTerms,
      {
        landmarkMonth: company.current_month_on_clock,
        subjectArrM: latestQuarter.arr_m,
        macroRegime: whatIf.macro_regime,
        exitTree: exitTreeEdits.probsPct
          ? {
              breakout: exitTreeEdits.probsPct.breakout / 100,
              modest_exit: exitTreeEdits.probsPct.modest_exit / 100,
              write_off: exitTreeEdits.probsPct.write_off / 100,
            }
          : undefined,
      },
    );
  }, [
    activeDealTerms,
    activeSnapshot,
    baselineForecast,
    company.current_month_on_clock,
    exitTreeEdits.probsPct,
    hasAnyOverride,
    latestQuarter.arr_m,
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

  const fundContextSim = useMemo(() => {
    const entries: FundPortfolioEntry[] = payload.portfolio.map((c) => {
      const fc =
        c.company_id === company.company_id && hasAnyOverride
          ? activeForecast
          : payload.forecasts[c.company_id];
      return {
        company: c as unknown as FundPortfolioEntry["company"],
        forecast: {
          state_estimates: {
            outcome: fc.state_estimates.outcome ?? 0,
            closure: fc.state_estimates.closure ?? 0,
            operating: fc.state_estimates.operating ?? 0,
          },
          conditional_moic_mean: fc.conditional_moic_mean,
          signal: fc.signal as ReserveSignal,
        },
      };
    });
    const alloc = hasAnyOverride
      ? optimizeReserves(entries)
      : payload.fund_benchmarks.optimal_crn.allocations;
    const sim = hasAnyOverride
      ? simulateFundTvpi(entries, alloc)
      : payload.fund_benchmarks.optimal_crn.simulation;
    return { alloc, sim };
  }, [activeForecast, company.company_id, hasAnyOverride, payload]);

  function selectCompany(companyId: string) {
    setSelectedId(companyId);
    setHighlightedCompId(null);
    setActivePreset(null);
    setWhatIf({ macro_regime: "normal" });
    setExitTreeEdits({});
    onSelectCompany?.(companyId);
  }

  function resetWhatIf() {
    setActivePreset(null);
    setWhatIf({ macro_regime: "normal" });
    setExitTreeEdits({});
  }

  function parseBoundedNumber(raw: string, min: number, max: number): number | null {
    if (raw === "") return null;
    const val = Number(raw);
    return Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : null;
  }

  function updateExitProb(key: ExitTreeKey, raw: string) {
    const val = parseBoundedNumber(raw, 0, 100);
    if (val === null) return;
    setExitTreeEdits((prev) => ({
      ...prev,
      probsPct: rebalanceExitProbsPct(prev.probsPct ?? DEFAULT_EXIT_PROBS_PCT, key, val),
    }));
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
  const pOutcome = activeForecast.state_estimates.outcome ?? 0;
  const pOperating = activeForecast.state_estimates.operating ?? 0;
  const pClosure = activeForecast.state_estimates.closure ?? 0;
  const condMoic = activeForecast.conditional_follow_on_moic;

  const deltaOutcome = pOutcome - (baselineForecast.state_estimates.outcome ?? 0);
  const deltaMoic = activeForecast.conditional_moic_mean - baselineForecast.conditional_moic_mean;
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
      priorOnly: activeForecast.prior_only_states.includes("series_a"),
    },
    {
      key: "operating" as const,
      label: "Operating on Seed",
      tone: "typical",
      value: pOperating,
      ci: activeForecast.state_intervals_90.operating,
      priorOnly: activeForecast.prior_only_states.includes("operating"),
    },
    {
      key: "closure" as const,
      label: "Verified Closure",
      tone: "floor",
      value: pClosure,
      ci: activeForecast.state_intervals_90.closure,
      priorOnly: activeForecast.prior_only_states.includes("closed"),
    },
  ];

  function openGowerDrawer(comp: SandboxSelectedComp) {
    open({
      heading: `${comp.display_name} · ${comp.honest_role_label}`,
      hint: `Match detail · ${roleTitle(comp.role)} · Cohort ${comp.cohort_year} (${vocabularyLabel(comp.macro_regime)})`,
      content: (
        <div className="vee-sb-drawer-body">
          <p>{comp.summary}</p>
          <div className="vee-sb-drawer-stats">
            <span>
              Coverage-Adjusted Match: <strong>{formatProbWhole(comp.adjusted_similarity)}</strong>
            </span>
            <span>
              Raw Similarity: <strong>{formatProbWhole(comp.similarity)}</strong>
            </span>
            <span>
              Coverage: <strong>{formatProbWhole(comp.coverage)}</strong>
            </span>
            <span>
              Valuation: <strong>${comp.valuation_m}M</strong>
            </span>
          </div>
          <h3>How this match is scored (5 dimensions)</h3>
          <table className="vee-sb-gower-table">
            <thead>
              <tr>
                <th scope="col">Dimension</th>
                <th scope="col">Match</th>
                <th scope="col">Shared / Differing Fields</th>
              </tr>
            </thead>
            <tbody>
              {comp.dimensions.map((dim) => (
                <tr key={dim.dimension}>
                  <td>{dim.dimension}</td>
                  <td>
                    <strong>
                      {dim.similarity != null ? formatProbWhole(dim.similarity) : "—"}
                    </strong>
                  </td>
                  <td>
                    {dim.matched_fields.map((f) => formatFieldName(f)).join(", ") || "—"}
                    {dim.different_fields.length > 0 && (
                      <span className="vee-sb-gower-diff">
                        {" "}
                        · Differs: {dim.different_fields.map((f) => formatFieldName(f)).join(", ")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Observed Milestones</h3>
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

  const headline = buildFindingHeadline(
    company,
    activeForecast.signal as ReserveSignal,
    pOutcome,
    pClosure,
    condMoic.mean,
    currentPostMoney,
    activeForecast.extrapolation_warning.active,
    showSignals,
  );
  // Threshold codes explain the signal, so they go with it. Thin-support codes always stay.
  const visibleReasonCodes = showSignals
    ? activeForecast.reason_codes
    : activeForecast.reason_codes.filter((rc) => rc.category === "support");

  const loo = payload.backtest_metrics;
  const tiltLabel =
    SANDBOX_PARAMS.scenario_tilts.tilts[
      activeForecast.macro_regime as keyof typeof SANDBOX_PARAMS.scenario_tilts.tilts
    ]?.label ?? vocabularyLabel(activeForecast.macro_regime);

  const miniHistMax = Math.max(0.12, ...fundContextSim.sim.bins.map((b) => b.pct * 1.1));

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
              {showSignals && (
                <span
                  className={`vee-sb-signal-dot ${signalClass(fc.signal as ReserveSignal)}`}
                  aria-hidden="true"
                />
              )}
              <span className="vee-sb-pill-name">{item.display_name}</span>
              {showSignals && (
                <span className={`vee-sb-pill-tag ${signalClass(fc.signal as ReserveSignal)}`}>
                  {fc.signal}
                </span>
              )}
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
              <span className="vee-sb-clock-badge">
                Entry ${company.deal_terms.entry_post_money_m}M post
              </span>
            </div>
            <h1>{company.display_name}</h1>
            <p className="vee-sb-finding-headline">{headline}</p>
            <p className="vee-sb-tagline">{company.tagline}</p>
            {drift && (
              <div
                className={`vee-sb-drift-pill ${drift.delta_outcome >= 0 ? "up" : "down"}`}
                aria-label="Quarterly odds drift"
              >
                <span>
                  {drift.delta_outcome >= 0 ? "▲" : "▼"} {formatSignedPp(drift.delta_outcome)}{" "}
                  Series A odds vs. {drift.previous_quarter}
                </span>
                <span className="vee-sb-drift-sep" aria-hidden="true">
                  ·
                </span>
                <span>{drift.driver_summary}</span>
              </div>
            )}
          </div>

          <div
            className={`vee-sb-decision-box ${showSignals ? signalClass(activeForecast.signal as ReserveSignal) : ""}`}
          >
            <div className="vee-sb-decision-head">
              {showSignals && (
                <span
                  className={`vee-sb-signal-badge ${signalClass(activeForecast.signal as ReserveSignal)}`}
                >
                  {activeForecast.signal}
                </span>
              )}
              <div className="vee-sb-moic-block">
                <span className="vee-sb-moic-label">
                  Conditional Series A MOIC <TierBadge tier="simulated" compact />
                </span>
                <strong className="vee-sb-moic-value">{condMoic.mean.toFixed(2)}x</strong>
              </div>
            </div>
            <p className="vee-sb-decision-rationale">
              {showSignals
                ? activeForecast.signal_rationale
                : "No reserve signal is shown for imported companies. These figures come from invented peers and assumed inputs."}
            </p>
            {visibleReasonCodes.length > 0 && (
              <div
                className="vee-sb-reason-chips"
                role="group"
                aria-label={showSignals ? "Decision reason codes" : "Data support warnings"}
              >
                {visibleReasonCodes.map((rc) => (
                  <span
                    key={`${rc.code}-${rc.label}`}
                    className={`vee-sb-reason-chip ${rc.polarity}`}
                    title={rc.detail}
                  >
                    <strong>{rc.code}</strong> {rc.label}
                  </span>
                ))}
              </div>
            )}
            <div className="vee-sb-deal-meta">
              <span>Check: ${company.deal_terms.follow_on_check_m}M</span>
              <span>Next Post: ${currentPostMoney}M</span>
              <span>Dilution: {formatProbWhole(activeDealTerms.future_dilution)}</span>
            </div>
            <p className="vee-sb-decision-assumption">
              Exit tree: {currentExitProbsPct.breakout}% / {currentExitProbsPct.modest_exit}% /{" "}
              {currentExitProbsPct.write_off}%{" "}
              <span className="vee-sb-assumption-badge">Assumption (unsourced)</span>
            </p>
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

      <TrajectoryFanChart
        subjectName={company.display_name}
        currentMonth={company.current_month_on_clock}
        currentArrM={latestQuarter.arr_m}
        arrFan={activeForecast.arr_fan}
        comps={activeForecast.comps}
        topPeerComps={topPeerComps}
        highlightedCompId={highlightedCompId}
        onHighlightComp={setHighlightedCompId}
      />

      <div className="vee-sb-main-grid">
        <section
          className="vee-sb-card vee-sb-prob-card"
          aria-label="Landmarked remaining-horizon outcome probabilities"
        >
          <div className="vee-sb-card-head">
            <div>
              <h2>
                Next {Math.round(activeForecast.remaining_horizon_months)} months, from today
                <TierBadge tier="simulated" compact />
              </h2>
              <p className="vee-sb-subtext">
                Peer-based survival estimate from month +{activeForecast.landmark_month} to +36,
                across {activeForecast.risk_set_count} comparable peers, blended with an assumed
                prior adjusted for the months already survived (the 24% Series A figure is an
                unverified Carta citation).
              </p>
            </div>
            <span className="vee-sb-regime-badge">{tiltLabel}</span>
          </div>

          {activeForecast.prior_only_states.length > 0 && (
            <div
              className="vee-sb-prior-notice"
              role="status"
              data-prior-only-states={activeForecast.prior_only_states.join(",")}
            >
              <strong>Prior-only state notice:</strong>{" "}
              {formatPriorOnlyNotice(
                activeForecast.prior_only_states,
                activeForecast.landmark_month,
              )}
            </div>
          )}

          <div className="vee-sb-prob-bars">
            {probabilityRows.map((row) => {
              const pctLabel = formatProbWhole(row.value);
              const ciLow = formatProbWhole(row.ci[0]);
              const ciHigh = formatProbWhole(row.ci[1]);
              return (
                <div className="vee-sb-prob-row" key={row.key}>
                  <div className="vee-sb-prob-label-line">
                    <span>{row.label}</span>
                    <strong>
                      {pctLabel}{" "}
                      <small>
                        ({ciLow}–{ciHigh} {row.priorOnly ? "assumption range" : "90% CI"})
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
        </section>

        <section
          className="vee-sb-card vee-sb-cond-card"
          aria-label="Conditional Series A follow-on MOIC distribution"
        >
          <div className="vee-sb-card-head">
            <div>
              <h2>
                Conditional Series A MOIC
                <TierBadge tier="simulated" compact />
              </h2>
              <p className="vee-sb-subtext">
                Next-dollar return <em>given</em> Series A closes at ${currentPostMoney}M post
                (separate from ~{formatProbWhole(pOutcome)} Series A odds).
              </p>
            </div>
          </div>

          <div className="vee-sb-cond-grid">
            <div className="vee-sb-cond-tile">
              <span>P10 Downside</span>
              <strong>{condMoic.p10.toFixed(1)}x</strong>
            </div>
            <div className="vee-sb-cond-tile">
              <span>P50 Median</span>
              <strong>{condMoic.p50.toFixed(1)}x</strong>
            </div>
            <div className="vee-sb-cond-tile highlight">
              <span>P90 Power-Law</span>
              <strong>{condMoic.p90.toFixed(1)}x</strong>
            </div>
            <div className="vee-sb-cond-tile">
              <span>Expected Mean</span>
              <strong>{condMoic.mean.toFixed(2)}x</strong>
            </div>
          </div>

          <div className="vee-sb-exit-tree">
            <div className="vee-sb-exit-tree-head">
              <h3>Post-Series A Exit Tree</h3>
              <span className="vee-sb-assumption-badge">Assumption (unsourced)</span>
              {hasExitTreeEdits && (
                <button
                  type="button"
                  className="vee-sb-btn-link"
                  onClick={() => setExitTreeEdits({})}
                >
                  Reset exit tree
                </button>
              )}
            </div>
            <p className="vee-sb-exit-tree-note">
              Browser-only edits from <code>sandbox_params.json</code> defaults. Probabilities
              rebalance to 100% and recompute MOIC{showSignals ? " and the reserve signal" : ""}{" "}
              live.
            </p>
            <div className="vee-sb-exit-tree-grid">
              {(
                [
                  {
                    key: "breakout",
                    label: "Breakout (Pareto tail)",
                    probAria: "Breakout probability (%)",
                    valLabel: "Anchor $M",
                    valAria: "Breakout valuation anchor ($M)",
                    valField: "v_high_m",
                    val: activeDealTerms.v_high_m,
                    valMin: 10,
                    valMax: 5000,
                    valStep: 5,
                    dil: `${formatProbWhole(activeDealTerms.future_dilution)} post-A`,
                  },
                  {
                    key: "modest_exit",
                    label: "Modest M&A",
                    probAria: "Modest exit probability (%)",
                    valLabel: "Valuation $M",
                    valAria: "Modest exit valuation ($M)",
                    valField: "v_mid_m",
                    val: activeDealTerms.v_mid_m,
                    valMin: 1,
                    valMax: 1000,
                    valStep: 1,
                    dil: `${formatProbWhole(activeDealTerms.future_dilution * SANDBOX_PARAMS.follow_on_economics.modest_exit_dilution_factor)} (${SANDBOX_PARAMS.follow_on_economics.modest_exit_dilution_factor}×)`,
                  },
                  {
                    key: "write_off",
                    label: "Write-off",
                    probAria: "Write-off probability (%)",
                    dil: "—",
                  },
                ] as const
              ).map((row) => (
                <div className="vee-sb-exit-tree-row" key={row.key}>
                  <strong>{row.label}</strong>
                  <label className="vee-sb-exit-tree-field">
                    <span>Prob %</span>
                    <input
                      type="number"
                      className="vee-sb-exit-tree-input"
                      aria-label={row.probAria}
                      min={0}
                      max={100}
                      step={1}
                      value={currentExitProbsPct[row.key]}
                      onChange={(e) => updateExitProb(row.key, e.currentTarget.value)}
                    />
                  </label>
                  {"valField" in row ? (
                    <label className="vee-sb-exit-tree-field">
                      <span>{row.valLabel}</span>
                      <input
                        type="number"
                        className="vee-sb-exit-tree-input"
                        aria-label={row.valAria}
                        min={row.valMin}
                        max={row.valMax}
                        step={row.valStep}
                        value={row.val}
                        onChange={(e) => {
                          const v = parseBoundedNumber(
                            e.currentTarget.value,
                            row.valMin,
                            row.valMax,
                          );
                          if (v !== null) setExitTreeEdits((p) => ({ ...p, [row.valField]: v }));
                        }}
                      />
                    </label>
                  ) : (
                    <span className="vee-sb-exit-tree-static">$0M</span>
                  )}
                  <span className="vee-sb-exit-tree-dil">{row.dil}</span>
                </div>
              ))}
            </div>
            <div className="vee-sb-exit-tree-footer">
              <label className="vee-sb-exit-tree-field">
                <span>Post-Series A dilution %</span>
                <input
                  type="number"
                  className="vee-sb-exit-tree-input"
                  aria-label="Post-Series A dilution (%)"
                  min={0}
                  max={90}
                  step={1}
                  value={Math.round(activeDealTerms.future_dilution * 100)}
                  onChange={(e) => {
                    const v = parseBoundedNumber(e.currentTarget.value, 0, 90);
                    if (v !== null) setExitTreeEdits((p) => ({ ...p, future_dilution: v / 100 }));
                  }}
                />
              </label>
              <span>
                Pareto α = {SANDBOX_PARAMS.follow_on_economics.breakout_pareto_alpha} · floor{" "}
                {SANDBOX_PARAMS.follow_on_economics.breakout_floor_ratio_of_v_high}× anchor · cap
                min(${SANDBOX_PARAMS.follow_on_economics.breakout_max_exit_val_m.toLocaleString()}
                M, {SANDBOX_PARAMS.follow_on_economics.breakout_max_multiple_on_a_post}× post) · ~
                {condMoic.expected_years_to_exit.toFixed(1)} yrs to exit
              </span>
            </div>
            <div className="vee-sb-exit-tree-status" role="status" aria-live="polite">
              {showSignals ? (
                <>
                  <span
                    className={`vee-sb-inline-signal ${signalClass(activeForecast.signal as ReserveSignal)}`}
                  >
                    {activeForecast.signal}
                  </span>
                  {signalFlipped && <span> (was {baselineForecast.signal})</span>}
                  <span> · {activeForecast.signal_rationale}</span>
                </>
              ) : (
                <span>Conditional MOIC: {condMoic.mean.toFixed(2)}x</span>
              )}
            </div>
          </div>
        </section>
      </div>

      <section aria-label="Age-matched scouting comps">
        <div className="vee-sb-section-bar">
          <div>
            <h2>Age-Matched Comps (Ceiling / Typical / Floor)</h2>
            <p className="vee-sb-subtext">
              Selected from landmarked peers (&ge;80% coverage-adjusted similarity when available).
              Numeric KPI chips show lowest-distance features; click any card to spotlight its ARR
              path.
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
                  <SimilarityRing value={comp.adjusted_similarity} role={comp.role} />
                </div>

                <div className="vee-sb-outcome-row">
                  <span className={`vee-sb-outcome-pill ${comp.role}`}>
                    {comp.honest_role_label}
                  </span>
                  <span className="vee-sb-regime-note">
                    {comp.cohort_year} · {vocabularyLabel(comp.macro_regime)}
                  </span>
                </div>

                <p className="vee-sb-comp-summary">{comp.summary}</p>

                <div className="vee-sb-chip-row" aria-label="Closest numeric KPI matches">
                  {comp.top_kpi_matches.map((chip) => (
                    <span className="vee-sb-chip match" key={chip}>
                      {chip}
                    </span>
                  ))}
                </div>

                <div className="vee-sb-comp-foot">
                  <button
                    type="button"
                    className="vee-sb-btn-link"
                    onClick={(event) => {
                      event.stopPropagation();
                      openGowerDrawer(comp);
                    }}
                  >
                    See why this peer matches &amp; its milestones
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <details className="vee-sb-card vee-sb-whatif-card" aria-label="Collapsible What-If drawer">
        <summary className="vee-sb-whatif-summary">
          <span>
            <strong>Interactive What-If &amp; Scenario Tilt</strong>
            <small>
              Test KPI shifts, next-round pricing, or illustrative Scenario Tilts live in browser
            </small>
          </span>
          {hasWhatIf && <span className="vee-sb-flip-pill">Scenario active</span>}
        </summary>

        <div className="vee-sb-whatif-body">
          <div className="vee-sb-card-head">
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
                Tight Scenario Tilt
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
              <button type="button" className="vee-sb-btn-ghost" onClick={resetWhatIf}>
                Reset to Q4 baseline
              </button>
            )}
          </div>

          {hasWhatIf && (
            <div className="vee-sb-delta-banner" role="status" aria-live="polite">
              <div className="vee-sb-delta-items">
                <span>
                  Series A+ shift:{" "}
                  <strong className={deltaOutcome >= 0 ? "pos" : "neg"}>
                    {formatSignedPp(deltaOutcome)}
                  </strong>
                </span>
                <span>
                  Conditional MOIC:{" "}
                  <strong className={deltaMoic >= 0 ? "pos" : "neg"}>
                    {deltaMoic >= 0 ? "+" : ""}
                    {deltaMoic.toFixed(2)}x
                  </strong>
                </span>
                {showSignals && signalFlipped && (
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
              <span>Scenario Tilt (illustrative assumption)</span>
              <select
                aria-label="What-If Scenario Tilt"
                value={whatIf.macro_regime}
                onChange={(e) => {
                  setActivePreset(null);
                  setWhatIf((prev) => ({
                    ...prev,
                    macro_regime: e.currentTarget.value as MacroRegime,
                  }));
                }}
              >
                <option value="normal">Baseline (1.0x)</option>
                <option value="tight">Tight Market Tilt</option>
                <option value="frothy">Frothy Market Tilt</option>
              </select>
            </label>
          </div>
          <p className="vee-sb-tilt-citation">{SANDBOX_PARAMS.scenario_tilts.source}.</p>
        </div>
      </details>

      <div className="vee-sb-main-grid">
        <section className="vee-sb-card" aria-label="Fund Monte Carlo context">
          <div className="vee-sb-card-head">
            <div>
              <h2>
                Fat-Tailed Fund Context (2,000 Trials)
                <TierBadge tier="simulated" compact />
              </h2>
              <p className="vee-sb-subtext">
                Simulated outcomes that move together (correlation 0.35) with a capped heavy tail
                (Pareto α = 1.45). Optimised reserve for {company.display_name}:{" "}
                <strong>${(fundContextSim.alloc[company.company_id] ?? 0).toFixed(1)}M</strong>.
              </p>
            </div>
            {onOpenRollup && (
              <button type="button" className="vee-sb-btn-ghost" onClick={onOpenRollup}>
                Open Fund Rollup
              </button>
            )}
          </div>
          <div className="vee-sb-mini-hist">
            <svg
              viewBox="0 0 420 120"
              role="img"
              aria-label={`Fund TVPI preview: P50 ${fundContextSim.sim.p50_tvpi.toFixed(2)}x, P90 ${fundContextSim.sim.p90_tvpi.toFixed(2)}x`}
            >
              {fundContextSim.sim.bins.map((bin, idx) => {
                const bw = 390 / fundContextSim.sim.bins.length;
                const x = 15 + idx * bw;
                const h = Math.max(1, (bin.pct / miniHistMax) * 84);
                const fill = bin.end <= 1.0 ? "#e8590c" : bin.start >= 3.0 ? "#0f1b2d" : "#1240e0";
                return (
                  <rect
                    key={bin.label}
                    x={x + 1}
                    y={96 - h}
                    width={Math.max(2, bw - 2)}
                    height={h}
                    rx="1.5"
                    fill={fill}
                    fillOpacity={bin.start >= 3.0 ? 0.9 : 0.78}
                  />
                );
              })}
              <text x="15" y="112" fontSize="10" fill="#465976">
                P(&lt;1x) {formatProbWhole(fundContextSim.sim.prob_lt_1x)}
              </text>
              <text
                x="210"
                y="112"
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#0f1b2d"
              >
                P50 {fundContextSim.sim.p50_tvpi.toFixed(2)}x · P90{" "}
                {fundContextSim.sim.p90_tvpi.toFixed(2)}x
              </text>
              <text x="405" y="112" textAnchor="end" fontSize="10" fill="#0f1b2d">
                P(&ge;3x) {formatProbWhole(fundContextSim.sim.prob_gte_3x)}
              </text>
            </svg>
          </div>
        </section>

        <section className="vee-sb-card vee-sb-trust-card" aria-label="Parameter recovery check">
          <div className="vee-sb-card-head">
            <div>
              <h2>Parameter recovery (synthetic engine check)</h2>
              <p className="vee-sb-subtext">
                {payload.recovery_summary.replicates} simulated replicates at n=32 with
                covariate-linked hazards at landmarks L=0, 12 and 24 months (
                <code>{payload.recovery_summary.chosen_bootstrap_scheme}</code>). This tests
                recovery of a known simulated truth; it is not evidence of predictive skill on real
                companies ({payload.params_version}).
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
                  .map((l) =>
                    formatProbWhole(payload.recovery_summary.n32_highlights[l].coverage_90),
                  )
                  .join(" / ")}
              </strong>
            </div>
            <div>
              <span>80% ARR Fan Coverage</span>
              <strong>{formatProbWhole(loo.arr_fan_80_coverage)}</strong>
            </div>
            <div>
              <span title="Effective sample size (n_eff)">Effective peer sample</span>
              <strong>
                {activeForecast.effective_sample_size.toFixed(1)} ({activeForecast.risk_set_count}{" "}
                at risk)
              </strong>
            </div>
          </div>
          <p className="vee-sb-trust-note">
            Cohort prior: {SANDBOX_PARAMS.survival.source}. Synthetic data only — the Companies and
            Cohort views remain separate and gate-locked.
          </p>
        </section>
      </div>
    </div>
  );
}
