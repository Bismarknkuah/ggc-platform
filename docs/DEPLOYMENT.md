# Deployment Guide

## Local development

```bash
docker compose up --build
```

This starts Postgres (with `schema.sql` + the responsible-gambling migration
auto-loaded on first boot), the API on `http://localhost:4000`, the frontend
dev server on `http://localhost:5173` (all four portals, already pointed at
the local API via `VITE_API_BASE_URL`), and Adminer (a DB browser UI) on
`http://localhost:8081`. This is for development only, production deploys
the frontend to Vercel and the backend to Railway or Kubernetes, not these
containers (see `docs/DEPLOY_GITHUB_VERCEL_RAILWAY.md`).

## CI/CD (`.github/workflows/ci-cd.yml`)

On every push/PR:
1. Spins up a real Postgres service container, loads the schema, and runs
   `tsc --noEmit` + tests against it (not mocked, regressions in real SQL
   get caught here, not in staging).
2. On `main` only, after tests pass: builds and pushes two images to
   GitHub Container Registry, `api` (the long-running service) and `jobs`
   (the nightly batch jobs, same codebase, different entrypoint).
3. **Deployment to staging is a placeholder job, deliberately.** A national
   regulatory platform that can approve licenses and issue fines should not
   auto-deploy on every merge without a human approval gate, wire the
   `deploy-staging` job to your actual cluster once the Commission's
   environments and approvers are decided. This is a policy decision, not
   something to default silently.

## Kubernetes (`infra/k8s/`)

Apply in order:

```bash
kubectl apply -f infra/k8s/00-namespace-config.yaml
# Populate 01-secrets.template.yaml via your secrets manager's k8s
# integration, never commit real values, then:
kubectl apply -f infra/k8s/01-secrets.template.yaml   # (with real values injected)
kubectl apply -f infra/k8s/10-api-deployment.yaml
kubectl apply -f infra/k8s/11-ingress.yaml
kubectl apply -f infra/k8s/20-cronjobs.yaml
```

What's in place:
- **3 replicas minimum**, rolling updates with zero downtime (`maxUnavailable: 0`),
  autoscaling to 10 replicas under load.
- **Health checks** wired to `GET /health` for both readiness and liveness.
- **Non-root containers**, read-only root filesystem, no privilege escalation.
- **TLS via cert-manager** + rate limiting at the ingress.
- **CronJobs**, not a long-running process, for the nightly rollup and
  responsible-gambling batch jobs, matches how they're actually meant to run.

## What's still a placeholder, deliberately

- The container registry owner (`ghcr.io/OWNER/...`) and hostnames
  (`gamingcommission.gov.gh`) are illustrative, swap for the Commission's
  actual domains once decided.
- Secrets are templated, not real, and must come from a real secrets
  manager in production (see `docs/ARCHITECTURE.md` section 3).
- The staging/production deploy step needs an actual cluster and an
  approval workflow decided by the Commission's ICT leadership, this
  repo gives you the manifests, not the organizational sign-off.
