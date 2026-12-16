import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

function resolvePython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  for (const rel of ["../../.venv/Scripts/python.exe", "../../.venv/bin/python"]) {
    const candidate = fileURLToPath(new URL(rel, import.meta.url));
    if (existsSync(candidate)) return candidate;
  }
  if (spawnSync("python3", ["--version"], { encoding: "utf-8" }).status === 0) return "python3";
  return "python";
}
import { normaliseSnapshot, scoreScenario, selectPrimaryRoles } from "../src/analytics-views/scorer.ts";
import {
  B2_VERSION,
  FUND_MAX_PER_COMPANY_M,
  FUND_RESERVE_POOL_M,
  computeQuarterlyDrift,
  confidenceAdjustedSimilarity,
  equalProRataAllocations,
  forecastSandboxSnapshot,
  logAgeSimilarity,
  mulberry32,
  normaliseB2,
  optimizeReserves,
  scoreB2,
  simulateFundTvpi,
} from "../src/analytics-views/portfolio-engine.ts";

for (const id of ["public_supie", "public_partly", "discovery_halter"]) {
  test(`${id} offline scorer matches every Python preset to six places`, () => {
    const profile = JSON.parse(
      readFileSync(new URL(`../public/analytics-data/views/profile/${id}.json`, import.meta.url)),
    );
    for (const { result } of profile.presets) {
      const scored = scoreScenario(profile, result.overrides);
      assert.equal(scored.qualifying_count, result.qualifying_count);
      assert.deepEqual(scored.roles, result.roles);
      assert.deepEqual(scored.changed_roles, result.changed_roles);
      for (const peer of scored.peers) {
        const expected = result.peers.find(({ company_id }) => company_id === peer.company_id);
        assert.equal(peer.qualifies, expected.qualifies);
        assert.deepEqual(peer.failed_bars, expected.failed_bars);
        for (const key of ["similarity", "coverage", "product_customer"])
          assert.equal(
            peer[key]?.toFixed(6),
            expected[key]?.toFixed(6),
            `${id} ${peer.company_id} ${key}`,
          );
        for (const [key, score] of Object.entries(peer.field_scores))
          assert.equal(score.toFixed(6), expected.field_scores[key].toFixed(6));
      }
    }
  });
}

test("normaliseSnapshot drops unknown tokens, resolves aliases, and filters field bars", () => {
  const profile = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/profile/public_supie.json", import.meta.url)),
  );
  const cleaned = normaliseSnapshot(profile.scorer, {
    product_type: "software",
    buyer: "  SMEs ",
    business_model: "unknown_model",
    sector_normalised: "Health Technology",
    round_size_band: "not_a_band",
    description: "the and for",
    months_since_founding: 12,
    prototype: "yes",
    paid_pilot_or_revenue: "yes",
  });
  assert.deepEqual(cleaned, {
    product_type: "software",
    buyer: "small_business",
    sector_normalised: "healthtech",
    months_since_founding: 12,
    prototype: "yes",
    paid_pilot_or_revenue: "yes",
  });

  // Synthetic profile where subject has 6 raw keys, 2 invalid -> 4 valid (< thresholds.fields = 5).
  const syntheticProfile = {
    ...profile,
    scorer: {
      ...profile.scorer,
      subject: {
        product_type: "software",
        buyer: "SMEs",
        business_model: "saas",
        prototype: "yes",
        round_size_band: "bad_band",
        sector_normalised: "made_up_sector",
      },
      peers: {
        peer_valid: {
          values: {
            product_type: "software",
            buyer: "small_business",
            business_model: "saas",
            prototype: "yes",
            full_time_team: "yes",
          },
          rank: 3,
        },
        peer_invalid: {
          values: {
            product_type: "software",
            buyer: "small_business",
            business_model: "saas",
            prototype: "yes",
            round_size_band: "bad_band",
          },
          rank: 2,
        },
      },
    },
  };
  const scored = scoreScenario(syntheticProfile, {});
  const validPeer = scored.peers.find((peer) => peer.company_id === "peer_valid");
  const invalidPeer = scored.peers.find((peer) => peer.company_id === "peer_invalid");
  assert.ok(validPeer.failed_bars.includes("subject_fields"));
  assert.ok(!validPeer.failed_bars.includes("peer_fields"));
  assert.ok(invalidPeer.failed_bars.includes("peer_fields"));
});

