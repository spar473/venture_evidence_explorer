"""Tests for IPCW Brier score, leave-one-out base rate, and temporal holdout (VEE-014)."""

from collections.abc import Sequence
from dataclasses import dataclass
from math import exp, log
from pathlib import Path
from random import Random

import pytest

from backend.precedent_outlook import Cause
from backend.survival_eval import (
    SurvivalOutcome,
    evaluate_temporal_holdout,
    fit_censoring_km,
    ipcw_brier_score,
    loo_base_rate_predictions,
)


def test_ipcw_and_loo_base_reduce_to_standard_brier_without_early_censoring():
    outcomes = [
        SurvivalOutcome(12.0, 'outcome'),
        SurvivalOutcome(18.0, 'outcome'),
        SurvivalOutcome(20.0, 'closure'),
        SurvivalOutcome(30.0, 'exit'),
        SurvivalOutcome(36.0, 'censored'),
        SurvivalOutcome(40.0, 'censored'),
    ]
    preds = [0.7, 0.4, 0.3, 0.2, 0.5, 0.1]
    labels = [1.0 if o.cause == 'outcome' else 0.0 for o in outcomes]
    n = len(outcomes)
    plain_brier = sum((p - y) ** 2 for p, y in zip(preds, labels, strict=True)) / n

    res = ipcw_brier_score(preds, outcomes, horizon=36.0)
    assert res.excluded_early_censored == 0
    assert res.evaluated_n == n
    assert res.brier == pytest.approx(plain_brier, abs=1e-12)

    loo_preds = loo_base_rate_predictions(outcomes, horizon=36.0)
    expected_loo = [(sum(labels) - y) / (n - 1) for y in labels]
    for got, exp_val in zip(loo_preds, expected_loo, strict=True):
        assert got == pytest.approx(exp_val, abs=1e-12)


def test_loo_base_rate_does_not_peek_at_held_out_label():
    base_outcomes = [
        SurvivalOutcome(10.0, 'outcome'),
        SurvivalOutcome(15.0, 'closure'),
        SurvivalOutcome(22.0, 'closure'),
        SurvivalOutcome(36.0, 'censored'),
        SurvivalOutcome(36.0, 'censored'),
    ]
    flipped = list(base_outcomes)
    flipped[1] = SurvivalOutcome(15.0, 'outcome')

    preds_a = loo_base_rate_predictions(base_outcomes, horizon=36.0)
    preds_b = loo_base_rate_predictions(flipped, horizon=36.0)
    assert preds_a[1] == preds_b[1]
    for i in range(len(base_outcomes)):
        if i != 1:
            assert preds_a[i] != preds_b[i]


def test_ipcw_brier_recovers_true_brier_under_random_pre_horizon_censoring():
    rng = Random(202612)
    horizon = 36.0
    n = 4000
    preds: list[float] = []
    true_labels: list[float] = []
    observed: list[SurvivalOutcome] = []

    for _ in range(n):
        risk = rng.uniform(0.15, 0.85)
        h_out = 0.032 * risk
        h_close = 0.020 * (1.15 - risk)
        h_tot = h_out + h_close
        t_event = -log(1.0 - rng.random()) / h_tot
        cause_event = 'outcome' if rng.random() < (h_out / h_tot) else 'closure'
        p_true = (h_out / h_tot) * (1.0 - exp(-h_tot * horizon))
        true_y = 1.0 if (cause_event == 'outcome' and t_event <= horizon) else 0.0

        # Independent random censoring (~35% before horizon)
        t_cens = -log(1.0 - rng.random()) / 0.015
        if t_cens < min(t_event, horizon):
            observed.append(SurvivalOutcome(t_cens, 'censored'))
        elif t_event <= horizon:
            observed.append(SurvivalOutcome(t_event, cause_event))
        else:
            observed.append(SurvivalOutcome(horizon, 'censored'))

        preds.append(p_true)
        true_labels.append(true_y)

    true_brier = sum((p - y) ** 2 for p, y in zip(preds, true_labels, strict=True)) / n
    naive_labels = [1.0 if (o.cause == 'outcome' and o.duration <= horizon) else 0.0 for o in observed]
    naive_brier = sum((p - y) ** 2 for p, y in zip(preds, naive_labels, strict=True)) / n
    ipcw_res = ipcw_brier_score(preds, observed, horizon=horizon)

    assert ipcw_res.excluded_early_censored > 800
    assert abs(naive_brier - true_brier) > 0.01
    assert abs(ipcw_res.brier - true_brier) < 0.015
    assert abs(ipcw_res.brier - true_brier) < abs(naive_brier - true_brier) / 3


