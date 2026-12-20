# Security policy

## Supported versions

This project is a local-first research preview (`v0.9.x`). Fixes land on `main` only.

## Scope and threat model

- The local launcher (`scripts/healthtech_demo.py`) serves a read-only API bound to `127.0.0.1`. It does not require API keys, accounts, external services, or telemetry.
- The static preview deployed on GitHub Pages contains only bundled public-source evidence and synthetic Sandbox data.
- Never submit private portfolio data, credentials, or confidential documents to this repository, its issues, or pull requests.

## Reporting a vulnerability

Please do not open a public issue for security vulnerabilities.

Use GitHub's private vulnerability reporting on this repository (**Security** → **Report a vulnerability**) if enabled, or contact the maintainer via GitHub directly with:

- A short description of the issue and affected file(s) or endpoint(s).
- Steps to reproduce (minimal example, no real private data).
- Any suggested remediation, if you have one.

## Data corrections

Factual errors, dead links, or source updates are not security issues. Please use the **Evidence correction** issue template instead.
