"""Unit tests for scripts/check_bundle_budget.py."""

from __future__ import annotations

import random
from pathlib import Path

from scripts.check_bundle_budget import check_budget


def _write_asset(directory: Path, name: str, content: bytes) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / name).write_bytes(content)


def test_bundle_budget_passes_under_limit(tmp_path: Path) -> None:
    _write_asset(tmp_path, 'index-abc.js', b'console.log("hello");' * 50)
    _write_asset(tmp_path, 'index-abc.css', b'body { color: black; }' * 20)
    _write_asset(tmp_path, 'figure-abc.js', b'export const chart = 1;' * 30)
    problems, stats = check_budget(tmp_path, total_budget=5_000, core_budget=5_000, max_asset_budget=3_000)
    assert problems == []
    assert stats['total_gz'] > 0
    assert stats['core_gz'] == stats['total_gz']


def test_bundle_budget_fails_when_exceeded(tmp_path: Path) -> None:
    data = random.Random(1).randbytes(4_000)
    _write_asset(tmp_path, 'index-abc.js', data)
    problems, stats = check_budget(tmp_path, total_budget=1_000, core_budget=1_000, max_asset_budget=500)
    assert len(problems) == 3
    assert stats['max_gz'] > 500
