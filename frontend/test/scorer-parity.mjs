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

import { computeFundSensitivity } from "../src/analytics-views/fund-sensitivity.ts";
import {
  normaliseSnapshot,
  scoreScenario,
  selectPrimaryRoles,
} from "../src/analytics-views/scorer.ts";
import {
  B2_VERSION,
  FUND_MAX_PER_COMPANY_M,
  FUND_RESERVE_POOL_M,
  SANDBOX_PARAMS,
  computeConditionalMoic,
  computeQuarterlyDrift,
  confidenceAdjustedSimilarity,
  equalProRataAllocations,
  evaluateOptimizerOos,
  forecastSandboxSnapshot,
  logAgeSimilarity,
  mulberry32,
  naiveTopOddsAllocations,
  normalCdf,
  normaliseB2,
  optimizeReserves,
  requireEntryPostMoneyM,
  resolveExitTreeProbs,
  sampleDirichlet,
  sampleGamma,
  sampleStandardNormal,
  sampleTruncatedPareto,
  scoreB2,
  simulateFundTvpi,
  solveIrr,
  studentTCdf,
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
    readFileSync(
      new URL("../public/analytics-data/views/profile/public_supie.json", import.meta.url),
    ),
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
    readFileSync(
      new URL("../public/analytics-data/views/profile/public_supie.json", import.meta.url),
    ),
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
  const primary = selectPrimaryRoles(
    scored.peers,
    tiedProfile.scorer,
    tiedProfile.recorded.thresholds,
  );
  assert.deepEqual(primary, {
    ceiling: "peer_a_hi",
    typical: "peer_c_mid",
    floor: "peer_e_lo",
  });
});

test("general-gower-b2:2 similarity, top_kpi_matches, and params match Python to 12 decimals", () => {
  assert.equal(B2_VERSION, "general-gower-b2:2");
  const diskParams = JSON.parse(
    readFileSync(new URL("../../data/sandbox_params.json", import.meta.url)),
  );
  assert.deepEqual(SANDBOX_PARAMS, diskParams);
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
  };
  const tsNorm = normaliseB2(left);
  assert.equal(tsNorm.known.buyer, "clinician");
  assert.equal(tsNorm.known.sector, "healthtech");
  assert.equal(tsNorm.known.prototype, "yes");
  assert.equal(tsNorm.unknown.market_regime, "normal");
  assert.equal(tsNorm.unknown.unknown_field, "ignored");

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
    "top_kpi_matches": pair.top_kpi_matches,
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
  assert.deepEqual(tsPair.top_kpi_matches, py.top_kpi_matches);
  assert.equal(tsPair.similarity.toFixed(12), py.similarity.toFixed(12));
  assert.equal(tsPair.coverage.toFixed(12), py.coverage.toFixed(12));
  assert.equal(tsPair.adjusted_similarity.toFixed(12), py.adjusted_similarity.toFixed(12));
  for (const [k, v] of Object.entries(py.fields)) {
    assert.equal(tsPair.fields[k].toFixed(12), v.toFixed(12), `b2 field ${k}`);
  }
  assert.equal(tsPair.dimensions.length, py.dimensions.length);
  for (let i = 0; i < py.dimensions.length; i += 1) {
    assert.equal(tsPair.dimensions[i].dimension, py.dimensions[i].dimension);
    assert.equal(
      tsPair.dimensions[i].similarity?.toFixed(12),
      py.dimensions[i].similarity?.toFixed(12),
    );
    assert.equal(tsPair.dimensions[i].coverage.toFixed(12), py.dimensions[i].coverage.toFixed(12));
    assert.deepEqual(tsPair.dimensions[i].matched_fields, py.dimensions[i].matched_fields);
    assert.deepEqual(tsPair.dimensions[i].different_fields, py.dimensions[i].different_fields);
  }
});

