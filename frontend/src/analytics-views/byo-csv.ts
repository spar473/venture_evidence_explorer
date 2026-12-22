import type { PortfolioSandboxPayload, SandboxCompany } from "../api-schema";
import {
  type B2Snapshot,
  type FundPortfolioEntry,
  type HistoricalComp,
  type PortfolioCompany,
  computeQuarterlyDrift,
  equalProRataAllocations,
  evaluateOptimizerOos,
  forecastSandboxSnapshot,
  naiveTopOddsAllocations,
  normaliseB2,
  optimizeReserves,
  simulateFundTvpi,
} from "./portfolio-engine.ts";

export const BYO_CSV_MAX_COMPANIES = 25;

export const BYO_CSV_REQUIRED_HEADERS = [
  "company_name",
  "sector",
  "months_since_seed",
  "arr_m",
  "entry_post_money_m",
  "next_post_money_m",
  "initial_check_m",
  "follow_on_check_m",
  "burn_multiple",
  "yoy_growth",
  "ndr_pct",
] as const;

export const BYO_CSV_OPTIONAL_HEADERS = [
  "product_type",
  "buyer",
  "business_model",
  "delta_burn_2q",
  "growth_accel_2q",
  "runway_months",
  "future_dilution",
  "v_high_m",
  "v_mid_m",
  "founder_prior_signal",
  "months_since_founding",
  "round_size_band",
  "tagline",
  "stage",
] as const;

const CATEGORICAL_FIELDS = [
  "sector",
  "product_type",
  "buyer",
  "business_model",
  "round_size_band",
] as const;

export const BYO_CSV_TEMPLATE = [
  [...BYO_CSV_REQUIRED_HEADERS, ...BYO_CSV_OPTIONAL_HEADERS].join(","),
  "Aroha Bio,healthtech,16,0.95,4.8,18,0.75,1.5,1.55,140%,116%,workflow,clinician,saas,-0.35,0.22,16,28%,45,14,2,22,2m_to_lt5m,Clinical workflow software for ANZ specialists,Seed",
  "Kauri Cloud,enterprise_software,18,1.15,5.5,24,0.8,1.5,1.95,110%,109%,analytics,enterprise,saas,-0.1,0.08,14,28%,45,14,1,24,2m_to_lt5m,B2B compliance analytics for mid-market teams,Seed",
  'Tui Robotics,agritech,14,0.42,4.2,14,0.6,1.2,2.8,65%,96%,industrial_equipment,small_business,hardware_sale,0.35,-0.18,10,28%,45,14,0,20,0.5m_to_lt2m,"Orchard telemetry, sensors and SaaS",Seed',
].join("\n");

export function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length > 0) {
        throw new Error("Unexpected quote inside an unquoted CSV field.");
      }
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[i + 1] === "\n") i += 1;
      row.push(field.trim());
      field = "";
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Unclosed double quote in CSV input.");
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

function parseNumeric(raw: string, percentMode: "ratio" | "percent" | "none"): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasPct = trimmed.endsWith("%");
  const stripped = (hasPct ? trimmed.slice(0, -1) : trimmed).replace(/[$,]/g, "").trim();
  if (!stripped) return null;
  const num = Number(stripped);
  if (!Number.isFinite(num)) return null;
  if (hasPct && percentMode === "ratio") return num / 100;
  return num;
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || "company";
}

function requireNumber(
  value: string | undefined,
  opts: {
    rowNum: number;
    column: string;
    percentMode: "ratio" | "percent" | "none";
    min?: number;
    minExclusive?: boolean;
    max?: number;
    errors: string[];
  },
): number | null {
  const raw = (value ?? "").trim();
  if (!raw) {
    opts.errors.push(`Row ${opts.rowNum}: "${opts.column}" is required.`);
    return null;
  }
  const parsed = parseNumeric(raw, opts.percentMode);
  if (parsed === null) {
    opts.errors.push(`Row ${opts.rowNum}: "${opts.column}" must be a number (got "${raw}").`);
    return null;
  }
  if (opts.min !== undefined) {
    if (opts.minExclusive ? parsed <= opts.min : parsed < opts.min) {
      const op = opts.minExclusive ? ">" : ">=";
      opts.errors.push(
        `Row ${opts.rowNum}: "${opts.column}" must be ${op} ${opts.min} (got ${parsed}).`,
      );
      return null;
    }
  }
  if (opts.max !== undefined && parsed > opts.max) {
    opts.errors.push(
      `Row ${opts.rowNum}: "${opts.column}" must be <= ${opts.max} (got ${parsed}).`,
    );
    return null;
  }
  return parsed;
}

