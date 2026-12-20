import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'parameter_recovery.py'


def load_study():
    spec = importlib.util.spec_from_file_location('parameter_recovery', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_parameter_recovery_shrinks_error_with_sample_size():
    module = load_study()
    report = module.run_study(sizes=(32, 150), replicates=12, seed=99)
    assert report['synthetic_only'] is True
    small, large = report['results']
    assert small['replicates_fitted'] == 12
    assert large['replicates_fitted'] == 12
    assert large['mean_interval_90_width'] < small['mean_interval_90_width']
    assert large['rmse_estimator'] < small['rmse_estimator']
    md = module.render_markdown(report)
    assert 'known simulated truth' in md


def test_parameter_recovery_reports_mcse_and_narrative_matches_table():
    module = load_study()
    report = module.run_study(sizes=(32, 150), replicates=12, seed=99)
    for row in report['results']:
        assert row['bias_mcse'] > 0
        assert row['rmse_estimator_mcse'] > 0
        assert 0 <= row['interval_90_coverage_mcse'] <= 0.5
    md = module.render_markdown(report)
    assert 'Monte Carlo standard errors' in md
    small, large = report['results']
    if large['rmse_estimator'] < small['rmse_estimator']:
        assert 'falling at every step' in md
    assert 'Notice how small samples' not in md
    assert module.DEFAULT_REPLICATES >= 400
