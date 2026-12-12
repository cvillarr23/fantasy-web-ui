---
title: Run locally
description: Start the dev server against a local or port-forwarded core API.
sidebar_position: 4
---

:::note[Prerequisites]
- Node 22 (the Docker image uses `node:22-alpine`).
- A reachable `fantasy-core-pipeline` API: a local instance, or a port-forward to a deployed one.
:::

## How do I start the dev server?

1. Install dependencies.

   ```bash
   npm install
   ```

2. Start Vite.

   ```bash
   npm run dev
   ```

3. Open the printed URL. **Verify**: Settings loads and `GET /v1/draft/config` returns `200` in the network tab.

## How do I point at a port-forwarded API?

Vite proxies `/v1/*` to `http://localhost:8000` by default. If the API runs in Kubernetes, forward its Service to that port, or override the target.

```bash
kubectl port-forward -n <namespace> svc/fantasy-core-pipeline 8000:8000
VITE_API_PROXY_TARGET=http://localhost:8000 npm run dev
```

## Which environment variables matter?

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_PROXY_TARGET` | Dev server | API origin for the proxy; default `http://localhost:8000` |
| `TRIGGER_API_KEY` | Dev server | Injected as `X-API-Key` on write routes. Needed to submit lineups, waivers and inbox responses |
| `VITE_DEV_LEAGUE_ID`, `VITE_DEV_TEAM_ID` | `.env.local` (gitignored) | Prefill league and team on every reload; dev builds only |
| `CORE_API_UPSTREAM` | Container | Upstream for `/v1/*`. Default `fantasy-core-pipeline.default.svc.cluster.local:8000`, the Service in the `default` namespace |
| `NGINX_RESOLVER` | Container | DNS server nginx uses to resolve `CORE_API_UPSTREAM`. Default: the first `nameserver` in `/etc/resolv.conf`, which is the cluster DNS in Kubernetes |
| `GRAFANA_URL` | Container | Base URL for Grafana links on run pages. Use a plain URL with no quotes or backslashes, because nginx writes it into a JSON string. Empty by default |

:::warning
Never put `TRIGGER_API_KEY` in a `VITE_*` variable. Those are bundled into the page.
:::

## How do I build and serve the production image?

```bash
npm run build
docker build -t fantasy-web-ui .
```

CI publishes `ghcr.io/cvillarr23/fantasy-web-ui` on pushes to `master`, tagged `latest` and with the commit SHA.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Writes fail with `401` or `502` | `TRIGGER_API_KEY` missing or wrong in the dev server environment |
| Every request fails | The API isn't reachable at `VITE_API_PROXY_TARGET` |
| The container exits with `NGINX_RESOLVER is unset` | Set `NGINX_RESOLVER`, because `/etc/resolv.conf` has no nameserver |
| Pages say "No league configured yet" | Save settings, or set the `VITE_DEV_*` variables |
