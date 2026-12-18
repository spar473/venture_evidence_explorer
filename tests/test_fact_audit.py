import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'build_fact_audit.py'


def load_script():
    spec = importlib.util.spec_from_file_location('build_fact_audit', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_every_event_gets_a_row_with_blank_check_columns():
    rows = load_script().build_rows()
    assert len(rows) >= 100
    for row in rows:
        assert len(row) == 9
        assert row[5:] == ('', '', '', ''), 'nothing may be pre-filled as checked'
        assert not row[0].startswith('public_'), 'company names should be readable'


def test_company_filter_limits_rows():
    script = load_script()
    rows = script.build_rows({'public_partly'})
    assert rows and {row[0] for row in rows} == {'Partly'}
