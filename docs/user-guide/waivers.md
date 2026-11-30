---
title: Waivers
description: Ranked waiver pickups, add-only claims for open slots, IR chains and a browsable free-agent pool.
sidebar_position: 5
---

Route: `/waivers`. Recommendations refresh every 60 seconds.

![Waivers](../screenshots/waivers-desktop.png)

## What does it show?

- A header with the week and the weeks values average over, and **summary pills** that jump to their section: waiver upgrades, open roster slots, suggested IR moves and any **bye crunch** week. While loading a pill says "…", and after a failed load it says "Upgrades unavailable" rather than a count.
- **Waiver upgrades**, best first. Each card shows:
  - **Add to your roster** and **Drop from your roster** (or **Move to IR**), with each player's position (ranked by the consensus projection when core has a rank, for example `WR12`), injury and bye badges, projected points for the viewed week, VORP per week and ESPN's market line. Select a name to open the player card with **Summary**, **News** and **Stats**.
  - Two tiles. **Value over replacement** is the per-week [VORP](./glossary.md#vorp) difference. **Starting lineup gain** is the [lineup change](./glossary.md#starting-lineup-gain) over the valued weeks; hover or tap it for the week-by-week breakdown.
  - Notes that explain the numbers: **Depth only** when VORP is up but the lineup never changes, **Won't help in week N** when the add is Out, on IR or on bye this week, and **Covers week N** for a bye fill-in.
- **Bye fill-ins**, marked **Covers Wk N bye**, for weeks where NFL byes leave your lineup short. A fill-in can be a below-replacement player, because any healthy starter beats an empty slot. They are suggestions only; the automatic waiver job never claims them.
- **Add-only pickups** when your roster has open non-IR slots, marked **Fills open slot**.
- **Suggested IR moves**, each with a **Move to IR** button.
- A collapsed **Browse free agents** panel: search, filter by position, and sort by **Projected** or **VORP** (the whole pool) or by the ESPN columns (the page shown). On phones the table becomes one card per player.
- A collapsed **League position depth** grid.

If a refresh fails, the last list stays on screen, dimmed, under an error with **Retry**. A first load that fails shows the error instead of "No waiver upgrades".

Each **?** gives a one-line explanation and links to the [glossary](./glossary.md).

## Which endpoints does it call?

| Endpoint | Purpose |
|---|---|
| `GET /v1/waiver/recommendations` | Ranked recommendations, open roster and IR slots, IR moves |
| `GET /v1/waiver/free-agents` | Browse free agents (fetched only when the table is opened) |
| `GET /v1/roster/deficits` | Position depth grid |
| `GET /v1/players/{id}/summary` | Player card, when a name is selected |
| `POST /v1/trigger/lineup` | IR moves, after confirmation |

## What actions can it take?

| Action | Confirmation | Effect |
|---|---|---|
| **Review move** | Opens [Move overview](./move-overview.md) | No write yet |
| **Move *player* to IR** (IR moves and IR-then-add cards) | Confirmation dialog | Queues a live IR move through the lineup trigger, the same one the Lineup page uses |
| **Review add** (IR-then-add, after the IR move is queued) | Opens Move overview with no drop | The claim is held until ESPN confirms the IR move, and cancelled if it fails |
| **Add to open slot** (Browse free agents, only with an open roster slot) | Opens Move overview with no drop | No write yet |
| **Claim with drop** (Browse free agents) | Opens Move overview with the suggested drop selected; change it there | No write yet |
| Quick links | None | Jump to Lineup or Trades with the same week |

The claim itself is submitted from Move overview, behind a confirmation dialog with a dry-run option.