test("selectPrimaryRoles breaks ties deterministically while roles preserves tie sets", () => {
  const profile = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/profile/public_supie.json", import.meta.url)),
  );
  const tiedValues = {
    product_type: "software",
    buyer: "small_business",
    business_model: "saas",
    prototype: "yes",
    full_time_team: "yes",
  };
  const tiedProfile = {
    ...profile,
    scorer: {
      ...profile.scorer,
      subject: tiedValues,
      peers: {
        peer_b_hi: { values: tiedValues, rank: 5 },
        peer_a_hi: { values: tiedValues, rank: 5 },
        peer_d_mid: { values: tiedValues, rank: 3 },
        peer_c_mid: { values: tiedValues, rank: 3 },
        peer_f_lo: { values: tiedValues, rank: 0 },
        peer_e_lo: { values: tiedValues, rank: 0 },
      },
    },
  };
  const scored = scoreScenario(tiedProfile, {});
  assert.deepEqual(scored.roles, {
    ceiling: ["peer_a_hi", "peer_b_hi"],
    typical: ["peer_c_mid", "peer_d_mid"],
    floor: ["peer_e_lo", "peer_f_lo"],
  });
  const primary = selectPrimaryRoles(scored.peers, tiedProfile.scorer, tiedProfile.recorded.thresholds);
  assert.deepEqual(primary, {
    ceiling: "peer_a_hi",
    typical: "peer_c_mid",
    floor: "peer_e_lo",
  });
});

test("general-gower-b2:1 TypeScript engine matches Python backend/portfolio_sandbox.py", () => {
  assert.equal(B2_VERSION, "general-gower-b2:1");
  assert.equal(confidenceAdjustedSimilarity(0.8, 0.25).toFixed(6), "0.400000");
  assert.ok(logAgeSimilarity(6, 18) < logAgeSimilarity(60, 72));

  const left = {
    product_type: "workflow",
    buyer: "  Clinicians ",
    business_model: "saas",
    burn_multiple: 1.5,
    yoy_growth: 1.5,
    ndr_pct: 115,
    delta_burn_2q: -0.4,
    growth_accel_2q: 0.2,
    prototype: true,
    paid_pilot: "yes",
    full_time_team: "yes",
    founder_prior_signal: 2,
    months_since_founding: 18,
    round_size_band: "2m_to_lt5m",
    sector: "Health Technology",
    market_regime: "normal",
    unknown_field: "ignored",
  };
  const right = {
    product_type: "analytics",
    buyer: "radiologist",
    business_model: "subscription",
    burn_multiple: 2.2,
    yoy_growth: 1.0,
    ndr_pct: 108,
    delta_burn_2q: 0.0,
    growth_accel_2q: 0.0,
    prototype: "yes",
    paid_pilot: "no",
    full_time_team: "yes",
    founder_prior_signal: 1,
    months_since_founding: 24,
    round_size_band: "5m_to_lt10m",
    sector: "biotech",
    market_regime: "tight",
  };
  const tsNorm = normaliseB2(left);
  assert.equal(tsNorm.known.buyer, "clinician");
  assert.equal(tsNorm.known.sector, "healthtech");
  assert.equal(tsNorm.known.prototype, "yes");
  assert.deepEqual(tsNorm.unknown, { unknown_field: "ignored" });

  const tsPair = scoreB2(left, right);
  const sparsePair = scoreB2(left, { product_type: "workflow", buyer: "clinician" });
  assert.ok(tsPair.adjusted_similarity > sparsePair.adjusted_similarity);

  const pyExe = resolvePython();
  const script = `
import json, sys
from backend.portfolio_sandbox import normalise_b2, score_b2
left, right = json.loads(sys.argv[1]), json.loads(sys.argv[2])
known, unknown = normalise_b2(left)
pair = score_b2(left, right)
print(json.dumps({
    "known": known,
    "unknown": unknown,
    "similarity": pair.similarity,
    "coverage": pair.coverage,
    "adjusted_similarity": pair.adjusted_similarity,
    "fields": pair.fields,
    "dimensions": [
        {"dimension": d.dimension, "similarity": d.similarity, "coverage": d.coverage, "matched_fields": d.matched_fields, "different_fields": d.different_fields}
        for d in pair.dimensions
    ],
}))
`;
  const proc = spawnSync(pyExe, ["-c", script, JSON.stringify(left), JSON.stringify(right)], {
    cwd: REPO_ROOT,
    encoding: "utf-8",
  });
  assert.equal(proc.status, 0, proc.stderr);
  const py = JSON.parse(proc.stdout);
  assert.deepEqual(tsNorm.known, py.known);
  assert.deepEqual(tsNorm.unknown, py.unknown);
  assert.equal(tsPair.similarity.toFixed(12), py.similarity.toFixed(12));
  assert.equal(tsPair.coverage.toFixed(12), py.coverage.toFixed(12));
  assert.equal(tsPair.adjusted_similarity.toFixed(12), py.adjusted_similarity.toFixed(12));
  for (const [k, v] of Object.entries(py.fields)) {
    assert.equal(tsPair.fields[k].toFixed(12), v.toFixed(12), `b2 field ${k}`);
  }
  assert.equal(tsPair.dimensions.length, py.dimensions.length);
  for (let i = 0; i < py.dimensions.length; i += 1) {
    assert.equal(tsPair.dimensions[i].dimension, py.dimensions[i].dimension);
    assert.equal(tsPair.dimensions[i].similarity?.toFixed(12), py.dimensions[i].similarity?.toFixed(12));
    assert.equal(tsPair.dimensions[i].coverage.toFixed(12), py.dimensions[i].coverage.toFixed(12));
    assert.deepEqual(tsPair.dimensions[i].matched_fields, py.dimensions[i].matched_fields);
    assert.deepEqual(tsPair.dimensions[i].different_fields, py.dimensions[i].different_fields);
  }
});

