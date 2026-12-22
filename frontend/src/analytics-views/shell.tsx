import { lazy, Suspense, useEffect, useState } from "react";
import { Details } from "./details";
import {
  STATIC,
  formatDate,
  resourceURL,
  today,
  type Cohort,
  type Company,
  type PortfolioSandboxPayload,
  type Profile,
  type ProfileOverview,
  type Robustness,
  type ShowcasePayload,
} from "./data";
import { CompanyProfile, ProfileChartSlots } from "./profile-view";
import { ShowcaseDossier, ShowcaseStandaloneProfile } from "./showcase-dossier";
import { TierBadge, type Tier } from "./tier";
import { EmptyState, ErrorState, LoadingState } from "./states";
import "../tokens.css";
import "./views.css";

const ScoutingCardView = lazy(() =>
  import("./scouting-card-view").then(({ ScoutingCardView }) => ({ default: ScoutingCardView })),
);
const FundRollupView = lazy(() =>
  import("./fund-rollup-view").then(({ FundRollupView }) => ({ default: FundRollupView })),
);
const CohortExplorer = lazy(() =>
  import("./cohort-view").then(({ CohortExplorer }) => ({ default: CohortExplorer })),
);
const ScenarioLab = lazy(() =>
  import("./scenario-view").then(({ ScenarioLab }) => ({ default: ScenarioLab })),
);
const MethodLab = lazy(() =>
  import("./method-view").then(({ MethodLab }) => ({ default: MethodLab })),
);
const ByoCsvPanel = lazy(() =>
  import("./byo-csv-panel").then(({ ByoCsvPanel }) => ({ default: ByoCsvPanel })),
);

const views = {
  sandbox: "Scouting card",
  rollup: "Fund reserve rollup",
  profile: "Company profile",
  cohort: "Cohort explorer",
  scenario: "Scenario lab",
  method: "Method lab",
} as const;
type View = keyof typeof views;

/** Three front-door views plus a secondary Method area (roadmap 1.2). URLs are unchanged. */
const sections = {
  companies: { label: "Companies", home: "profile", views: ["profile"] },
  cohort: { label: "Cohort", home: "cohort", views: ["cohort"] },
  portfolio: { label: "Portfolio", home: "sandbox", views: ["sandbox", "rollup"] },
  method: { label: "Method", home: "method", views: ["method", "scenario"] },
} as const satisfies Record<string, { label: string; home: View; views: readonly View[] }>;
type Section = keyof typeof sections;
const primarySections: readonly Section[] = ["companies", "cohort", "portfolio"];
const sectionOf = (view: View): Section =>
  (Object.keys(sections) as Section[]).find((key) =>
    (sections[key].views as readonly View[]).includes(view),
  )!;
const isPortfolioView = (view: View) => view === "sandbox" || view === "rollup";
const legacy = new URLSearchParams(location.search);
const updated = new URLSearchParams(legacy);
if (!updated.has("view") && updated.has("page")) {
  updated.set("view", updated.get("page") === "outcomes" ? "cohort" : "profile");
  updated.delete("page");
}
if (!updated.has("company") && updated.has("company_id")) {
  updated.set("company", updated.get("company_id")!);
  updated.delete("company_id");
}
if (!updated.has("asof") && updated.has("as_of")) {
  updated.set("asof", updated.get("as_of")!);
  updated.delete("as_of");
}

export function useAnalytics<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    fetch(resourceURL(path), { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load this view.");
        const data: T = await response.json();
        if (!abort.signal.aborted) setResult({ path, data });
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setResult({ path, error: "Could not load this view. Reload to retry." });
      });
    return () => abort.abort();
  }, [path]);
  return result?.path === path ? result : undefined;
}

export type Filters = {
  sectors: string[];
  from: number;
  to: number;
  asof: string;
};

function validDate(value: string | null, fallback: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? value
    : fallback;
}

export function matchesFilter(company: Company, filters: Filters) {
  return (
    company.year >= filters.from &&
    company.year <= filters.to &&
    (!filters.sectors.length || filters.sectors.includes(company.sector_group))
  );
}

