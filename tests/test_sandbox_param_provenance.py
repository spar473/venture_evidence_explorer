"""Every Portfolio Sandbox parameter group must carry an honest provenance status."""

import json

from backend.portfolio_sandbox import PARAMS, SANDBOX_PARAMS_PATH

REGISTER_PATH = SANDBOX_PARAMS_PATH.with_name('sandbox_params.sources.json')
NOT_PARAMETERS = {'version', 'description'}


def _register():
    return json.loads(REGISTER_PATH.read_text(encoding='utf-8'))


def _resolve(path):
    node = PARAMS
    for part in path.split('.'):
        assert isinstance(node, dict) and part in node, f'register path {path!r} does not exist in params'
        node = node[part]
    return node


def test_every_parameter_group_has_a_provenance_entry():
    register = _register()
    paths = [entry['path'] for entry in register['entries']]
    for group in PARAMS:
        if group in NOT_PARAMETERS:
            continue
        assert any(p == group or p.startswith(group + '.') for p in paths), f'no provenance entry for {group!r}'


def test_register_paths_exist_and_statuses_are_defined():
    register = _register()
    statuses = set(register['statuses'])
    seen = set()
    for entry in register['entries']:
        assert entry['path'] not in seen, f'duplicate entry for {entry["path"]!r}'
        seen.add(entry['path'])
        _resolve(entry['path'])
        assert entry['status'] in statuses, f'unknown status {entry["status"]!r}'


def test_status_specific_fields_are_present():
    for entry in _register()['entries']:
        status = entry['status']
        if status == 'sourced':
            assert entry.get('source_url', '').startswith('https://'), entry['path']
            assert entry.get('retrieved'), entry['path']
        if status == 'unverified_citation':
            assert entry.get('source_url', '').startswith('https://'), entry['path']
            assert entry.get('last_checked'), entry['path']
        if status in {'assumption', 'tuned_target'}:
            assert entry.get('note'), f'{entry["path"]} needs a note explaining why it is not sourced'


PUBLISHERS = ('Carta', 'PitchBook', 'Correlation Ventures')
DISCLAIMERS = ('assumption', 'unverified')
ROOT = SANDBOX_PARAMS_PATH.parents[1]


def _group_status(group):
    statuses = [entry['status'] for entry in _register()['entries'] if entry['path'].split('.')[0] == group]
    return 'sourced' if statuses and all(s == 'sourced' for s in statuses) else 'not_sourced'


def test_params_source_strings_do_not_claim_unverified_publishers():
    """A params `source` may name a publisher only if the register marks the group sourced, or it says why not."""
    for group, node in PARAMS.items():
        if not isinstance(node, dict) or 'source' not in node or _group_status(group) == 'sourced':
            continue
        text = node['source']
        named = [p for p in PUBLISHERS if p in text]
        if named:
            assert any(word in text.lower() for word in DISCLAIMERS), (
                f'{group}.source names {named} but the register does not mark it sourced: {text!r}'
            )
        assert 'calibrated to' not in text.lower(), f'{group}.source claims calibration: {text!r}'


def test_shipped_copy_does_not_attribute_assumptions_to_publishers():
    """UI and engine copy must not present register assumptions as PitchBook, Carta or invented 'ANZ' benchmarks."""
    banned = ('PitchBook/Carta', 'Carta/Correlation', 'Correlation Ventures', 'ANZ discipline', 'Carta-calibrated')
    files = [
        ROOT / 'backend' / 'portfolio_sandbox.py',
        *sorted((ROOT / 'frontend' / 'src' / 'analytics-views').glob('*.ts*')),
    ]
    for path in files:
        text = path.read_text(encoding='utf-8')
        for phrase in banned:
            assert phrase not in text, f'{path.relative_to(ROOT)} still says {phrase!r}'
