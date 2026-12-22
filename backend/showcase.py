"""Read-only dossier payloads for the settled 10-company showcase set (roadmap 2.4).

Combines sourced facts from ``research/healthtech-pilot/reference-fixture.json`` and
``research/healthtech-pilot/cohort-follow-up.json`` with zero verdicts, probabilities,
or reserve signals (decision D1-A). Every fact keeps its publisher date, retrieval date,
and availability proof status (never labelled human-reviewed).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from pydantic import HttpUrl, TypeAdapter

_HTTP_URL = TypeAdapter(HttpUrl)

ROOT = Path(__file__).resolve().parents[1]
PILOT = ROOT / 'research' / 'healthtech-pilot'

# Settled 20 Dec 2026 via scripts/build_fact_audit.py:
# 9 companies with >= 2 distinct dated proof-backed events, plus Supie as verified-closure case.
# Sharesies dropped (only 1 proof-backed event across fixture and cohort follow-up).
SHOWCASE_SPEC: tuple[dict[str, Any], ...] = (
    {
        'company_id': 'public_supie',
        'fixture_id': 'supie',
        'follow_up_id': None,
        'cohort_subject_id': 'public_supie',
        'closure_case': True,
    },
    {
        'company_id': 'public_partly',
        'fixture_id': 'partly',
        'follow_up_id': 'public_partly',
        'cohort_subject_id': 'public_partly',
        'closure_case': False,
    },
    {
        'company_id': 'discovery_halter',
        'fixture_id': 'halter',
        'follow_up_id': 'discovery_halter',
        'cohort_subject_id': 'discovery_halter',
        'closure_case': False,
    },
    {
        'company_id': 'alimetry',
        'fixture_id': 'alimetry',
        'follow_up_id': None,
        'cohort_subject_id': None,
        'closure_case': False,
    },
    {
        'company_id': 'carepatron',
        'fixture_id': 'carepatron',
        'follow_up_id': 'public_carepatron',
        'cohort_subject_id': None,
        'closure_case': False,
    },
    {
        'company_id': 'firstaml',
        'fixture_id': 'firstaml',
        'follow_up_id': 'public_firstaml',
        'cohort_subject_id': None,
        'closure_case': False,
    },
    {
        'company_id': 'formus',
        'fixture_id': 'formus',
        'follow_up_id': 'discovery_formuslabs',
        'cohort_subject_id': None,
        'closure_case': False,
    },
    {
        'company_id': 'hnry',
        'fixture_id': 'hnry',
        'follow_up_id': None,
        'cohort_subject_id': None,
        'closure_case': False,
    },
    {
        'company_id': 'tracksuit',
        'fixture_id': 'tracksuit',
        'follow_up_id': None,
        'cohort_subject_id': None,
        'closure_case': False,
    },
    {
        'company_id': 'volpara',
        'fixture_id': 'volpara',
        'follow_up_id': None,
        'cohort_subject_id': None,
        'closure_case': False,
    },
)

SHOWCASE_IDS = frozenset(row['company_id'] for row in SHOWCASE_SPEC)

# Roadmap 1A rule 2: publish an Icehouse investment link only if Icehouse's own portfolio page lists the company.
# Checked 23 Dec 2026 at https://www.icehouseventures.co.nz/portfolio. Supie is not listed there.
ICEHOUSE_LISTED_IDS = frozenset({'discovery_halter', 'firstaml', 'tracksuit'})


def _published_investor(company_id: str, investor: str | None) -> str | None:
    """Withhold an Icehouse link that Icehouse does not list; the evidence file keeps the reported name."""
    if investor and 'icehouse' in investor.lower() and company_id not in ICEHOUSE_LISTED_IDS:
        return None
    return investor


def _load(name: str) -> dict[str, Any]:
    return json.loads((PILOT / name).read_text(encoding='utf-8'))


def validate_https_url(raw: Any) -> str:
    """Allow only valid https source URLs on the showcase payload."""
    if not isinstance(raw, str) or not raw:
        raise ValueError('Source URL must be a non-empty https URL')
    parsed = _HTTP_URL.validate_python(raw)
    if parsed.scheme != 'https':
        raise ValueError(f'Source URL must use https: {raw!r}')
    return str(parsed)


def _format_source(
    source_id: str,
    sources: dict[str, dict[str, Any]],
    witnesses: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    src = sources.get(source_id, {})
    proof = witnesses.get(source_id)
    return {
        'source_id': source_id,
        'title': src.get('title') or source_id,
        'publisher': src.get('publisher') or 'Unknown publisher',
        'url': validate_https_url(src.get('url')),
        'kind': src.get('kind') or 'source',
        'published_on': src.get('published_on'),
        'retrieved_on': src.get('retrieved_on'),
        'available_on': proof.get('available_on') if proof else None,
        'proof_kind': proof.get('kind') if proof else None,
        'proof_locator': proof.get('locator') if proof else None,
        'has_proof': proof is not None,
    }


def _date_sort_key(event: dict[str, Any]) -> tuple[int, str, str]:
    val = event.get('date_value')
    if not val:
        return (1, '9999-99-99', event['event_id'])
    return (0, val, event['event_id'])


def _dedupe_events(raw_events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse exact (date_value, source.url) duplicates, keeping the richer proof-backed record."""
    chosen: dict[tuple[str | None, str], dict[str, Any]] = {}
    for event in raw_events:
        key = (event['date_value'], event['source']['url'])
        existing = chosen.get(key)
        if existing is None:
            chosen[key] = event
            continue
        new_score = (
            1 if event['source']['has_proof'] else 0,
            1 if event.get('origin') == 'follow_up' else 0,
            1 if event.get('round_label') else 0,
            len(event.get('claim') or ''),
        )
        old_score = (
            1 if existing['source']['has_proof'] else 0,
            1 if existing.get('origin') == 'follow_up' else 0,
            1 if existing.get('round_label') else 0,
            len(existing.get('claim') or ''),
        )
        if new_score > old_score:
            chosen[key] = event
    return sorted(chosen.values(), key=_date_sort_key)