test("PRNG, normal CDF, Gamma, Dirichlet, Pareto, and full v2 scouting forecasts match Python to 12 decimals", () => {
  const tsRng = mulberry32(42);
  const tsDraws = Array.from({ length: 15 }, () => tsRng());
  const tsNormDraws = Array.from({ length: 10 }, () => sampleStandardNormal(tsRng));
  const tsCdfs = [-2.5, -1.0, 0.0, 0.75, 2.1].map((x) => normalCdf(x));
  const tsGammas = [0.6, 5.76, 8.64, 9.6].map((a) => sampleGamma(a, tsRng));
  const tsDir = sampleDirichlet([5.76, 8.64, 9.6], tsRng);
  const tsParetos = [0.05, 0.5, 0.95].map((u) => sampleTruncatedPareto(u, 1.45, 50.0, 2000.0));

  const pyExe = resolvePython();
  const script = `
import json
from backend.portfolio_sandbox import (
    mulberry32, sample_standard_normal, normal_cdf, sample_gamma, sample_dirichlet,
    sample_truncated_pareto, load_sandbox_dataset, forecast_sandbox_snapshot, compute_quarterly_drift
)
rng = mulberry32(42)
draws = [rng() for _ in range(15)]
norm_draws = [sample_standard_normal(rng) for _ in range(10)]
cdfs = [normal_cdf(x) for x in (-2.5, -1.0, 0.0, 0.75, 2.1)]
gammas = [sample_gamma(a, rng) for a in (0.6, 5.76, 8.64, 9.6)]
diri = sample_dirichlet([5.76, 8.64, 9.6], rng)
paretos = [sample_truncated_pareto(u, 1.45, 50.0, 2000.0) for u in (0.05, 0.5, 0.95)]

d = load_sandbox_dataset()
comps = d["historical_comps"]
out = {}
for c in d["portfolio"]:
    out[c["company_id"]] = {}
    landmark = float(c["current_month_on_clock"])
    arr_m = float(c["quarters"][-1]["arr_m"])
    for regime in ("normal", "tight", "frothy"):
        fc = forecast_sandbox_snapshot(
            c["quarters"][-1]["snapshot"], comps, c["deal_terms"],
            landmark_month=landmark, subject_arr_m=arr_m, macro_regime=regime
        )
        fc["quarterly_drift"] = compute_quarterly_drift(c, comps, macro_regime=regime, curr_forecast=fc)
        out[c["company_id"]][regime] = fc
print(json.dumps({
    "draws": draws, "norm_draws": norm_draws, "cdfs": cdfs, "gammas": gammas,
    "diri": diri, "paretos": paretos, "dataset": d, "forecasts": out
}))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const py = JSON.parse(proc.stdout);

  assert.deepEqual(tsDraws, py.draws);
  for (let i = 0; i < tsNormDraws.length; i += 1)
    assert.equal(tsNormDraws[i].toFixed(12), py.norm_draws[i].toFixed(12));
  for (let i = 0; i < tsCdfs.length; i += 1)
    assert.equal(tsCdfs[i].toFixed(12), py.cdfs[i].toFixed(12));
  for (let i = 0; i < tsGammas.length; i += 1)
    assert.equal(tsGammas[i].toFixed(12), py.gammas[i].toFixed(12));
  for (let i = 0; i < tsDir.length; i += 1)
    assert.equal(tsDir[i].toFixed(12), py.diri[i].toFixed(12));
  for (let i = 0; i < tsParetos.length; i += 1)
    assert.equal(tsParetos[i].toFixed(12), py.paretos[i].toFixed(12));

  const { dataset, forecasts: pyForecasts } = py;
  for (const company of dataset.portfolio) {
    const latest = company.quarters[company.quarters.length - 1];
    for (const regime of ["normal", "tight", "frothy"]) {
      const tsFc = forecastSandboxSnapshot(
        latest.snapshot,
        dataset.historical_comps,
        company.deal_terms,
        {
          landmarkMonth: company.current_month_on_clock,
          subjectArrM: latest.arr_m,
          macroRegime: regime,
        },
      );
      const tsDrift = computeQuarterlyDrift(
        company,
        dataset.historical_comps,
        { macroRegime: regime },
        tsFc,
      );
      const pyFc = pyForecasts[company.company_id][regime];

      assert.equal(tsFc.signal, pyFc.signal, `${company.company_id} ${regime} signal`);
      assert.equal(tsFc.risk_set_count, pyFc.risk_set_count);
      assert.deepEqual(tsFc.prior_only_states, pyFc.prior_only_states);
      assert.deepEqual(tsFc.reason_codes, pyFc.reason_codes);
      assert.equal(tsFc.extrapolation_warning.active, pyFc.extrapolation_warning.active);
      assert.equal(tsFc.effective_sample_size.toFixed(12), pyFc.effective_sample_size.toFixed(12));
      assert.equal(tsFc.p_series_a_from_today.toFixed(12), pyFc.p_series_a_from_today.toFixed(12));
      assert.equal(tsFc.conditional_moic_mean.toFixed(12), pyFc.conditional_moic_mean.toFixed(12));
      for (const k of ["p10", "p50", "p90", "mean", "expected_years_to_exit"]) {
        assert.equal(
          tsFc.conditional_follow_on_moic[k].toFixed(12),
          pyFc.conditional_follow_on_moic[k].toFixed(12),
          `${company.company_id} ${regime} moic.${k}`,
        );
      }
      for (const state of ["outcome", "closure", "operating"]) {
        assert.equal(
          tsFc.state_estimates[state].toFixed(12),
          pyFc.state_estimates[state].toFixed(12),
          `${company.company_id} ${regime} ${state}`,
        );
        assert.equal(
          tsFc.state_intervals_90[state][0].toFixed(12),
          pyFc.state_intervals_90[state][0].toFixed(12),
        );
        assert.equal(
          tsFc.state_intervals_90[state][1].toFixed(12),
          pyFc.state_intervals_90[state][1].toFixed(12),
        );
      }
      assert.equal(tsFc.arr_fan.points.length, pyFc.arr_fan.points.length);
      for (let i = 0; i < pyFc.arr_fan.points.length; i += 1) {
        const tp = tsFc.arr_fan.points[i];
        const pp = pyFc.arr_fan.points[i];
        assert.equal(tp.month, pp.month);
        for (const q of ["p10", "p25", "p50", "p75", "p90"]) {
          assert.equal(tp[q].toFixed(12), pp[q].toFixed(12), `${company.company_id} fan ${q}`);
        }
      }
      assert.deepEqual(
        tsFc.comps.map((c) => [
          c.role,
          c.company_id,
          c.top_kpi_matches,
          c.honest_role_label,
          c.matched_fields,
          c.different_fields,
        ]),
        pyFc.comps.map((c) => [
          c.role,
          c.company_id,
          c.top_kpi_matches,
          c.honest_role_label,
          c.matched_fields,
          c.different_fields,
        ]),
      );
      assert.equal(
        tsDrift.delta_outcome.toFixed(12),
        pyFc.quarterly_drift.delta_outcome.toFixed(12),
      );
      assert.equal(
        tsDrift.delta_closure.toFixed(12),
        pyFc.quarterly_drift.delta_closure.toFixed(12),
      );
      assert.equal(tsDrift.delta_moic.toFixed(12), pyFc.quarterly_drift.delta_moic.toFixed(12));
    }
  }
});

test("correlated truncated-Pareto fund Monte Carlo and CRN optimizer match Python to 12 decimals", () => {
  assert.throws(
    () => requireEntryPostMoneyM({ initial_check_m: 0.5, next_post_money_m: 15.0 }),
    /entry_post_money_m/,
  );

  const sandbox = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url)),
  );
  const pyExe = resolvePython();
  const script = `
import json
from backend.portfolio_sandbox import (
    load_sandbox_dataset, forecast_sandbox_snapshot,
    optimize_reserves, equal_pro_rata_allocations, naive_top_odds_allocations, simulate_fund_tvpi
)
d = load_sandbox_dataset()
comps = d["historical_comps"]
res = {}
for regime in ("normal", "tight", "frothy"):
    entries = []
    for c in d["portfolio"]:
        fc = forecast_sandbox_snapshot(
            c["quarters"][-1]["snapshot"], comps, c["deal_terms"],
            landmark_month=float(c["current_month_on_clock"]),
            subject_arr_m=float(c["quarters"][-1]["arr_m"]),
            macro_regime=regime,
        )
        entries.append({"company": c, "forecast": fc})
    opt = optimize_reserves(entries)
    pro = equal_pro_rata_allocations(entries)
    naive = naive_top_odds_allocations(entries)
    res[regime] = {
        "opt": opt,
        "pro": pro,
        "naive": naive,
        "sim_opt": simulate_fund_tvpi(entries, opt),
        "sim_pro": simulate_fund_tvpi(entries, pro),
        "sim_naive": simulate_fund_tvpi(entries, naive),
    }
print(json.dumps(res))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const pyRes = JSON.parse(proc.stdout);

  for (const regime of ["normal", "tight", "frothy"]) {
    const entries = sandbox.portfolio.map((company) => ({
      company,
      forecast:
        regime === "normal"
          ? sandbox.forecasts[company.company_id]
          : forecastSandboxSnapshot(
              company.quarters[company.quarters.length - 1].snapshot,
              sandbox.historical_comps,
              company.deal_terms,
              {
                landmarkMonth: company.current_month_on_clock,
                subjectArrM: company.quarters[company.quarters.length - 1].arr_m,
                macroRegime: regime,
              },
            ),
    }));

    const tsOpt = optimizeReserves(entries);
    const tsPro = equalProRataAllocations(entries);
    const tsNaive = naiveTopOddsAllocations(entries);
    assert.deepEqual(tsOpt, pyRes[regime].opt, `${regime} opt`);
    assert.deepEqual(tsPro, pyRes[regime].pro, `${regime} pro`);
    assert.deepEqual(tsNaive, pyRes[regime].naive, `${regime} naive`);

    for (const val of Object.values(tsOpt)) assert.ok(val <= FUND_MAX_PER_COMPANY_M);
    const totalOpt = Object.values(tsOpt).reduce((a, b) => a + b, 0);
    assert.ok(totalOpt <= FUND_RESERVE_POOL_M + 1e-9);

    for (const [key, alloc] of [
      ["sim_opt", tsOpt],
      ["sim_pro", tsPro],
      ["sim_naive", tsNaive],
    ]) {
      const tsSim = simulateFundTvpi(entries, alloc);
      const pySim = pyRes[regime][key];
      for (const metric of [
        "total_initial_m",
        "total_allocated_m",
        "unallocated_cash_m",
        "total_committed_m",
        "expected_tvpi",
        "p10_tvpi",
        "p50_tvpi",
        "p90_tvpi",
        "cvar_10_tvpi",
        "prob_lt_1x",
        "prob_gte_3x",
      ]) {
        assert.equal(
          tsSim[metric].toFixed(12),
          pySim[metric].toFixed(12),
          `${regime} ${key}.${metric}`,
        );
      }
      assert.equal(tsSim.bins.length, pySim.bins.length);
      for (let i = 0; i < pySim.bins.length; i += 1) {
        assert.equal(tsSim.bins[i].count, pySim.bins[i].count);
        assert.equal(tsSim.bins[i].pct.toFixed(12), pySim.bins[i].pct.toFixed(12));
      }
    }
  }
});

