import type { LeagueRow } from '../../api/dashboard'
import type { LeagueTradeContext } from '../../api/types'

/** Opponent-based strength reads as how hard the games are, not how good the team is. */
export const DIFFICULTY_WORDS = ['hard', 'average', 'easy'] as const

/** Our own matchup is the default Gameday view; any other team opens read-only. */
export function gamedayHref(week: number, teamId: string, ourTeamId: string): string {
  return teamId === ourTeamId ? `/gameday?week=${week}` : `/gameday?week=${week}&team=${encodeURIComponent(teamId)}`
}

export function standingsRowId(teamId: string): string {
  return `standings-team-${teamId}`
}

/** W-L, with ties only when there are any. */
export function formatRecord(row: Pick<LeagueRow, 'wins' | 'losses' | 'ties'>): string {
  const base = `${row.wins ?? 0}-${row.losses ?? 0}`
  return row.ties ? `${base}-${row.ties}` : base
}

export function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

/** The highest-strength team, or null when no team has a known strength. */
export function strongestTeam(rows: LeagueRow[], context: LeagueTradeContext | undefined): { row: LeagueRow; z: number } | null {
  let best: { row: LeagueRow; z: number } | null = null
  for (const row of rows) {
    const z = context?.teams[row.id]?.strength.z_score
    if (z == null || !Number.isFinite(z)) continue
    if (!best || z > best.z) best = { row, z }
  }
  return best
}

/** The word a difficulty z gets, matching StrengthChip's ±0.50 cut-offs on the rounded value. */
export function difficultyWord(z: number): string {
  const shown = Number(z.toFixed(2))
  return shown >= 0.5 ? DIFFICULTY_WORDS[0] : shown <= -0.5 ? DIFFICULTY_WORDS[2] : DIFFICULTY_WORDS[1]
}

/** "Weeks 7–10" for the horizon the difficulty covers, or null when no weeks remain. */
export function horizonLabel(context: Pick<LeagueTradeContext, 'start_week' | 'end_week'>): string | null {
  if (context.end_week < context.start_week) return null
  return context.end_week === context.start_week ? `Week ${context.start_week}` : `Weeks ${context.start_week}–${context.end_week}`
}

/** Fantasy team names to ESPN team ids, for linking player leaders to their owner's matchup. */
export function teamIdsByName(names: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(names).map(([id, name]) => [name, id]))
}
