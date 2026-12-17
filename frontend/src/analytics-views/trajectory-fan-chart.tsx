import { useEffect, useState } from "react";
import { TierBadge } from "./tier";
import type { SandboxArrFan, SandboxHistoricalComp, SandboxSelectedComp } from "./data";
import { useDetail } from "./details";

const roleColors: Record<string, string> = {
  ceiling: "#0f1b2d",
  typical: "#1240e0",
  floor: "#e8590c",
  representative: "#1240e0",
};

const roleLabels: Record<string, string> = {
  ceiling: "Ceiling",
  typical: "Typical",
  floor: "Floor",
  representative: "Representative",
};

function interpolateFan(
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

function clipPath(
  points: readonly { month: number; arr_m: number }[],
  maxMonth: number,
): { month: number; arr_m: number }[] {
  const clipped: { month: number; arr_m: number }[] = [];
  for (const pt of points) {
    if (pt.month <= maxMonth) {
      clipped.push({ month: pt.month, arr_m: pt.arr_m });
    } else {
      break;
    }
  }
  if (
    clipped.length > 0 &&
    clipped[clipped.length - 1].month < maxMonth &&
    points.length > 0 &&
    points[points.length - 1].month > clipped[clipped.length - 1].month
  ) {
    clipped.push({ month: maxMonth, arr_m: interpolateFan(points, maxMonth) });
  }
  return clipped;
}

export function TrajectoryFanChart({
  subjectName,
  currentMonth,
  currentArrM,
  arrFan,
  comps,
  topPeerComps,
  highlightedCompId,
  onHighlightComp,
}: {
  subjectName: string;
  currentMonth: number;
  currentArrM: number;
  arrFan: SandboxArrFan;
  comps: readonly SandboxSelectedComp[];
  topPeerComps: readonly SandboxHistoricalComp[];
  highlightedCompId: string | null;
  onHighlightComp: (companyId: string | null) => void;
}) {
  const open = useDetail();
  const [scrubMonth, setScrubMonth] = useState(36);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setScrubMonth(36);
  }, [subjectName, currentMonth]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setScrubMonth((prev) => {
        if (prev >= 36) {
          setPlaying(false);
          return 36;
        }
        const next = prev + 1;
        if (next >= 36) setPlaying(false);
        return next;
      });
    }, 85);
    return () => window.clearInterval(timer);
  }, [playing]);

  const width = 710;
  const height = 305;
  const margin = { top: 22, right: 200, bottom: 38, left: 56 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const horizon = 36;
  const span = Math.max(1, horizon - currentMonth);

  const maxProjected = Math.max(
    currentArrM * 1.5,
    ...arrFan.points.map((pt) => pt.p90),
    ...comps.flatMap((c) => c.projected_trajectory.map((pt) => pt.arr_m)),
  );
  const yCeiling = Math.max(2, Math.ceil(maxProjected * 1.08));
  const xPos = (m: number) =>
    margin.left + (Math.max(0, Math.min(span, m - currentMonth)) / span) * plotW;
  const yPos = (arr: number) =>
    margin.top + plotH - (Math.max(0, Math.min(yCeiling, arr)) / yCeiling) * plotH;

  const toPolyline = (pts: readonly { month: number; arr_m: number }[]) =>
    pts.map((p) => `${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`).join(" ");

  const p90Pts = clipPath(
    arrFan.points.map((p) => ({ month: p.month, arr_m: p.p90 })),
    scrubMonth,
  );
  const p10Pts = clipPath(
    arrFan.points.map((p) => ({ month: p.month, arr_m: p.p10 })),
    scrubMonth,
  );
  const p75Pts = clipPath(
    arrFan.points.map((p) => ({ month: p.month, arr_m: p.p75 })),
    scrubMonth,
  );
  const p25Pts = clipPath(
    arrFan.points.map((p) => ({ month: p.month, arr_m: p.p25 })),
    scrubMonth,
  );
  const p50Pts = clipPath(
    arrFan.points.map((p) => ({ month: p.month, arr_m: p.p50 })),
    scrubMonth,
  );

  const buildBandPolygon = (
    upper: readonly { month: number; arr_m: number }[],
    lower: readonly { month: number; arr_m: number }[],
  ) =>
    upper.length >= 2 && lower.length >= 2
      ? [
          ...upper.map((p) => `${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`),
          ...[...lower]
            .reverse()
            .map((p) => `${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`),
        ].join(" ")
      : "";

  const outerPolygon = buildBandPolygon(p90Pts, p10Pts);
  const innerPolygon = buildBandPolygon(p75Pts, p25Pts);

  const yTicks = [0, Math.round(yCeiling * 0.33), Math.round(yCeiling * 0.66), yCeiling];
  const xTicks = Array.from(new Set([currentMonth, Math.round((currentMonth + 36) / 2), 36])).sort(
    (a, b) => a - b,
  );

  let countOutcome = 0;
  let countClosed = 0;
  let countOperating = 0;
  for (const peer of topPeerComps) {
    if (peer.outcome_cause === "outcome" && peer.event_month <= scrubMonth) countOutcome += 1;
    else if (peer.outcome_cause === "closure" && peer.event_month <= scrubMonth) countClosed += 1;
    else countOperating += 1;
  }

  // Non-overlapping callout placement at the right end of each comp trajectory.
  const endCallouts = comps
    .map((comp) => {
      const pts = clipPath(comp.projected_trajectory, scrubMonth);
      const last = pts[pts.length - 1] ?? { month: currentMonth, arr_m: currentArrM };
      return {
        comp,
        x: xPos(last.month),
        y: yPos(last.arr_m),
        endArr: last.arr_m,
      };
    })
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < endCallouts.length; i += 1) {
    if (endCallouts[i].y - endCallouts[i - 1].y < 24) {
      endCallouts[i].y = Math.min(margin.top + plotH - 6, endCallouts[i - 1].y + 24);
    }
  }

  return (
    <section className="vee-sb-card vee-sb-fan-card" aria-label="Subject ARR projection fan chart">
      <div className="vee-sb-card-head">
        <div>
          <h2>
            Subject ARR Fan (+{currentMonth}m → +36m)
            <TierBadge tier="simulated" compact />
          </h2>
          <p className="vee-sb-subtext">
            PECOTA/CARMELO kernel-weighted P10–P90 &amp; P25–P75 fan anchored at{" "}
            <strong>${currentArrM.toFixed(2)}M</strong> ARR, with named landmarked peer paths.
          </p>
        </div>
        <div className="vee-sb-fan-controls">
          <button
            type="button"
            className="vee-sb-btn-primary"
            onClick={() => {
              if (playing) {
                setPlaying(false);
              } else {
                if (scrubMonth >= 36) setScrubMonth(currentMonth);
                setPlaying(true);
              }
            }}
          >
            {playing ? "Pause" : scrubMonth >= 36 ? `Replay +${currentMonth}m→+36m` : "Play"}
          </button>
          {scrubMonth < 36 && (
            <button
              type="button"
              className="vee-sb-btn-ghost"
              onClick={() => {
                setPlaying(false);
                setScrubMonth(36);
              }}
            >
              Full +36m
            </button>
          )}
        </div>
      </div>

      <div className="vee-sb-cohort-counters" aria-live="polite">
        <span className="vee-sb-counter-pill">
          Clock: <strong>+{scrubMonth}m</strong>
        </span>
        <span className="vee-sb-counter-pill outcome">
          Series A+: <strong>{countOutcome}</strong>
        </span>
        <span className="vee-sb-counter-pill typical">
          Operating: <strong>{countOperating}</strong>
        </span>
        <span className="vee-sb-counter-pill floor">
          Closed: <strong>{countClosed}</strong>
        </span>
      </div>

      <div className="vee-sb-svg-wrap">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={`Subject ARR projection fan for ${subjectName} from month ${currentMonth} to month ${scrubMonth}`}
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={yPos(tick)}
                y2={yPos(tick)}
                stroke="#dbe3ef"
                strokeWidth="1"
              />
              <text
                x={margin.left - 8}
                y={yPos(tick) + 4}
                textAnchor="end"
                fontSize="11"
                fill="#465976"
              >
                ${tick}M
              </text>
            </g>
          ))}
          {xTicks.map((m) => (
            <g key={m}>
              <line
                x1={xPos(m)}
                x2={xPos(m)}
                y1={margin.top}
                y2={height - margin.bottom}
                stroke="#dbe3ef"
                strokeDasharray={m === currentMonth ? undefined : "3 3"}
                strokeWidth="1"
              />
              <text x={xPos(m)} y={height - 12} textAnchor="middle" fontSize="11" fill="#465976">
                +{m}m{m === currentMonth ? " (now)" : ""}
              </text>
            </g>
          ))}
          <text
            x={margin.left - 40}
            y={margin.top + plotH / 2}
            textAnchor="middle"
            fontSize="11"
            fill="#465976"
            transform={`rotate(-90 ${margin.left - 40} ${margin.top + plotH / 2})`}
          >
            Projected ARR (NZ$M)
          </text>

          {outerPolygon && <polygon points={outerPolygon} fill="#1240e0" fillOpacity="0.1" />}
          {innerPolygon && <polygon points={innerPolygon} fill="#1240e0" fillOpacity="0.18" />}

          {p50Pts.length >= 2 && (
            <polyline
              points={toPolyline(p50Pts)}
              fill="none"
              stroke="#1240e0"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {comps.map((comp) => {
            const pts = clipPath(comp.projected_trajectory, scrubMonth);
            if (pts.length < 2) return null;
            const color = roleColors[comp.role] ?? "#1240e0";
            const isHighlighted = highlightedCompId === comp.company_id;
            const dimmed = highlightedCompId !== null && !isHighlighted;
            return (
              <g key={comp.company_id}>
                <polyline
                  points={toPolyline(pts)}
                  fill="none"
                  stroke={color}
                  strokeWidth={isHighlighted ? 3.4 : 2.1}
                  strokeDasharray={comp.role === "floor" ? "6 4" : undefined}
                  strokeOpacity={dimmed ? 0.25 : 0.92}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {pts.length > 0 && (
                  <circle
                    cx={xPos(pts[pts.length - 1].month)}
                    cy={yPos(pts[pts.length - 1].arr_m)}
                    r={isHighlighted ? 5.5 : 4.2}
                    fill={comp.outcome_cause === "closure" ? "#ffffff" : color}
                    stroke={color}
                    strokeWidth="2.2"
                    opacity={dimmed ? 0.3 : 1}
                    role="button"
                    tabIndex={0}
                    aria-label={`${comp.display_name} (${roleLabels[comp.role] ?? comp.role}): ${comp.honest_role_label}, projected $${pts[pts.length - 1].arr_m.toFixed(2)}M ARR`}
                    onClick={() => {
                      onHighlightComp(isHighlighted ? null : comp.company_id);
                      open({
                        heading: `${comp.display_name} · ${comp.honest_role_label}`,
                        hint: `${roleLabels[comp.role] ?? comp.role} comp · ${Math.round(comp.adjusted_similarity * 100)}% adjusted similarity`,
                        content: (
                          <div className="vee-sb-drawer-body">
                            <p>{comp.summary}</p>
                            <h3>Milestones</h3>
                            <ul className="vee-link-list">
                              {comp.trajectory.map((step) => (
                                <li key={step.month}>
                                  <strong>+{step.month}m</strong> · {step.label} ($
                                  {step.arr_m.toFixed(2)}M ARR)
                                </li>
                              ))}
                            </ul>
                          </div>
                        ),
                      });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true }));
                      }
                    }}
                    style={{ cursor: "pointer" }}
                  />
                )}
              </g>
            );
          })}

          {endCallouts.map(({ comp, x, y, endArr }) => {
            const color = roleColors[comp.role] ?? "#0f1b2d";
            const dimmed = highlightedCompId !== null && highlightedCompId !== comp.company_id;
            return (
              <g key={`lbl-${comp.company_id}`} opacity={dimmed ? 0.35 : 1}>
                <text x={x + 8} y={y - 1} fontSize="11" fontWeight="700" fill={color}>
                  {roleLabels[comp.role]}: {comp.display_name} (${endArr.toFixed(1)}M)
                </text>
                <text x={x + 8} y={y + 11} fontSize="9.8" fill="#465976">
                  {comp.honest_role_label.slice(0, 28)}
                </text>
              </g>
            );
          })}

          <g
            role="img"
            aria-label={`${subjectName} today at +${currentMonth}m, $${currentArrM.toFixed(2)}M ARR`}
          >
            <circle
              className="vee-sb-pulse-ring"
              cx={xPos(currentMonth)}
              cy={yPos(currentArrM)}
              r="9"
              fill="none"
              stroke="#0f1b2d"
              strokeWidth="1.6"
            />
            <circle
              cx={xPos(currentMonth)}
              cy={yPos(currentArrM)}
              r="5.2"
              fill="#0f1b2d"
              stroke="#ffffff"
              strokeWidth="2"
            />
          </g>
        </svg>
      </div>

      <div className="vee-sb-scrubber-row">
        <label htmlFor="vee-sb-clock-slider">Forward clock</label>
        <input
          id="vee-sb-clock-slider"
          type="range"
          min={currentMonth}
          max={36}
          step={1}
          value={scrubMonth}
          aria-label="Trajectory clock month"
          aria-valuetext={`+${scrubMonth} months`}
          onChange={(e) => {
            setPlaying(false);
            setScrubMonth(Number(e.currentTarget.value));
          }}
        />
        <span className="vee-sb-scrubber-caption">
          Scrub +{currentMonth}m → +36m · P50 at +36m: $
          {(arrFan.points[arrFan.points.length - 1]?.p50 ?? currentArrM).toFixed(2)}M ARR
        </span>
      </div>

      <div className="vee-sb-legend">
        {comps.map((comp) => (
          <button
            key={comp.company_id}
            type="button"
            className={`vee-sb-legend-btn ${highlightedCompId === comp.company_id ? "active" : ""}`}
            onClick={() =>
              onHighlightComp(highlightedCompId === comp.company_id ? null : comp.company_id)
            }
          >
            <i
              className="vee-sb-legend-swatch"
              style={{ background: roleColors[comp.role] ?? "#1240e0" }}
              aria-hidden="true"
            />
            {roleLabels[comp.role] ?? comp.role}: {comp.display_name} · {comp.honest_role_label}
          </button>
        ))}
      </div>
    </section>
  );
}
