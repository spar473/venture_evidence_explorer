## Summary

<!-- What changed and why? -->

## Data-tier & honesty check

- [ ] Real companies appear as sourced facts only (no verdicts, probabilities, `FOLLOW-ON`, or `HOLD` signals).
- [ ] Every simulated figure or chart carries a `SIMULATED` badge; no synthetic metric is presented as predictive skill.
- [ ] Every new or changed fact has a dated public source (and witness status noted).
- [ ] No private, confidential, or unapproved third-party data is included.

## Testing

<!-- List the commands you ran and their exact outcomes. -->

- [ ] Python tests and lint: `.venv/Scripts/python.exe -m pytest -q`, `ruff check`, `ruff format --check`
- [ ] Frontend checks: `npm run typecheck`, `npm run format:check`, `npm run build` (`--prefix frontend`)
- [ ] Browser tests (when UI changed): `npx playwright test e2e/analytics-views.spec.ts`
- [ ] Scorer parity (when engine changed): `npm test` (`--prefix frontend`)
