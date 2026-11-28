import type { LineupPlayerLine, LineupRosterResponse } from '../api/types'
import { HEALTHY_STATUSES } from './player/InjuryBadge'

export interface Suggestion {
  starter: LineupPlayerLine
  benchPlayer: LineupPlayerLine
  vorpDelta: number
  explanation?: string | null
  /** False when the add can't take the dropped starter's slot, so staging it would be rejected. */
  applicable: boolean
}

// Positions each ESPN lineup slot accepts. A slot not listed here accepts only its own name.
const SLOT_POSITIONS: Record<string, readonly string[]> = {
  FLEX: ['RB', 'WR', 'TE'],
  'RB/WR': ['RB', 'WR'],
  'WR/TE': ['WR', 'TE'],
  'RB/WR/TE': ['RB', 'WR', 'TE'],
  OP: ['QB', 'RB', 'WR', 'TE'],
}

const normalizeDefense = (value: string) => (value === 'DST' ? 'D/ST' : value)

export function canFillSlot(position: string, slot: string): boolean {
  const accepted = SLOT_POSITIONS[slot]
  const pos = normalizeDefense(position)
  return accepted ? accepted.includes(pos) : normalizeDefense(slot) === pos
}

/** A displaced starter the hint shifts into another slot; `slot` is a trigger slot name. */
export interface HintMove {
  player: LineupPlayerLine
  slot: string
  /** The slot the starter leaves, in trigger slot names; shown to the user, never submitted. */
  fromSlot: string
}

/** The parts of a staged swap that decide what is sent to ESPN. */
export interface StagedSwap {
  dropPlayer: LineupPlayerLine
  addPlayer: LineupPlayerLine
  slot: string
  moves: HintMove[]
}

/** Plain swaps read as before; a chain names each part so nothing moves unseen. */
export function describeSwap(swap: StagedSwap): string {
  if (swap.moves.length === 0) return `${swap.dropPlayer.name} → bench, ${swap.addPlayer.name} → ${swap.slot}`
  return [
    `Bench ${swap.dropPlayer.name}`,
    `Start ${swap.addPlayer.name} in ${swap.slot}`,
    ...swap.moves.map((move) => `Move ${move.player.name} ${move.fromSlot} → ${move.slot}`),
  ].join(' · ')
}

/** Identifies one submission: a retry of the same plan reuses its idempotency key, any change (moves included) gets a new one. */
export function swapSignature(draftKey: string, swaps: StagedSwap[]): string {
  return JSON.stringify([draftKey, swaps.map((s) => [
    s.dropPlayer.espn_id, s.addPlayer.espn_id, s.slot, s.moves.map((m) => [m.player.espn_id, m.slot]),
  ])])
}

/** Whether a saved chain still holds: each mover can fill its slot and none is the drop or add. */
export function movesStillValid(drop: LineupPlayerLine, add: LineupPlayerLine, moves: HintMove[]): boolean {
  return moves.every((m) =>
    m.player.player_id !== drop.player_id && m.player.player_id !== add.player_id && canFillSlot(m.player.position, m.slot))
}

export interface HintPlan {
  /** The slot the add ends in, in the trigger's slot names. */
  slot: string
  moves: HintMove[]
}

/**
 * How Apply stages a hint, or null when it can't be applied. A chain hint (one with moves)
 * puts the add in the hint's slot and shifts each displaced starter; every mover must be a
 * starter we can address by ESPN id, matched by `player_id` (never core's id). Without
 * moves the add takes the dropped starter's own slot, which it must be able to fill.
 */
export function planHint(
  starter: LineupPlayerLine,
  benchPlayer: LineupPlayerLine,
  starters: LineupPlayerLine[],
): HintPlan | null {
  const swap = starter.suggested_swap
  if (!swap?.moves?.length) {
    return canFillSlot(benchPlayer.position, starter.slot) ? { slot: starter.slot, moves: [] } : null
  }
  if (!swap.slot || !canFillSlot(benchPlayer.position, swap.slot)) return null
  const moves: HintMove[] = []
  for (const move of swap.moves) {
    const player = starters.find((p) => p.player_id === move.player_id)
    if (!player?.espn_id || !canFillSlot(player.position, move.to_slot)) return null
    moves.push({ player, slot: move.to_slot, fromSlot: move.from_slot })
  }
  return { slot: swap.slot, moves }
}

// Statuses that make sitting the starter close to mandatory, regardless of VORP delta.
const SEVERE_STATUSES = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION', 'DOUBTFUL'])

function injurySeverity(status: string | null): number {
  if (!status || HEALTHY_STATUSES.has(status)) return 0
  if (SEVERE_STATUSES.has(status)) return 2
  return 1 // QUESTIONABLE, DAY_TO_DAY, or any other flagged-but-unrecognized status
}

export function buildSuggestions(roster: LineupRosterResponse): Suggestion[] {
  const suggestions: Suggestion[] = []
  for (const starter of roster.starters) {
    if (!starter.suggested_swap) continue
    const benchPlayer = roster.bench.find((p) => p.player_id === starter.suggested_swap!.add_player_id && p.slot !== 'IR')
    if (!benchPlayer) continue
    suggestions.push({
      starter,
      benchPlayer,
      vorpDelta: (benchPlayer.net_vorp ?? 0) - (starter.net_vorp ?? 0),
      explanation: starter.suggested_swap.explanation,
      applicable: planHint(starter, benchPlayer, roster.starters) !== null,
    })
  }
  return suggestions.sort((a, b) => {
    const severityDiff = injurySeverity(b.starter.injury_status) - injurySeverity(a.starter.injury_status)
    return severityDiff !== 0 ? severityDiff : b.vorpDelta - a.vorpDelta
  })
}
