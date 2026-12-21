"""Tests for the Sandbox-engine parameter recovery & bootstrap study (VEE-007, VEE-013)."""

from __future__ import annotations

import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.portfolio_sandbox import DEFAULT_BOOTSTRAP_SCHEME
from scripts.sandbox_parameter_recovery import (
    H_CLO_BASE,
    H_CLO_BETA,
    H_OUT_BASE,
    H_OUT_BETA,
    SCHEMES,
    SUBJECT_Z,
    render_markdown,
    run_study,
    true_conditional_cif,
)


def test_true_conditional_cif_matches_analytical_formula():
    for landmark in (0.0, 12.0, 24.0):
        h_out = H_OUT_BASE * math.exp(H_OUT_BETA * SUBJECT_Z)
        h_clo = H_CLO_BASE * math.exp(H_CLO_BETA * SUBJECT_Z)
        h_tot = h_out + h_clo
        expected = (h_out / h_tot) * (1.0 - math.exp(-h_tot * (36.0 - landmark)))
        assert true_conditional_cif(landmark, SUBJECT_Z, 36.0) == expected
    assert true_conditional_cif(36.0, SUBJECT_Z, 36.0) == 0.0
    assert true_conditional_cif(0.0) > true_conditional_cif(12.0) > true_conditional_cif(24.0)


def test_sandbox_recovery_smoke_and_markdown_render():
    report = run_study(sizes=(32,), landmarks=(0.0, 12.0), replicates=4, bootstrap_samples=20, seed=99)
    assert report['synthetic_only'] is True
    assert report['chosen_bootstrap_scheme'] in SCHEMES
    assert len(report['results']) == 2
    for cell in report['results']:
        assert cell['replicates_fitted'] == 4
        for scheme in SCHEMES:
            cov = cell['schemes'][scheme]['coverage_90']
            assert 0.0 <= cov <= 1.0
    md = render_markdown(report)
    assert report['chosen_bootstrap_scheme'] in md
    assert 'Bootstrap Scheme Comparison' in md
    assert 'No predictive claim' in md


def test_committed_sandbox_recovery_artifacts_match_engine_and_docs():
    json_path = ROOT / 'data' / 'sandbox_recovery_summary.json'
    md_path = ROOT / 'docs' / 'SANDBOX_PARAMETER_RECOVERY.md'
    method_doc = (ROOT / 'docs' / 'METHOD.md').read_text(encoding='utf-8')
    sandbox_doc = (ROOT / 'docs' / 'SANDBOX.md').read_text(encoding='utf-8')

    summary = json.loads(json_path.read_text(encoding='utf-8'))
    md = md_path.read_text(encoding='utf-8')

    assert summary['replicates'] >= 400
    assert summary['chosen_bootstrap_scheme'] == DEFAULT_BOOTSTRAP_SCHEME
    assert summary['chosen_bootstrap_scheme'] in md
    assert summary['chosen_bootstrap_scheme'] in method_doc
    assert summary['chosen_bootstrap_scheme'] in sandbox_doc
    assert set(summary['n32_highlights'].keys()) == {'0', '12', '24'}
    assert 'Amended 22 Dec 2026' in method_doc
    assert 'Amended 22 Dec 2026' in sandbox_doc
