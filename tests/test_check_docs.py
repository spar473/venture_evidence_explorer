"""Unit tests for scripts/check_docs.py tracked-file discovery."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from scripts import check_docs


def _write(path: Path, text: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8', newline='\n') as handle:
        handle.write(text)
    return path


def test_discover_docs_ignores_untracked_and_nested_files(tmp_path: Path) -> None:
    subprocess.run(['git', 'init'], cwd=tmp_path, check=True, capture_output=True)
    readme = _write(tmp_path / 'README.md', '# Home\n')
    guide = _write(tmp_path / 'docs' / 'guide.md', 'See [home](../README.md).\n')
    _write(tmp_path / 'docs' / 'sub' / 'nested.md', 'See [missing](nope.md).\n')
    _write(tmp_path / 'UNTRACKED.md', 'See [bad](missing.md).\n')
    _write(tmp_path / 'docs' / 'untracked.md', 'See [bad](missing.md).\n')

    subprocess.run(
        ['git', 'add', 'README.md', 'docs/guide.md', 'docs/sub/nested.md'],
        cwd=tmp_path,
        check=True,
        capture_output=True,
    )

    docs = check_docs.discover_docs(tmp_path)
    assert docs == sorted([readme, guide])
    assert check_docs.check_links(docs, root=tmp_path) == []


def test_discover_docs_falls_back_when_git_unavailable(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    readme = _write(tmp_path / 'README.md', '# Home\n')
    guide = _write(tmp_path / 'docs' / 'guide.md', '# Guide\n')

    assert check_docs.discover_docs(tmp_path) == sorted([readme, guide])

    def _missing_git(*args: object, **kwargs: object) -> None:
        raise FileNotFoundError('git not found')

    monkeypatch.setattr(subprocess, 'run', _missing_git)
    assert check_docs.discover_docs(tmp_path) == sorted([readme, guide])