test("exit-tree overrides match Python to 12 decimals", () => {
  const fullTree = { breakout: 0.1, modest_exit: 0.62, write_off: 0.28 };
  const partialTree = { breakout: 0.1 };
  const editedTerms = {
    initial_check_m: 0.75,
    entry_post_money_m: 4.5,
    follow_on_check_m: 1.5,
    next_post_money_m: 16.0,
    future_dilution: 0.35,
    v_high_m: 80.0,
    v_mid_m: 28.0,
  };
  const pyExe = resolvePython();
  const script = `
import json, sys
from backend.portfolio_sandbox import compute_conditional_moic, forecast_sandbox_snapshot, load_sandbox_dataset, resolve_exit_tree_probs
full_tree, partial_tree, terms = json.loads(sys.argv[1]), json.loads(sys.argv[2]), json.loads(sys.argv[3])
d = load_sandbox_dataset()
kora = d["portfolio"][0]
fc = forecast_sandbox_snapshot(
    kora["quarters"][-1]["snapshot"],
    d["historical_comps"],
    terms,
    landmark_month=kora["current_month_on_clock"],
    subject_arr_m=kora["quarters"][-1]["arr_m"],
    exit_tree=full_tree,
)
print(json.dumps({
    "resolved_partial": resolve_exit_tree_probs(partial_tree),
    "moic_full": compute_conditional_moic(terms, exit_tree=full_tree),
    "moic_partial": compute_conditional_moic(terms, exit_tree=partial_tree),
    "forecast_mean": fc["conditional_moic_mean"],
    "forecast_signal": fc["signal"],
    "historical_comps": d["historical_comps"],
    "kora_snap": kora["quarters"][-1]["snapshot"],
    "kora_month": kora["current_month_on_clock"],
    "kora_arr": kora["quarters"][-1]["arr_m"],
}))
`;
  const proc = spawnSync(
    pyExe,
    [
      "-c",
      script,
      JSON.stringify(fullTree),
      JSON.stringify(partialTree),
      JSON.stringify(editedTerms),
    ],
    { cwd: REPO_ROOT, encoding: "utf-8" },
  );
  assert.equal(proc.status, 0, proc.stderr);
  const py = JSON.parse(proc.stdout);

  const tsPartial = resolveExitTreeProbs(partialTree);
  for (const k of ["breakout", "modest_exit", "write_off"]) {
    assert.equal(tsPartial[k].toFixed(12), py.resolved_partial[k].toFixed(12), `partial ${k}`);
  }
  for (const [label, override] of [
    ["moic_full", fullTree],
    ["moic_partial", partialTree],
  ]) {
    const tsMoic = computeConditionalMoic(editedTerms, undefined, override);
    for (const metric of ["p10", "p50", "p90", "mean", "expected_years_to_exit"]) {
      assert.equal(tsMoic[metric].toFixed(12), py[label][metric].toFixed(12), `${label}.${metric}`);
    }
  }
  const tsFc = forecastSandboxSnapshot(py.kora_snap, py.historical_comps, editedTerms, {
    landmarkMonth: py.kora_month,
    subjectArrM: py.kora_arr,
    exitTree: fullTree,
  });
  assert.equal(tsFc.conditional_moic_mean.toFixed(12), py.forecast_mean.toFixed(12));
  assert.equal(tsFc.signal, py.forecast_signal);
});