export function KPI({
  values,
  tier,
}: {
  values: { name: string; value: string | number; hint?: string }[];
  /** Data tier shown on every tile (roadmap 1.3). Required so no number goes unlabelled. */
  tier: Tier;
}) {
  return (
    <dl className="vee-kpis">
      {values.map(({ name, value, hint }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd className="vee-kpi-value">
            <span>{value}</span>
            <TierBadge tier={tier} compact />
          </dd>
          {hint && <dd className="vee-kpi-hint">{hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function AnalyticsViews() {
  const [params, setParams] = useState(updated);
  useEffect(() => {
    if (legacy.toString() !== updated.toString())
      history.replaceState(null, "", `?${updated}${location.hash}`);
    const pop = () => setParams(new URLSearchParams(location.search));
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const set = (values: Record<string, string>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(values)) {
      next.delete(name);
      if (value) next.set(name, value);
    }
    history[replace ? "replaceState" : "pushState"](null, "", `?${next}`);
    setParams(next);
  };
  const requested = params.get("view") as View | null;
  const view = requested && Object.hasOwn(views, requested) ? requested : "profile";
  const inSandboxMode = isPortfolioView(view);
  const section = sectionOf(view);
  const withSubject = view === "profile" || view === "scenario";
  const sandboxResource = useAnalytics<PortfolioSandboxPayload>(
    inSandboxMode ? "/views/sandbox" : null,
  );
  const [byoState, setByoState] = useState<{
    filename: string;
    payload: PortfolioSandboxPayload;
    warnings: string[];
    importId: number;
  } | null>(null);
  const [byoOpen, setByoOpen] = useState(false);
  const effectiveSandboxPayload = byoState?.payload ?? sandboxResource?.data;
  // Remount the views on every import so no allocation or what-if state carries over.
  const sandboxKey = byoState ? `byo:${byoState.importId}` : "demo";
  const cohortResource = useAnalytics<Cohort>(inSandboxMode ? null : "/views/cohort");
  const cohort = cohortResource?.data;
  const showcaseResource = useAnalytics<ShowcasePayload>(
    view === "profile" ? "/views/showcase" : null,
  );
  const showcase = showcaseResource?.data;
  const showcaseCompanies = showcase?.companies ?? [];
  const requestedCompany = params.get("company") ?? "";
  const isCohortSubject = Boolean(cohort?.subjects.includes(requestedCompany));
  const selectedShowcase =
    view === "profile"
      ? showcaseCompanies.find((item) => item.company_id === requestedCompany)
      : undefined;
  const isStandaloneShowcase = Boolean(
    view === "profile" && selectedShowcase && !selectedShowcase.cohort_subject_id,
  );
  const companyId = isCohortSubject ? requestedCompany : "public_supie";
  const companies = new Map(cohort?.companies.map((company) => [company.company_id, company]));
  const subject = companies.get(companyId);
  const profileResource = useAnalytics<ProfileOverview>(
    view === "profile" && !isStandaloneShowcase
      ? `/views/${STATIC ? "overview" : "profile"}/${companyId}`
      : null,
  );
  const activeShowcase =
    view === "profile"
      ? (selectedShowcase ?? showcaseCompanies.find((item) => item.company_id === companyId))
      : undefined;
  const scenarioResource = useAnalytics<Profile>(
    view === "scenario" ? `/views/profile/${companyId}` : null,
  );
  const robustnessResource = useAnalytics<Robustness>(
    withSubject && !isStandaloneShowcase ? `/robustness/${companyId}` : null,
  );
  const profile = profileResource?.data;
  const scenario = scenarioResource?.data;
  const viewError = inSandboxMode
    ? sandboxResource?.error
    : (cohortResource?.error ??
      (isStandaloneShowcase ? showcaseResource?.error : profileResource?.error) ??
      scenarioResource?.error);
  const loadingProfile =
    view === "profile" &&
    !viewError &&
    !isStandaloneShowcase &&
    (!cohort || !subject || !profile || !robustnessResource);
  const last = today();
  const firstRound = view === "profile" && !isStandaloneShowcase ? subject?.start : undefined;
  const defaultAsOf = firstRound ?? last;
  const date = validDate(params.get("asof"), defaultAsOf);
  const asof = date > last ? last : firstRound && date < firstRound ? firstRound : date;
  useEffect(() => {
    if (firstRound && params.has("asof") && params.get("asof") !== asof) set({ asof }, true);
  }, [asof, firstRound, params]);
  const years = [...new Set(cohort?.companies.map(({ year }) => year))].sort();
  const min = years[0] ?? 2012;
  const max = years[years.length - 1] ?? 2022;
  const startYear = Number(params.get("from") ?? min);
  const endYear = Number(params.get("to") ?? max);
  const filters: Filters = {
    sectors: (params.get("sector") ?? "")
      .split(",")
      .filter((x) => x === "Healthtech" || x === "Other sectors"),
    from: years.includes(startYear) ? startYear : min,
    to: years.includes(endYear) ? endYear : max,
    asof,
  };

  function viewHref(next: View) {
    if (isPortfolioView(next)) return `?view=${next}`;
    const target = new URLSearchParams(params);
    target.set("view", next);
    target.set("asof", asof);
    if (inSandboxMode) target.delete("company");
    return `?${target}`;
  }
  function go(next: View) {
    // A company id from one side (invented portfolio vs real cohort) means nothing on the other.
    const crossing = isPortfolioView(next) !== inSandboxMode;
    set({
      view: next,
      ...(isPortfolioView(next) ? {} : { asof }),
      ...(crossing ? { company: "" } : {}),
    });
    window.scrollTo(0, 0);
  }
  const navLink = (next: View, text: string, current: boolean, className?: string) => (
    <a
      key={next}
      className={className}
      href={viewHref(next)}
      aria-current={current ? "page" : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        go(next);
      }}
    >
      {text}
    </a>
  );
  function switchSector(sector: string) {
    set({
      sector: filters.sectors.includes(sector)
        ? filters.sectors.filter((value) => value !== sector).join(",")
        : [...filters.sectors, sector].join(","),
    });
  }

  const subViews: readonly View[] =
    section === "portfolio" || section === "method" ? sections[section].views : [];

  return (
    <div className={`vee-app ${inSandboxMode ? "vee-app-sandbox" : ""}`}>
      <a className="skip-link" href="#vee-main">
        Skip to analytics
      </a>
      <header className="vee-header">
        <div className="vee-header-inner">
          <a className="vee-brand" href="?view=profile" aria-label="Venture Evidence Explorer home">
            <span className="vee-brand-icon" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>
              Venture Evidence <strong>Explorer</strong>
            </span>
          </a>
          <nav aria-label="Main">
            {primarySections.map((key) =>
              navLink(sections[key].home, sections[key].label, section === key),
            )}
          </nav>
          <div className="vee-header-utility">
            {navLink("method", "Method", section === "method", "vee-utility-link")}
            <a className="vee-utility-link vee-research-link" href="?mode=research">
              Research workspace
            </a>
          </div>
        </div>
      </header>
      <main id="vee-main" className="vee-main" data-view={view} tabIndex={-1}>
        {subViews.length > 0 && (
          <nav
            className="vee-subnav"
            aria-label={section === "portfolio" ? "Portfolio views" : "Method views"}
          >
            {subViews.map((next) => navLink(next, views[next], view === next))}
          </nav>
        )}
        {inSandboxMode ? (
          <div className="vee-sandbox-banner">
            <span className="vee-sandbox-banner-dot" aria-hidden="true" />
            <strong>Portfolio Sandbox</strong>
            <TierBadge tier="simulated" />
            <span>
              {byoState
                ? `${byoState.filename} (${byoState.payload.portfolio.length} companies · browser-only, scored against simulated comps)`
                : "Calibrated synthetic ANZ seed cohort · Landmarked operating-KPI comps & reserve simulator"}
            </span>
            <div className="vee-byo-banner-actions">
              <button
                type="button"
                className="vee-byo-btn"
                aria-expanded={byoOpen}
                onClick={() => setByoOpen((prev) => !prev)}
              >
                Upload portfolio CSV
              </button>
              {byoState && (
                <button
                  type="button"
                  className="vee-byo-btn"
                  onClick={() => {
                    setByoState(null);
                    setByoOpen(false);
                    set({ view, company: "" }, true);
                  }}
                >
                  Reset to demo portfolio
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="vee-banner">
            <span className="vee-banner-dot" aria-hidden="true" />
            <strong>Provisional preview</strong>
            <TierBadge tier="ai_checked" />
            <span>
              human review pending ·{" "}
              {cohort?.strict_gate_passed
                ? "Strict evidence gate met"
                : `strict evidence gate unmet${cohort ? ` (${cohort.preview_peers} of 15 earlier Partly peers AI-checked)` : ""}`}
            </span>
          </div>
        )}
        <Details>
          {inSandboxMode ? (
            viewError ? (
              <ErrorState message={viewError} />
            ) : !sandboxResource?.data || !effectiveSandboxPayload ? (
              <LoadingState label="Loading the simulated portfolio…" />
            ) : (
              <>
                {byoState && byoState.warnings.length > 0 && (
                  <div className="vee-byo-alert vee-byo-alert-warn" role="status">
                    <strong>Imported with notes:</strong>
                    <ul>
                      {byoState.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {byoOpen && (
                  <Suspense fallback={<LoadingState label="Loading CSV importer…" />}>
                    <ByoCsvPanel
                      basePayload={sandboxResource.data}
                      onLoadPortfolio={(filename, nextPayload, warnings) => {
                        setByoState((prev) => ({
                          filename,
                          payload: nextPayload,
                          warnings,
                          importId: (prev?.importId ?? 0) + 1,
                        }));
                        setByoOpen(false);
                        set({ view, company: nextPayload.portfolio[0]?.company_id ?? "" }, true);
                      }}
                      onClose={() => setByoOpen(false)}
                    />
                  </Suspense>
                )}
                <Suspense
                  fallback={
                    <LoadingState
                      label={
                        view === "rollup"
                          ? "Loading the reserve rollup…"
                          : "Loading the scouting card…"
                      }
                    />
                  }
                >
                  {view === "rollup" ? (
                    <FundRollupView
                      key={sandboxKey}
                      payload={effectiveSandboxPayload}
                      showSignals={byoState === null}
                      onSelectCompany={(id) => {
                        set({ view: "sandbox", company: id });
                        window.scrollTo(0, 0);
                      }}
                    />
                  ) : (
                    <ScoutingCardView
                      key={sandboxKey}
                      payload={effectiveSandboxPayload}
                      showSignals={byoState === null}
                      initialCompanyId={params.get("company")}
                      onSelectCompany={(id) => set({ view: "sandbox", company: id }, true)}
                      onOpenRollup={() => {
                        set({ view: "rollup" });
                        window.scrollTo(0, 0);
                      }}
                    />
                  )}
                </Suspense>
              </>
            )
          ) : loadingProfile ? (
            <div
              className="vee-profile-loading"
              role="status"
              aria-label="Loading company evidence"
            >
              <div className="vee-profile-loading-controls" aria-hidden="true" />
              <ProfileChartSlots />
            </div>
          ) : (
            <>
              <div className="vee-page-heading">
                <div>
                  {view === "profile" && isStandaloneShowcase && selectedShowcase ? (
                    <div className="vee-eyebrow">
                      {selectedShowcase.sector} <span>·</span> Showcase dossier
                      {selectedShowcase.first_dated_event ? (
                        <>
                          {" "}
                          <span>·</span> First dated event{" "}
                          {formatDate(selectedShowcase.first_dated_event)}
                        </>
                      ) : null}
                    </div>
                  ) : (
                    view === "profile" &&
                    subject && (
                      <div className="vee-eyebrow">
                        {subject.sector} <span>·</span> First round{" "}
                        {formatDate(subject.entry.date.value ?? subject.start)}
                      </div>
                    )
                  )}
                  <h1>
                    {view === "profile"
                      ? isStandaloneShowcase && selectedShowcase
                        ? selectedShowcase.display_name
                        : (subject?.name ?? views.profile)
                      : views[view]}
                  </h1>
                  {view === "profile" && (
                    <p>
                      {isStandaloneShowcase && selectedShowcase
                        ? `Sourced public facts and dated timeline · ${selectedShowcase.sector}`
                        : (profile?.fields.find(({ name }) => name === "description")?.value ??
                          (subject ? `Entry sector · ${subject.sector}` : ""))}
                    </p>
                  )}
                  {view === "cohort" && (
                    <p>New Zealand seed entries · 36-month follow-up through the selected date.</p>
                  )}
                  {view === "scenario" && (
                    <p>Change an entry fact and inspect the same peer pool.</p>
                  )}
                  {view === "method" && (
                    <p>Evidence requirements and a synthetic estimator demo.</p>
                  )}
                </div>
                {withSubject && (
                  <label className="vee-select-label">
                    Company
                    <select
                      value={isStandaloneShowcase ? requestedCompany : companyId}
                      disabled={!cohort}
                      onChange={(event) => set({ company: event.currentTarget.value })}
                    >
                      {view === "profile" && showcaseCompanies.length > 0 ? (
                        <>
                          <optgroup label="Cohort & dossier">
                            {(cohort?.subjects ?? [companyId]).map((id) => (
                              <option key={id} value={id}>
                                {companies.get(id)?.name ?? id}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Showcase dossiers">
                            {showcaseCompanies
                              .filter((item) => !item.cohort_subject_id)
                              .map((item) => (
                                <option key={item.company_id} value={item.company_id}>
                                  {item.display_name}
                                </option>
                              ))}
                          </optgroup>
                        </>
                      ) : (
                        (cohort?.subjects ?? [companyId]).map((id) => (
                          <option key={id} value={id}>
                            {companies.get(id)?.name ?? "Supie"}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                )}
              </div>
              {view !== "method" && !isStandaloneShowcase && (
                <div className="vee-filters" aria-label="Shared filters">
                  <div className="vee-filter-chips" role="group" aria-label="Sectors">
                    {["Healthtech", "Other sectors"].map((sector) => (
                      <button
                        key={sector}
                        type="button"
                        aria-pressed={filters.sectors.includes(sector)}
                        onClick={() => switchSector(sector)}
                      >
                        {sector}
                      </button>
                    ))}
                  </div>
                  <div className="vee-vintage-filter" role="group" aria-label="Vintage range">
                    <span>Vintage</span>
                    <select
                      aria-label="First vintage"
                      value={filters.from}
                      onChange={(event) => {
                        const from = Number(event.currentTarget.value);
                        set({ from: String(from), to: String(Math.max(from, filters.to)) });
                      }}
                    >
                      {(years.length ? years : [filters.from]).map((year) => (
                        <option key={year}>{year}</option>
                      ))}
                    </select>
                    <span aria-hidden="true">–</span>
                    <select
                      aria-label="Last vintage"
                      value={filters.to}
                      onChange={(event) => {
                        const to = Number(event.currentTarget.value);
                        set({ from: String(Math.min(to, filters.from)), to: String(to) });
                      }}
                    >
                      {(years.length ? years : [filters.to]).map((year) => (
                        <option key={year}>{year}</option>
                      ))}
                    </select>
                  </div>
                  <label className="vee-date-filter">
                    As of{" "}
                    <input
                      aria-label="As of date"
                      type="date"
                      min={firstRound}
                      max={last}
                      value={asof}
                      onChange={(event) => set({ asof: event.currentTarget.value })}
                    />
                  </label>
                </div>
              )}
              {viewError ? (
                <ErrorState message={viewError} />
              ) : !cohort || (view === "scenario" && (!scenario || !subject)) ? (
                <LoadingState label="Loading the evidence…" />
              ) : view === "profile" && !isStandaloneShowcase && (!profile || !subject) ? (
                <EmptyState title="No company evidence available">
                  Select another company or reload the page.
                </EmptyState>
              ) : (
                <>
                  {view === "profile" && isStandaloneShowcase && selectedShowcase && showcase && (
                    <ShowcaseStandaloneProfile
                      company={selectedShowcase}
                      playback={asof}
                      latest={last}
                      asOf={showcase.as_of}
                      onDate={(next: string) => set({ asof: next }, true)}
                    />
                  )}
                  {view === "profile" && !isStandaloneShowcase && profile && subject && (
                    <>
                      <CompanyProfile
                        {...{
                          profile,
                          subject,
                          cohort,
                          companies,
                          filters,
                          playback: asof,
                          latest: last,
                          onDate: (asof: string) => set({ asof }, true),
                          onOpenSandbox: () => {
                            set({ view: "sandbox", company: "" });
                            window.scrollTo(0, 0);
                          },
                          robustness: robustnessResource?.data,
                        }}
                      />
                      {activeShowcase && showcase && (
                        <ShowcaseDossier
                          company={activeShowcase}
                          playback={asof}
                          asOf={showcase.as_of}
                        />
                      )}
                    </>
                  )}
                  <Suspense fallback={<LoadingState label="Loading charts…" />}>
                    {view === "cohort" && <CohortExplorer cohort={cohort} filters={filters} />}
                    {view === "scenario" && scenario && subject && (
                      <ScenarioLab
                        key={companyId}
                        {...{
                          profile: scenario,
                          subject,
                          cohort,
                          companies,
                          filters,
                          robustness: robustnessResource?.data,
                        }}
                      />
                    )}
                    {view === "method" && <MethodLab cohort={cohort} />}
                  </Suspense>
                </>
              )}
            </>
          )}
        </Details>
      </main>
      <footer className="vee-footer">
        <span>Venture Evidence Explorer · New Zealand seed cohort</span>
        <div>
          <a
            href={
              STATIC
                ? `${import.meta.env.BASE_URL}analytics-data/method.txt`
                : "/time-machine/method"
            }
          >
            Method notes
          </a>
          {!STATIC && <a href="?mode=workbench">Previous workbench</a>}
        </div>
      </footer>
    </div>
  );
}
