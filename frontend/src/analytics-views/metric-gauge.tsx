import type { SandboxHistoricalComp } from "./data";
import { TierBadge } from "./tier";
import type { B2Snapshot } from "./portfolio-engine";

type GaugeTone = "good" | "mid" | "warn";

type GaugeSpec = {
  id: string;
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  median: number;
  peerMin: number;
  peerMax: number;
  tone: GaugeTone;
  hint: string;
};

function medianOf(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function clampPct(value: number, min: number, max: number): number {
  if (max <= min) return 50;
  return Math.max(4, Math.min(96, ((value - min) / (max - min)) * 100));
}

export function MetricGaugeGrid({
  snapshot,
  runwayMonths,
  peerComps,
}: {
  snapshot: B2Snapshot;
  runwayMonths: number;
  peerComps: readonly SandboxHistoricalComp[];
}) {
  const burn = Number(snapshot.burn_multiple ?? 2.0);
  const yoy = Number(snapshot.yoy_growth ?? 1.0);
  const ndr = Number(snapshot.ndr_pct ?? 100);

  const peerBurns = peerComps
    .map((c) => Number(c.snapshot.burn_multiple))
    .filter((v) => Number.isFinite(v));
  const peerYoys = peerComps
    .map((c) => Number(c.snapshot.yoy_growth))
    .filter((v) => Number.isFinite(v));
  const peerNdrs = peerComps
    .map((c) => Number(c.snapshot.ndr_pct))
    .filter((v) => Number.isFinite(v));

  const burnMedian = medianOf(peerBurns);
  const yoyMedian = medianOf(peerYoys);
  const ndrMedian = medianOf(peerNdrs);

  const gauges: GaugeSpec[] = [
    {
      id: "burn",
      label: "Burn Multiple",
      valueLabel: `${burn.toFixed(1)}x`,
      value: burn,
      min: 0.8,
      max: 3.8,
      median: burnMedian || 1.8,
      peerMin: peerBurns.length ? Math.min(...peerBurns) : 1.2,
      peerMax: peerBurns.length ? Math.max(...peerBurns) : 3.4,
      tone: burn <= 1.7 ? "good" : burn <= 2.5 ? "mid" : "warn",
      hint: `Peer median ${(burnMedian || 1.8).toFixed(1)}x (lower is better)`,
    },
    {
      id: "yoy",
      label: "YoY ARR Growth",
      valueLabel: `${Math.round(yoy * 100)}%`,
      value: yoy,
      min: 0.2,
      max: 2.3,
      median: yoyMedian || 1.3,
      peerMin: peerYoys.length ? Math.min(...peerYoys) : 0.4,
      peerMax: peerYoys.length ? Math.max(...peerYoys) : 1.9,
      tone: yoy >= 1.4 ? "good" : yoy >= 0.8 ? "mid" : "warn",
      hint: `Peer median ${Math.round((yoyMedian || 1.3) * 100)}%`,
    },
    {
      id: "ndr",
      label: "Net Retention (NDR)",
      valueLabel: `${Math.round(ndr)}%`,
      value: ndr,
      min: 75,
      max: 130,
      median: ndrMedian || 108,
      peerMin: peerNdrs.length ? Math.min(...peerNdrs) : 82,
      peerMax: peerNdrs.length ? Math.max(...peerNdrs) : 122,
      tone: ndr >= 112 ? "good" : ndr >= 98 ? "mid" : "warn",
      hint: `Peer median ${Math.round(ndrMedian || 108)}%`,
    },
    {
      id: "runway",
      label: "Cash Runway",
      valueLabel: `${Math.round(runwayMonths)} mo`,
      value: runwayMonths,
      min: 0,
      max: 24,
      median: 14,
      peerMin: 9,
      peerMax: 21,
      tone: runwayMonths >= 15 ? "good" : runwayMonths >= 10 ? "mid" : "warn",
      hint: runwayMonths < 9 ? "Under 9 mo buffer — raise or cut burn" : "Target >= 15 mo buffer",
    },
  ];

  return (
    <div className="vee-sb-gauge-grid" role="region" aria-label="Operating KPI peer gauges">
      {gauges.map((g) => {
        const rangeLeft = clampPct(g.peerMin, g.min, g.max);
        const rangeRight = clampPct(g.peerMax, g.min, g.max);
        const medianPos = clampPct(g.median, g.min, g.max);
        const markerPos = clampPct(g.value, g.min, g.max);
        return (
          <div className="vee-sb-gauge" key={g.id}>
            <div className="vee-sb-gauge-head">
              <span className="vee-sb-gauge-label">
                <i className={`vee-sb-dot ${g.tone}`} aria-hidden="true" />
                {g.label}
              </span>
              <span className="vee-sb-gauge-right">
                <TierBadge tier="simulated" compact />
                <strong className={`vee-sb-gauge-val ${g.tone}`}>{g.valueLabel}</strong>
              </span>
            </div>
            <div className="vee-sb-gauge-track" aria-hidden="true">
              <span
                className="vee-sb-gauge-band"
                style={{
                  left: `${rangeLeft}%`,
                  width: `${Math.max(6, rangeRight - rangeLeft)}%`,
                }}
              />
              <span className="vee-sb-gauge-median" style={{ left: `${medianPos}%` }} />
              <span className={`vee-sb-gauge-marker ${g.tone}`} style={{ left: `${markerPos}%` }} />
            </div>
            <div className="vee-sb-gauge-hint">{g.hint}</div>
          </div>
        );
      })}
    </div>
  );
}