test("fund sensitivity tornado matches Python mirror to 12 decimals", () => {
  const payload = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url), "utf-8"),
  );
  const entries = payload.portfolio.map((company) => ({
    company,
    forecast: payload.forecasts[company.company_id],
  }));
  const alloc = payload.fund_benchmarks.optimal_crn.allocations;
  const tsRows = computeFundSensitivity(entries, alloc);

  const pyExe = resolvePython();
  const script = `
import json, sys
from backend.portfolio_sandbox import compute_fund_sensitivity, sandbox_payload
p = sandbox_payload()
entries = [{"company": c, "forecast": p["forecasts"][c["company_id"]]} for c in p["portfolio"]]
alloc = p["fund_benchmarks"]["optimal_crn"]["allocations"]
print(json.dumps(compute_fund_sensitivity(entries, alloc)))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const pyRows = JSON.parse(proc.stdout);

  assert.deepEqual(
    tsRows.map((row) => row.id),
    pyRows.map((row) => row.id),
  );
  for (let i = 0; i < pyRows.length; i += 1) {
    const ts = tsRows[i];
    const py = pyRows[i];
    for (const [tsKey, pyKey] of [
      ["lowTvpi", "low_tvpi"],
      ["highTvpi", "high_tvpi"],
      ["baseTvpi", "base_tvpi"],
      ["lowDownside", "low_downside"],
      ["highDownside", "high_downside"],
      ["baseDownside", "base_downside"],
      ["spread", "spread"],
    ]) {
      assert.equal(ts[tsKey].toFixed(12), py[pyKey].toFixed(12), `${py.id}.${tsKey}`);
    }
  }
});

test("out-of-sample optimizer evaluation and CVaR 10% match Python to 12 decimals", () => {
  const payload = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url), "utf-8"),
  );
  const entries = payload.portfolio.map((company) => ({
    company,
    forecast: payload.forecasts[company.company_id],
  }));
  const tsOos = evaluateOptimizerOos(
    entries,
    payload.fund_benchmarks.optimal_crn.allocations,
    payload.fund_benchmarks.equal_pro_rata.allocations,
    payload.fund_benchmarks.naive_top_odds.allocations,
  );
  const pyOos = payload.optimizer_oos;
  assert.equal(tsOos.train_seed, pyOos.train_seed);
  assert.deepEqual(tsOos.eval_seeds, pyOos.eval_seeds);
  const metrics = [
    "expected_tvpi",
    "expected_tvpi_se",
    "prob_gte_3x",
    "prob_gte_3x_se",
    "prob_lt_1x",
    "prob_lt_1x_se",
    "cvar_10_tvpi",
    "cvar_10_tvpi_se",
  ];
  for (const name of ["optimal_crn", "equal_pro_rata", "naive_top_odds"]) {
    for (const m of metrics) {
      assert.equal(
        tsOos.strategies[name][m].toFixed(12),
        pyOos.strategies[name][m].toFixed(12),
        `strategies.${name}.${m}`,
      );
    }
  }
  for (const block of ["lift_vs_pro_rata", "lift_vs_naive"]) {
    for (const m of metrics) {
      assert.equal(tsOos[block][m].toFixed(12), pyOos[block][m].toFixed(12), `${block}.${m}`);
    }
  }
});

test("no comp snapshot dated after landmark L is read and landmarked snapshots match Python to 12 decimals", () => {
  const payload = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url), "utf-8"),
  );
  const kora = payload.portfolio[0];
  const latest = kora.quarters[kora.quarters.length - 1];
  const landmarks = [0, 12, 16, 18, 24];

  for (const L of landmarks) {
    const poisonedComps = payload.historical_comps.map((comp) => ({
      ...comp,
      snapshot: new Proxy(
        {},
        {
          get() {
            throw new Error(`Read fallback undated snapshot for ${comp.company_id}`);
          },
        },
      ),
      snapshots: comp.snapshots.map((entry) =>
        entry.month > L + 1e-12
          ? {
              month: entry.month,
              snapshot: new Proxy(
                {},
                {
                  get() {
                    throw new Error(
                      `Read future snapshot month=${entry.month} > L=${L} for ${comp.company_id}`,
                    );
                  },
                },
              ),
            }
          : entry,
      ),
    }));
    const tsFc = forecastSandboxSnapshot(latest.snapshot, poisonedComps, kora.deal_terms, {
      landmarkMonth: L,
      subjectArrM: latest.arr_m,
      bootstrapSamples: 0,
    });
    assert.ok(Number.isFinite(tsFc.state_estimates.outcome));
  }

  const pyExe = resolvePython();
  const script = `
