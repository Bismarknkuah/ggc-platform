# Ghana Gaming Commission, National Gaming Regulatory Platform

A reference implementation of an AI-powered national gaming regulatory
platform: licensing, operator portal, real-time monitoring, an AI
compliance engine, national player self-exclusion, enforcement, public
transparency portal, financial intelligence, and executive dashboards,
all backed by a single relational data model and a tamper-evident audit
trail.

## What this is, and isn't

**This is:** a working, well-architected codebase, real database schema,
real authenticated API endpoints with role-based access control, real
business logic for every module below, that a development team or the
Commission's ICT department can run locally today, extend, and take
toward production.

**This is not:** a finished, certified, deployed government system.
A platform of this nature, handling national financial/AML data and
regulating a licensed industry, requires things no one can hand you as
a codebase:
- A legal/regulatory mandate and data-sharing agreements with the Bank
  of Ghana, GRA, the Financial Intelligence Centre, and individual banks
  / mobile money providers (each has its own API/onboarding process).
- Independent security audit and penetration testing before going live
  with real financial and personal data.
- Formal integration credentials from each licensed operator's gaming
  system.
- A hosting/procurement decision (government data center vs. cloud,
  data residency rules, disaster recovery requirements).
- Legal review of data retention, privacy (Ghana's Data Protection Act),
  and AML reporting obligations.

Every module below is functional against the schema and ready to build
on; the sections marked **"integration seam"** are exactly where those
real-world connections plug in once they exist.

## Module coverage

| # | Module | Status |
|---|--------|--------|
| 1 | Licensing Management | Full workflow: company registration → director verification → documents → AI pre-screen → human decision → license number generation → QR-signed certificate → renewals |
| 2 | Operator Portal | Branches, reports, fee payments, incidents, inspection visibility, compliance response |
| 3 | Real-Time Gaming Monitoring | Ingestion API for operator systems, partitioned high-volume transaction table, live daily summary |
| 4 | AI Compliance Engine | Rule-based detection engine (transparent, auditable) with a clean interface for a trained ML model later, see `backend/src/modules/ai/riskScoring.ts` |
| 5 | National Player Protection | Self-exclusion registry, betting limits, cooling-off, addiction reports, sub-100ms exclusion check endpoint operators must call |
| 6 | Enforcement Management | Inspection scheduling, checklists, violations, fines |
| 7 | National Gaming Intelligence Center | Live aggregate dashboard endpoint |
| 8 | Mobile Inspector App (backend) | Offline-friendly sync endpoints, GPS-tagged completion, captured digital signatures |
| 9 | Financial Intelligence | STR filing workflow, GRA tax reconciliation (calculated vs. reported GGR), **integration seam** for real bank/GRA/FIC feeds |
| 10 | Public Portal | License verification by QR/number, complaints and illegal gaming reports (with photo/PDF evidence upload), responsible gambling resources |
| 11 | Responsible Gambling AI | Full detection pipeline: nightly per-player behavioral rollup across all operators (session length, deposit velocity, net loss, multi-operator play) → rule-based flags (excessive loss, continuous play, rapid deposits, borrowing-pattern proxy, cross-operator chasing) → automatic 24h cooling-off for high-severity flags, with a compliance review queue for everything else, see `modules/ai/responsibleGambling.ts` |
| 12 | National Gaming Data Warehouse | The Postgres schema *is* the operational warehouse; for heavy analytics at national scale, point BI tools at a read-replica or export to a dedicated warehouse (see Architecture doc) |
| 13 | Executive Dashboards | Role-scoped endpoints (finance/compliance/enforcement/audit) driven by the same permission system as everything else |
| 14 | AI Decision Support | License risk scoring + operator risk scoring implemented; extend `riskScoring.ts` for tax forecasting/market growth models |
| 15 | Audit Trail | Hash-chained append-only log with a `verifyChain()` integrity checker, see Architecture doc for the public-blockchain anchoring option |

## Repository layout

```
ggc-platform/
├── database/
│   ├── schema.sql                # Full Postgres schema, all modules
│   └── migrations/002_responsible_gambling.sql
├── backend/                      # Node.js/TypeScript/Express API
│   ├── Dockerfile                # Production API image
│   ├── Dockerfile.jobs           # Nightly batch job image
│   ├── railway.json              # Railway deploy config
│   └── src/modules/<module>/routes.ts
├── frontend/                     # React/Vite frontend, all 4 portals, one app
│   ├── vercel.json               # Vercel deploy config
│   └── src/pages/{Login,IntelligenceCenter,OperatorPortal,MobileInspector,PublicPortal}.tsx
├── infra/k8s/                    # Kubernetes manifests (deployment, ingress, cronjobs)
├── .github/workflows/ci-cd.yml   # Test → build → push → (gated) deploy
├── docker-compose.yml            # Local development stack
└── docs/
    ├── ARCHITECTURE.md           # Deployment architecture, security, rollout plan
    ├── DEPLOYMENT.md             # Docker/CI/Kubernetes how-to
    └── DEPLOY_GITHUB_VERCEL_RAILWAY.md  # Step-by-step: GitHub → Railway → Vercel
```

## Frontend, how the four portals connect to the backend

The frontend is one Vite/React app (`frontend/`) with client-side routing
across all four portals, sharing a single typed API client
(`frontend/src/lib/api.ts`) so there's exactly one place that knows the
backend URL and attaches auth tokens:

- **`/public`**, no login. Verify-a-license, complaints, and illegal-gaming
  reports are genuinely wired to the live `/public/*` endpoints.
- **`/login`**, calls the real `POST /api/auth/login`, then
  `GET /api/auth/me` to discover the user's type and (for operators) their
  `operatorId`, and routes them to the right portal automatically.
- **`/intelligence-center`**, fetches `GET /api/dashboard/intelligence-center`
  on load. If the API is unreachable or the database has no data yet (a
  fresh deploy with no operators onboarded), it shows clearly-labeled demo
  figures instead of a blank screen, the header badge always says
  **LIVE** or **DEMO DATA**, never blurs the two.
- **`/operator`**, same live/demo pattern, driven by the `operatorId`
  from `/me`.
- **`/inspector`**, the QR "scan" step makes a real call to the public
  license-verification endpoint (camera-based QR decoding itself is a
  native-mobile capability this web build doesn't attempt to fake).

Run it locally against your local backend:
```bash
cd frontend
cp .env.example .env   # VITE_API_BASE_URL=http://localhost:4000 by default
npm install
npm run dev             # http://localhost:5173
```

See **`docs/DEPLOY_GITHUB_VERCEL_RAILWAY.md`** for the full path to a live
URL on GitHub + Railway + Vercel.

## Getting started (local development)

Fastest path, Docker Compose starts Postgres (schema pre-loaded) + the API together:

```bash
docker compose up --build
```

API on `http://localhost:4000` (health check: `GET /health`), DB browser (Adminer) on `http://localhost:8081`.

Without Docker:

```bash
cd backend
cp .env.example .env       # fill in real secrets
npm install
createdb ggc_platform
psql ggc_platform < ../database/schema.sql
psql ggc_platform < ../database/migrations/002_responsible_gambling.sql
psql ggc_platform < ../database/migrations/003_seed_permissions.sql
psql ggc_platform < ../database/migrations/004_evidence_files.sql
psql ggc_platform < ../database/migrations/005_demo_flag.sql
psql ggc_platform < ../database/seed.sql   # optional, see "Demo accounts" below
npm run dev                # starts on http://localhost:4000
```

Note: `003_seed_permissions.sql` is not optional even without the demo
accounts, it's what defines every role's actual permissions. Skip it and
every `requirePermission()` check fails for every user.

See `docs/DEPLOYMENT.md` for CI/CD and Kubernetes, and `docs/ARCHITECTURE.md`
for production security hardening and the phased rollout plan.

## Demo accounts and the Admin panel

`database/seed.sql` creates one real, working login per official role,
password `GgcDemo2026!` for all of them:

| Role | Email | Portal |
|---|---|---|
| Chief Executive Officer | ceo.demo@ggc.gov.gh | Intelligence Center, full access |
| Commissioner | commissioner.demo@ggc.gov.gh | Intelligence Center, oversight |
| Licensing Officer | licensing.demo@ggc.gov.gh | Intelligence Center, licensing workflow |
| Compliance Analyst | compliance.demo@ggc.gov.gh | Intelligence Center, risk queue |
| Finance Officer | finance.demo@ggc.gov.gh | Intelligence Center, tax/finance |
| Audit Officer | audit.demo@ggc.gov.gh | Intelligence Center, audit trail |
| ICT Administrator | admin.demo@ggc.gov.gh | Admin panel, user management |
| Field Inspector | inspector.demo@ggc.gov.gh | Mobile Inspector app |
| Operator Admin | operator.demo@ggc.gov.gh | Operator Portal (Demo Gaming Operator Ltd) |

The Quick Demo login on `/login` picks any of these and signs in for
real, MFA is bypassed only for accounts flagged `is_demo = true` in the
database (see `backend/src/modules/auth/routes.ts`), every real account
still requires it. If the backend isn't reachable, the same button falls
back to a client-only sample-data mode so the platform is still walkable
either way.

The **Admin panel** (`/admin`, linked from the Intelligence Center header
for anyone holding the `admin.manage_users` permission) is where the ICT
Administrator creates real named accounts and deactivates the seeded
demo ones before a real launch. See `backend/src/modules/admin/routes.ts`.

## Testing

```bash
cd backend
npm test                    # unit tests run everywhere; integration tests
                             # (audit log chain, AI risk scoring) auto-skip
                             # if DATABASE_URL isn't set, and run for real
                             # against Postgres in CI
```

What's covered today: license QR signature tamper-detection, the hash-chained
audit log (including a test that directly corrupts a row and confirms
`verifyChain()` catches it), the AI compliance engine's unusual-payout and
multi-account detections, the responsible-gambling engine's auto-intervention
logic (confirms high-severity flags trigger an automatic cooling-off while
medium-severity ones correctly wait for human review), a full end-to-end
licensing workflow test (company registration → director verification →
AI pre-screen → approval → publicly verifiable license number, plus
permission-boundary checks at each step), the nightly rollup job actually
executed against real transaction data (not just its underlying
functions, which is what caught the date bug described below), and
auth/permission gating on every route class. 33 tests total; 14 run with
no database, the rest are real Postgres integration tests that run in CI.

The honest remaining gap: no tests yet for the Operator Portal's fee/report
flows, the Mobile Inspector sync endpoints, or the Financial Intelligence
reconciliation math, all natural next additions.

**One real caveat, found by actually running this suite repeatedly against a
persisted local database rather than a fresh CI container each time:** the
audit-log test (`auditLog.test.ts`) deliberately corrupts a row to prove
`verifyChain()` detects tampering, that's the point of the test, but it
means the chain is *intentionally* left broken afterward. Re-running `npm
test` again against that same database without reloading the schema will
fail later assertions that expect a valid chain. This is a non-issue in CI
(a fresh Postgres container every run) but if you're iterating locally,
reload the schema between test runs:
```bash
dropdb ggc_platform_test && createdb ggc_platform_test
psql ggc_platform_test < ../database/schema.sql
psql ggc_platform_test < ../database/migrations/002_responsible_gambling.sql
psql ggc_platform_test < ../database/migrations/003_seed_permissions.sql
psql ggc_platform_test < ../database/migrations/004_evidence_files.sql
psql ggc_platform_test < ../database/migrations/005_demo_flag.sql
```

## Verification log

Rather than assert this works, I actually installed Postgres, loaded the
real schema, built the TypeScript with `tsc`, booted the real server, and
drove a live company → license → approval → public-verification workflow
over HTTP. That process caught **four real bugs**, now fixed:

1. **`ai_risk_score` came back as a string** (`"0.00"`) instead of a
   number, `node-postgres` returns `NUMERIC` columns as strings by
   default to avoid float precision loss on currency, but this schema
   only uses `NUMERIC` for scores/percentages, never money (money is
   always `BIGINT` pesewas). Fixed by configuring the type parser in
   `config/db.ts`. Would have silently broken any frontend doing
   arithmetic on risk scores.
2. **`gaming_transactions` had exactly one hardcoded partition** (July
   2026), any insert outside that month failed outright with "no
   partition found for row." Fixed by adding a `DEFAULT` catch-all
   partition plus a few more explicit months, with a note that
   production needs real partition automation (pg_partman or a
   scheduled job), not a hand-maintained list.
3. **Test cleanup tried to hard-delete users who'd taken audited
   actions**, and the `audit_log` foreign key correctly blocked it.
   That's actually correct production behavior, you shouldn't be able
   to delete a user and silently orphan their audit trail, so the fix
   was in the test helper (deactivate instead of delete), not the schema.
4. **`PUBLIC_BASE_URL` unset didn't crash anything**, it just silently
   generated QR codes and verification links starting with `undefined/`.
   Fixed by adding fail-fast startup validation in `index.ts` for every
   required env var, so a missing config value is a loud crash on boot,
   not a quiet defect discovered by a citizen scanning a certificate in
   the field.

After fixes: schema reloads clean with zero errors, `tsc --noEmit` is
clean, all 33 tests pass against a real Postgres instance, and the full
licensing workflow (company registration through a scannable, publicly
verifiable license) was confirmed working over real HTTP, not just
asserted.

**Frontend integration pass:** ran `npm run build` for real on both
`backend/` and `frontend/` (not just `tsc --noEmit`), booted both servers
together, and confirmed the browser-side connection actually works, a
`curl` with `Origin: http://localhost:4173` against the real API returns
the correct `Access-Control-Allow-Origin` header, and a POST to
`/public/complaints` from that origin writes a real row to Postgres. Also
ran the full login flow with the seed script's real MFA secrets (not a
mock), login → TOTP verification → `/api/auth/me` → operator-scoped data
fetch, all against live endpoints. Found and fixed one more mismatch:
`GET /api/auth/me` wasn't returning `email`/`fullName`, which the frontend
already expected, added them.

**One honest gap, found during this pass, not yet closed:** the Mobile
Inspector's QR-scan step is genuinely wired to the real license
verification endpoint, but the checklist and sign-off steps after it are
still local-only (no calls to `/api/enforcement/inspections/*` yet), the
backend endpoints for that exist and are tested, they're just not called
from this page yet.

## QA pass, bugs found and fixed

Rather than trust the previous version of this document, I re-checked its
claims directly against the code before shipping this version. Two rounds
of checking turned up real issues, including one in my own first pass.

**Round 1, confirmed by actually running things:**

1. **The zip packaging command was silently excluding `.github/`.**
   The exclusion pattern `-x "*.git*"` matches `.git` but also matches
   `.github` as a substring, so `.github/workflows/ci-cd.yml` never
   actually made it into any archive delivered before this version.
   Confirmed by packaging two test zips and diffing them, the old pattern
   produced 0 `.github` files, the corrected pattern
   `-x "*.git/*" "*.git"` produced all 3. This version's zip uses the
   corrected pattern.
2. **Confirmed, not assumed:** license approval genuinely signs the QR
   payload with the company's registered name, not its raw UUID
   (`licensing/routes.ts` joins `companies` before calling
   `buildLicenseVerificationPayload`).

**Round 1 also got something wrong, corrected in round 2:** I initially
concluded `database/migrations/003_seed_permissions.sql` didn't exist and
"fixed" references to it by pointing them at `database/seed.sql` instead.
That was a mistake, the file was real, already in the repository, and
had a more carefully-designed role/permission mapping than the `seed.sql`
I'd written (proper separation of duties: Licensing Officers review,
Directors and Commissioners approve). The two files also collided on the
same migration number, and a completely separate, no-longer-referenced
seed script (`backend/src/scripts/seed.ts`, using real MFA codes and
different demo email addresses) turned up in the same sweep.

