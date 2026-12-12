# fantasy-web-ui

A web console for managing an ESPN fantasy football team: lineup, matchup, waivers, trades, standings, draft day and the status of the bots that act on your behalf. It is a single-page React app that talks only to the `fantasy-core-pipeline` API.

This project is unofficial and not affiliated with ESPN or Disney. It is for personal use on your own leagues. Read the [disclaimer and scope](https://github.com/cvillarr23/fantasy-project/blob/main/DISCLAIMER.md) before using it.

## Where it fits

```mermaid
flowchart LR
    You([You]) --> OP[oauth2-proxy]
    OP --> UI[fantasy-web-ui<br/>nginx + React SPA]
    UI -->|/v1/*| API[fantasy-core-pipeline API]
    API --> MQ[(RabbitMQ)]
    MQ --> W[fantasy-browser-worker]
    W --> ESPN[ESPN]
```

See the [architecture overview](https://github.com/cvillarr23/fantasy-project/blob/main/docs/overview/architecture.md) for the full system.

## Quick start

You need Node 22 and a reachable `fantasy-core-pipeline` API. The dev server proxies `/v1/*` to `http://localhost:8000`.

```bash
npm install
npm run dev
```

Open the printed URL. The Settings page loads when the API is reachable.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_PROXY_TARGET` | Dev server | API origin for the `/v1/*` proxy. Default `http://localhost:8000`. |
| `TRIGGER_API_KEY` | Dev server, container | Sent as `X-API-Key` on write routes. Never put it in a `VITE_*` variable. |
| `VITE_DEV_LEAGUE_ID`, `VITE_DEV_TEAM_ID` | `.env.local` | Prefill the league and team in dev builds. |
| `CORE_API_UPSTREAM` | Container | Upstream for `/v1/*`. Default `fantasy-core-pipeline.default.svc.cluster.local:8000`. |
| `NGINX_RESOLVER` | Container | DNS server nginx uses to resolve the upstream. Default: the first `nameserver` in `/etc/resolv.conf`. |
| `GRAFANA_URL` | Container | Base URL for Grafana links on run pages. Empty by default. |

See [Run locally](docs/developer/running-locally.md) for details and troubleshooting.

## Development

```bash
npm run lint
npx tsc -b --noEmit
npm test                  # unit tests
npx playwright install chromium   # once, before story tests
npm run test:stories
npm run build
npm run storybook         # component library on port 6006
```

CI runs the same checks on every pull request and publishes `ghcr.io/cvillarr23/fantasy-web-ui` images from `master`. See [Testing](docs/developer/testing.md).

## Documentation

| Read | For |
|---|---|
| [User guide](docs/user-guide/index.md) | What each page shows, its API endpoints and which actions need confirmation |
| [Developer guide](docs/developer/index.md) | Stack, layout, API client, state, testing and running locally |
| [Authentication](docs/auth.md) | oauth2-proxy sign-in and how write endpoints are protected |
| [Design system](docs/design-system.md) | Palette, UI conventions and shared components |

## License

[MIT](LICENSE). Third-party dependencies keep their own licenses. `npm run build` writes `dist/LICENSE.txt` and `dist/THIRD_PARTY_LICENSES.txt`; run `npm run licenses:generate` to regenerate them after dependency changes.