import json
from backend.portfolio_sandbox import load_sandbox_dataset, forecast_sandbox_snapshot
d = load_sandbox_dataset()
kora = d["portfolio"][0]
latest = kora["quarters"][-1]
out = {}
for L in (0, 12, 16, 18, 24):
    fc = forecast_sandbox_snapshot(
        latest["snapshot"], d["historical_comps"], kora["deal_terms"],
        landmark_month=float(L), subject_arr_m=float(latest["arr_m"]), bootstrap_samples=0
    )
    out[str(L)] = {
        "state_estimates": fc["state_estimates"],
        "effective_sample_size": fc["effective_sample_size"],
        "max_similarity": fc["max_similarity"],
    }
print(json.dumps(out))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const pyOut = JSON.parse(proc.stdout);
  for (const L of landmarks) {
    const tsFc = forecastSandboxSnapshot(
      latest.snapshot,
      payload.historical_comps,
      kora.deal_terms,
      {
        landmarkMonth: L,
        subjectArrM: latest.arr_m,
        bootstrapSamples: 0,
      },
    );
    const pyFc = pyOut[String(L)];
    for (const state of ["outcome", "closure", "operating"]) {
      assert.equal(
        tsFc.state_estimates[state].toFixed(12),
        pyFc.state_estimates[state].toFixed(12),
        `L=${L} ${state}`,
      );
    }
    assert.equal(
      tsFc.effective_sample_size.toFixed(12),
      pyFc.effective_sample_size.toFixed(12),
      `L=${L} n_eff`,
    );
    assert.equal(
      tsFc.max_similarity.toFixed(12),
      pyFc.max_similarity.toFixed(12),
      `L=${L} max_sim`,
    );
  }
});

