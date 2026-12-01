---
title: Scoreboard
description: Every matchup in the league for a week, with your matchup first.
sidebar_position: 9
---

Route: `/scoreboard`. Every matchup in the league for the selected week.

![Scoreboard](../screenshots/scoreboard-desktop.png)

- **Summary pills** under the title show your matchup's score (or the projected margin before kickoff) and the closest game in the league. Each pill jumps to its section.
- **Your matchup** comes first, with your team's and your opponent's actual and projected points, the [win chance](./glossary.md#win-chance) and an **Open matchup** button that goes to the [Gameday](./gameday.md) page for that week.
- **League Matchups** lists every other matchup. **Open matchup** on a card opens it read-only on [Gameday](./gameday.md#can-i-see-another-teams-matchup), home team first. The team that is ahead is marked **Leads** (or **Won** / **Lost** once the week is final), and the line under each card names the favorite's win chance.
- A team that has not scored shows a dash, not 0.0. A team on bye gets its own card.
- When the pipeline sends starter counts, each team gets a line such as **3 playing · 5 yet to play · 1 done · 1 out**. Without them, the line is left out.
- The subtitle says whether the week is **Final**, **In progress** or **Not started**. ESPN sends no per-game status here, so this compares the selected week with the league's current week; the current week counts as started once any team has scored.

| Endpoint | Purpose |
|---|---|
| `GET /v1/matchup/scoreboard` | All matchups for the season and week |
| `GET /v1/league/current-week` | Default week, and whether the selected week is final, in progress or not started |

Read-only. There are no actions and nothing to confirm.
