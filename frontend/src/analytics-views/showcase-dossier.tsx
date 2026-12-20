import { useState } from "react";
import { eventLabels } from "../charts/encoding";
import { formatDate, textValue, type ShowcaseCompany, type ShowcaseEvent } from "./data";
import { useDetail } from "./details";
import { KPI } from "./shell";
import { EmptyState } from "./states";
import { TierBadge } from "./tier";

const DAY = 86400000;
const CORRECTION_URL =
  "https://github.com/spar473/venture_evidence_explorer/issues/new?template=evidence-correction.yml";
const DATA_USE_URL =
  "https://github.com/spar473/venture_evidence_explorer/blob/main/DATA_USE.md#requesting-a-correction-or-removal";

function correctionHref(company: ShowcaseCompany): string {
  return `${CORRECTION_URL}&title=${encodeURIComponent(`[Evidence] ${company.display_name}`)}`;
}
const asDay = (date: string) => {
  const normalized = date.length === 4 ? `${date}-01-01` : date.length === 7 ? `${date}-01` : date;
  return Math.round(Date.parse(normalized + "T00:00:00Z") / DAY);
};
const dateAt = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

function normalizeEventDate(value: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}$/.test(value)) return `${value}-01-01`;
  if (/^\d{4}-\d{2}$/.test(value)) return `${value}-01`;
  return value;
}

export type DossierTiming = "known" | "late" | "hindsight" | "undated";

function timingOf(event: ShowcaseEvent, playback: string): DossierTiming {
  const normalized = normalizeEventDate(event.date_value);
  if (!normalized) return "undated";
  if (normalized > playback) return "hindsight";
  if (event.source.available_on && event.source.available_on <= playback) return "known";
  return "late";
}

function missingProofQuestions(
  visible: readonly { event: ShowcaseEvent; timing: DossierTiming }[],
): string[] {
  const missing = visible.filter(({ event }) => !event.source.has_proof);
  if (!missing.length) return [];
  const publishers = [
    ...new Set(
      missing.map(({ event }) => `${event.source.publisher} (${event.date_value ?? "undated"})`),
    ),
  ].sort();
  const verb = missing.length === 1 ? "event lacks" : "events lack";
  return [`${missing.length} ${verb} a dated availability record: ${publishers.join(", ")}.`];
}

const timingText: Record<DossierTiming, string> = {
  known: "Dated by playback",
  late: "Occurred earlier; later or unconfirmed source",
  hindsight: "After playback (hindsight)",
  undated: "Undated event",
};

function eventTitle(event: ShowcaseEvent): string {
  if (event.round_label) return event.round_label;
  return eventLabels[event.kind] ?? textValue(event.kind);
}

function SourceDrawerBody({ event }: { event: ShowcaseEvent }) {
  const { source } = event;
  return (
    <div className="vee-dossier-drawer">
      <p>{event.claim}</p>
      <dl className="vee-breakdown">
        <div>
          <dt>Event date</dt>
          <dd>{event.date_value ? formatDate(event.date_value) : "Undated"}</dd>
        </div>
        <div>
          <dt>Publisher</dt>
          <dd>{source.publisher}</dd>
        </div>
        <div>
          <dt>Published</dt>
          <dd>{source.published_on ? formatDate(source.published_on) : "Undated"}</dd>
        </div>
        <div>
          <dt>Availability proof</dt>
          <dd>
            {source.available_on
              ? `${source.proof_kind ? textValue(source.proof_kind) : "Dated"} · ${formatDate(source.available_on)}`
              : "No dated availability proof on file"}
          </dd>
        </div>
        {source.retrieved_on && (
          <div>
            <dt>Retrieved</dt>
            <dd>{formatDate(source.retrieved_on)}</dd>
          </div>
        )}
        {event.institutional_investor && (
          <div>
            <dt>Named investor</dt>
            <dd>{event.institutional_investor}</dd>
          </div>
        )}
        {event.instrument && (
          <div>
            <dt>Instrument</dt>
            <dd>{textValue(event.instrument)}</dd>
          </div>
        )}
      </dl>
      {event.passage && (
        <div className="vee-dossier-locator">
          <strong>Passage locator</strong>
          <span>{event.passage}</span>
        </div>
      )}
      {source.url && (
        <a href={source.url} target="_blank" rel="noreferrer" className="vee-dossier-ext-link">
          Open original source ({source.publisher})
        </a>
      )}
    </div>
  );
}

