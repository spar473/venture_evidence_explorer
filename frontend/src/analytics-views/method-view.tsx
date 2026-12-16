import { MethodFigures } from "../charts/labs";
import { useAnalytics } from "./shell";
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
          {figures?.error && <p role="alert">{figures.error}</p>}
          {!figures?.data && !figures?.error && <p role="status">Loading synthetic figures…</p>}
          {figures?.data && (
            <>
              <MethodFigures method={figures.data} referenceCount={gates.entries} />
              {figures.data.skill && (
                <div className="vee-columns vee-skill-cards">
                  <article className="vee-panel vee-synthetic vee-skill-card">
                    <div className="vee-section-heading">
                      <h3>Out-of-sample Brier Skill Score (BSS)</h3>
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
                      Reduces 36-month squared forecast error by{" "}
                      {(figures.data.skill.brier_skill_score * 100).toFixed(1)}% vs. a naive cohort
                      average across {figures.data.skill.evaluated_n.toLocaleString("en-NZ")}{" "}
                      held-out startups (Brier {figures.data.skill.brier_model.toFixed(3)} vs.{" "}
                      {figures.data.skill.brier_base_rate.toFixed(3)}).
                    </p>
                  </article>
                  <article className="vee-panel vee-synthetic vee-skill-card">
                    <div className="vee-section-heading">
                      <h3>Competing-risks C-Index</h3>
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
                      Correctly ranks earlier Series A+ outcomes ahead of non-winners and closures{" "}
                      {Math.round(figures.data.skill.c_index * 100)}% of the time out-of-sample
                      (0.50 = random, 1.00 = perfect).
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
