"""Unit tests for scripts/check_release_ready.py (VEE-027)."""

from __future__ import annotations

from scripts.check_release_ready import check_release_ready

GOOD_SHA = '4df660c1234567890abcdef1234567890abcdef1'
GOOD_CHANGELOG = """# Changelog

## 21 December 2026 · v0.9.3 · Pre-freeze honesty fixes

- Release notes.

## 20 December 2026 · v0.9.1 · Showcase dossiers (CI red; superseded by v0.9.2)

- Old notes.
"""


def _runs(sha: str = GOOD_SHA, status: str = 'completed', conclusion: str = 'success') -> dict:
    return {'workflow_runs': [{'head_sha': sha, 'status': status, 'conclusion': conclusion}]}


def test_release_guard_accepts_green_sha_with_dated_changelog() -> None:
    problems = check_release_ready(
        sha=GOOD_SHA,
        version='v0.9.3',
        changelog_text=GOOD_CHANGELOG,
        runs_payload=_runs(),
        existing_tags={'v0.9.2'},
    )
    assert problems == []


def test_release_guard_rejects_red_missing_or_pending_checks_run() -> None:
    assert any(
        'green checks.yml' in p
        for p in check_release_ready(
            sha=GOOD_SHA,
            version='v0.9.3',
            changelog_text=GOOD_CHANGELOG,
            runs_payload=_runs(conclusion='failure'),
        )
    )
    assert any(
        'green checks.yml' in p
        for p in check_release_ready(
            sha=GOOD_SHA,
            version='v0.9.3',
            changelog_text=GOOD_CHANGELOG,
            runs_payload=_runs(status='in_progress'),
        )
    )
    assert any(
        'green checks.yml' in p
        for p in check_release_ready(
            sha=GOOD_SHA,
            version='v0.9.3',
            changelog_text=GOOD_CHANGELOG,
            runs_payload={'workflow_runs': []},
        )
    )


def test_release_guard_rejects_missing_or_superseded_changelog_and_bad_inputs() -> None:
    assert any(
        'no dated section' in p
        for p in check_release_ready(
            sha=GOOD_SHA,
            version='v0.9.4',
            changelog_text=GOOD_CHANGELOG,
            runs_payload=_runs(),
        )
    )
    assert any(
        'CI red or superseded' in p
        for p in check_release_ready(
            sha=GOOD_SHA,
            version='v0.9.1',
            changelog_text=GOOD_CHANGELOG,
            runs_payload=_runs(),
        )
    )
    assert any(
        'already exists' in p
        for p in check_release_ready(
            sha=GOOD_SHA,
            version='v0.9.3',
            changelog_text=GOOD_CHANGELOG,
            runs_payload=_runs(),
            existing_tags={'v0.9.3'},
        )
    )
    problems = check_release_ready(
        sha='not-a-sha',
        version='0.9.3',
        changelog_text=GOOD_CHANGELOG,
        runs_payload=_runs(),
    )
    assert any('Invalid commit SHA' in p for p in problems)
    assert any('Invalid version tag' in p for p in problems)
