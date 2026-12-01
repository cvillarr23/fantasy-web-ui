---
title: Gameday
description: This week for your team in one place. Set your lineup beside your opponent's starters, follow the score, and stage swaps and IR moves for ESPN.
sidebar_position: 3
---

Route: `/gameday` (the default page). It replaces the old Lineup and Matchup pages. `/lineup` and `/matchup` redirect here and keep their `?week=` and `#deficits`, so old links and bookmarks still work.

![Gameday](../screenshots/gameday-desktop.png)

## What does it show?

From top to bottom:

1. **The week selector** in the header, and a subtitle naming both teams (or "bye week").
2. **Lineup check pills.** Each pill counts something that needs attention:
   - starters projected 0.0
   - suggested moves
   - injured starters
   - the positions where you're short (a [position shortfall](./glossary.md#position-shortfall))

   A count of zero hides its pill, and "No lineup issues" shows when every count is zero. Selecting a pill scrolls to the rows it counts and highlights them for a moment; the shortfall pill opens **Roster deficits**. Margin, win chance and the bye crunch aren't repeated as pills because the summary and the bye banner show them.
3. **The matchup summary.** Both teams' **Actual** and **Projected** points, the **projected margin** (your projected total minus the opponent's) and the [win chance](./glossary.md#win-chance). Each team also shows how many starters are playing, yet to play or on bye.
4. **Your lineup beside the opponent's starters.** The opponent column stays in view as you scroll. Narrower screens show one column at a time, with a **Your lineup | Opponent** switch.
5. **Live feed and games** and **Roster deficits**, both collapsed. Each of your position tiles in Roster deficits counts players rostered against starters required, and adds a line for players who can't play in the selected week, for example "1 out · 1 IR · 2 on bye this week". A position is short only when you roster fewer players than it needs. The live feed and games appear only when you have an opponent.

### Your lineup

- A **Bye-week crunch ahead** banner when, in the next few weeks, NFL byes leave a starting slot empty or force you to start a below-replacement player. It names the week and who is on bye, and links to waiver fill-ins and trades.
- **Suggested moves**, the optimizer's start/sit changes with their VORP difference and reason.
- Starters in the standard order: QB, RB, WR, TE, FLEX, D/ST, K. Bench players follow, sorted by position and then projection, and then IR.
- Each player card has the player's status badges (injury, bye, rumor), the ESPN market line (rank and % started), VORP, and **Actual** and **Projected** points. A starter projected 0.0 shows the projection in red, which usually means the player is out, inactive or on a bye.
- Under a starter, a **Suggested move** row reads like "Start Sample Backup for Sample Receiver · Proj 9.8 vs 4.1 (+5.7)" and has a **Start …** button. A suggestion that needs other starters moved can't be staged from the row and says so.
- Bench and IR show how many of the league's slots are filled (for example "Bench 6/7", "IR 1/1"), with a placeholder for every open spot. An open bench spot links to **Browse free agents** on [Waivers](./waivers.md).
- While core is tracking the week's games, a player's game line: kickoff time and opponent before the game, quarter, clock and score during it, and the result after it.

Select a player's name to open the player popover (Summary, News and Stats). It is a button, so Enter and Space work too. A **News** badge marks news from the last 24 hours. A player core can't match to its player records has a plain name, no News badge and no live game line.

### The opponent column

The opponent's starters in the same slot order, with actual and projected points and their bench in a collapsed panel. On a bye week it says so. If the matchup can't load, it shows the error with **Retry**, and your lineup keeps working.

### Live feed and games

The **live feed** lists plays and recent news for both teams' players, newest first. Filter it with **All**, **My players**, **Opponent**, **Touchdowns** or **News**. Each row shows:

- The team's initials and the player's lineup slot (for example `RB` or `BE`).
- The points the play produced, coloured by who it helps: green when it's good for you (your player gains, or the opponent's player loses points) and red when it's good for the opponent.
- **Show in lineup**, which scrolls to the player's card in your lineup or the opponent column and highlights it.

The **games panel** has one tile per NFL game with a starter from either team, with the points each side has scored in it. A tile links to [Game details](./game-details.md).

While any player in the matchup has a game in progress, the page refreshes every 30 seconds. It stops when no game is in progress or the browser tab is hidden.

## Can I see another team's matchup?

Yes, read-only. **Open matchup** on any card in [Scoreboard](./scoreboard.md)'s league list opens `/gameday?week=N&team=ID`. It shows:
- both teams' totals, starters and benches, labelled **Home** and **Away**
- the projected margin and win chance from the first team's side

It has no lineup editor, lineup checks, live feed or roster deficits, because those are about your team, and nothing on it changes a lineup. **Back to your matchup** returns to your own Gameday for the same week. Your own team id in `team` opens your normal page. A team with a bye, or an id that isn't in the league that week, gets a message instead of an error.

## How do I change my lineup?

1. Drag a bench player onto a starting slot, or select **Start …** on a suggested move.
2. Check the **Review before submitting** panel above Submit. It lists every staged swap and the starters' projected total before and after, when every projection is known. **✕ Undo** removes a swap.
3. Tick the confirmation and select **Submit lineup changes**.

Only a bench player can be dragged onto a starting slot. IR players have to be activated first. Staged swaps survive a trip to Waivers or Trades and back.

## Which endpoints does it call?

| Endpoint | Purpose |
|---|---|
| `GET /v1/matchup/roster` | Your roster for the selected week (works on a bye) |
| `GET /v1/matchup` | Both teams, with actual and projected points and live game data. A `404` means no opponent. With `team_id`, another team's matchup |
| `GET /v1/matchup/scoreboard` | Only after a `404`, to tell a bye week from a week with no games |
| `GET /v1/matchup/feed` | Plays and news for the live feed |
| `GET /v1/roster/deficits` | Roster deficits and the shortfall pill |
| `GET /v1/roster/bye-outlook` | Bye-week crunch banner (best-effort) |
| `GET /v1/league/current-week` | Default week |
| `GET /v1/live/players` | Live game lines and actual points on your cards |
| `GET /v1/news/recent` | News badges |
| `GET /v1/players/{id}/summary` | The player popover |
| `POST /v1/trigger/lineup` | Submit swaps or IR moves |

If only the feed fails, the rest of the page stays and the feed offers **Retry**.

## What actions can it take?

| Action | Confirmation | Effect |
|---|---|---|
| Stage a swap | None | Held in the page until you submit |
| **Submit lineup changes** | Checkbox, then button | Queues the staged swaps for the worker |
| IR move or activation | **Confirm** dialog | Queues a live ESPN IR change |
| **Track lineup changes** | None | Opens the submission in [Activity](./activity.md) |

:::warning
Submit is enabled only for the current week; other weeks are planning only. A queued receipt does not confirm ESPN changed. ESPN can still refuse a move, so check your roster and Activity afterward.
:::

On a phone, the page is one column with the **Your lineup | Opponent** switch:

![Gameday on a phone](../screenshots/gameday-mobile.png)
