import type { MovePlayer, MovePreview } from '../../api/dashboard'
import type { ScoreboardResponse } from '../../api/types'

export type MoveWeek = MovePreview['weeks'][number]

/** The After total minus the Before total; null when either side has incomplete data. */
export function weekChange(week: MoveWeek): number | null {
  return week.before == null || week.after == null ? null : week.after - week.before
}

export interface ChangeTotal {
  /** Summed change over the weeks that have both totals; null when none do. */
  total: number | null
  counted: number[]
  incomplete: number[]
}

/** The projected change over the comparison window. Weeks with missing totals are left out and
 * listed, so the headline never treats unknown data as zero. */
export function totalChange(weeks: MoveWeek[]): ChangeTotal {
  const counted: number[] = []
  const incomplete: number[] = []
  let total = 0
  for (const week of weeks) {
    const change = weekChange(week)
    if (change == null) incomplete.push(week.week)
    else {
      counted.push(week.week)
      total += change
    }
  }
  return { total: counted.length ? total : null, counted, incomplete }
}

export interface Opponent {
  name: string
  /** ESPN's projected total for the opponent; null when ESPN sends none. */
  projected: number | null
}

/** An opponent, null on a bye, undefined while loading, or 'unavailable' when the scoreboard
 * failed to load. */
export type OpponentState = Opponent | null | undefined | 'unavailable'

export function knownOpponent(state: OpponentState): Opponent | null {
  return state && state !== 'unavailable' ? state : null
}

/** Our opponent in a week's scoreboard; null on a bye or when we are not in it. ESPN reports 0
 * for a week it has not projected yet, so a projection of 0 or less counts as unknown. */
export function opponentFrom(scoreboard: ScoreboardResponse | undefined, teamId: string | number): Opponent | null {
  const ours = String(teamId)
  for (const matchup of scoreboard?.matchups ?? []) {
    const other = matchup.home?.team_id === ours ? matchup.away : matchup.away?.team_id === ours ? matchup.home : undefined
    if (other !== undefined) {
      if (!other) return null
      return { name: other.name, projected: other.projected != null && other.projected > 0 ? other.projected : null }
    }
  }
  return null
}

export interface Margin {
  before: number
  after: number
}

/** Each lineup's projected total minus the opponent's; null when any of the three is unknown. */
export function marginVs(week: MoveWeek, opponent: Opponent | null | undefined): Margin | null {
  if (week.before == null || week.after == null || opponent?.projected == null) return null
  return { before: week.before - opponent.projected, after: week.after - opponent.projected }
}

/** A scale wide enough for every margin shown, rounded up to 5 points and at least 10. */
export function marginExtent(margins: (Margin | null)[]): number {
  const largest = Math.max(10, ...margins.flatMap((m) => (m ? [Math.abs(m.before), Math.abs(m.after)] : [])))
  return Math.ceil(largest / 5) * 5
}

/** A projected loss that the move turns into a projected win. */
export function flipsToWin(margin: Margin | null): boolean {
  return margin != null && margin.before < 0 && margin.after >= 0
}

export interface SlotSwap {
  slot: string
  out: MovePlayer | null
  in: MovePlayer | null
}

export interface StarterDiff {
  swaps: SlotSwap[]
  unchanged: number
}

/** The starting slots whose player differs between the two lineups. Slots repeat (two WR), so
 * players present in both lineups are matched first and only the leftovers are paired by slot. */
export function starterDiff(before: MovePlayer[], after: MovePlayer[]): StarterDiff {
  const afterIds = new Set(after.map((p) => p.espn_id))
  const beforeIds = new Set(before.map((p) => p.espn_id))
  const outs = before.filter((p) => !afterIds.has(p.espn_id))
  const ins = after.filter((p) => !beforeIds.has(p.espn_id))
  const swaps: SlotSwap[] = []
  const unmatched = [...ins]
  for (const out of outs) {
    const index = unmatched.findIndex((p) => p.slot === out.slot)
    const replacement = index >= 0 ? unmatched.splice(index, 1)[0] : null
    swaps.push({ slot: out.slot ?? '', out, in: replacement })
  }
  for (const replacement of unmatched) swaps.push({ slot: replacement.slot ?? '', out: null, in: replacement })
  return { swaps, unchanged: after.length - ins.length }
}

const NON_STARTER_SLOTS = new Set(['BE', 'BENCH', 'IR'])

export function isStarterSlot(slot: string | undefined): boolean {
  return Boolean(slot) && !NON_STARTER_SLOTS.has(String(slot).toUpperCase())
}

/** The roster as the Lineup page groups it: starters, then bench, then IR. */
export function rosterGroups(players: MovePlayer[]) {
  return {
    starters: players.filter((p) => isStarterSlot(p.slot)),
    bench: players.filter((p) => !isStarterSlot(p.slot) && String(p.slot).toUpperCase() !== 'IR'),
    ir: players.filter((p) => String(p.slot).toUpperCase() === 'IR'),
  }
}

/** The slot an added player starts in during a week, if the after lineup starts him. */
export function startingSlot(week: MoveWeek | undefined, espnId: string): string | null {
  return week?.after_lineup.find((p) => p.espn_id === espnId)?.slot ?? null
}