@dataclass(frozen=True)
class _SyntheticRecord:
    company_id: str
    entry_year: int
    feature: float
    duration: float
    cause: Cause


def _make_holdout_records() -> list[_SyntheticRecord]:
    rng = Random(42)
    records: list[_SyntheticRecord] = []
    for idx in range(200):
        year = 2016 if idx < 120 else 2020
        feat = 1.0 if idx % 2 == 0 else 0.0
        p_out = 0.65 if feat == 1.0 else 0.15
        roll = rng.random()
        cause: Cause
        if roll < p_out:
            dur, cause = rng.uniform(8.0, 32.0), 'outcome'
        elif roll < p_out + 0.25:
            dur, cause = rng.uniform(8.0, 30.0), 'closure'
        else:
            dur, cause = 36.0, 'censored'
        records.append(_SyntheticRecord(f'co_{idx}', year, feat, dur, cause))
    return records


def test_temporal_holdout_enforces_d1_guard_and_strict_split():
    records = _make_holdout_records()

    def to_outcome(rec: _SyntheticRecord) -> SurvivalOutcome:
        return SurvivalOutcome(rec.duration, rec.cause, entry_year=rec.entry_year, company_id=rec.company_id)

    # D1 guard: never emits metrics while gate_ready is False.
    assert (
        evaluate_temporal_holdout(
            records,
            cutoff_year=2020,
            outcome_fn=to_outcome,
            predict_fn=lambda _rec, _train: 0.3,
            gate_ready=False,
        )
        is None
    )

    seen_train_years: set[int] = set()

    def feature_predictor(rec: _SyntheticRecord, train: Sequence[_SyntheticRecord]) -> float:
        seen_train_years.update(t.entry_year for t in train)
        group = [t for t in train if t.feature == rec.feature]
        return sum(1.0 for t in group if t.cause == 'outcome') / len(group)

    res = evaluate_temporal_holdout(
        records,
        cutoff_year=2020,
        outcome_fn=to_outcome,
        predict_fn=feature_predictor,
        horizon=36.0,
        gate_ready=True,
    )
    assert res is not None
    assert seen_train_years == {2016}
    assert res.train_n == 120
    assert res.test_n == 80
    assert res.beats_base_rate is True
    assert res.ipcw_brier_skill > 0.1

    base_res = evaluate_temporal_holdout(
        records,
        cutoff_year=2020,
        outcome_fn=to_outcome,
        predict_fn=lambda _rec, train: sum(1.0 for t in train if t.cause == 'outcome') / len(train),
        horizon=36.0,
        gate_ready=True,
    )
    assert base_res is not None
    assert base_res.ipcw_brier_skill == pytest.approx(0.0, abs=1e-12)

    dup_records = [*records, _SyntheticRecord('co_0', 2020, 1.0, 20.0, 'outcome')]
    with pytest.raises(ValueError, match='both train and test'):
        evaluate_temporal_holdout(
            dup_records,
            cutoff_year=2020,
            outcome_fn=to_outcome,
            predict_fn=lambda _rec, _train: 0.3,
            gate_ready=True,
        )


def test_censoring_km_left_continuous_floor():
    outcomes = [
        SurvivalOutcome(10.0, 'censored'),
        SurvivalOutcome(10.0, 'censored'),
        SurvivalOutcome(20.0, 'outcome'),
        SurvivalOutcome(30.0, 'censored'),
    ]
    curve = fit_censoring_km(outcomes)
    assert curve.survival_before(10.0) == pytest.approx(1.0)
    assert curve.survival_before(20.0) == pytest.approx(0.5)
    assert curve.survival_before(36.0, floor=0.2) == pytest.approx(0.2)


def test_comps_method_and_method_docs_agree_on_ipcw_and_holdout():
    root = Path(__file__).resolve().parents[1]
    comps_text = (root / 'docs' / 'design' / 'COMPS_METHOD.md').read_text(encoding='utf-8')
    method_text = (root / 'docs' / 'METHOD.md').read_text(encoding='utf-8')

    comps_section = comps_text.split('## 7.', 1)[1].split('## 8.', 1)[0]
    for term in ('IPCW', 'leave-one-out', 'temporal holdout', 'VEE-014'):
        assert term.lower() in comps_section.lower(), f'COMPS_METHOD.md §7 missing {term!r}'
        assert term.lower() in method_text.lower(), f'METHOD.md missing {term!r}'
