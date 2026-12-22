import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  BYO_CSV_MAX_COMPANIES,
  BYO_CSV_REQUIRED_HEADERS,
  BYO_CSV_TEMPLATE,
  buildByoSandboxPayload,
  parseByoPortfolioCsv,
  parseCsvRows,
} from "../src/analytics-views/byo-csv.ts";

test("parseCsvRows handles BOM, CRLF, quoted commas, escaped quotes, and trailing blank lines", () => {
  const raw = '\uFEFFname,note\r\n"Aroha, Inc.","Uses ""AI"" sensors"\r\n\r\nKauri,Plain\r\n';
  const rows = parseCsvRows(raw);
  assert.deepEqual(rows, [
    ["name", "note"],
    ["Aroha, Inc.", 'Uses "AI" sensors'],
    ["Kauri", "Plain"],
  ]);
  assert.throws(() => parseCsvRows('name,note\n"unclosed,value'), /Unclosed double quote/);
});

test("parseByoPortfolioCsv parses the built-in template with percentage shorthand", () => {
  const res = parseByoPortfolioCsv(BYO_CSV_TEMPLATE);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.warnings, []);
  assert.equal(res.companies.length, 3);
  assert.deepEqual(
    res.companies.map((c) => c.display_name),
    ["Aroha Bio", "Kauri Cloud", "Tui Robotics"],
  );
  assert.equal(res.companies[0].quarters[0].snapshot.yoy_growth, 1.4);
  assert.equal(res.companies[0].quarters[0].snapshot.ndr_pct, 116);
  assert.equal(res.companies[0].deal_terms.future_dilution, 0.28);
  assert.equal(res.companies[2].tagline, "Orchard telemetry, sensors and SaaS");
});

test("parseByoPortfolioCsv gives each row an opaque id that never contains the company name", () => {
  const header = BYO_CSV_REQUIRED_HEADERS.join(",");
  const row = "Acme Co,healthtech,12,0.5,4.0,16.0,0.75,1.5,1.6,1.2,110";
  const res = parseByoPortfolioCsv(`${header}\n${row}\n${row}`);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(
    res.companies.map((c) => c.company_id),
    ["byo-1", "byo-2"],
  );
});

test("parseByoPortfolioCsv rejects missing headers, invalid numbers, and oversized CSVs with plain-English errors", () => {
  assert.match(parseByoPortfolioCsv("").errors[0], /empty/i);
  assert.match(parseByoPortfolioCsv("company_name\nOnly One").errors[0], /Missing required/i);

  const header = BYO_CSV_REQUIRED_HEADERS.join(",");
  const badRow = "Bad Co,healthtech,40,-1,-5,0,-0.2,-0.1,0,abc,400";
  const bad = parseByoPortfolioCsv(`${header}\n${badRow}`);
  assert.equal(bad.companies.length, 0);
  assert.ok(bad.errors.some((e) => e.includes('"months_since_seed"')));
  assert.ok(bad.errors.some((e) => e.includes('"arr_m"')));
  assert.ok(bad.errors.some((e) => e.includes('"entry_post_money_m"')));
  assert.ok(bad.errors.some((e) => e.includes('"yoy_growth"')));
  assert.ok(bad.errors.some((e) => e.includes('"ndr_pct"')));

  const manyRows = Array.from(
    { length: BYO_CSV_MAX_COMPANIES + 1 },
    (_, i) => `Co ${i},healthtech,12,0.5,4,16,0.75,1.5,1.6,1.2,110`,
  ).join("\n");
  assert.match(parseByoPortfolioCsv(`${header}\n${manyRows}`).errors[0], /Too many companies/);
});

test("parseByoPortfolioCsv rejects growth and NDR typed in the wrong unit", () => {
  const header = BYO_CSV_REQUIRED_HEADERS.join(",");
  const { companies, errors } = parseByoPortfolioCsv(
    `${header}\nUnit Co,healthtech,12,0.5,4,16,0.75,1.5,1.6,140,1.16`,
  );
  assert.equal(companies.length, 0);
  assert.ok(errors.some((e) => e.includes('"yoy_growth"') && e.includes("140%")));
  assert.ok(errors.some((e) => e.includes('"ndr_pct"') && e.includes("116%")));
});

test("parseByoPortfolioCsv warns without blocking on unrecognised categorical tokens", () => {
  const header = BYO_CSV_REQUIRED_HEADERS.join(",");
  const row = "Mars Co,space_magic,12,0.5,4,16,0.75,1.5,1.6,1.2,110";
  const res = parseByoPortfolioCsv(`${header}\n${row}`);
  assert.deepEqual(res.errors, []);
  assert.equal(res.companies.length, 1);
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0], /unrecognised sector "space_magic"/);
});

test("buildByoSandboxPayload produces finite forecasts, allocations, fund MC, and fresh-draw check", () => {
  const basePayload = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url), "utf-8"),
  );
  const { companies, errors } = parseByoPortfolioCsv(BYO_CSV_TEMPLATE);
  assert.deepEqual(errors, []);
  const byoPayload = buildByoSandboxPayload(basePayload, companies);
  assert.equal(byoPayload.sandbox, true);
  assert.equal(byoPayload.portfolio.length, 3);
  assert.equal(byoPayload.historical_comps.length, basePayload.historical_comps.length);
  assert.deepEqual(byoPayload.recovery_summary, basePayload.recovery_summary);
  assert.match(byoPayload.label, /browser-only/);

  for (const company of byoPayload.portfolio) {
    const fc = byoPayload.forecasts[company.company_id];
    assert.ok(fc, `missing forecast for ${company.company_id}`);
    assert.ok(["FOLLOW-ON", "HOLD", "WATCHLIST"].includes(fc.signal));
    assert.ok(Number.isFinite(fc.state_estimates.outcome));
    assert.ok(Number.isFinite(fc.conditional_moic_mean));
    assert.equal(fc.quarterly_drift, null);
  }
  for (const name of ["optimal_crn", "equal_pro_rata", "naive_top_odds"]) {
    const bench = byoPayload.fund_benchmarks[name];
    assert.ok(Number.isFinite(bench.simulation.expected_tvpi));
    assert.ok(Number.isFinite(bench.simulation.cvar_10_tvpi));
  }
  assert.equal(byoPayload.optimizer_oos.eval_seeds.length, 10);
  assert.ok(Number.isFinite(byoPayload.optimizer_oos.lift_vs_pro_rata.prob_gte_3x));
});