function optionalNumber(
  value: string | undefined,
  fallback: number,
  opts: {
    rowNum: number;
    column: string;
    percentMode: "ratio" | "percent" | "none";
    min?: number;
    minExclusive?: boolean;
    max?: number;
    errors: string[];
  },
): number {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  const parsed = parseNumeric(raw, opts.percentMode);
  if (parsed === null) {
    opts.errors.push(`Row ${opts.rowNum}: "${opts.column}" must be a number (got "${raw}").`);
    return fallback;
  }
  if (opts.min !== undefined && (opts.minExclusive ? parsed <= opts.min : parsed < opts.min)) {
    const op = opts.minExclusive ? ">" : ">=";
    opts.errors.push(
      `Row ${opts.rowNum}: "${opts.column}" must be ${op} ${opts.min} (got ${parsed}).`,
    );
    return fallback;
  }
  if (opts.max !== undefined && parsed > opts.max) {
    opts.errors.push(
      `Row ${opts.rowNum}: "${opts.column}" must be <= ${opts.max} (got ${parsed}).`,
    );
    return fallback;
  }
  return parsed;
}

export function parseByoPortfolioCsv(csvText: string): {
  companies: PortfolioCompany[];
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!csvText.trim()) {
    return {
      companies: [],
      errors: ["CSV input is empty. Paste or upload at least one company row."],
      warnings,
    };
  }

  let rows: string[][];
  try {
    rows = parseCsvRows(csvText);
  } catch (err) {
    return {
      companies: [],
      errors: [err instanceof Error ? err.message : "Could not parse CSV input."],
      warnings,
    };
  }
  if (rows.length < 2) {
    return {
      companies: [],
      errors: ["CSV must include a header row and at least one company row."],
      warnings,
    };
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const indexByHeader = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (h && !indexByHeader.has(h)) indexByHeader.set(h, idx);
  });

  const missing = BYO_CSV_REQUIRED_HEADERS.filter((h) => !indexByHeader.has(h));
  if (missing.length > 0) {
    return {
      companies: [],
      errors: [`Missing required CSV column(s): ${missing.join(", ")}.`],
      warnings,
    };
  }

  const dataRows = rows.slice(1);
  if (dataRows.length > BYO_CSV_MAX_COMPANIES) {
    return {
      companies: [],
      errors: [
        `Too many companies (${dataRows.length}). Maximum supported in-browser is ${BYO_CSV_MAX_COMPANIES} rows.`,
      ],
      warnings,
    };
  }

  const get = (cells: string[], col: string): string | undefined => {
    const idx = indexByHeader.get(col);
    return idx === undefined ? undefined : cells[idx];
  };

  const usedIds = new Map<string, number>();
  const companies: PortfolioCompany[] = [];

  dataRows.forEach((cells, offset) => {
    const rowNum = offset + 2;
    const name = (get(cells, "company_name") ?? "").trim();
    if (!name) {
      errors.push(`Row ${rowNum}: "company_name" is required.`);
      return;
    }

    const sector = (get(cells, "sector") ?? "").trim() || "enterprise_software";
    const monthsSinceSeed = requireNumber(get(cells, "months_since_seed"), {
      rowNum,
      column: "months_since_seed",
      percentMode: "none",
      min: 0,
      max: 35,
      errors,
    });
    const arrM = requireNumber(get(cells, "arr_m"), {
      rowNum,
      column: "arr_m",
      percentMode: "none",
      min: 0,
      minExclusive: true,
      errors,
    });
    const entryPost = requireNumber(get(cells, "entry_post_money_m"), {
      rowNum,
      column: "entry_post_money_m",
      percentMode: "none",
      min: 0,
      minExclusive: true,
      errors,
    });
    const nextPost = requireNumber(get(cells, "next_post_money_m"), {
      rowNum,
      column: "next_post_money_m",
      percentMode: "none",
      min: 0,
      minExclusive: true,
      errors,
    });
    const initialCheck = requireNumber(get(cells, "initial_check_m"), {
      rowNum,
      column: "initial_check_m",
      percentMode: "none",
      min: 0,
      errors,
    });
    const followOnCheck = requireNumber(get(cells, "follow_on_check_m"), {
      rowNum,
      column: "follow_on_check_m",
      percentMode: "none",
      min: 0,
      errors,
    });
    const burnMultiple = requireNumber(get(cells, "burn_multiple"), {
      rowNum,
      column: "burn_multiple",
      percentMode: "none",
      min: 0,
      minExclusive: true,
      errors,
    });
    const yoyGrowth = requireNumber(get(cells, "yoy_growth"), {
      rowNum,
      column: "yoy_growth",
      percentMode: "ratio",
      min: 0,
      errors,
    });
    const ndrPct = requireNumber(get(cells, "ndr_pct"), {
      rowNum,
      column: "ndr_pct",
      percentMode: "percent",
      min: 0,
      max: 300,
      errors,
    });

    const deltaBurn = optionalNumber(get(cells, "delta_burn_2q"), 0, {
      rowNum,
      column: "delta_burn_2q",
      percentMode: "none",
      errors,
    });
    const growthAccel = optionalNumber(get(cells, "growth_accel_2q"), 0, {
      rowNum,
      column: "growth_accel_2q",
      percentMode: "ratio",
      errors,
    });
    const runwayMonths = optionalNumber(get(cells, "runway_months"), 14, {
      rowNum,
      column: "runway_months",
      percentMode: "none",
      min: 0,
      errors,
    });
    const futureDilution = optionalNumber(get(cells, "future_dilution"), 0.28, {
      rowNum,
      column: "future_dilution",
      percentMode: "ratio",
      min: 0,
      max: 0.95,
      errors,
    });
    const vHighM = optionalNumber(get(cells, "v_high_m"), 45, {
      rowNum,
      column: "v_high_m",
      percentMode: "none",
      min: 0,
      minExclusive: true,
      errors,
    });
    const vMidM = optionalNumber(get(cells, "v_mid_m"), 14, {
      rowNum,
      column: "v_mid_m",
      percentMode: "none",
      min: 0,
      minExclusive: true,
      errors,
    });
    const founderSignal = optionalNumber(get(cells, "founder_prior_signal"), 1, {
      rowNum,
      column: "founder_prior_signal",
      percentMode: "none",
      min: 0,
      max: 2,
      errors,
    });
    const defaultAge = Math.max(3, Math.round(monthsSinceSeed ?? 12) + 6);
    const monthsSinceFounding = optionalNumber(get(cells, "months_since_founding"), defaultAge, {
      rowNum,
      column: "months_since_founding",
      percentMode: "none",
      min: 1,
      errors,
    });

    if (
      monthsSinceSeed === null ||
      arrM === null ||
      entryPost === null ||
      nextPost === null ||
      initialCheck === null ||
      followOnCheck === null ||
      burnMultiple === null ||
      yoyGrowth === null ||
      ndrPct === null
    ) {
      return;
    }

    const productType = (get(cells, "product_type") ?? "").trim() || "workflow";
    const buyer = (get(cells, "buyer") ?? "").trim() || "enterprise";
    const businessModel = (get(cells, "business_model") ?? "").trim() || "saas";
    const roundSizeBand = (get(cells, "round_size_band") ?? "").trim() || "2m_to_lt5m";
    const tagline =
      (get(cells, "tagline") ?? "").trim() || "Imported portfolio company (browser-only)";
    const stage = (get(cells, "stage") ?? "").trim() || "Seed";

    const snapshot: B2Snapshot = {
      product_type: productType,
      buyer,
      business_model: businessModel,
      burn_multiple: burnMultiple,
      yoy_growth: yoyGrowth,
      ndr_pct: ndrPct,
      delta_burn_2q: deltaBurn,
      growth_accel_2q: growthAccel,
      prototype: "yes",
      paid_pilot: "yes",
      full_time_team: "yes",
      founder_prior_signal: Math.round(founderSignal),
      months_since_founding: Math.round(monthsSinceFounding),
      round_size_band: roundSizeBand,
      sector,
    };

    const { unknown } = normaliseB2(snapshot);
    for (const field of CATEGORICAL_FIELDS) {
      if (Object.hasOwn(unknown, field)) {
        warnings.push(
          `Row ${rowNum} (${name}): unrecognised ${field} "${String(unknown[field])}" — similarity ignores unknown tokens.`,
        );
      }
    }

    const baseSlug = `byo_${slugify(name)}`;
    const seen = (usedIds.get(baseSlug) ?? 0) + 1;
    usedIds.set(baseSlug, seen);
    const companyId = seen === 1 ? baseSlug : `${baseSlug}-${seen}`;

    companies.push({
      company_id: companyId,
      display_name: name,
      tagline,
      sector,
      stage,
      founded_date: "Imported",
      as_of_quarter: "Imported",
      current_month_on_clock: Math.round(monthsSinceSeed),
      deal_terms: {
        initial_check_m: initialCheck,
        entry_post_money_m: entryPost,
        follow_on_check_m: followOnCheck,
        next_post_money_m: nextPost,
        future_dilution: futureDilution,
        v_high_m: vHighM,
        v_mid_m: vMidM,
      },
      quarters: [
        {
          quarter: "Imported",
          runway_months: Math.round(runwayMonths),
          arr_m: arrM,
          snapshot,
        },
      ],
    });
  });

  if (errors.length > 0) {
    return { companies: [], errors, warnings };
  }
  return { companies, errors, warnings };
}

