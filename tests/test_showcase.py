import json
import re

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.analytics_contracts import ShowcaseSource
from backend.main import create_app
from backend.showcase import (
    ICEHOUSE_LISTED_IDS,
    SHOWCASE_IDS,
    _format_source,
    showcase_payload,
    validate_https_url,
)


def test_showcase_set_is_settled_ten_with_proof_backed_events():
    payload = showcase_payload()
    assert payload['tier'] == 'ai_checked'
    companies = payload['companies']
    assert len(companies) == 10
    assert {c['company_id'] for c in companies} == SHOWCASE_IDS
    assert 'sharesies' not in SHOWCASE_IDS
    assert 'discovery_sharesies' not in SHOWCASE_IDS
    assert 'discovery_dawnaerospace' not in SHOWCASE_IDS

    for company in companies:
        events = company['events']
        assert len(events) >= 2, company['company_id']
        seen_keys = set()
        for event in events:
            key = (event['date_value'], event['source']['url'])
            assert key not in seen_keys, f'Duplicate event {key} in {company["company_id"]}'
            seen_keys.add(key)
            assert event['source']['url'].startswith('https://')
        dated_proof = {e['date_value'] for e in events if e['date_value'] and e['source']['has_proof']}
        if company['closure_case']:
            assert company['company_id'] == 'public_supie'
            assert len(dated_proof) >= 1
        else:
            assert len(dated_proof) >= 2, f'{company["company_id"]} has fewer than 2 distinct dated proof-backed events'


def test_showcase_contains_no_verdicts_or_reserve_signals():
    raw = json.dumps(showcase_payload())
    assert not re.search(r'\b(FOLLOW-ON|WATCHLIST|HOLD)\b', raw)


def test_icehouse_is_named_only_where_its_own_portfolio_lists_the_company():
    companies = {c['company_id']: json.dumps(c) for c in showcase_payload()['companies']}
    named = {company_id for company_id, raw in companies.items() if 'icehouse' in raw.lower()}
    assert named <= ICEHOUSE_LISTED_IDS
    assert 'public_supie' not in named


def test_showcase_api_endpoint_serves_payload():
    client = TestClient(create_app())
    response = client.get('/api/views/showcase')
    assert response.status_code == 200
    body = response.json()
    assert body['tier'] == 'ai_checked'
    assert len(body['companies']) == 10


@pytest.mark.parametrize(
    'bad_url',
    [
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'http://example.com/article',
        '',
    ],
)
def test_showcase_rejects_non_https_source_urls(bad_url: str) -> None:
    with pytest.raises((ValueError, ValidationError)):
        validate_https_url(bad_url)
    with pytest.raises((ValueError, ValidationError)):
        _format_source('s1', {'s1': {'title': 'Bad', 'url': bad_url}}, {})
    with pytest.raises(ValidationError):
        ShowcaseSource(
            source_id='s1',
            title='Bad',
            publisher='Test',
            url=bad_url,  # type: ignore[arg-type]
            kind='source',
            has_proof=False,
        )
