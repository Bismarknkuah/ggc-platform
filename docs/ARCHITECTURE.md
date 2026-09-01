# Architecture, Security & Rollout Plan

## 1. High-level architecture

```
                         ┌────────────────────────┐
  Public citizens ─────► │   Public Portal (10)   │
                         └───────────┬────────────┘
                                     │
Operators (API) ───► Ingestion Edge │ HTTPS/mTLS       ┌──────────────────┐
  (bets, payouts,        (Module 3) ├──────────────────► Message Broker   │  (Kafka/Kinesis,
   jackpots)                        │                  │  recommended at  │   add once volumes
                                     │                  │  national scale) │   justify it)
                                     ▼                  └────────┬─────────┘
                         ┌────────────────────────┐              │
                         │   Core API (Express)   │◄─────────────┘
                         │  - Licensing (1)       │
                         │  - Operator Portal (2) │
                         │  - AI Engine (4/11/14) │
                         │  - Player Protection(5)│
                         │  - Enforcement (6/8)   │
                         │  - Financial Intel (9) │
                         │  - Dashboards (7/13)   │
                         └───────────┬────────────┘
                                     │
                         ┌───────────▼────────────┐
                         │   PostgreSQL (primary) │──► Read replica ──► BI / Warehouse (12)
                         │  + partitioned txn table│
                         └────────────────────────┘
                                     │
                         ┌───────────▼────────────┐
                         │  Object storage (S3)   │  documents, photos, signatures
                         └────────────────────────┘
```

Commission staff (licensing officers, compliance analysts, inspectors,
finance, audit, ICT, CEO/commissioners) and operator users authenticate
against the same core API with role-based permissions; the **permission
system is the single mechanism** that produces every module's different
"portal" experience, there is one backend, not fifteen separate systems.

## 2. Why Postgres, and when to add more

The schema in `database/schema.sql` is deliberately a single relational
database: it's auditable, transactional (critical for licensing and
fee/tax figures), and Postgres comfortably handles national-scale gaming
transaction volumes with partitioning (already set up on
`gaming_transactions`) plus a read replica for dashboards.

Add these only when real load demands them, not up front:
- **Kafka/Kinesis** in front of the `/monitoring/ingest` endpoint once
  operator transaction volume exceeds what synchronous HTTP + Postgres
  inserts can absorb comfortably (a good trigger: sustained >2–3k
  writes/sec).
- **ClickHouse/TimescaleDB** for the transaction table specifically, if
  ad-hoc analytical queries against months of raw transactions become
  slow on plain Postgres partitions.
- **Redis** in front of the player-protection exclusion check, this
  endpoint sits on every bet placed nationally, so it should be
  sub-10ms from cache, refreshed on every write to `self_exclusions`.

## 3. Security requirements before any production rollout

These are non-negotiable for a system of this sensitivity:

1. **Independent penetration test and code audit** before go-live and
   annually thereafter.
2. **Encryption at rest** for the database and object storage (KMS-backed).
3. **PII minimization**: national ID numbers and phone numbers are stored
   as one-way hashes (`national_id_hash`, `phone_hash`) throughout this
   schema, never in the clear, this is already built in, not a TODO.
4. **MFA is mandatory** for commission staff, inspectors, and operator
   admin accounts (enforced in `modules/auth/routes.ts`), extend to
   hardware keys (WebAuthn) for CEO/Commissioner accounts specifically.
5. **Secrets management**: `.env` files are for local development only;
   production must use a real secrets manager (AWS Secrets Manager,
   HashiCorp Vault, or GCP Secret Manager) and rotate the JWT and license
   signing secrets on a schedule.
6. **Network segmentation**: the operator ingestion endpoint, the public
   portal, and the internal commission-staff API should sit behind
   separate ingress rules / WAF policies, a public complaint form and
   a license-approval endpoint have very different threat models.
7. **Data Protection Act (Ghana) compliance review**, a formal legal
   sign-off on retention periods, data subject rights, and cross-border
   data flows (especially if any hosting is outside Ghana) is required
   before processing real player or director data.