export function buildByoSandboxPayload(
  basePayload: PortfolioSandboxPayload,
  companies: readonly PortfolioCompany[],
): PortfolioSandboxPayload {
  const comps = basePayload.historical_comps as unknown as readonly HistoricalComp[];
  const forecasts: PortfolioSandboxPayload["forecasts"] = {};
  const entries: FundPortfolioEntry[] = [];

  for (const company of companies) {
    const latest = company.quarters[company.quarters.length - 1];
    const fc = forecastSandboxSnapshot(latest.snapshot, comps, company.deal_terms, {
      landmarkMonth: company.current_month_on_clock,
      subjectArrM: latest.arr_m,
      macroRegime: "normal",
    });
    const drift = computeQuarterlyDrift(company, comps, { macroRegime: "normal" }, fc);
    forecasts[company.company_id] = {
      ...fc,
      quarterly_drift: drift,
    } as unknown as PortfolioSandboxPayload["forecasts"][string];
    entries.push({
      company,
      forecast: {
        state_estimates: fc.state_estimates,
        conditional_moic_mean: fc.conditional_moic_mean,
        signal: fc.signal,
      },
    });
  }

  const optimalAlloc = optimizeReserves(entries);
  const proRataAlloc = equalProRataAllocations(entries);
  const naiveAlloc = naiveTopOddsAllocations(entries);

  return {
    sandbox: true,
    label: "Bring-your-own portfolio (browser-only) scored against simulated comps",
    similarity_version: basePayload.similarity_version,
    params_version: basePayload.params_version,
    horizon_months: basePayload.horizon_months,
    base_rates: basePayload.base_rates,
    portfolio: companies as unknown as SandboxCompany[],
    historical_comps: basePayload.historical_comps,
    forecasts,
    backtest_metrics: basePayload.backtest_metrics,
    recovery_summary: basePayload.recovery_summary,
    fund_benchmarks: {
      optimal_crn: {
        allocations: optimalAlloc,
        simulation: simulateFundTvpi(entries, optimalAlloc),
      },
      equal_pro_rata: {
        allocations: proRataAlloc,
        simulation: simulateFundTvpi(entries, proRataAlloc),
      },
      naive_top_odds: {
        allocations: naiveAlloc,
        simulation: simulateFundTvpi(entries, naiveAlloc),
      },
    },
    optimizer_oos: evaluateOptimizerOos(entries, optimalAlloc, proRataAlloc, naiveAlloc),
  };
}