test("mulberry32 PRNG and full sandbox forecast + 90% CIs match Python bit-for-bit", () => {
  const tsRng = mulberry32(42);
  const tsDraws = Array.from({ length: 20 }, () => tsRng());

  const pyExe = resolvePython();
  const script = `
import json
from backend.portfolio_sandbox import mulberry32, load_sandbox_dataset, forecast_sandbox_snapshot, compute_quarterly_drift
rng = mulberry32(42)
draws = [rng() for _ in range(20)]
d = load_sandbox_dataset()
comps = d["historical_comps"]
out = {}
for c in d["portfolio"]:
    out[c["company_id"]] = {}
    for regime in ("normal", "tight", "frothy"):
        fc = forecast_sandbox_snapshot(c["quarters"][-1]["snapshot"], comps, c["deal_terms"], macro_regime=regime)
        fc["quarterly_drift"] = compute_quarterly_drift(c, comps, macro_regime=regime, curr_forecast=fc)
        out[c["company_id"]][regime] = fc
print(json.dumps({"draws": draws, "dataset": d, "forecasts": out}))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const { draws: pyDraws, dataset, forecasts: pyForecasts } = JSON.parse(proc.stdout);

  assert.deepEqual(tsDraws, pyDraws);

  for (const company of dataset.portfolio) {
    const snap = company.quarters[company.quarters.length - 1].snapshot;
    for (const regime of ["normal", "tight", "frothy"]) {
      const tsFc = forecastSandboxSnapshot(snap, dataset.historical_comps, company.deal_terms, {
        macroRegime: regime,
      });
      const tsDrift = computeQuarterlyDrift(
        company,
        dataset.historical_comps,
        { macroRegime: regime },
        tsFc,
      );
      const pyFc = pyForecasts[company.company_id][regime];

      assert.equal(tsFc.signal, pyFc.signal, `${company.company_id} ${regime} signal`);
      assert.equal(
        tsFc.marginal_moic.toFixed(12),
        pyFc.marginal_moic.toFixed(12),
        `${company.company_id} ${regime} moic`,
      );
      assert.equal(
        tsFc.effective_sample_size.toFixed(12),
        pyFc.effective_sample_size.toFixed(12),
      );
      assert.equal(
        tsFc.extrapolation_warning.active,
        pyFc.extrapolation_warning.active,
      );
      for (const state of ["outcome", "closure", "operating"]) {
        assert.equal(
          tsFc.state_estimates[state].toFixed(12),
          pyFc.state_estimates[state].toFixed(12),
          `${company.company_id} ${regime} ${state}`,
        );
        assert.equal(
          tsFc.state_intervals_90[state][0].toFixed(12),
          pyFc.state_intervals_90[state][0].toFixed(12),
          `${company.company_id} ${regime} ${state} ci_low`,
        );
        assert.equal(
          tsFc.state_intervals_90[state][1].toFixed(12),
          pyFc.state_intervals_90[state][1].toFixed(12),
          `${company.company_id} ${regime} ${state} ci_high`,
        );
      }
      assert.deepEqual(
        tsFc.comps.map((c) => [c.role, c.company_id, c.matched_fields, c.different_fields]),
        pyFc.comps.map((c) => [c.role, c.company_id, c.matched_fields, c.different_fields]),
      );
      assert.equal(
        tsDrift.delta_outcome.toFixed(12),
        pyFc.quarterly_drift.delta_outcome.toFixed(12),
      );
      assert.equal(
        tsDrift.delta_closure.toFixed(12),
        pyFc.quarterly_drift.delta_closure.toFixed(12),
      );
      assert.equal(
        tsDrift.delta_moic.toFixed(12),
        pyFc.quarterly_drift.delta_moic.toFixed(12),
      );
    }
  }
});

test("power-law fund Monte Carlo is deterministic, right-skewed, capped, and optimized above pro-rata", () => {
  const sandbox = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url)),
  );
  const buildEntries = (regime) =>
    sandbox.portfolio.map((company) => ({
      company,
      forecast:
        regime === "normal"
          ? sandbox.forecasts[company.company_id]
          : forecastSandboxSnapshot(
              company.quarters[company.quarters.length - 1].snapshot,
              sandbox.historical_comps,
              company.deal_terms,
              {
                macroRegime: regime,
                baseRate: sandbox.base_rates.outcome,
                closureBaseRate: sandbox.base_rates.closure,
              },
            ),
    }));

  const normalEntries = buildEntries("normal");
  const optAlloc = optimizeReserves(normalEntries);
  const proRataAlloc = equalProRataAllocations(normalEntries);

  assert.equal(optAlloc.sb_paua_cart, 0);
  for (const val of Object.values(optAlloc)) {
    assert.ok(val <= FUND_MAX_PER_COMPANY_M);
  }
  const totalOpt = Object.values(optAlloc).reduce((a, b) => a + b, 0);
  assert.equal(totalOpt, FUND_RESERVE_POOL_M);

  const simOpt1 = simulateFundTvpi(normalEntries, optAlloc);
  const simOpt2 = simulateFundTvpi(normalEntries, optAlloc);
  const simProRata = simulateFundTvpi(normalEntries, proRataAlloc);
  const simZero = simulateFundTvpi(normalEntries, {});

  assert.deepEqual(simOpt1, simOpt2);
  assert.equal(simOpt1.total_committed_m, 8.6);
  assert.equal(simZero.total_committed_m, 8.6);
  assert.equal(simZero.unallocated_cash_m, 5.0);
  assert.ok(simOpt1.p90_tvpi > simOpt1.p50_tvpi);
  assert.ok(simOpt1.p50_tvpi > simOpt1.p10_tvpi);
  assert.ok(simOpt1.expected_tvpi > simProRata.expected_tvpi);
  assert.ok(simOpt1.prob_gte_3x >= simProRata.prob_gte_3x);
  assert.ok(simOpt1.expected_tvpi > simZero.expected_tvpi);

  const tightEntries = buildEntries("tight");
  const tightOpt = optimizeReserves(tightEntries);
  assert.equal(tightOpt.sb_wai_sensors, 0);
  const simTightOpt = simulateFundTvpi(tightEntries, tightOpt);
  const simTightProRata = simulateFundTvpi(tightEntries, proRataAlloc);
  assert.ok(simTightOpt.expected_tvpi > simTightProRata.expected_tvpi);
});
