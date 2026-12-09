import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { getVorpStats } from '../../api/client'
import type { VorpStat } from '../../api/types'

export const MAX_WEEK = 18
// One week's player pool fits under the endpoint's 1000-row cap, so a week is read once and
// sorted and paged in the browser. A response of exactly this many rows was cut off, so the
// page says so: core sorted by VORP before cutting, and the lowest-VORP players are missing.
export const ROW_LIMIT = 1000

/** Whether a week's response hit the row cap and is missing players. */
export const truncated = (rows: VorpStat[]) => rows.length >= ROW_LIMIT

/** One row of the VORP browser: a player's week, or his season total in All weeks. */
export interface VorpRow {
  /** Core's player id. */
  playerId: string
  name: string
  position: string
  team: string | null
  projected: number | null
  /** Null until the week has been scored. */
  actual: number | null
  vorp: number | null
  /** All weeks only: the weeks with a VORP score that make up the total. */
  weeks: number | null
  espn?: VorpStat['espn']
}

export type WeekSortKey = 'projected' | 'actual' | 'vorp'
export type SeasonSortKey = 'weeks' | 'vorp'
export type VorpSortKey = WeekSortKey | SeasonSortKey
export interface VorpSort {
  key: VorpSortKey
  direction: 'asc' | 'desc'
}
export const DEFAULT_SORT: VorpSort = { key: 'vorp', direction: 'desc' }

/** The positions the browser filters by; `undefined` is every position. */
export const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'] as const

export function vorpWeekQuery(season: number, week: number, position: string | undefined) {
  return queryOptions({
    queryKey: ['vorp-week', season, week, position ?? null],
    queryFn: () => getVorpStats({ season, week, position, sort: 'vorp', limit: ROW_LIMIT }),
    enabled: Number.isInteger(week) && week >= 1 && week <= MAX_WEEK,
    placeholderData: keepPreviousData,
  })
}

export function vorpSeasonQuery(season: number, position: string | undefined) {
  return queryOptions({
    queryKey: ['vorp-season', season, position ?? null],
    queryFn: () => fetchSeasonTotals(season, position),
    placeholderData: keepPreviousData,
  })
}

export interface SeasonTotals {
  rows: VorpRow[]
  /** Weeks that failed to load; the totals leave them out. */
  failedWeeks: number[]
  /** Weeks that hit the row cap; the totals miss their lowest-VORP players. */
  truncatedWeeks: number[]
}

// A season's player pool across every week exceeds the row cap, so each week is read on its
// own and summed here. allSettled (not all/catch-per-request) so one bad week doesn't erase the
// rest, but the failed weeks are reported so a short total never passes for a complete one. A
// total outage still surfaces as an error.
export async function fetchSeasonTotals(season: number, position: string | undefined): Promise<SeasonTotals> {
  const weekNumbers = Array.from({ length: MAX_WEEK }, (_, i) => i + 1)
  const results = await Promise.allSettled(
    weekNumbers.map((w) => getVorpStats({ season, week: w, position, limit: ROW_LIMIT })),
  )
  const loaded: VorpStat[][] = []
  const failedWeeks: number[] = []
  const truncatedWeeks: number[] = []
  results.forEach((result, i) => {
    if (result.status === 'rejected') failedWeeks.push(weekNumbers[i])
    else {
      loaded.push(result.value)
      if (truncated(result.value)) truncatedWeeks.push(weekNumbers[i])
    }
  })
  if (loaded.length === 0) {
    const firstFailure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    throw firstFailure?.reason
  }
  return { rows: aggregateSeasonTotals(loaded), failedWeeks, truncatedWeeks }
}

/** "Week 7", "Weeks 7 and 9", "Weeks 3, 7 and 9". */
export function weekList(weeks: number[]): string {
  if (weeks.length === 1) return `Week ${weeks[0]}`
  return `Weeks ${weeks.slice(0, -1).join(', ')} and ${weeks[weeks.length - 1]}`
}

/** Sums each player's weekly VORP. A week without a VORP score adds nothing and isn't counted,
 * so a player with no scored week has an unknown total rather than zero. */
export function aggregateSeasonTotals(weeks: VorpStat[][]): VorpRow[] {
  const totals = new Map<string, VorpRow>()
  for (const rows of weeks) {
    for (const row of rows) {
      let total = totals.get(row.player_id)
      if (!total) {
        total = {
          playerId: row.player_id, name: row.name, position: row.position, team: row.team,
          projected: null, actual: null, vorp: null, weeks: 0,
        }
        totals.set(row.player_id, total)
      }
      // The latest week names the player's current team.
      if (row.team) total.team = row.team
      if (row.vorp_score == null || !Number.isFinite(row.vorp_score)) continue
      total.vorp = (total.vorp ?? 0) + row.vorp_score
      total.weeks = (total.weeks ?? 0) + 1
    }
  }
  return [...totals.values()]
}

/** Week rows for display. Core stores 0.0 as the actual score of a week that hasn't been played,
 * so weeks after the league's current week show Actual as unknown. */
export function weekRows(stats: VorpStat[], week: number, currentWeek: number | null): VorpRow[] {
  const unplayed = currentWeek != null && week > currentWeek
  return stats.map((row) => ({
    playerId: row.player_id,
    name: row.name,
    position: row.position,
    team: row.team,
    projected: row.projected_points,
    actual: unplayed ? null : row.actual_points,
    vorp: row.vorp_score,
    weeks: null,
    espn: row.espn,
  }))
}

/** Sorts by one column. Unknown values sort last in either direction; ties keep VORP order. */
export function sortRows(rows: VorpRow[], sort: VorpSort): VorpRow[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  const value = (row: VorpRow) => {
    const v = row[sort.key]
    return v == null || !Number.isFinite(v) ? null : v
  }
  return rows
    .map((row, index) => ({ row, index, v: value(row) }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) return a.v == null ? (b.v == null ? a.index - b.index : 1) : -1
      return (a.v - b.v) * sign || a.index - b.index
    })
    .map(({ row }) => row)
}

/** The row with the highest VORP, for the summary pill. */
export function topVorp(rows: VorpRow[]): VorpRow | null {
  let best: VorpRow | null = null
  for (const row of rows) {
    if (row.vorp == null || !Number.isFinite(row.vorp)) continue
    if (!best || row.vorp > (best.vorp as number)) best = row
  }
  return best
}

export const vorpRowId = (playerId: string) => `vorp-row-${playerId}`
