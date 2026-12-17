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
