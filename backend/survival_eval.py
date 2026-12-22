"""IPCW Brier score, leave-one-out base rate, and temporal holdout evaluation (VEE-014).

Implements Graf et al. (1999) inverse probability of censoring weighting (IPCW) for
competing-risks outcomes so pre-horizon censoring does not bias Brier scores when treated
as a non-event. Real-company temporal holdout evaluation is gated behind ``gate_ready=True``
to enforce decision D1.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from math import isfinite
from typing import TypeVar

from .precedent_outlook import CAUSES, Cause, FollowUpPeer, weighted_cif

T = TypeVar('T')
_VALID_CAUSES = (*CAUSES, 'censored')


@dataclass(frozen=True)
class SurvivalOutcome:
    duration: float
    cause: Cause
    entry_year: int | None = None
    company_id: str = ''

    def __post_init__(self) -> None:
        if not isfinite(self.duration) or self.duration < 0.0:
            raise ValueError('Duration must be finite and nonnegative')
        if self.cause not in _VALID_CAUSES:
            raise ValueError(f'Unknown follow-up cause: {self.cause!r}')


@dataclass(frozen=True)
class CensoringSurvivalCurve:
    """Right-continuous Kaplan–Meier censoring survival curve G_hat(t)."""

    times: tuple[float, ...]
    survivals: tuple[float, ...]

    def survival_before(self, t: float, *, floor: float = 0.05) -> float:
        """Return left-continuous G_hat(t-), floored to keep inverse weights finite."""
        if floor <= 0.0 or not isfinite(floor):
            raise ValueError('Censoring survival floor must be finite and positive')
        g = 1.0
        for time, surv in zip(self.times, self.survivals, strict=True):
            if time < t:
                g = surv
            else:
                break
        return max(floor, g)


@dataclass(frozen=True)
class IpcwBrierResult:
    brier: float
    evaluated_n: int
    excluded_early_censored: int
    weight_sum: float


@dataclass(frozen=True)
class TemporalHoldoutResult:
    cutoff_year: int
    horizon: float
    train_n: int
    test_n: int
    test_evaluated_n: int
    test_outcome_events: int
    excluded_early_censored: int
    train_base_rate: float
    ipcw_brier_model: float
    ipcw_brier_base: float
    ipcw_brier_skill: float
    beats_base_rate: bool


def fit_censoring_km(outcomes: Sequence[SurvivalOutcome]) -> CensoringSurvivalCurve:
    """Estimate censoring survival G_hat(t) with ``cause == 'censored'`` as the event.

    Uses the standard convention that terminal events at time u resolve before censoring
    at time u, so subjects experiencing a terminal event at u are excluded from the
    censoring risk set at u.
    """
    censor_times = sorted({o.duration for o in outcomes if o.cause == 'censored'})
    times: list[float] = []
    survivals: list[float] = []
    survival = 1.0
    for u in censor_times:
        c_u = sum(1 for o in outcomes if o.duration == u and o.cause == 'censored')
        at_risk = sum(1 for o in outcomes if o.duration > u or (o.duration == u and o.cause == 'censored'))
        if at_risk > 0:
            survival *= 1.0 - c_u / at_risk
        times.append(u)
        survivals.append(max(0.0, survival))
    return CensoringSurvivalCurve(times=tuple(times), survivals=tuple(survivals))


def unweighted_cif(outcomes: Sequence[SurvivalOutcome], horizon: float) -> float:
    """Unweighted Aalen–Johansen cumulative incidence of ``'outcome'`` by ``horizon``."""
    if not outcomes:
        return 0.0
    peers = [FollowUpPeer(similarity=1.0, duration=o.duration, cause=o.cause) for o in outcomes]
    return weighted_cif(peers, [1.0] * len(peers), horizon)['outcome']


def loo_base_rate_predictions(outcomes: Sequence[SurvivalOutcome], *, horizon: float = 36.0) -> list[float]:
    """Leave-one-out unweighted CIF baseline so no subject enters its own baseline.

    Reduces identically to ``(sum(y) - y_i) / (n - 1)`` when there is no pre-horizon
    censoring.
    """
    n = len(outcomes)
    if n <= 1:
        return [0.0] * n
    return [unweighted_cif([o for j, o in enumerate(outcomes) if j != i], horizon) for i in range(n)]


def ipcw_brier_score(
    predictions: Sequence[float],
    outcomes: Sequence[SurvivalOutcome],
    *,
    horizon: float = 36.0,
    censoring_km: CensoringSurvivalCurve | None = None,
    g_floor: float = 0.05,
) -> IpcwBrierResult:
    """Self-normalized (Hajek) Graf et al. (1999) IPCW Brier score at ``horizon``.

    Subjects with terminal events at ``t <= horizon`` receive weight ``1 / G_hat(t-)``
    with label ``1`` for ``'outcome'`` and ``0`` for competing events (``'closure'`` /
    ``'exit'``). Subjects surviving past ``horizon`` (or censored at ``t >= horizon``)
    receive weight ``1 / G_hat(horizon-)`` with label ``0``. Subjects censored strictly
    before ``horizon`` are excluded (weight ``0``).
    """
    if len(predictions) != len(outcomes):
        raise ValueError('predictions and outcomes must have the same length')
    if not isfinite(horizon) or horizon <= 0.0:
        raise ValueError('horizon must be finite and positive')
    curve = censoring_km if censoring_km is not None else fit_censoring_km(outcomes)

    weighted_sq_err = 0.0
    weight_sum = 0.0
    evaluated = 0
    excluded = 0
    for pred, out in zip(predictions, outcomes, strict=True):
        if not isfinite(pred):
            raise ValueError('predictions must be finite')
        if out.duration <= horizon and out.cause != 'censored':
            y = 1.0 if out.cause == 'outcome' else 0.0
            w = 1.0 / curve.survival_before(out.duration, floor=g_floor)
        elif out.duration > horizon or (out.duration == horizon and out.cause == 'censored'):
            y = 0.0
            w = 1.0 / curve.survival_before(horizon, floor=g_floor)
        else:
            excluded += 1
            continue
        weighted_sq_err += w * (pred - y) ** 2
        weight_sum += w
        evaluated += 1

    brier = weighted_sq_err / weight_sum if weight_sum > 0.0 else 0.0
    return IpcwBrierResult(
        brier=brier,
        evaluated_n=evaluated,
        excluded_early_censored=excluded,
        weight_sum=weight_sum,
    )


def evaluate_temporal_holdout(
    records: Sequence[T],
    *,
    cutoff_year: int,
    outcome_fn: Callable[[T], SurvivalOutcome],
    predict_fn: Callable[[T, Sequence[T]], float],
    horizon: float = 36.0,
    gate_ready: bool = False,
    g_floor: float = 0.05,
) -> TemporalHoldoutResult | None:
    """Evaluate a predictor on later entry vintages using only earlier vintages to fit.

    Returns ``None`` whenever ``gate_ready`` is False (decision D1) or either split is
    empty. Fits both the censoring survival curve G_hat and the baseline CIF strictly on
    the training split (``entry_year < cutoff_year``) and passes only training records to
    ``predict_fn``.
    """
    if not gate_ready:
        return None

    outcomes = [outcome_fn(rec) for rec in records]
    for out in outcomes:
        if out.entry_year is None:
            raise ValueError('Every record must specify entry_year for temporal holdout evaluation')

    train_records: list[T] = []
    train_outcomes: list[SurvivalOutcome] = []
    test_records: list[T] = []
    test_outcomes: list[SurvivalOutcome] = []
    for rec, out in zip(records, outcomes, strict=True):
        assert out.entry_year is not None
        if out.entry_year < cutoff_year:
            train_records.append(rec)
            train_outcomes.append(out)
        else:
            test_records.append(rec)
            test_outcomes.append(out)

    train_ids = {o.company_id for o in train_outcomes if o.company_id}
    test_ids = {o.company_id for o in test_outcomes if o.company_id}
    overlap = sorted(train_ids & test_ids)
    if overlap:
        raise ValueError(f'Companies appear in both train and test splits: {overlap}')

    if not train_records or not test_records:
        return None

    censoring_km = fit_censoring_km(train_outcomes)
    train_base_rate = unweighted_cif(train_outcomes, horizon)
    preds = [float(predict_fn(rec, train_records)) for rec in test_records]

    model_res = ipcw_brier_score(preds, test_outcomes, horizon=horizon, censoring_km=censoring_km, g_floor=g_floor)
    base_res = ipcw_brier_score(
        [train_base_rate] * len(test_outcomes),
        test_outcomes,
        horizon=horizon,
        censoring_km=censoring_km,
        g_floor=g_floor,
    )
    bss = 1.0 - (model_res.brier / base_res.brier) if base_res.brier > 0.0 else 0.0
    test_outcome_events = sum(1 for o in test_outcomes if o.cause == 'outcome' and o.duration <= horizon)

    return TemporalHoldoutResult(
        cutoff_year=cutoff_year,
        horizon=horizon,
        train_n=len(train_records),
        test_n=len(test_records),
        test_evaluated_n=model_res.evaluated_n,
        test_outcome_events=test_outcome_events,
        excluded_early_censored=model_res.excluded_early_censored,
        train_base_rate=train_base_rate,
        ipcw_brier_model=model_res.brier,
        ipcw_brier_base=base_res.brier,
        ipcw_brier_skill=bss,
        beats_base_rate=model_res.brier < base_res.brier,
    )
