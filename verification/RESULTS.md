# UI v2 verification and delivery scope

Verified on the final source after integration and layout fixes:

- `npm run check`: passed formatting, ESLint, 114 unit tests across 8 files, TypeScript and the production build.
- `npm run test:e2e`: 13 browser tests passed. Includes manual scope/baseline persistence, actor permissions, explicit schedule application, list/board filtering, blocked closure, real downloads, rejected CSV imports, keyboard navigation, mobile routing/no page overflow, actual evidence-file upload/download/revocation, and axe WCAG A/AA scans across all 13 routes in both themes.
- `npm audit`: 0 reported vulnerabilities.
- New development UI: HTTP 200 at `http://127.0.0.1:5174/overview`.
- `python3 tools/verify_delivery.py`: all 32 captured original source/asset hashes match; revised DOCX hash matches; all 200 unique FR IDs have route/component mappings.
- Representative final screenshots reviewed: `artifacts/v2-overview-paper.png`, `v2-overview-rain.png`, `v2-overview-mobile.png`, `v2-active-schedule.png`. Evidence workflow screenshot: `v2-evidence.png`.

The unit-test count includes retained baseline domain tests as well as new v2 tests. Automated accessibility checks and visual inspection are not formal usability studies or accessibility certification.

## Coverage is not fulfilment

The inventory classifies 175 requirements as browser-preview mappings, 13 as external-service-dependent, and 12 as partial-model mappings. None of these categories is a production acceptance pass. The exact per-FR scope and notes are in `requirements-coverage.json`.

Real authentication/credentials/public activation, AI-provider generation, authoritative server-side authorization/persistence/concurrency, protected evidence storage and production planning are not implemented by this frontend. Dated capacity/reservation and independent historical criterion/task/link models remain incomplete. These limits are also disclosed in the UI and README.

The original `ordly-ui` and its storage keys are preserved. The new application mounts only the v2 provider and uses separate workspace/theme keys. No production backend or external service was deployed.
