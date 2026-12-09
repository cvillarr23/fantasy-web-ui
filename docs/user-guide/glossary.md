---
title: Glossary
description: What the terms behind the app's numbers mean, such as VORP, starting lineup gain and bye crunch.
sidebar_position: 20
---

The **?** buttons in the app give a one-line explanation and link here for the full one. Each heading below is a stable link target, such as `glossary#vorp`.

## VORP

Value over replacement player. It compares a player with a **replacement-level** player at the same position: roughly the best player you could pick up from free agency for nothing. A VORP of +3.0 means the player is worth about 3 points a week more than that free pickup.

- It is a **value comparison, not fantasy points**. A +3.0 VORP player does not score 3 points.
- On Waivers it is a **per-week average** over the valued weeks (usually this week and the next three).
- A **bye week counts as replacement level**, so a player on bye is never sunk by it, and a bye alone never makes him the recommended drop.
- On a waiver card, the **Value over replacement** tile is the difference between the player you add and the player you drop.
- On Analytics, a week's VORP covers that week alone. **Season VORP** (All weeks) adds up a player's weekly VORP over the weeks he was valued, and **Weeks** counts those weeks.

## Starting lineup gain

How much your **best possible starting lineup** gains, in VORP, over the valued weeks after the move. A player counts only in the weeks he would start for you; on the bench he adds nothing.

Hover or tap the number on a waiver card for the week-by-week breakdown. A week the model could not score shows a dash, not zero.

## Depth only

A pickup with a positive VORP but a starting lineup gain of **+0.0** in every scored week. He is better than the player he replaces, but he would not start for you, so your lineup score does not change. The value is cover if a starter at his position misses time.

## Position shortfall

A position where you **can't fill every required starting slot** with the players you roster, counting the league's lineup rules. A thin bench alone doesn't count. Gameday shows it as **Short at RB** (for example) and lists the depth in **Roster deficits**.

## Bye crunch

A week where NFL byes leave you **unable to fill a starting slot**, or force a replacement-level starter into it. Waivers marks pickups that cover a bye crunch with **Covers Wk N bye**.

## Projected points

The consensus projection (ESPN and Sleeper combined) for the week you are viewing. These are fantasy points, unlike VORP. A dash means no projection is available yet.

## Lineup impact

On Move review, how many **projected fantasy points** your best starting lineup gains or loses with the move, summed over the weeks shown. Each week compares the best eligible lineup from your roster before the move with the best one after it. A week with incomplete data shows a dash and is left out of the total, so missing data never counts as zero.

## Margin vs opponent

On Move review, your lineup's projected total **minus your opponent's** for that week, before and after the move. A positive margin is a projected win. The chart in each row puts both on one scale with a bold line at zero, so a move that turns a projected loss into a win crosses the line. It needs your opponent's projection from the scoreboard; a week without one shows **No data yet**.

## ESPN rank and consensus rank

**ESPN rank** (for example `RB24` in the ESPN market line) is the player's rank at his position across all ESPN leagues. **Consensus rank** ranks him by the consensus projection at his position for the viewed week; a Waivers card shows it as the player's position label (for example `WR12`), or the bare position when core has no rank for him.

## Actual points

The fantasy points a team or player has **scored so far** in the week you are viewing. A dash means nothing has been scored yet, usually because the games have not started. It is never shown as 0.0 for a game that has not been played.

On Scoreboard and Gameday, a team's **Projected** total next to it is ESPN's estimate for the whole week, not the consensus projection Waivers uses.

## Win chance

How likely a team is to win its matchup this week, as a percentage.

- While games are under way, it is **ESPN's live win probability**.
- Before kickoff, or when ESPN sends none, it is **our own estimate** from the projected totals, marked "(estimate)". It treats the projected margin as the most likely result, with a typical swing of about 25 points either way, so use it as a rough guide.
- A finished week shows the result instead.

## Strength

How a fantasy team's **points per week so far** compare with the league average, measured in standard deviations (a z score).

- **+1.00** means about one standard deviation above the league average; **0.00** is average.
- At least **+0.50** is labelled **strong**, at most **−0.50** is **weak**, and anything between is **average**.
- It counts only completed scoring weeks. Early in the season, or when the league's history can't be read, it shows **unknown**.
- It is not a win probability, and it is not NFL defense strength.

## Upcoming matchup difficulty

The **average strength of the fantasy opponents** a team faces in the next few weeks (four on Standings). It uses the same scale as [strength](#strength), labelled **hard** (at least +0.50), **average** or **easy** (at most −0.50).

Bye weeks and opponents whose strength is unknown are left out. When no upcoming opponent has a known strength, it shows **unknown**.

## Trade score

One number for how much a trade changes your team's value over the scored weeks, from your side. **Positive is good for you**; negative means you give up more than you get. The Inbox shows it on every incoming offer.

- It is built from [VORP](#vorp) and your **best possible starting lineup**, so bench players count only when they would start.
- **Score out of date** means the offer, the rosters or the week changed since it was scored. It updates at the next check, and Accept stays off until it does.
- **Score unavailable** means the offer could not be scored, for example because a player could not be matched. It is unknown, not zero.
- Score details shows the coverage, the one-week change in VORP and what the advisory shadow policy would have done. Nothing acts on that policy.

## Last checked

When the app last saw an offer in ESPN. Incoming offers are checked every two hours from 8 AM to 10 PM Central. **Refresh** reloads what the app has stored; it does not ask ESPN for new offers, so a new offer can take up to the next check to appear.

## Submission status

Where something a bot sent to ESPN stands, on **Submissions & sessions** and the Gameday Submitted moves card. Sending a change and confirming it on ESPN are tracked separately.

- **Queued**: waiting for the worker to pick it up.
- **Sending to ESPN**: the worker is sending it, retrying a short failure, or the app is checking your roster for it.
- **Done**: the change was confirmed on your ESPN roster. **Finished** is used instead for bots that have nothing on ESPN to confirm, such as the trade inbox check.
- **Refused**: ESPN or the worker turned it down, and nothing changed.
- **Check ESPN**: it was sent but not confirmed within 20 minutes, or the worker could not tell whether ESPN applied it. Look at your roster on ESPN before sending it again.
- **Held for IR move**: a waiver claim waiting for its IR move to be confirmed. It has not been sent.
- **No evidence**: a historical run imported from the old run log, which recorded only whether the bot ran.

**Attempts** counts how many times the worker tried to send it.

## Verification evidence

What the app saw on your ESPN roster the last time it checked a submission, such as whether the added player is on your roster and the dropped player is gone. **Check status** runs that check again right away.

## Backtest results

A backtest replays a past season week by week with the information the app would have had at the time, then compares our choices with simple baselines. Analytics shows one run per season.

- **Lineup vs hindsight optimal**: our weekly starting lineup's points as a percentage of the best lineup we could have set from the same roster, knowing the scores afterwards. 100% would mean a perfect lineup every week. The **naive baseline** sets one lineup from the drafted roster's preseason projections and starts it every week.
- **Points left on bench**: how many points the best possible lineup would have added in each week. Shorter bars are better.
- **Waiver moves vs no moves**: points our waiver pickups added over keeping the drafted roster all season. **Cumulative advantage** is the running total.
- **Draft vs pure ADP**: the season points of our drafted roster compared with a roster drafted by average draft position (ADP) alone.
