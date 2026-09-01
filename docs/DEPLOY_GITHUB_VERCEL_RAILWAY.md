# Deploying to GitHub, Vercel, and Railway

This is a real, tested path from this repository to a live URL. Follow it
in order, each stage depends on the one before it.

**Architecture you're deploying:**
- **Railway**: Postgres database + backend API (Node/Express) + two scheduled cron jobs
- **Vercel**: the frontend (React/Vite), the four portals, talking to the Railway API
- **GitHub**: hosts the source, both Railway and Vercel deploy from it automatically on push

---

## 1. GitHub, push the code

```bash
cd ggc-platform
git init
git add .
git commit -m "Initial commit: GGC National Gaming Regulatory Platform"
```

Create a new repository on github.com (don't initialize it with a README,
you already have one), then:

```bash
git remote add origin https://github.com/<your-username>/<repo-name>.git
git branch -M main
git push -u origin main
```

The `.gitignore` already excludes `node_modules/`, `dist/`, and `.env`
files, so no secrets or build artifacts get committed.

---

## 2. Railway, database + backend

### 2.1 Create the project and database

1. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo** → select your repo.
2. Railway will try to detect a service automatically; **delete that first
   auto-created service**, you'll add the two services below explicitly,
   since this is a monorepo with `backend/` and `frontend/` as separate
   folders.
3. In the project, click **+ New** → **Database** → **Add PostgreSQL**.
   Railway provisions it and gives it a `DATABASE_URL` automatically,
   you don't set this by hand.

### 2.2 Load the schema, migrations, and seed data

Once the Postgres service is running, open its **Data** tab (or use the
`railway connect postgres` CLI command) and run, in order:
1. `database/schema.sql`
2. `database/migrations/002_responsible_gambling.sql`
3. `database/migrations/003_seed_permissions.sql`, this is not optional,
   it defines every role's actual permissions. Skip it and every
   `requirePermission()` check in the API fails for every user, including
   the CEO, the platform is unusable until this runs.
4. `database/migrations/004_evidence_files.sql`
5. `database/migrations/005_demo_flag.sql`
6. `database/seed.sql`, this creates one real login per official role
   (CEO, Commissioner, Licensing Officer, Compliance Analyst, Finance,
   Audit, ICT Administrator, Field Inspector, Operator Admin) for the
   Quick Demo login on the sign-in page, plus a few sample licensed
   operators. Every seeded account shares the password `GgcDemo2026!`
   and is flagged `is_demo = true` in the database, visible at a glance
   to anyone reviewing the users table. This file depends on step 3
   already having run, it assigns users to roles but doesn't define what
   those roles can do. Delete or deactivate these demo accounts (the
   Admin page you'll reach with the ICT Administrator login makes this a
   two-click action) before this goes live for real.

Or from your machine, with the Railway CLI installed (`npm i -g @railway/cli`, then `railway login`):
```bash
railway link          # select your project
railway run psql $DATABASE_URL -f database/schema.sql
railway run psql $DATABASE_URL -f database/migrations/002_responsible_gambling.sql
railway run psql $DATABASE_URL -f database/migrations/003_seed_permissions.sql
railway run psql $DATABASE_URL -f database/migrations/004_evidence_files.sql
railway run psql $DATABASE_URL -f database/migrations/005_demo_flag.sql
railway run psql $DATABASE_URL -f database/seed.sql
```

**A note on the database URL specifically:** Railway shows you two
connection strings for the Postgres service, an internal one like
`postgresql://postgres:PASSWORD@postgres.railway.internal:5432/railway`
(only reachable from other services inside your Railway project) and a
public one (under the Postgres service's **Settings → Networking →
Public Networking**, once you generate a TCP proxy). The `railway run`
commands above work through Railway's own tunnel regardless, so you
don't need the public one for this step, but if you ever want to connect
a local GUI tool (TablePlus, pgAdmin) directly to inspect the database,
that's the public proxy connection string you'd use, not the internal
one.

### 2.3 Deploy the backend API service

