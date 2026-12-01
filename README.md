# Ordly UI v2 — a considered workspace

A new, isolated interactive frontend built against the revised 200-requirement catalogue. The original `../ordly-ui` folder and its browser storage are not used or modified. This is a working browser-local UI, **not a claim that all 200 product requirements are production-fulfilled**.

## Run

```sh
npm ci
npm run dev -- --strictPort
```

Open http://127.0.0.1:5174. No secret, API key or real password is required. Node.js 22.12+ is recommended. The server binds to loopback; it is not a public deployment.

```sh
npm run check       # Prettier, ESLint, unit tests, TypeScript, production build
npm run test:e2e    # Chromium interactions, mobile checks and both-theme axe scans
npm audit
python3 tools/verify_delivery.py
```

Browser tests use system Chromium when available, with `PLAYWRIGHT_CHROMIUM_EXECUTABLE` as an override. The selected browser suite is `e2e/v2.spec.ts`; copied v1 browser tests are retained for reference but are not executed against v2. Legacy pure-domain tests still run alongside new tests.

## Try the connected workflows

1. Overview shows a PM-only project report and each team member's own task summary.
2. Requirements: add a manual draft, questions and assumptions; inspect warnings; authorize a baseline. This does not agree its criteria.
3. People & capacity: submit/confirm skills and usable daily capacity, leave, external reservations and review permissions. Invitation and membership controls have reasoned guards.
4. Work: PMs review all task assignments and progress; team members see and update their assigned tasks and blockers.
5. Changes: review requirement changes and their effects before PM authorization.
6. Recovery lab is a placeholder for a future version and is not implemented.

Ctrl/Cmd+K opens navigation search; Escape closes native modal dialogs. Mobile navigation, visible keyboard focus, readable warm/dark themes and reduced motion are supported. Feature modules load on demand. Automated accessibility checks are not a certification or a substitute for user research/assistive-technology testing.

## Persistence and reversal

- Workspace: `ordly:workspace:v2`; theme: `ordly:v2:theme`.
- The old keys `ordly:workspace:v1` and `ordly:theme` are untouched. Browser tests check v1 key preservation.
- Refresh preserves compatible v2 changes. Storage errors are visibly reported; changes may remain session-only. Export before closing if a storage warning appears.
- Preview details contains a confirmed reset affecting v2 only. To revert, stop v2 and run the original application from `../ordly-ui` on its original port.
- The initial Campus Desk project, accounts, work logs and evidence placeholder are fictional example data. No seed evidence claims a real passing test. Do not enter confidential information or real credentials.

## Honest coverage and remaining dependencies

`src/v2/data/catalogue.json` contains every actual revised DOCX requirement, including source IDs and acceptance criteria. `specification.json` contains its glossary, parameters and policy tables. `verification/requirements-coverage.json` maps every FR to a route/component and explicitly classifies browser-preview, partial-model and external-service-dependent scope. This inventory is **not** a 200/200 acceptance pass.

Still required for the complete product:

- Real sign-in, credentials/recovery, anonymous invitation activation, server-enforced roles and authenticated identity. Persona switching is a test harness, not authentication. Public activation is represented but requires a signed-in local facilitator in this preview.
- Authoritative API/database persistence, file service, shared-user concurrency, durable jobs and audit protection. Frontend guards cannot provide those server guarantees.
- An actual AI provider, validated generation/repair calls and provider-backed provenance. The UI explicitly reports that generation is unavailable and retains manual continuation.
- Production planning/optimization and independent evaluation. The local deterministic calendar planner reports checked feasible/incomplete/invalid/inconclusive outcomes; it never claims optimality or a general infeasibility proof.
- Full per-date capacity/reservation calendars beyond the current project daily capacity plus leave, independent versioned traceability-link records, retained criterion-text histories and complete historical task specification objects. Some before/after specifications are retained in proposal details, not a complete versioned domain store.

The proposed policy values remain labelled as proposed. Browser evidence attachments have a clearly stated preview-only 5 MiB per-file guard; this is not an approved product requirement or production storage guarantee.

## Structure and evidence

The new application is composed from `src/v2`: shared model/store, pure state guards, local planning engine, reusable UI primitives and focused administration/scope/work/planning/insights features. `src/main.tsx` mounts only the v2 provider; copied v1 source modules remain reference code and do not mount the old provider.

`tools/verify_delivery.py` checks the revised DOCX hash, all 200 unique FR IDs, route-file bindings and the captured original source/asset hashes. Browser screenshots are `artifacts/v2-*.png`; test traces and HTML results are generated by Playwright. Generated reports are evidence only for the tested frontend paths, not backend or product acceptance.
