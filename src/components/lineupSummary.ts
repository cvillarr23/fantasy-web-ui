import type { LineupRosterResponse, RosterDeficitsResponse } from '../api/types'
import { HEALTHY_STATUSES } from './player/InjuryBadge'

// compute_roster_deficits only returns these four, in the order the page lists them.
export const DEFICIT_POSITIONS = ['QB', 'RB', 'WR', 'TE'] as const

export interface PositionShortfall {
  position: string
  short: number
}

export function injuredStarterCount(roster: LineupRosterResponse): number {
  return roster.starters.filter((line) => line.injury_status && !HEALTHY_STATUSES.has(line.injury_status)).length
}

/** The positions where `teamId` can't fill its required starting slots. */
export function positionShortfalls(deficits: RosterDeficitsResponse, teamId: string): PositionShortfall[] {
  const positions = deficits.teams[teamId] ?? {}
  return DEFICIT_POSITIONS.flatMap((position) => {
    const short = positions[position]?.deficit ?? 0
    return short > 0 ? [{ position, short }] : []
  })
}

/** Rostered players who can't play in the viewed week, by reason. */
export interface Unavailable {
  out: number
  ir: number
  bye: number
}

// Questionable and doubtful players may still play, so only these count as out.
const OUT_STATUSES = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION'])

/** For the deficit tiles: per position, how many rostered players are on IR, out or on a bye
 * in `week`. Core's shortfall counts rostered players only, so this explains a thin position
 * without changing it. Each player is counted once: IR first, then bye, then out. */
export function unavailableByPosition(roster: LineupRosterResponse, week: number): Record<string, Unavailable> {
  const result: Record<string, Unavailable> = {}
  for (const line of [...roster.starters, ...roster.bench]) {
    if (!(DEFICIT_POSITIONS as readonly string[]).includes(line.position)) continue
    const entry = result[line.position] ??= { out: 0, ir: 0, bye: 0 }
    if (line.slot === 'IR') entry.ir += 1
    else if (line.bye_week === week) entry.bye += 1
    else if (line.injury_status && OUT_STATUSES.has(line.injury_status.toUpperCase())) entry.out += 1
  }
  return result
}

/** "1 out · 1 IR · 1 on bye this week", or null when everyone can play. */
export function unavailableText(entry: Unavailable | undefined): string | null {
  if (!entry) return null
  const parts = [
    entry.out ? `${entry.out} out` : null,
    entry.ir ? `${entry.ir} IR` : null,
    entry.bye ? `${entry.bye} on bye` : null,
  ].filter(Boolean)
  return parts.length ? `${parts.join(' · ')} this week` : null
}
