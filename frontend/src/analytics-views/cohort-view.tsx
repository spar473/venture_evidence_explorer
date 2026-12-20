import { useState } from "react";
import { CohortStack, Heatmap, type ObservedCompany } from "../charts/cohort";
import { EventStrip } from "../charts/peers";
import { statuses } from "../charts/encoding";
import { formatDate, statusAt, type Cohort } from "./data";
import { KPI, matchesFilter, type Filters } from "./shell";
import { EmptyState } from "./states";
import { TierBadge } from "./tier";

const PAGE_SIZE = 12;
type TableSortKey = "name" | "sector" | "year" | "status";

function PageControl({
  page,
  setPage,
  total,
  label,
}: {
  page: number;
  setPage: (page: number) => void;
  total: number;
  label: string;
}) {
  return (
    <div className="vee-pager" role="group" aria-label={label}>
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>
        Previous
      </button>
      <span>
        {total ? page * PAGE_SIZE + 1 : 0}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}
      </span>
      <button
        type="button"
        disabled={(page + 1) * PAGE_SIZE >= total}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
    </div>
  );
}

export function CohortExplorer({ cohort, filters }: { cohort: Cohort; filters: Filters }) {
  const [order, setOrder] = useState("vintage");
  const [heat, setHeat] = useState(0);
  const [tableSort, setTableSort] = useState<{ key: TableSortKey; dir: "asc" | "desc" }>({
    key: "year",
    dir: "asc",
  });
  const selected: ObservedCompany[] = cohort.companies
    .filter((company) => matchesFilter(company, filters) && company.end <= filters.asof)
    .map((company) => {
      const info = cohort.reveal[company.company_id];
      const [status, eventId] = statusAt(info, filters.asof, cohort.audit_date);
      return { company, info, status, eventId };
    });
  const vintageOrder = [...selected].sort(
    (a, b) =>
      a.company.start.localeCompare(b.company.start) ||
      a.company.name.localeCompare(b.company.name),
  );
  const ordered =
    order === "vintage"
      ? vintageOrder
      : [...vintageOrder].sort(
          (a, b) =>
            Object.keys(statuses).indexOf(a.status) - Object.keys(statuses).indexOf(b.status),
        );
  const lastPage = Math.max(0, Math.ceil(selected.length / PAGE_SIZE) - 1);
  const heatPage = Math.min(heat, lastPage);
  const statusKeys = Object.keys(statuses);
  const sortedTableRows = [...selected].sort((a, b) => {
    let cmp = 0;
    if (tableSort.key === "name") cmp = a.company.name.localeCompare(b.company.name);
    else if (tableSort.key === "sector") cmp = a.company.sector.localeCompare(b.company.sector);
    else if (tableSort.key === "year")
      cmp = a.company.year - b.company.year || a.company.start.localeCompare(b.company.start);
    else cmp = statusKeys.indexOf(a.status) - statusKeys.indexOf(b.status);
    if (cmp === 0) cmp = a.company.name.localeCompare(b.company.name);
    return tableSort.dir === "asc" ? cmp : -cmp;
  });
  const toggleSort = (key: TableSortKey) =>
    setTableSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" },
    );
  const ariaSort = (key: TableSortKey) =>
    tableSort.key === key ? (tableSort.dir === "asc" ? "ascending" : "descending") : "none";
  const statusSummary = statusKeys
    .map((key) => ({
      key,
      label: statuses[key].label,
      count: selected.filter((r) => r.status === key).length,
    }))
    .filter((item) => item.count > 0);
  return (
    <>
      <KPI
        tier="ai_checked"
        values={[
          {
            name: "Candidates reviewed",
            value: cohort.candidate_records,
            hint: "Full intake audit",
          },
          { name: "Confirmed entries", value: selected.length },
          {
            name: "Verified Series A within 36 months",
            value: selected.filter(({ status }) => status === "reached_outcome").length,
          },
          {
            name: "Status unknown",
            value: selected.filter(({ status }) => status === "unknown").length,
          },
        ]}
      />
      {selected.length === 0 ? (
        <EmptyState title="No companies match these filters">
          Widen the vintage range, include another sector, or move the as-of date forward.
        </EmptyState>
      ) : (
        <>
          <div className="vee-columns vee-cohort-hero">
            <CohortStack companies={selected} />
            <CohortStack companies={selected} bySector />
          </div>
          <section aria-label="Company events">
            <div className="vee-section-toolbar">
              <label className="vee-sort">
                Sort by{" "}
                <select
                  value={order}
                  onChange={(event) => {
                    setOrder(event.currentTarget.value);
                  }}
                >
                  <option value="vintage">Vintage</option>
                  <option value="outcome">Outcome</option>
                </select>
              </label>
            </div>
            <EventStrip
              asof={filters.asof}
              scroll
              series={ordered.map(({ company, info }) => ({ company, events: info.events }))}
            />
          </section>
          <section aria-label="Review coverage">
            <div className="vee-section-toolbar">
              <p className="vee-note">Sources through {formatDate(cohort.audit_date)}.</p>
              <PageControl
                page={heatPage}
                setPage={setHeat}
                total={selected.length}
                label="Heatmap pages"
              />
            </div>
            <Heatmap
              companies={vintageOrder.slice(heatPage * PAGE_SIZE, (heatPage + 1) * PAGE_SIZE)}
              fields={cohort.fields}
              asof={filters.asof}
            />
          </section>
          <section className="vee-panel vee-cohort-table-panel" aria-label="Sortable cohort table">
            <div className="vee-section-heading">
              <h2>
                All confirmed entries <TierBadge tier="ai_checked" compact />
              </h2>
              <span className="vee-note">
                N = {selected.length} ·{" "}
                {statusSummary.map((item) => `${item.label}: ${item.count}`).join(" · ")}
              </span>
            </div>
            <div
              className="vee-table-scroll"
              role="region"
              aria-label="Scroll cohort table"
              tabIndex={0}
            >
              <table className="vee-cohort-table">
                <thead>
                  <tr>
                    <th scope="col" aria-sort={ariaSort("name")}>
                      <button type="button" onClick={() => toggleSort("name")}>
                        Company
                      </button>
                    </th>
                    <th scope="col" aria-sort={ariaSort("sector")}>
                      <button type="button" onClick={() => toggleSort("sector")}>
                        Sector
                      </button>
                    </th>
                    <th scope="col" className="num" aria-sort={ariaSort("year")}>
                      <button type="button" onClick={() => toggleSort("year")}>
                        Vintage
                      </button>
                    </th>
                    <th scope="col" aria-sort={ariaSort("status")}>
                      <button type="button" onClick={() => toggleSort("status")}>
                        36-month status
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTableRows.map(({ company, status }) => (
                    <tr key={company.company_id}>
                      <th scope="row">{company.name}</th>
                      <td>{company.sector}</td>
                      <td className="num">{company.year}</td>
                      <td>{statuses[status]?.label ?? status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