1. **+ New** → **GitHub Repo** → same repo again.
2. In the new service's **Settings**:
   - **Root Directory**: `backend`
   - Railway will detect `backend/railway.json` and use Nixpacks with the
     build/start commands already defined there.
3. In the service's **Variables** tab, add:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Click "Add Reference" → select the Postgres service's `DATABASE_URL` (don't type it by hand, this keeps it in sync automatically) |
   | `PGSSL` | `true` |
   | `JWT_SECRET` | a random 64-char string (`openssl rand -hex 32`) |
   | `LICENSE_SIGNING_SECRET` | a **different** random 64-char string |
   | `PUBLIC_BASE_URL` | leave a placeholder for now (e.g. `https://placeholder.up.railway.app`), you'll come back and set this to the real Railway domain once it's assigned in step 2.4 |
   | `ALLOWED_ORIGINS` | leave a placeholder too, you'll set this to your Vercel URL after step 3 |
   | `NODE_ENV` | `production` |

4. Deploy. Railway builds and starts the service. Once it's up, go to
   **Settings → Networking → Generate Domain** to get a public URL like
   `https://ggc-platform-backend-production.up.railway.app`.
5. **Go back to Variables** and set `PUBLIC_BASE_URL` to that real domain
   (this is what gets embedded in QR codes and license verification
   links, see the `PUBLIC_BASE_URL` bug documented in `README.md`'s
   verification log for why this matters). Redeploy.

### 2.4 Deploy the two scheduled jobs

Repeat "+ New → GitHub Repo" **twice more** for the nightly jobs, both
with **Root Directory**: `backend`, but override the start command per
service:

- **Service: nightly-rollup**, Settings → Deploy → Custom Start Command: `node dist/jobs/nightlyRollup.js`
- **Service: responsible-gambling-rollup**, Custom Start Command: `node dist/jobs/responsibleGamblingRollup.js`

Both need the same `DATABASE_URL` reference as the main API service. Then
on each service, go to **Settings → Cron Schedule** and set:
- nightly-rollup: `0 1 * * *` (01:00 daily)
- responsible-gambling-rollup: `30 1 * * *` (01:30 daily, after the first)

(This mirrors the CronJob schedules already defined in `infra/k8s/20-cronjobs.yaml`
for teams that later move to Kubernetes instead.)

---

## 3. Vercel, frontend

1. Go to [vercel.com](https://vercel.com) → **Add New** → **Project** → import the same GitHub repo.
2. **Root Directory**: `frontend` (Vercel will detect the Vite framework automatically via `frontend/vercel.json`).
3. **Environment Variables** → add:

   | Variable | Value |
   |---|---|
   | `VITE_API_BASE_URL` | the Railway backend URL from step 2.3.4, e.g. `https://ggc-platform-backend-production.up.railway.app` |

4. Deploy. Vercel gives you a URL like `https://ggc-platform.vercel.app`.

---

## 4. Close the loop, CORS

Go back to the **Railway backend service** → Variables → set
`ALLOWED_ORIGINS` to your real Vercel URL (e.g.
`https://ggc-platform.vercel.app`), then redeploy the backend. Without
this step, the browser will block every API call from the frontend with
a CORS error, the backend only accepts requests from origins explicitly
listed here (see `app.ts`).

If you're also running the Operator Portal or other staff-facing routes
on a separate custom domain later, add it to the same comma-separated list.

---

## 5. Verify the live deployment

```bash
# Backend health check
curl https://<your-railway-backend-url>/health
# → {"status":"ok","service":"ggc-platform-backend"}

# Public license verification (will 404 until a real license exists,
# that's correct, it means the endpoint is live and querying the real DB)
curl https://<your-railway-backend-url>/public/verify/GGC-CAS-2026-0001
```

Then open the Vercel URL in a browser:
- `/public` should load with no login required and let you submit a
  complaint or illegal-gaming report for real, with a file attached if you
  like, check the Railway Postgres data tab afterward, both the report
  row and a `report_evidence_files` row should be there.
- `/login` works immediately if you ran `database/seed.sql` in step 2.2,
  use the Quick Demo login section, pick **ICT Administrator (system
  admin)**, and you're in with real staff permissions, no manual SQL
  required. From there, the **Admin** button in the top right of the
  Intelligence Center takes you to user management, where you can create
  real accounts for actual Commission staff and deactivate the seeded
  demo accounts once you're ready to stop using them.

If you'd rather not use the seeded accounts at all (e.g. you're deploying
straight to a real production environment and want to skip demo data
entirely), don't run `database/seed.sql`, and create your first real
admin manually instead:

```sql
-- Run against the Railway Postgres instance
INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled)
VALUES ('commission_staff', 'admin@example.gov.gh', '<argon2id hash>', 'First Admin', true, false);
-- Then grant the ICT_ADMIN role (already seeded by schema.sql) via user_roles,
-- and see database/seed.sql for exactly which permissions that role needs.
```
Generating the `password_hash`: run `node -e "require('argon2').hash('your-password').then(console.log)"`
locally with the backend's dependencies installed. MFA is required for
`commission_staff` accounts that aren't flagged `is_demo` (see
`modules/auth/routes.ts`), so complete the `/api/auth/mfa/setup` →
`/api/auth/mfa/confirm` flow immediately after this account's first login.


