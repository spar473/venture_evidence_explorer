import { MethodFigures } from "../charts/labs";
import { useAnalytics } from "./shell";
import { ErrorState, LoadingState } from "./states";
import { TierBadge } from "./tier";
import { formatDate, type Cohort, type Method } from "./data";

export function MethodLab({ cohort }: { cohort: Cohort }) {
  const figures = useAnalytics<Method>("/views/method");
  const { gates } = cohort;
  const minEntries = gates.minimum_entries ?? 150;
  const minEvents = gates.minimum_events ?? 30;
  const maxUnknown = Math.max(0, Math.floor((gates.entries - 1) / 4));
  const metrics = [
    {
      label: "Confirmed companies",
      value: gates.entries,
      max: minEntries,
      goal: `${gates.entries} of ${minEntries}`,
      passed: gates.entries >= minEntries,
    },
    {
      label: "Verified Series A outcomes",
      value: gates.primary.events,
      max: minEvents,
      goal: `${gates.primary.events} of ${minEvents}`,
      passed: gates.primary.events >= minEvents,
    },
    {
      label: "Unknown or lost",
      value: gates.primary.unknown_or_lost,
      max: Math.max(1, gates.entries),
      goal: `${gates.primary.unknown_or_lost} of ${gates.entries} · maximum ${maxUnknown}`,
      passed: gates.entries > 0 && gates.primary.unknown_or_lost <= maxUnknown,
    },
  ];
  return (
    <>
      <section
        className="vee-panel vee-method-tiers"
        aria-label="What is real, simulated, assumed and tested"
      >
        <h2>What you can rely on</h2>
        <ul>
          <li>
            <TierBadge tier="ai_checked" compact />{" "}
            <span>
              {gates.entries} NZ seed companies with dated, sourced events and{" "}
              {gates.primary.events} verified Series A outcomes. Sources are checked by tooling;
              human review is pending.
            </span>
          </li>
          <li>
            <TierBadge tier="simulated" compact />{" "}
            <span>
              The charts on this page, the Scouting Card and the Reserve rollup use invented
              companies. They say nothing about a real one.
            </span>
          </li>
          <li>
            <strong>Assumed</strong>{" "}
            <span>
              Starting rates, market tilts and the exit tree. The parameter register lists each
              source and its status.
            </span>
          </li>
          <li>
            <strong>Tested</strong>{" "}
            <span>
              Python and TypeScript scorers agree to 12 decimals. The self-checks confirm
              consistency, not forecasting skill.
            </span>
          </li>
        </ul>
      </section>
      <div className="vee-method-hero">
        <section className="vee-panel vee-gates">
          <div className="vee-section-heading">
            <h2>Real evidence gate</h2>
            <span className="vee-tag">{gates.primary.gate_ready ? "Met" : "Locked"}</span>
          </div>
          <p className="vee-note">Cohort audit · {formatDate(cohort.audit_date)}</p>
          {metrics.map((metric, i) => (
            <div className="vee-gate" key={metric.label}>
              <label htmlFor={`vee-gate-${i}`}>{metric.label}</label>
              <strong>{metric.goal}</strong>
              <meter
                className={metric.passed ? "met" : ""}
                id={`vee-gate-${i}`}
                min={0}
                max={metric.max}
                value={Math.min(metric.value, metric.max)}
              />
            </div>
          ))}
        </section>
        <section className="vee-method-figures" aria-label="Synthetic charts">
          {figures?.error && <ErrorState message={figures.error} />}
          {!figures?.data && !figures?.error && (
            <LoadingState label="Loading the simulated figures…" />
          )}
          {figures?.data && (
            <>
              <MethodFigures method={figures.data} referenceCount={gates.entries} />
              {figures.data.skill && (
                <div className="vee-columns vee-skill-cards">
                  <article className="vee-panel vee-synthetic vee-skill-card">
                    <div className="vee-section-heading">
                      <h3>Engine self-check: Brier Skill Score (BSS)</h3>
                      <strong className="vee-skill-value">
                        +{(figures.data.skill.brier_skill_score * 100).toFixed(1)}%
                      </strong>
                    </div>
                    <div className="vee-skill-bar-track" aria-hidden="true">
                      <div
                        className="vee-skill-bar-fill"
                        style={{
                          width: `${Math.max(4, Math.min(100, figures.data.skill.brier_skill_score * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="vee-note">
                      Generated data, tuned to land near this value, so it shows the code is
                      self-consistent and not that it forecasts well. Across{" "}
                      {figures.data.skill.evaluated_n.toLocaleString("en-NZ")} simulated startups,
                      Brier {figures.data.skill.brier_model.toFixed(3)} vs.{" "}
                      {figures.data.skill.brier_base_rate.toFixed(3)} for a plain cohort average.
                    </p>
                  </article>
                  <article className="vee-panel vee-synthetic vee-skill-card">
                    <div className="vee-section-heading">
                      <h3>Competing-risks C-Index (self-check)</h3>
                      <strong className="vee-skill-value">
                        {figures.data.skill.c_index.toFixed(2)}
                      </strong>
                    </div>
                    <div className="vee-skill-bar-track" aria-hidden="true">
                      <div
                        className="vee-skill-bar-fill"
                        style={{
                          width: `${Math.max(4, Math.min(100, ((figures.data.skill.c_index - 0.5) / 0.5) * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="vee-note">
                      On the same generated data, earlier Series A outcomes rank ahead of the rest{" "}
                      {Math.round(figures.data.skill.c_index * 100)}% of the time (0.50 = random,
                      1.00 = perfect). A self-check, not a result about real companies.
                    </p>
                  </article>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