test("all bootstrap schemes match Python to 12 decimals", () => {
  const payload = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url), "utf-8"),
  );
  const kora = payload.portfolio[0];
  const latest = kora.quarters[kora.quarters.length - 1];
  const schemes = [
    "resample_topk_dirichlet",
    "fixed_topk_bayesian",
    "fixed_topk_bayesian_dirichlet",
  ];
  const pyExe = resolvePython();
  const script = `
import json
from backend.portfolio_sandbox import load_sandbox_dataset, forecast_sandbox_snapshot
d = load_sandbox_dataset()
kora = d["portfolio"][0]
latest = kora["quarters"][-1]
out = {}
for scheme in ("resample_topk_dirichlet", "fixed_topk_bayesian", "fixed_topk_bayesian_dirichlet"):
    fc = forecast_sandbox_snapshot(
        latest["snapshot"], d["historical_comps"], kora["deal_terms"],
        landmark_month=float(kora["current_month_on_clock"]),
        subject_arr_m=float(latest["arr_m"]),
        bootstrap_samples=80,
        bootstrap_scheme=scheme,
        seed=12345,
    )
    out[scheme] = fc["state_intervals_90"]
print(json.dumps(out))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const pyOut = JSON.parse(proc.stdout);
  for (const scheme of schemes) {
    const tsFc = forecastSandboxSnapshot(
      latest.snapshot,
      payload.historical_comps,
      kora.deal_terms,
      {
        landmarkMonth: kora.current_month_on_clock,
        subjectArrM: latest.arr_m,
        bootstrapSamples: 80,
        bootstrapScheme: scheme,
        seed: 12345,
      },
    );
    for (const state of ["outcome", "closure", "operating"]) {
      assert.equal(
        tsFc.state_intervals_90[state][0].toFixed(12),
        pyOut[scheme][state][0].toFixed(12),
        `${scheme}.${state}.lo`,
      );
      assert.equal(
        tsFc.state_intervals_90[state][1].toFixed(12),
        pyOut[scheme][state][1].toFixed(12),
        `${scheme}.${state}.hi`,
      );
    }
  }
});

test("Fund MC v3 studentTCdf, solveIrr, bridge_at_landmark, IRR/DPI, and t-copula match Python to 12 decimals", () => {
  const payload = JSON.parse(
    readFileSync(new URL("../public/analytics-data/views/sandbox.json", import.meta.url), "utf-8"),
  );
  const entries = payload.portfolio.map((company) => ({
    company,
    forecast: payload.forecasts[company.company_id],
  }));
  const alloc = payload.fund_benchmarks.optimal_crn.allocations;

  const tsT = [studentTCdf(-2.5, 4), studentTCdf(0.75, 4), studentTCdf(2.1, 12)];
  const tsIrr = solveIrr([
    [0, -1],
    [1, 0.2],
    [5, 2.2],
  ]);
  const tsDeploy = simulateFundTvpi(entries, alloc, {
    trials: 600,
    seed: 2026,
    deploymentRule: "deploy_at_a",
    includeBins: false,
  });
  const tsBridge = simulateFundTvpi(entries, alloc, {
    trials: 600,
    seed: 2026,
    deploymentRule: "bridge_at_landmark",
    overrides: { t_copula_df: 4 },
    includeBins: false,
  });

  const pyExe = resolvePython();
  const script = `