**What round 2 actually fixed:**

3. **Renumbered the migration collision**, `003_seed_permissions.sql`
   stays canonical, the evidence-files and demo-flag migrations added
   this session became `004` and `005`.
4. **Removed the conflicting permission grants from `seed.sql`**, it now
   only creates demo accounts and sample operator data, and correctly
   depends on `003_seed_permissions.sql` for what those roles can do,
   rather than redefining it differently.
5. **Deleted the dead `backend/src/scripts/seed.ts`** and the `npm run
   seed` script pointing at it, since it created accounts under
   different emails that the Quick Demo login buttons don't call.
6. **Corrected `ARCHITECTURE.md`**, which (correctly, as it turns out)
   described Director-level approval separate from the Licensing
   Officer, my first-pass fix had wrongly flattened that into "no
   separate approval step exists." It does, in the canonical permissions
   file, and now the documentation says so accurately.
7. Updated every reference to these files across `docker-compose.yml`,
   the CI workflow, and both deployment guides to the corrected filenames
   and order.

**A fourth issue turned up in a final live pass** testing the Admin panel
and file uploads end to end against the reconciled database: submitting
a disallowed file type (e.g. a `.txt` file) to the evidence upload
correctly rejected it with a clear message, but returned **HTTP 500**
instead of **400**. Multer's file-filter error was falling through to the
generic error handler rather than being recognized as a client input
problem. Fixed by checking for `multer.MulterError` and the upload
filter's specific error message in `app.ts` before the generic handler,
confirmed with a live request: bad file type now returns 400, a valid
file upload immediately after still returns 201.

**A fifth issue, and probably the most consequential one, turned up by
actually running the nightly batch jobs** (`npm run job:nightly-rollup`)
against real seeded transaction data, rather than only unit-testing the
functions they call. `nightlyRollup.ts` filters for yesterday's
transactions correctly (`WHERE occurred_at::date = current_date - 1`),
but then computed `summary_date` as `(occurred_at - interval '1 day')::date`,
subtracting a second day on top of the filter that had already selected
yesterday. Every day's revenue and tax figures were silently landing one
day off in `daily_operator_summary`, which feeds directly into the
Intelligence Center's revenue and tax dashboards. Confirmed by inserting
real transactions dated "yesterday," running the actual job script, and
checking the stored date: before the fix it stored two days back, after
the fix (`occurred_at::date` directly, no second subtraction) it stores
the correct day. The companion job, `responsibleGamblingRollup.ts`, was
checked the same way and does not have this bug, it computes its date in
application code with a single subtraction, confirmed correct with the
same live test.

All 33 backend tests, a full `tsc --noEmit` on both backend and frontend,
and a fresh `vite build` were re-run after these fixes, see the
Verification log above for the full trail.
