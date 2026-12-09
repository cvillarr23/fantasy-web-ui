---
title: Move overview
description: Review the roster impact of a waiver claim or trade before you send it.
sidebar_position: 6
---

Route: `/moves/review`. Reached from **Review move** on Waivers or from the trade builder. It has no sidebar entry.

## What does it show?

- **Summary pills**: the move (Add and Drop, or Receive and Send), the weeks compared, the projected change in points, any week the move flips to a projected win, and when the comparison was last checked.
- **Your move**: the player you add, and your roster as a lineup to **pick the drop from** (or **Nobody** to use an open spot). The player the new one replaces is marked, with a note of the slot the new player starts in. Cards show status badges, VORP, the ESPN market line and projected points; a dash means no projection yet.
- **Projected change** with the **Review and submit ESPN claim** button beside it.
- **Projected lineup impact**: per week, your opponent, both lineups' projected totals, the change, and the [margin vs your opponent](glossary.md#margin-vs-opponent) before and after. Open a week to see which starters change.
- **Warnings and assumptions**, such as a questionable player or a week with no projections yet.
- A **Show rest of season** switch extends the comparison to week 18.

With no move selected, the page asks you to choose one from Waivers or the trade builder.

## Which endpoints does it call?

| Endpoint | Purpose |
|---|---|
| `POST /v1/roster/move-preview` | Compare eligible lineups before and after (up to 90 s) |
| `GET /v1/matchup/roster` | Your players' projections and ESPN market lines for the cards |
| `GET /v1/matchup/scoreboard` | Each week's opponent and projected total |
| `POST /v1/trigger/waiver` | Queue the claim (waiver moves only) |

## What actions can it take?

| Action | Confirmation | Effect |
|---|---|---|
| Review a waiver | **Confirm live waiver claim** dialog | Queues the claim for ESPN |
| Dry run | **Confirm waiver dry run** dialog | Worker simulates the claim without submitting |

Before the dialog opens, the page re-checks the latest roster. Only the exact roster scope and proposal you reviewed can be confirmed. A waiver supports one addition and at most one drop.

When it is opened from **Review add** on an IR-then-add card on Waivers, the link carries the IR move's tracking id (`after=`). The claim is then add-only and is sent with that id, so the gateway holds it until ESPN confirms the IR move and cancels it if the move fails.
