---
name: deploy
description: Deploy OpenAIRE Literature Research to the cluster (platform-prod) — build & push the app + worker images, ensure the Scaleway secret is current, helm upgrade the chart, and verify the live site. Use when the user wants to "deploy", "ship", "push to prod", "release", "redeploy", "update the deployed app", "rebuild and deploy the images", or "roll out a new version". This is the cluster/Helm release loop, NOT the local docker-compose stack (that's the `run-local` skill).
---

# Deploy — OpenAIRE Literature Research → platform-prod

The production release loop. Builds the two images (app + worker), syncs
secrets, and `helm upgrade`s the chart onto `platform-prod` (namespace
`openaire-corpus`, host `openaire.demo.alien.club`). Full reference:
[helm/DEPLOY.md](../../../helm/DEPLOY.md).

> This deployment currently runs as a **direct Helm release** — the live
> resources carry no ArgoCD tracking annotations. `helm/DEPLOY.md` documents a
> GitOps/ArgoCD path too; only move to it if the user explicitly asks.
> **There is NO broker** (unlike the sibling BnF chart — the OpenAIRE Graph API
> is public, so the worker talks to it directly). Two images, not three.

## Fixed coordinates

| | |
|---|---|
| kube context | `platform-prod` |
| namespace | `openaire-corpus` |
| release | `openaire-corpus-prod` |
| app image | `rg.fr-par.scw.cloud/ns-data-streaming/openaire-corpus` |
| worker image | `rg.fr-par.scw.cloud/ns-data-streaming/openaire-corpus-worker` |
| Scaleway secret | `openaire-corpus-prod` (project `77c152cc-4d27-4d9b-a449-143df07bcaad`) |
| shared SSO secret | `authentik-prod` (client id/secret, reused across demos) |
| chart | `helm/openaire-corpus-chart` |
| host | `openaire.demo.alien.club` |

## Procedure

Run from the repo root (`openaire-corpus/`). Stop and report on any failure —
don't paper over it.

### 1. Pre-flight

```bash
npx tsc --noEmit          # 0 errors
npm run lint              # 0 errors
helm lint helm/openaire-corpus-chart
# chat-sdk must be published — the app Dockerfile pulls it from npm, not a tarball:
grep -q 'npm:@alien_intelligence/chat-sdk' package.json && grep -q 'registry.npmjs.org/@alien_intelligence/chat-sdk' package-lock.json \
  || echo "chat-sdk NOT wired to npm — fix before building"
# guard: no leftover git conflict markers in the chart (they are invalid YAML → helm won't parse)
! grep -rnE '^(<<<<<<<|=======|>>>>>>>)' helm/ || echo "CONFLICT MARKERS in chart — resolve before deploying"
```

### 2. Pick the version / tag

Ask the user for the new version if they didn't say. Then bump in lock-step:

- `package.json` → `version`
- `helm/openaire-corpus-chart/values.yaml` → `image.tag` (and `worker.image.tag` **only if the worker changed**)
- `helm/openaire-corpus-chart/Chart.yaml` → `version` (chart) and `appVersion` (app)

Set `TAG` to that value for the commands below. Image tags are immutable —
never reuse a tag for changed code. For an **app-only** change, bump and rebuild
only the app image and leave `worker.image.tag` as-is (the worker still rolls on
a config-checksum change, which is harmless).

### 3. Ensure the Scaleway secret is current

The chart's ExternalSecrets read one Scaleway secret (`openaire-corpus-prod`)
whose value is a JSON object keyed by property name. Only touch it if a
credential changed or a property is missing. Required properties (see
helm/DEPLOY.md § "Scaleway Secret Manager"): `ANTHROPIC_API_KEY`,
`OPENROUTER_API_KEY` (required when `config.agentProvider: openrouter` — the
current prod default, so the app refuses to boot without it), `OPENAIRE_MCP_TOKEN`,
`CLUSTER_BEARER_TOKEN`, `LANGFUSE_SECRET_KEY`, `SCW_S3_ACCESS_KEY`,
`SCW_S3_SECRET_KEY`, `RUNPOD_API_KEY`, `MISTRAL_API_KEY`. To rotate one property
without clobbering the rest, merge into the live version (never echo secret
values):

```bash
SECRET_ID=$(scw secret secret list name=openaire-corpus-prod -o json | jq -r '.[0].id')
scw secret version access secret-id=$SECRET_ID revision=latest -o json | jq -r '.data' | base64 -d \
  | jq --arg k "$SOME_KEY" '. + {SOME_PROPERTY:$k}' > secret.json
jq -r 'keys[]' secret.json   # verify names only, never values
scw secret version create secret-id=$SECRET_ID data=@secret.json
shred -u secret.json
```

### 4. Build + push the images

Two images — the app and the worker (ingest). No basePath build-arg; the app is
served at root. `worker-v2/` and `worker/` are excluded from the app build
context by `.dockerignore` (and from type-check by `tsconfig.json`) — keep them
excluded, else `next build` type-checks worker sources against deps the app
image never installs.

```bash
# app (slow — run in background, poll the log)
docker build -t rg.fr-par.scw.cloud/ns-data-streaming/openaire-corpus:$TAG .
docker push     rg.fr-par.scw.cloud/ns-data-streaming/openaire-corpus:$TAG

# worker (context = ./worker-v2, its own Dockerfile) — ONLY if the worker changed
docker build -f worker-v2/Dockerfile \
  -t rg.fr-par.scw.cloud/ns-data-streaming/openaire-corpus-worker:$TAG worker-v2
docker push rg.fr-par.scw.cloud/ns-data-streaming/openaire-corpus-worker:$TAG
```

The app build runs ~5–7 min — launch with `run_in_background: true` and poll the
log.

### 5. Helm upgrade

```bash
helm upgrade --install openaire-corpus-prod helm/openaire-corpus-chart \
  --kube-context platform-prod \
  --namespace openaire-corpus --create-namespace \
  --timeout 5m
```

Confirm the release reached `deployed` (not `failed`):

```bash
helm --kube-context platform-prod -n openaire-corpus history openaire-corpus-prod | tail -2
```

### 6. Verify

```bash
kubectl --context platform-prod -n openaire-corpus get pods                                  # all 1/1, worker restarts=0
kubectl --context platform-prod -n openaire-corpus get deploy openaire-corpus-prod \
  -o jsonpath='{.spec.template.spec.containers[*].image}{"\n"}'                               # confirm the new app tag
curl -sS -o /dev/null -w "app %{http_code}\n"  https://openaire.demo.alien.club/             # 307 → /sign-in
curl -sS -o /dev/null -w "auth %{http_code}\n" https://openaire.demo.alien.club/api/auth/get-session  # 200
```

Report: live version, pod status, site codes. If a pod isn't Ready, pull its
logs before declaring success — never report "deployed" on unverified pods.

## Gotchas (learned the hard way)

- **NEVER** `kubectl delete application` or delete the postgres StatefulSet/PVC
  on `platform-prod` — it cascades and destroys data (see platform CLAUDE.md).
- The generated Secrets (`openaire-corpus-prod-postgres`, `openaire-corpus-prod-app`)
  are `resource-policy: keep` — never delete them; they hold the Postgres
  password, `BETTER_AUTH_SECRET`, and `JOB_CALLBACK_SECRET`.
- **Worker init `no attempt`.** The `wait-for-postgres` init-container must pass
  `-U <username>` (the pod runs as uid 1000, absent from the postgres image's
  passwd). Already in the chart — keep the explicit `-U` if it resurfaces.
- **Conflict markers in the chart are invalid YAML.** A bad merge that leaves
  `<<<<<<<`/`>>>>>>>` in values.yaml makes helm fail with "could not find
  expected ':'" — the step-1 guard catches this.
- Build from **`main`** (via a `git worktree` if another branch is checked out),
  never from a stale local `main` — `git fetch` + build the actual `origin/main`.
