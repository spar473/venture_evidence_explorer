"""Guard script for the workflow_dispatch release workflow (VEE-027).

Refuses to tag unless:
1. ``--sha`` is a full 40-character lowercase hex commit SHA.
2. ``--version`` matches ``vX.Y.Z`` (optional ``-rcN`` suffix).
3. ``docs/CHANGELOG.md`` has a dated section heading for ``--version`` that does not say
   ``CI red`` or ``superseded``.
4. The GitHub Actions runs JSON for ``checks.yml`` contains a completed ``success`` run for ``--sha``.
5. ``--version`` is not already present in ``--existing-tags`` (when provided).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CHANGELOG = ROOT / 'docs' / 'CHANGELOG.md'
SHA_RE = re.compile(r'^[0-9a-f]{40}$')
VERSION_RE = re.compile(r'^v\d+\.\d+\.\d+(?:-rc\d+)?$')


def check_release_ready(
    *,
    sha: str,
    version: str,
    changelog_text: str,
    runs_payload: dict[str, Any],
    existing_tags: set[str] | None = None,
) -> list[str]:
    problems: list[str] = []
    if not SHA_RE.match(sha):
        problems.append(f'Invalid commit SHA (must be 40 lowercase hex chars): {sha!r}')
    if not VERSION_RE.match(version):
        problems.append(f'Invalid version tag (expected vX.Y.Z or vX.Y.Z-rcN): {version!r}')
    if existing_tags and version in existing_tags:
        problems.append(f'Version tag already exists: {version}')

    heading_re = re.compile(
        rf'^##\s+\d{{1,2}}\s+[A-Z][a-z]+\s+\d{{4}}\s+·\s+{re.escape(version)}\b(.*)$',
        re.MULTILINE,
    )
    match = heading_re.search(changelog_text)
    if not match:
        problems.append(f'CHANGELOG.md has no dated section heading for {version}')
    else:
        tail = match.group(1).lower()
        if 'ci red' in tail or 'superseded' in tail:
            problems.append(f'CHANGELOG.md section for {version} is marked CI red or superseded')

    runs = runs_payload.get('workflow_runs', [])
    if not isinstance(runs, list):
        problems.append('Workflow runs payload has invalid workflow_runs field')
        runs = []
    green = [
        run
        for run in runs
        if isinstance(run, dict)
        and run.get('head_sha') == sha
        and run.get('status') == 'completed'
        and run.get('conclusion') == 'success'
    ]
    if not green:
        problems.append(f'No completed green checks.yml run found for SHA {sha}')
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sha', required=True)
    parser.add_argument('--version', required=True)
    parser.add_argument('--changelog', type=Path, default=DEFAULT_CHANGELOG)
    parser.add_argument('--runs-json', type=Path, required=True)
    parser.add_argument('--existing-tags', type=Path, default=None)
    args = parser.parse_args()

    changelog_text = args.changelog.read_text(encoding='utf-8')
    runs_payload = json.loads(args.runs_json.read_text(encoding='utf-8'))
    existing_tags: set[str] | None = None
    if args.existing_tags is not None and args.existing_tags.exists():
        existing_tags = {
            line.strip() for line in args.existing_tags.read_text(encoding='utf-8').splitlines() if line.strip()
        }

    problems = check_release_ready(
        sha=args.sha,
        version=args.version,
        changelog_text=changelog_text,
        runs_payload=runs_payload,
        existing_tags=existing_tags,
    )
    if problems:
        for problem in problems:
            print(f'REFUSE: {problem}')
        return 1
    print(f'PASS: {args.version} at {args.sha} has a dated CHANGELOG entry and green checks.yml run')
    return 0


if __name__ == '__main__':
    sys.exit(main())
