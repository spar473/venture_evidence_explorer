"""Minimal documentation checks: relative links resolve, anchors exist, and headline counts agree.

Run from the repository root: ``python scripts/check_docs.py``. Exits non-zero with one line per problem.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
# Current documentation. Historical archives keep their original links on purpose.
DOCS = sorted([*ROOT.glob('*.md'), *(ROOT / 'docs').glob('*.md')])
LINK = re.compile(r'(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)')
HEADING = re.compile(r'^(#{1,6})\s+(.*?)\s*#*\s*$')
EXPLICIT_ID = re.compile(r'<a\s+(?:id|name)="([^"]+)"')
# handover/ moved to a release asset; the frozen CHANGELOG history still links to it, as that section says.
HISTORICAL_PREFIXES = ('handover/',)
FACT_AUDIT = ROOT / 'docs' / 'healthtech-pilot' / 'FACT_AUDIT.md'
FACT_TOTAL = re.compile(r'^(\d+) facts, \d+ without a witness', re.MULTILINE)
FACT_MENTION = re.compile(r'\b(\d+) (?:dated )?facts\b')


def github_slug(text: str) -> str:
    text = re.sub(r'`|\*\*|__|\[([^\]]*)\]\([^)]*\)', r'\1', text).strip().lower()
    text = re.sub(r'[^\w\- ]', '', text)
    return text.replace(' ', '-')


def anchors(path: Path) -> set[str]:
    found: set[str] = set()
    counts: dict[str, int] = {}
    in_fence = False
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.lstrip().startswith('```'):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        found.update(EXPLICIT_ID.findall(line))
        match = HEADING.match(line)
        if match:
            slug = github_slug(match.group(2))
            n = counts.get(slug, 0)
            counts[slug] = n + 1
            found.add(slug if n == 0 else f'{slug}-{n}')
    return found


def check_links() -> list[str]:
    problems: list[str] = []
    cache: dict[Path, set[str]] = {}
    for doc in DOCS:
        text = doc.read_text(encoding='utf-8')
        text = re.sub(r'```.*?```', '', text, flags=re.DOTALL)
        for target in LINK.findall(text):
            if re.match(r'^[a-z][a-z0-9+.-]*:', target, re.IGNORECASE):
                continue
            path_part, _, anchor = target.partition('#')
            if path_part.startswith(HISTORICAL_PREFIXES):
                continue
            dest = (doc.parent / unquote(path_part)).resolve() if path_part else doc
            label = f'{doc.relative_to(ROOT).as_posix()}: {target}'
            if not dest.exists():
                problems.append(f'{label} -> missing file')
                continue
            if anchor and dest.suffix == '.md':
                if dest not in cache:
                    cache[dest] = anchors(dest)
                if anchor.lower() not in cache[dest]:
                    problems.append(f'{label} -> missing anchor #{anchor}')
    return problems


def check_fact_count() -> list[str]:
    match = FACT_TOTAL.search(FACT_AUDIT.read_text(encoding='utf-8'))
    if not match:
        return [f'{FACT_AUDIT.relative_to(ROOT).as_posix()}: no "N facts, M without a witness" line']
    total = int(match.group(1))
    problems = []
    for doc in DOCS:
        for line in doc.read_text(encoding='utf-8').splitlines():
            if 'FACT_AUDIT.md' not in line or 'SHOWCASE_FACT_AUDIT' in line:
                continue
            for found in FACT_MENTION.findall(line):
                if int(found) != total:
                    problems.append(
                        f'{doc.relative_to(ROOT).as_posix()}: says {found} facts next to FACT_AUDIT.md, which has {total}'
                    )
    return problems


def main() -> int:
    problems = check_links() + check_fact_count()
    for problem in problems:
        print(problem)
    if problems:
        print(f'FAIL: {len(problems)} documentation problem(s)')
        return 1
    print(f'PASS: {len(DOCS)} documents; links, anchors and fact counts agree')
    return 0


if __name__ == '__main__':
    sys.exit(main())
