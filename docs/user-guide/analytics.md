---
title: Analytics
description: Browse season VORP and review backtest results.
sidebar_position: 14
---

Route: `/analytics`. Read-only. VORP is a value comparison and is never labeled as fantasy points.

The header summarizes the page: how many players are valued for the selection, the player with the highest VORP (the pill jumps to his row), and the newest backtest's lineup percent of optimal (the pill opens Backtest results). A segmented control switches between the two sections.

| Section | Shows | Endpoint |
|---|---|---|
| VORP Browser | Players for a week, or season totals for All weeks, filterable by position | `GET /v1/stats/vorp` |
| Backtest results | Lineup, waiver and draft choices compared with baselines for a chosen season | `GET /v1/backtest/results`, `GET /v1/backtest/results/<season>` |

## VORP Browser

- **Week** follows the league's current week unless the URL sets `?week=`. **All weeks** adds up each player's weekly VORP into **Season VORP**, and **Weeks** counts the weeks with a score.
- Click a column header (Projected, Actual or VORP; Weeks or Season VORP for All weeks) to sort by it, highest first. Click it again for lowest first. Unknown values always sort last. On a phone, the cards have a **Sort** control instead.
- The list shows 50 players at a time, with Previous and Next.
- If some weeks fail to load for All weeks, a warning names them and the totals leave them out until **Retry** succeeds. A week that returns the endpoint's limit of 1000 players is cut off at the lowest VORP, and the page says so.
- A dash means unknown, never zero: **Actual** for a week that hasn't been played, **Projected** with no projection, and **Team** when core has no NFL team for the player.
- The **?** buttons next to Projected, Actual and VORP explain each value and link to the [glossary](./glossary.md).

## Backtest results

Summary tiles show the lineup's percent of the hindsight-optimal lineup, waiver points per week over keeping the drafted roster, and draft season points over a pure-ADP draft. Each chart card has a picker:

- **Weekly lineup**: percent of optimal (the default), points left on bench, weekly spread, or raw points.
- **Waiver moves**: cumulative advantage (the default) or raw points.
- **Draft**: season points of our roster and a pure-ADP roster.

See [Backtest results](./glossary.md#backtest-results) in the glossary for how each baseline is built.