## 4. The Blockchain audit trail, what's actually implemented

`backend/src/utils/auditLog.ts` implements a **hash-chained, append-only
audit log** (each entry's hash depends on the previous entry's hash) with
a `verifyChain()` function that detects any tampering with historical
records. This gives the tamper-evidence the spec asked for without the
operational cost of running a private blockchain network.

If the Commission wants public, third-party-verifiable proof (e.g. so an
international auditor or the public can verify the log wasn't altered
without trusting the Commission's own database), the natural extension,
left as `anchorToPublicChain()`, is to periodically publish just the
latest `entry_hash` as a timestamped transaction on a public chain. That
is a policy decision (which chain, how often, who pays gas) more than an
engineering one, so it's intentionally left as a hook rather than guessed at.

## 5. AI modules, what's implemented vs. what needs real data

`modules/ai/riskScoring.ts` implements:
- Transaction-level heuristics (unusual payout ratios, device-sharing
  across many players, rapid repeated betting) that fire in real time
  as transactions are ingested.
- Operator-level risk scores blending reporting variance (calculated vs.
  self-reported revenue) and open compliance flags.
- License application pre-screening based on director background-check
  status and document completeness.

This is a genuine, explainable rule engine, not a placeholder, and
many financial-crime units run exactly this kind of system in production.
What it is *not* yet is a trained machine-learning model, because that
requires labeled historical data (confirmed fraud cases, confirmed clean
operators) specific to Ghana's gaming market, which doesn't exist before
the system has been running. The `risk_flags.status` field
(open/investigating/confirmed/dismissed) is designed to become exactly
that training data once compliance analysts start reviewing flags,
after 12–18 months of operation there's enough labeled history to train
and validate a proper model behind the same function signatures.

## 6. Role permissions, a governance decision, not just a technical one

`database/migrations/003_seed_permissions.sql` maps each role (CEO,
Commissioner, Director, Licensing Officer, Compliance Analyst, Inspector,
Finance, Audit, ICT Administrator) to specific permission codes, and
`database/seed.sql` (which depends on it) assigns one demo account per
role. As shipped, there's real separation of duties on the licensing
workflow specifically: the Licensing Officer role can apply, manage, and
review an application, but not approve it, final approval requires the
Director, Commissioner, or CEO role. This mirrors a genuine four-eyes
control, not just a technical default. **It's still a reasonable starting
point, not the Commission's actual delegation of authority.** Before
go-live, the full mapping should be reviewed against the Commission's
real internal approval hierarchy (who can approve a license, who can
suspend an operator, who can authorize a fine, whether Director-level
approval is even the right threshold) and adjusted directly in that
migration file, this is legal/HR/leadership sign-off, not something the
engineering team should finalize unilaterally.

## 7. Suggested phased rollout

**Phase 0 (weeks 1–4): Foundations**
Stand up infrastructure, run the schema, onboard commission staff
accounts with MFA, legal sign-off on data handling.

**Phase 1 (months 2–3): Licensing + Public Portal**
Go live with company registration, director verification, license
issuance/QR verification, and the public verification/complaints portal.
Low risk, immediate value, no operator integration needed yet.

**Phase 2 (months 3–5): Operator Portal + Enforcement**
Onboard existing licensed operators onto the portal for reporting, fees,
and incidents; roll out the mobile inspector app for scheduled inspections.

**Phase 3 (months 5–8): Real-time monitoring + AI compliance**
Begin with 2–3 pilot operators integrating the ingestion API before
mandating it commission-wide; tune the risk engine on real data.

**Phase 4 (months 8–12): Player protection + financial intelligence**
Launch the national self-exclusion registry (requires all operators to
integrate the exclusion check, coordinate this as a hard compliance
deadline); begin STR/GRA reconciliation workflows once FIC and GRA data-
sharing agreements are signed.

**Phase 5 (ongoing): Executive dashboards, warehouse, ML uplift**
These compound in value as more real data accumulates.