export function ShowcaseDossier({
  company,
  playback,
  asOf,
}: {
  company: ShowcaseCompany;
  playback: string;
  asOf: string;
}) {
  const open = useDetail();
  const [revealed, setRevealed] = useState(false);
  const classified = company.events.map((event) => ({
    event,
    timing: timingOf(event, playback),
  }));
  const knownCount = classified.filter(({ timing }) => timing === "known").length;
  const lateCount = classified.filter(({ timing }) => timing === "late").length;
  const hindsightCount = classified.filter(({ timing }) => timing === "hindsight").length;
  const undatedCount = classified.filter(({ timing }) => timing === "undated").length;
  // Events after the playback date stay hidden until the reader asks to see them.
  const visible = revealed ? classified : classified.filter(({ timing }) => timing !== "hindsight");
  const questions = [...company.open_questions, ...missingProofQuestions(visible)];
  const showClosureTag = company.closure_case && (revealed || hindsightCount === 0);

  return (
    <section
      className="vee-dossier"
      aria-label={`${company.display_name} sourced timeline and open questions`}
    >
      <div className="vee-columns vee-dossier-grid">
        <div className="vee-panel vee-dossier-panel">
          <div className="vee-section-heading">
            <h2>
              What was knowable by {formatDate(playback)} <TierBadge tier="ai_checked" compact />
            </h2>
            {showClosureTag && (
              <span className="vee-tag vee-tag-neutral">Verified closure case</span>
            )}
          </div>
          <dl className="vee-dossier-buckets">
            <div>
              <dt>Publicly dated then</dt>
              <dd>{knownCount}</dd>
            </div>
            <div>
              <dt>Earlier; proof later or missing</dt>
              <dd>{lateCount}</dd>
            </div>
            <div>
              <dt>After playback</dt>
              <dd>{hindsightCount}</dd>
            </div>
            {undatedCount > 0 && (
              <div>
                <dt>Undated</dt>
                <dd>{undatedCount}</dd>
              </div>
            )}
          </dl>
          <div className="vee-dossier-meta">
            <span>Sources audited as of {formatDate(asOf)}.</span>
            {company.aliases.length > 0 && (
              <span>Also known as: {company.aliases.join(", ")}.</span>
            )}
          </div>
        </div>

        <div className="vee-panel vee-dossier-panel">
          <div className="vee-section-heading">
            <h2>
              Open questions <TierBadge tier="ai_checked" compact />
            </h2>
          </div>
          <ul className="vee-dossier-questions">
            {questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </div>
      </div>

      <section className="vee-panel vee-dossier-timeline-panel" aria-label="Dated event timeline">
        <div className="vee-section-heading">
          <h2>
            Event timeline <TierBadge tier="ai_checked" compact />
          </h2>
          <span className="vee-note">
            {company.stats.proof_backed_events} of {company.stats.total_events} with dated proof ·
            facts only, no verdicts
          </span>
        </div>
        <ol className="vee-dossier-timeline">
          {visible.map(({ event, timing }) => (
            <li key={event.event_id} className={`vee-dossier-event timing-${timing}`}>
              <span className="vee-dossier-dot" aria-hidden="true" />
              <div className="vee-dossier-event-body">
                <div className="vee-dossier-event-head">
                  <strong className="vee-dossier-date">
                    {event.date_value ? formatDate(event.date_value) : "Undated"}
                  </strong>
                  <span className="vee-dossier-kind">{eventTitle(event)}</span>
                  <span className={`vee-dossier-timing-chip timing-${timing}`}>
                    {timingText[timing]}
                  </span>
                </div>
                <div className="vee-dossier-claim">{event.claim}</div>
                <div className="vee-dossier-chips">
                  <button
                    type="button"
                    className="vee-source-chip"
                    onClick={() =>
                      open({
                        heading: `${company.display_name} · ${eventTitle(event)}`,
                        content: <SourceDrawerBody event={event} />,
                      })
                    }
                  >
                    {event.source.publisher}
                    {event.source.published_on ? ` · ${formatDate(event.source.published_on)}` : ""}
                    {!event.source.has_proof ? " · no proof date" : ""}
                  </button>
                  {event.source.url && (
                    <a
                      href={event.source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="vee-source-link"
                    >
                      Source link
                    </a>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {hindsightCount > 0 && (
          <button
            type="button"
            className="vee-dossier-reveal"
            aria-pressed={revealed}
            onClick={() => setRevealed((value) => !value)}
          >
            {revealed
              ? `Hide what happened after ${formatDate(playback)}`
              : `Reveal what happened next (${hindsightCount} ${hindsightCount === 1 ? "event" : "events"})`}
          </button>
        )}
        <details className="vee-dossier-method">
          <summary>Show method &amp; source record</summary>
          <div className="vee-dossier-method-body">
            <span>
              Origin record: {company.origin_source.publisher}
              {company.origin_source.published_on
                ? ` (${formatDate(company.origin_source.published_on)})`
                : ""}
              {company.origin_source.passage ? ` · ${company.origin_source.passage}` : ""}
            </span>
            <ul className="vee-dossier-record-list">
              {visible.map(({ event }) => (
                <li key={`rec-${event.event_id}`}>
                  <code>{event.event_id}</code> · {event.origin} ·{" "}
                  {event.date_basis ? textValue(event.date_basis) : "basis unspecified"} ·{" "}
                  {event.source.has_proof
                    ? `dated proof (${formatDate(event.source.available_on!)})`
                    : "no dated availability proof"}
                  {event.source.retrieved_on
                    ? ` · retrieved ${formatDate(event.source.retrieved_on)}`
                    : ""}
                </li>
              ))}
            </ul>
          </div>
        </details>
        <p className="vee-dossier-correction">
          Is something here wrong or out of date?{" "}
          <a href={correctionHref(company)} target="_blank" rel="noreferrer">
            Request a correction
          </a>{" "}
          or read the{" "}
          <a href={DATA_USE_URL} target="_blank" rel="noreferrer">
            correction and removal policy
          </a>
          .
        </p>
      </section>
    </section>
  );
}

export function ShowcaseStandaloneProfile({
  company,
  playback,
  latest,
  asOf,
  onDate,
}: {
  company: ShowcaseCompany;
  playback: string;
  latest: string;
  asOf: string;
  onDate: (date: string) => void;
}) {
  const startRaw = company.first_dated_event ?? "2018-01-01";
  const start = normalizeEventDate(startRaw) ?? "2018-01-01";
  const effectivePlayback = playback < start ? start : playback > latest ? latest : playback;
  const minDay = asDay(start);
  const maxDay = Math.max(minDay + 1, asDay(latest));
  const currentDay = Math.min(maxDay, Math.max(minDay, asDay(effectivePlayback)));
  const knownCount = company.events.filter(
    (event) => timingOf(event, effectivePlayback) === "known",
  ).length;
  const shownByDefault = company.events
    .map((event) => ({ event, timing: timingOf(event, effectivePlayback) }))
    .filter(({ timing }) => timing !== "hindsight");
  const questionCount =
    company.open_questions.length + missingProofQuestions(shownByDefault).length;

  return (
    <>
      <section className="vee-playback" aria-label="Company playback">
        <div className="vee-playback-date">
          <label htmlFor="vee-playback">Playback date</label>
          <strong>{formatDate(effectivePlayback)}</strong>
        </div>
        <div className="vee-playback-range">
          <input
            id="vee-playback"
            type="range"
            min={minDay}
            max={maxDay}
            value={currentDay}
            aria-valuetext={formatDate(effectivePlayback)}
            onChange={(event) => onDate(dateAt(Number(event.currentTarget.value)))}
          />
          <div>
            <span>{formatDate(start)}</span>
            <span>Today</span>
          </div>
        </div>
        <button type="button" onClick={() => onDate(start)}>
          First event
        </button>
        <button type="button" onClick={() => onDate(latest)}>
          Today
        </button>
      </section>

      <KPI
        tier="ai_checked"
        values={[
          { name: "Dated events", value: `${company.stats.dated_events}` },
          {
            name: "With dated proof",
            value: `${company.stats.proof_backed_events} of ${company.stats.total_events}`,
          },
          { name: "Knowable by playback", value: `${knownCount}` },
          { name: "Open questions", value: `${questionCount}` },
        ]}
      />

      <p className="vee-view-summary">{company.entry_basis}</p>

      <ShowcaseDossier company={company} playback={effectivePlayback} asOf={asOf} />

      <section className="vee-panel vee-dossier-peers" aria-label="Nearest cohort peers">
        <div className="vee-section-heading">
          <h2>
            Nearest cohort peers <TierBadge tier="ai_checked" compact />
          </h2>
        </div>
        <EmptyState title="No comparable-peer score yet">
          This showcase company is outside the strict entry-snapshot cohort, so only sourced facts,
          dated events and open questions are shown.
        </EmptyState>
      </section>
    </>
  );
}