AUTHOR_REVIEW_NOTE = (
    'Independent human review is pending. The author re-opened these sources on 20 Dec 2026 '
    '(author review, not independent; see the showcase fact audit).'
)


def _open_questions(company: dict[str, Any], events: list[dict[str, Any]]) -> list[str]:
    """Date-free open questions. Questions naming dated events are built in the view so playback can hide them."""
    questions: list[str] = [AUTHOR_REVIEW_NOTE]
    undated = [e for e in events if not e['date_value']]
    if undated:
        questions.append(
            f'{len(undated)} {"event has" if len(undated) == 1 else "events have"} no confirmed event date yet.'
        )
    if company.get('cohort_subject_id') is None:
        questions.append('Outside the strict entry-snapshot cohort; comparable-peer scoring is not computed here.')
    entry_basis = (company.get('entry_basis') or '').strip()
    if any(word in entry_basis.lower() for word in ('unverified', 'unknown', 'undisclosed', 'open', 'subsequent')):
        questions.append(entry_basis)
    return questions


def showcase_payload() -> dict[str, Any]:
    fixture = _load('reference-fixture.json')
    follow_up = _load('cohort-follow-up.json')

    fixture_companies = {row['company_id']: row for row in fixture['companies']}
    sources: dict[str, dict[str, Any]] = {}
    witnesses: dict[str, dict[str, Any]] = {}
    for pack in (fixture, follow_up):
        sources.update({row['source_id']: row for row in pack['sources']})
        witnesses.update({row['source_id']: row for row in pack['witnesses']})

    fixture_events_by_id: dict[str, list[dict[str, Any]]] = {}
    for ev in fixture['events']:
        fixture_events_by_id.setdefault(ev['company_id'], []).append(ev)

    follow_events_by_id: dict[str, list[dict[str, Any]]] = {}
    for ev in follow_up['events']:
        follow_events_by_id.setdefault(ev['company_id'], []).append(ev)

    companies: list[dict[str, Any]] = []
    for spec in SHOWCASE_SPEC:
        row = fixture_companies[spec['fixture_id']]
        raw: list[dict[str, Any]] = []
        for origin, event_list in (
            ('fixture', fixture_events_by_id.get(spec['fixture_id'], [])),
            ('follow_up', follow_events_by_id.get(spec['follow_up_id'] or '', [])),
        ):
            for ev in event_list:
                date_obj = ev.get('date') or {}
                raw.append(
                    {
                        'event_id': ev['event_id'],
                        'kind': ev['kind'],
                        'date_value': date_obj.get('value'),
                        'date_precision': date_obj.get('precision'),
                        'date_basis': ev.get('date_basis'),
                        'claim': ev['claim'],
                        'passage': ev.get('passage'),
                        'round_label': ev.get('round_label'),
                        'institutional_investor': _published_investor(
                            spec['company_id'], ev.get('institutional_investor')
                        ),
                        'instrument': ev.get('instrument'),
                        'origin': origin,
                        'source': _format_source(ev['source_id'], sources, witnesses),
                    }
                )
        events = _dedupe_events(raw)
        dated = [e for e in events if e['date_value']]
        proof_backed = [e for e in events if e['source']['has_proof']]
        origin_source = _format_source(row['origin_source_id'], sources, witnesses)
        origin_source['passage'] = row.get('origin_passage')
        entry = {
            'company_id': spec['company_id'],
            'fixture_id': spec['fixture_id'],
            'follow_up_id': spec['follow_up_id'],
            'cohort_subject_id': spec['cohort_subject_id'],
            'display_name': row['display_name'],
            'sector': row['sector'],
            'aliases': row.get('aliases') or [],
            'entry_basis': row.get('entry_basis') or '',
            'closure_case': spec['closure_case'],
            'origin_source': origin_source,
            'first_dated_event': dated[0]['date_value'] if dated else None,
            'events': events,
            'stats': {
                'total_events': len(events),
                'dated_events': len(dated),
                'proof_backed_events': len(proof_backed),
                'missing_proof_events': len(events) - len(proof_backed),
            },
            'open_questions': _open_questions({**row, **spec}, events),
        }
        companies.append(entry)

    as_of = max(str(fixture.get('as_of') or ''), str(follow_up.get('as_of') or ''))
    return {
        'format_version': 1,
        'tier': 'ai_checked',
        'as_of': as_of,
        'companies': companies,
    }
