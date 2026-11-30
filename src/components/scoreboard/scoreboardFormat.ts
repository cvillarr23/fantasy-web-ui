import type { ScoreboardMatchup, ScoreboardTeamInfo } from '../../api/types'
import { formatNumber } from '../ui/formatNumber'
import { displayWinChance, knownScore, projectedMargin } from '../matchup/matchupFormat'

/** Where a week stands. The scoreboard has no per-game status, so it comes from the selected
 * week against ESPN's current week: earlier weeks are final, later ones have not started, and
 * the current week counts as started once any team has scored. */
export type WeekStatus = 'final' | 'live' | 'upcoming'

export const weekStatusLabel: Record<WeekStatus, string> = {
  final: 'Final',
  live: 'In progress',
  upcoming: 'Not started',
}

export function weekStatus(week: number, currentWeek: number | null, matchups: ScoreboardMatchup[]): WeekStatus | null {
  if (currentWeek == null || !Number.isFinite(week)) return null
  if (week < currentWeek) return 'final'
  if (week > currentWeek) return 'upcoming'
  const scored = matchups.some((m) => knownScore(m.home?.score) != null || knownScore(m.away?.score) != null)
  return scored ? 'live' : 'upcoming'
}

export function hasTeam(matchup: ScoreboardMatchup, teamId: string): boolean {
  return matchup.home?.team_id === teamId || matchup.away?.team_id === teamId
}

/** A matchup with only one team: that team is on bye. */
export function isBye(matchup: ScoreboardMatchup): boolean {
  return !matchup.home || !matchup.away
}

/** Our matchup, pulled out to show first, and the rest with byes last. */
export function splitMatchups(matchups: ScoreboardMatchup[], teamId: string) {
  const ours = matchups.find((m) => hasTeam(m, teamId)) ?? null
  const others = matchups.filter((m) => m !== ours)
  return { ours, others: [...others.filter((m) => !isBye(m)), ...others.filter(isBye)] }
}

/** Our side first. */
export function orient(matchup: ScoreboardMatchup, teamId: string): [ScoreboardTeamInfo | null, ScoreboardTeamInfo | null] {
  return matchup.away?.team_id === teamId ? [matchup.away, matchup.home] : [matchup.home, matchup.away]
}

/** "3 playing · 5 yet to play · 1 done · 1 out", or null unless all four counts are known. */
export function starterSummary(side: ScoreboardTeamInfo): string | null {
  const { starters_playing: playing, starters_yet_to_play: yetToPlay, starters_done: done, starters_out: out } = side
  if (playing == null || yetToPlay == null || done == null || out == null) return null
  return `${playing} playing · ${yetToPlay} yet to play · ${done} done · ${out} out`
}

export type Outcome = 'Won' | 'Lost' | 'Leads'

/** A text label for who is ahead, so the result never relies on color alone. Nothing until a
 * score exists, and nothing for a tie. */
export function sideOutcome(side: ScoreboardTeamInfo, other: ScoreboardTeamInfo | null, status: WeekStatus | null): Outcome | null {
  if (!other || status == null || status === 'upcoming') return null
  const ours = knownScore(side.score)
  const theirs = knownScore(other.score)
  if (ours == null && theirs == null) return null
  const diff = (ours ?? 0) - (theirs ?? 0)
  if (diff === 0) return null
  if (status === 'final') return diff > 0 ? 'Won' : 'Lost'
  return diff > 0 ? 'Leads' : null
}

/** The win chance for `side` as a whole percent, and whether it is our estimate rather than
 * ESPN's live figure. None once the week is final. */
export function sideWinChance(side: ScoreboardTeamInfo, other: ScoreboardTeamInfo | null, status: WeekStatus | null) {
  if (!other || status === 'final') return null
  const value = displayWinChance(side, projectedMargin(side.projected, other.projected))
  return value == null ? null : { value, estimate: side.win_probability == null }
}

/** The played matchup with the smallest gap between two known scores. */
export function closestMatchup(matchups: ScoreboardMatchup[]) {
  let best: { matchup: ScoreboardMatchup; gap: number } | null = null
  for (const matchup of matchups) {
    const home = knownScore(matchup.home?.score)
    const away = knownScore(matchup.away?.score)
    if (home == null || away == null) continue
    const gap = Math.abs(home - away)
    if (!best || gap < best.gap) best = { matchup, gap }
  }
  return best
}

export type PillTone = 'good' | 'bad' | 'neutral'

/** The summary pill for our matchup: the score (or projected margin before kickoff) in words. */
export function ourMatchupPill(ours: ScoreboardMatchup | null, teamId: string, status: WeekStatus | null): { text: string; tone: PillTone } {
  if (!ours) return { text: 'Your matchup not found', tone: 'neutral' }
  const [us, them] = orient(ours, teamId)
  if (!us || !them) return { text: 'Your team is on bye', tone: 'neutral' }
  const ourScore = knownScore(us.score)
  const theirScore = knownScore(them.score)
  if (status === 'upcoming' || (ourScore == null && theirScore == null)) {
    const margin = projectedMargin(us.projected, them.projected)
    if (margin == null) return { text: 'Your matchup: not started', tone: 'neutral' }
    return { text: `Your matchup: not started · projected ${formatNumber(margin, { signed: true })}`, tone: margin > 0 ? 'good' : margin < 0 ? 'bad' : 'neutral' }
  }
  const diff = (ourScore ?? 0) - (theirScore ?? 0)
  const score = `${formatNumber(ourScore)}–${formatNumber(theirScore)}`
  const tone: PillTone = diff > 0 ? 'good' : diff < 0 ? 'bad' : 'neutral'
  if (status === 'final') return { text: `Your matchup: ${diff > 0 ? 'won' : diff < 0 ? 'lost' : 'tied'} ${score}`, tone }
  return { text: `Your matchup: ${diff > 0 ? 'leading' : diff < 0 ? 'trailing' : 'tied'} ${score}`, tone }
}
