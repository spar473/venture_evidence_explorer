import { useEffect, useState } from "react";
import type { SandboxHistoricalComp, SandboxSelectedComp } from "./data";
import { useDetail } from "./details";

type TrajectoryPoint = {
  month: number;
  arr_m: number;
  label: string;
  kind: string;
};

const roleColors: Record<string, string> = {
  ceiling: "#0f766e",
  typical: "#1d4ed8",
  floor: "#c2410c",
  representative: "#1d4ed8",
};

const roleLabels: Record<string, string> = {
  ceiling: "Ceiling",
  typical: "Typical",
  floor: "Floor",
  representative: "Representative",
};

function interpolateArr(points: readonly TrajectoryPoint[], month: number): number {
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

function clipPoints(
  points: readonly TrajectoryPoint[],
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
    clipped.length === 0 ||
    (clipped[clipped.length - 1].month < maxMonth &&
      points.length > 0 &&
      points[points.length - 1].month > clipped[clipped.length - 1].month)
  ) {
    clipped.push({ month: maxMonth, arr_m: interpolateArr(points, maxMonth) });
  }
  return clipped;
}

export function TrajectoryFanChart({
  subjectName,
  currentMonth,
  currentArrM,
  comps,
  topPeerComps,
  highlightedCompId,
  onHighlightComp,
}: {
  subjectName: string;
  currentMonth: number;
  currentArrM: number;
  comps: readonly SandboxSelectedComp[];
  topPeerComps: readonly SandboxHistoricalComp[];
  highlightedCompId: string | null;
  onHighlightComp: (companyId: string | null) => void;
}) {
  const open = useDetail();
  const [scrubMonth, setScrubMonth] = useState(36);
  const [playing, setPlaying] = useState(false);
  const [hoveredDot, setHoveredDot] = useState<{
    companyName: string;
    role: string;
    month: number;
    label: string;
    arrM: number;
  } | null>(null);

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

  const width = 660;
  const height = 290;
  const margin = { top: 20, right: 24, bottom: 38, left: 54 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const maxArr = Math.max(
    6,
    currentArrM * 1.25,
    ...topPeerComps.flatMap((c) => c.trajectory.map((pt) => pt.arr_m)),
    ...comps.flatMap((c) => c.trajectory.map((pt) => pt.arr_m)),
  );
  const yCeiling = Math.ceil(maxArr);
  const xPos = (m: number) => margin.left + (Math.max(0, Math.min(36, m)) / 36) * plotW;
  const yPos = (arr: number) =>
    margin.top + plotH - (Math.max(0, Math.min(yCeiling, arr)) / yCeiling) * plotH;

  const toPolyline = (pts: readonly { month: number; arr_m: number }[]) =>
    pts.map((p) => `${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`).join(" ");

  const toPath = (pts: readonly { month: number; arr_m: number }[]) =>
    pts
      .map(
        (p, idx) =>
          `${idx === 0 ? "M" : "L"}${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`,
      )
      .join(" ");

  const coneMonths = [0, 6, 12, 18, 24, 30, 36].filter((m) => m <= scrubMonth);
  if (coneMonths[coneMonths.length - 1] !== scrubMonth) coneMonths.push(scrubMonth);
  const upperBand: { month: number; arr_m: number }[] = [];
  const lowerBand: { month: number; arr_m: number }[] = [];
  const ceilingComp = comps.find((c) => c.role === "ceiling") ?? comps[0];
  const floorComp = comps.find((c) => c.role === "floor") ?? comps[comps.length - 1];
  for (const m of coneMonths) {
    const arrValues = topPeerComps.length
      ? topPeerComps.map((c) => interpolateArr(c.trajectory, m)).sort((a, b) => a - b)
      : comps.map((c) => interpolateArr(c.trajectory, m)).sort((a, b) => a - b);
    const lo = arrValues.length ? arrValues[Math.floor((arrValues.length - 1) * 0.1)] : 0;
    const hi = arrValues.length ? arrValues[Math.floor((arrValues.length - 1) * 0.9)] : 0;
    const ceilVal = ceilingComp ? interpolateArr(ceilingComp.trajectory, m) : hi;
    const flrVal = floorComp ? interpolateArr(floorComp.trajectory, m) : lo;
    upperBand.push({ month: m, arr_m: Math.max(hi, ceilVal) });
    lowerBand.push({ month: m, arr_m: Math.min(lo, flrVal) });
  }
  const conePolygon =
    upperBand.length >= 2
      ? [
          ...upperBand.map((p) => `${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`),
          ...[...lowerBand]
            .reverse()
            .map((p) => `${xPos(p.month).toFixed(1)},${yPos(p.arr_m).toFixed(1)}`),
        ].join(" ")
      : "";

  const featuredIds = new Set(comps.map((c) => c.company_id));
  const yTicks = [0, Math.round(yCeiling * 0.33), Math.round(yCeiling * 0.66), yCeiling];

  let countOutcome = 0;
  let countClosed = 0;
  let countOperating = 0;
  for (const peer of topPeerComps) {
    if (peer.outcome_cause === "outcome" && peer.event_month <= scrubMonth) countOutcome += 1;
    else if (peer.outcome_cause === "closure" && peer.event_month <= scrubMonth) countClosed += 1;
    else countOperating += 1;
  }

  return (
    <section className="vee-sb-card vee-sb-fan-card" aria-label="Peer trajectory fan chart">
      <div className="vee-sb-card-head">
        <div>
          <h2>Peer Trajectory Fan (+0m → +36m)</h2>
          <p className="vee-sb-subtext">
            ARR growth cone across the 12 closest comps. Click any milestone dot or comp card to
            inspect.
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
                if (scrubMonth >= 36) setScrubMonth(0);
                setPlaying(true);
              }
            }}
          >
            {playing ? "Pause" : scrubMonth >= 36 ? "Replay +0m→+36m" : "Play"}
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
          aria-label={`Trajectory fan chart for ${subjectName} up to month ${scrubMonth}`}
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={yPos(tick)}
                y2={yPos(tick)}
                stroke="#e8e2d9"
                strokeWidth="1"
              />
              <text
                x={margin.left - 8}
                y={yPos(tick) + 4}
                textAnchor="end"
                fontSize="11"
                fill="#4e5663"
              >
                ${tick}M
              </text>
            </g>
          ))}
          {[0, 12, 24, 36].map((m) => (
            <g key={m}>
              <line
                x1={xPos(m)}
                x2={xPos(m)}
                y1={margin.top}
                y2={height - margin.bottom}
                stroke="#e8e2d9"
                strokeDasharray={m === 0 ? undefined : "3 3"}
                strokeWidth="1"
              />
              <text x={xPos(m)} y={height - 12} textAnchor="middle" fontSize="11" fill="#4e5663">
                +{m}m
              </text>
            </g>
          ))}
          <text
            x={margin.left - 38}
            y={margin.top + plotH / 2}
            textAnchor="middle"
            fontSize="11"
            fill="#4e5663"
            transform={`rotate(-90 ${margin.left - 38} ${margin.top + plotH / 2})`}
          >
            ARR (NZ$M)
          </text>

          {conePolygon && (
            <polygon points={conePolygon} fill="#1d4ed8" fillOpacity="0.09" stroke="none" />
          )}

          {topPeerComps
            .filter((peer) => !featuredIds.has(peer.company_id))
            .map((peer) => {
              const pts = clipPoints(peer.trajectory, scrubMonth);
              if (pts.length < 2) return null;
              return (
                <path
                  key={peer.company_id}
                  d={toPath(pts)}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                  strokeOpacity={highlightedCompId ? 0.18 : 0.38}
                />
              );
            })}

          {comps.map((comp) => {
            const pts = clipPoints(comp.trajectory, scrubMonth);
            if (pts.length < 2) return null;
            const color = roleColors[comp.role] ?? "#1d4ed8";
            const isHighlighted = highlightedCompId === comp.company_id;
            const dimmed = highlightedCompId !== null && !isHighlighted;
            return (
              <g key={comp.company_id}>
                <polyline
                  points={toPolyline(pts)}
                  fill="none"
                  stroke={color}
                  strokeWidth={isHighlighted ? 3.8 : 2.5}
                  strokeDasharray={comp.role === "floor" ? "6 4" : undefined}
                  strokeOpacity={dimmed ? 0.28 : 1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {comp.trajectory
                  .filter((pt) => pt.month <= scrubMonth)
                  .map((pt, idx) => (
                    <circle
                      key={`${comp.company_id}-${pt.month}-${idx}`}
                      cx={xPos(pt.month)}
                      cy={yPos(pt.arr_m)}
                      r={isHighlighted ? 5.5 : 4.3}
                      fill={pt.kind === "closure" ? "#ffffff" : color}
                      stroke={color}
                      strokeWidth="2.2"
                      opacity={dimmed ? 0.35 : 1}
                      role="button"
                      tabIndex={0}
                      aria-label={`${comp.display_name} (${roleLabels[comp.role] ?? comp.role}) at +${pt.month}m: ${pt.label}, ARR $${pt.arr_m.toFixed(2)}M`}
                      onMouseEnter={() =>
                        setHoveredDot({
                          companyName: comp.display_name,
                          role: roleLabels[comp.role] ?? comp.role,
                          month: pt.month,
                          label: pt.label,
                          arrM: pt.arr_m,
                        })
                      }
                      onMouseLeave={() => setHoveredDot(null)}
                      onFocus={() =>
                        setHoveredDot({
                          companyName: comp.display_name,
                          role: roleLabels[comp.role] ?? comp.role,
                          month: pt.month,
                          label: pt.label,
                          arrM: pt.arr_m,
                        })
                      }
                      onBlur={() => setHoveredDot(null)}
                      onClick={() => {
                        onHighlightComp(isHighlighted ? null : comp.company_id);
                        open({
                          heading: `${comp.display_name} · ${comp.outcome_label}`,
                          hint: `${roleLabels[comp.role] ?? comp.role} comp · ${Math.round(comp.similarity * 100)}% similarity`,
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
                  ))}
              </g>
            );
          })}

          <line
            x1={xPos(scrubMonth)}
            x2={xPos(scrubMonth)}
            y1={margin.top}
            y2={height - margin.bottom}
            stroke="#141923"
            strokeWidth="1.2"
            strokeOpacity="0.28"
          />

          <g
            aria-label={`${subjectName} today at +${currentMonth}m, $${currentArrM.toFixed(2)}M ARR`}
          >
            <circle
              className="vee-sb-pulse-ring"
              cx={xPos(currentMonth)}
              cy={yPos(currentArrM)}
              r="9"
              fill="none"
              stroke="#141923"
              strokeWidth="1.6"
            />
            <circle
              cx={xPos(currentMonth)}
              cy={yPos(currentArrM)}
              r="5.2"
              fill="#141923"
              stroke="#ffffff"
              strokeWidth="2"
            />
            <text
              x={xPos(currentMonth) + 9}
              y={Math.max(margin.top + 12, yPos(currentArrM) - 8)}
              fontSize="11"
              fontWeight="700"
              fill="#141923"
            >
              {subjectName} (+{currentMonth}m)
            </text>
          </g>
        </svg>
      </div>

      <div className="vee-sb-scrubber-row">
        <label htmlFor="vee-sb-clock-slider">Event clock</label>
        <input
          id="vee-sb-clock-slider"
          type="range"
          min={0}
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
          {hoveredDot
            ? `${hoveredDot.companyName} (+${hoveredDot.month}m): ${hoveredDot.label} · $${hoveredDot.arrM.toFixed(2)}M`
            : "Scrub +0m → +36m to watch peer cohorts diverge"}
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
              style={{ background: roleColors[comp.role] ?? "#1d4ed8" }}
              aria-hidden="true"
            />
            {roleLabels[comp.role] ?? comp.role}: {comp.display_name}
          </button>
        ))}
      </div>
    </section>
  );
}