import json
from backend.portfolio_sandbox import sandbox_payload, simulate_fund_tvpi, solve_irr, student_t_cdf
p = sandbox_payload()
entries = [{"company": c, "forecast": p["forecasts"][c["company_id"]]} for c in p["portfolio"]]
alloc = p["fund_benchmarks"]["optimal_crn"]["allocations"]
print(json.dumps({
    "t": [student_t_cdf(-2.5, 4), student_t_cdf(0.75, 4), student_t_cdf(2.1, 12)],
    "irr": solve_irr([(0.0, -1.0), (1.0, 0.2), (5.0, 2.2)]),
    "deploy": simulate_fund_tvpi(entries, alloc, trials=600, seed=2026, deployment_rule="deploy_at_a", include_bins=False),
    "bridge": simulate_fund_tvpi(entries, alloc, trials=600, seed=2026, deployment_rule="bridge_at_landmark", overrides={"t_copula_df": 4.0}, include_bins=False),
}))
`;
  const proc = spawnSync(pyExe, ["-c", script], { cwd: REPO_ROOT, encoding: "utf-8" });
  assert.equal(proc.status, 0, proc.stderr);
  const py = JSON.parse(proc.stdout);

  for (let i = 0; i < tsT.length; i += 1) {
    assert.equal(tsT[i].toFixed(12), py.t[i].toFixed(12));
  }
  assert.equal(tsIrr.toFixed(12), py.irr.toFixed(12));
  const fields = [
    "expected_tvpi",
    "p50_tvpi",
    "cvar_10_tvpi",
    "expected_irr",
    "p10_irr",
    "p50_irr",
    "p90_irr",
    "expected_dpi",
    "p50_dpi",
    "prob_lt_1x",
    "prob_gte_3x",
  ];
  for (const field of fields) {
    assert.equal(tsDeploy[field].toFixed(12), py.deploy[field].toFixed(12), `deploy.${field}`);
    assert.equal(tsBridge[field].toFixed(12), py.bridge[field].toFixed(12), `bridge.${field}`);
  }
});