---

## Troubleshooting

**Build fails with a wall of `npm error [--include ...]` / `[--workspace ...]` text during `npm ci`.**
This means `package-lock.json` is missing from the folder Railway is
building. `npm ci` refuses to run without a lock file and prints its own
usage text instead of a clear error, which is what makes this failure
look confusing. Fix: make sure `backend/package-lock.json` and
`frontend/package-lock.json` are both committed to the repository, check
`git status` doesn't show them as untracked, and that `.gitignore` isn't
accidentally excluding them (it shouldn't, only `node_modules/` is
excluded). If they're missing, regenerate locally with `npm install`
inside each folder and commit the resulting lock file.

**Citizen-uploaded evidence files disappear after a redeploy.**
This is expected with the default setup, not a bug. Railway's filesystem
is ephemeral, containers restart with a clean disk on every deploy.
`backend/src/middleware/upload.ts` documents this directly in code. For
files to survive redeploys, point `UPLOAD_DIR` at a mounted Railway
volume (Railway supports persistent volumes under a service's Settings
then Volumes), or migrate to S3-compatible object storage using the
`S3_BUCKET` variable already present as a placeholder in `.env.example`.
Either is a contained change to that one file.

**A seeded demo account won't log in.**
Confirm `database/seed.sql` actually ran against this environment's
database (see 2.2 above), and that you're using the exact password
`GgcDemo2026!`. If you've since deleted or deactivated the demo accounts
(which you should, before a real launch), the Quick Demo login on the
sign-in page will correctly fail over to the client-only sample-data
mode instead, that's the fallback working as designed, not a bug.

---

## What's deliberately not automated here

- **The first admin user for a real launch.** The seeded ICT
  Administrator demo account gets you into the Admin page immediately
  for evaluation, but there's still no public "sign up as a government
  regulator" flow, and there shouldn't be. Before a real launch, create
  real named accounts through the Admin page and deactivate every seeded
  `is_demo` account, that's a deliberate manual step, not something to
  automate away.
- **Custom domains** (`gamingcommission.gov.gh`), both Vercel and
  Railway support them under their own domain settings once the
  Commission owns and can point the DNS for that domain; there's nothing
  to configure in this repo for it.
- **The staging/production approval gate** in `.github/workflows/ci-cd.yml`
  is still a placeholder, GitHub Actions builds and pushes container
  images either way, but Railway/Vercel's own git-integration deploys
  (triggered directly by a push to `main`, independent of that workflow)
  are what actually ship code in this setup. If you want the Actions
  pipeline to gate the Railway/Vercel deploys instead of them firing
  independently on every push, disable auto-deploy in each platform's
  settings and wire a deploy step into the Actions workflow using their
  CLIs (`railway up`, `vercel --prod`) with API tokens stored as GitHub secrets.
