"""Check gzipped static bundle sizes against CI budgets (~10% above 22 Dec 2026 baseline)."""

from __future__ import annotations

import argparse
import gzip
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ASSETS_DIR = ROOT / 'frontend' / 'dist-static' / 'assets'

# Measured 22 Dec 2026 on dist-static (gzip level 9):
#   total JS+CSS:    273,008 bytes (266.61 kB) -> budget 300,000 bytes (~+10%)
#   core initial:    177,293 bytes (173.14 kB: index*.js + figure*.js + index*.css) -> budget 195,000 bytes (~+10%)
#   largest asset:    85,453 bytes (83.45 kB: figure*.js) -> budget 95,000 bytes (~+11%)
DEFAULT_TOTAL_GZIP_BUDGET = 300_000
DEFAULT_CORE_GZIP_BUDGET = 195_000
DEFAULT_MAX_ASSET_GZIP_BUDGET = 95_000


def _is_core_asset(name: str) -> bool:
    return (name.startswith('index-') and name.endswith(('.js', '.css'))) or (
        name.startswith('figure-') and name.endswith('.js')
    )


def measure_assets(assets_dir: Path) -> list[tuple[str, int, int]]:
    rows: list[tuple[str, int, int]] = []
    for path in sorted(assets_dir.iterdir()):
        if path.is_file() and path.suffix in ('.js', '.css'):
            raw = path.read_bytes()
            rows.append((path.name, len(raw), len(gzip.compress(raw))))
    return rows


def check_budget(
    assets_dir: Path = DEFAULT_ASSETS_DIR,
    *,
    total_budget: int = DEFAULT_TOTAL_GZIP_BUDGET,
    core_budget: int = DEFAULT_CORE_GZIP_BUDGET,
    max_asset_budget: int = DEFAULT_MAX_ASSET_GZIP_BUDGET,
) -> tuple[list[str], dict[str, int]]:
    if not assets_dir.is_dir():
        return [f'Missing build assets directory: {assets_dir}'], {}
    rows = measure_assets(assets_dir)
    if not rows:
        return [f'No .js or .css assets found in {assets_dir}'], {}
    total_gz = sum(gz for _, _, gz in rows)
    core_gz = sum(gz for name, _, gz in rows if _is_core_asset(name))
    max_name, _, max_gz = max(rows, key=lambda item: item[2])
    problems: list[str] = []
    if total_gz > total_budget:
        problems.append(f'Total JS+CSS gzip {total_gz:,} B exceeds budget {total_budget:,} B')
    if core_gz > core_budget:
        problems.append(f'Core initial gzip {core_gz:,} B exceeds budget {core_budget:,} B')
    if max_gz > max_asset_budget:
        problems.append(f'Largest asset {max_name} gzip {max_gz:,} B exceeds budget {max_asset_budget:,} B')
    return problems, {'total_gz': total_gz, 'core_gz': core_gz, 'max_gz': max_gz}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets-dir', type=Path, default=DEFAULT_ASSETS_DIR)
    parser.add_argument('--total-budget', type=int, default=DEFAULT_TOTAL_GZIP_BUDGET)
    parser.add_argument('--core-budget', type=int, default=DEFAULT_CORE_GZIP_BUDGET)
    parser.add_argument('--max-asset-budget', type=int, default=DEFAULT_MAX_ASSET_GZIP_BUDGET)
    args = parser.parse_args()

    problems, stats = check_budget(
        args.assets_dir,
        total_budget=args.total_budget,
        core_budget=args.core_budget,
        max_asset_budget=args.max_asset_budget,
    )
    if stats:
        print(
            f'Bundle gzip sizes: total={stats["total_gz"]:,} B (budget {args.total_budget:,} B), '
            f'core={stats["core_gz"]:,} B (budget {args.core_budget:,} B), '
            f'max_asset={stats["max_gz"]:,} B (budget {args.max_asset_budget:,} B)'
        )
    for problem in problems:
        print(f'FAIL: {problem}')
    if problems:
        return 1
    print('PASS: static bundle is within gzip size budgets')
    return 0


if __name__ == '__main__':
    sys.exit(main())
