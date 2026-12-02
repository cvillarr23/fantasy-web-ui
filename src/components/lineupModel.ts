import type { LineupPlayerLine, LineupRosterResponse, LineupSwapInstruction } from '../api/types'
import { sortBySlot } from './player/positionOrder'

/**
 * The lineup as the editor stages it: where every rostered player sits, compared with where
 * ESPN has them. Moves only change the placement; what is sent to ESPN is the difference, one
 * trigger entry per moved player, so any sequence of drags submits as its end state.
 */

/** One starting slot instance. `label` is ESPN's slot name as the roster reports it (`RB`,
 * `RB/WR/TE`, `D/ST`); a league with two RB slots has two instances, `RB#0` and `RB#1`. */
export interface StartingSlot {
  key: string
  label: string
}

export type Spot = { zone: 'starter'; slot: string } | { zone: 'bench' } | { zone: 'ir' }

/** Player id (the roster's `player_id`) to where they sit. */
export type Placement = Record<string, Spot>

export type MoveTarget = Spot | { player: string }

/** A move as the editor receives it: a player and where he was dropped or tapped. */
export type MoveIntent = { player: string; to: MoveTarget }

/** The move a drag asks for, or null when it was dropped nowhere or onto himself. */
export function dragMove(activeId: string | number, target: MoveTarget | undefined): MoveIntent | null {
  const player = String(activeId)
  if (!target || ('player' in target && target.player === player)) return null
  return { player, to: target }
}

const RESERVE_SLOTS = new Set(['BE', 'BENCH', 'IR'])

/** How a slot reads on screen: ESPN calls the flex slot RB/WR/TE. */
export function slotLabel(label: string): string {
  return label === 'RB/WR/TE' ? 'FLEX' : label
}

// The starting slot names the worker can address (its lineup_slots.json). ESPN's other flex
// slots (OP, RB/WR, WR/TE) have no mapping there, so moves into them can't be sent.
const TRIGGER_SLOTS = new Set(['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'DST', 'K'])

/** Whether the lineup trigger can move a player into this starting slot. */
export function canSendToSlot(label: string): boolean {
  return TRIGGER_SLOTS.has(slotLabel(label))
}

/** The slot name the lineup trigger takes. The worker maps FLEX, not ESPN's RB/WR/TE label. */
function triggerSlot(spot: Spot, slots: StartingSlot[]): string {
  if (spot.zone === 'bench') return 'BENCH'
  if (spot.zone === 'ir') return 'IR'
  return slotLabel(slots.find((slot) => slot.key === spot.slot)?.label ?? '')
}

/** Every starting slot the league fields, in display order. Synced slot counts are the truth;
 * without them the starters' own slots are all we know. A starter in a slot the counts don't
 * list still gets one, so nobody disappears from the editor. */
export function startingSlots(roster: LineupRosterResponse): StartingSlot[] {
  const counts: Record<string, number> = {}
  for (const [label, count] of Object.entries(roster.lineup_slot_counts ?? {})) {
    if (!RESERVE_SLOTS.has(label) && count > 0) counts[label] = count
  }
  const used: Record<string, number> = {}
  for (const line of roster.starters) used[line.slot] = (used[line.slot] ?? 0) + 1
  for (const [label, count] of Object.entries(used)) counts[label] = Math.max(counts[label] ?? 0, count)
  const labels = sortBySlot(Object.keys(counts).map((slot) => ({ slot }))).map(({ slot }) => slot)
  return labels.flatMap((label) => Array.from({ length: counts[label] }, (_, i) => ({ key: `${label}#${i}`, label })))
}

/** Where ESPN has everyone now. Starters fill their slot's instances in roster order. */
export function baselinePlacement(roster: LineupRosterResponse, slots: StartingSlot[]): Placement {
  const placement: Placement = {}
  const taken = new Set<string>()
  for (const line of sortBySlot(roster.starters)) {
    const slot = slots.find((s) => s.label === line.slot && !taken.has(s.key))
    if (!slot) continue
    taken.add(slot.key)
    placement[line.player_id] = { zone: 'starter', slot: slot.key }
  }
  for (const line of roster.bench) placement[line.player_id] = { zone: line.slot === 'IR' ? 'ir' : 'bench' }
  return placement
}

export function sameSpot(a: Spot | undefined, b: Spot | undefined): boolean {
  if (!a || !b || a.zone !== b.zone) return false
  return a.zone !== 'starter' || a.slot === (b as { slot: string }).slot
}

export function occupantOf(placement: Placement, slotKey: string): string | null {
  for (const [id, spot] of Object.entries(placement)) {
    if (spot.zone === 'starter' && spot.slot === slotKey) return id
  }
  return null
}

/** The other player a move would displace: the target player, or whoever holds the target
 * starting slot. Bench and IR displace nobody. */
export function displacedBy(placement: Placement, playerId: string, target: MoveTarget): string | null {
  const other = 'player' in target ? target.player : target.zone === 'starter' ? occupantOf(placement, target.slot) : null
  return other === playerId ? null : other
}

/** Moves one player, or returns null when the move changes nothing. Onto a player, or onto a
 * starting slot someone holds, the two trade places; onto the bench or IR, nobody else moves. */
export function applyMove(placement: Placement, playerId: string, target: MoveTarget): Placement | null {
  const from = placement[playerId]
  if (!from) return null
  const other = displacedBy(placement, playerId, target)
  if (other) {
    const to = placement[other]
    if (!to || sameSpot(from, to)) return null
    return { ...placement, [playerId]: to, [other]: from }
  }
  const to = target as Spot
  if ('player' in target || sameSpot(from, to)) return null
  return { ...placement, [playerId]: to }
}

export interface StagedChange {
  playerId: string
  line: LineupPlayerLine
  from: Spot
  to: Spot
  /** The move in plain words, as the review list shows it. */
  text: string
}

function where(spot: Spot, slots: StartingSlot[]): string {
  if (spot.zone === 'bench') return 'the bench'
  if (spot.zone === 'ir') return 'IR'
  return slotLabel(slots.find((slot) => slot.key === spot.slot)?.label ?? '')
}

function describe(name: string, from: Spot, to: Spot, slots: StartingSlot[]): string {
  if (from.zone === 'ir') return to.zone === 'bench' ? `Activate ${name} from IR to the bench` : `Activate ${name} from IR and start at ${where(to, slots)}`
  if (to.zone === 'ir') return `Move ${name} to IR`
  if (to.zone === 'bench') return `Bench ${name}`
  if (from.zone === 'starter') return `Move ${name} from ${where(from, slots)} to ${where(to, slots)}`
  return `Start ${name} at ${where(to, slots)}`
}

// Starts and activations read first, then re-slotted starters, then benchings and IR moves.
function changeRank(change: StagedChange): number {
  if (change.from.zone === 'ir' || (change.from.zone === 'bench' && change.to.zone === 'starter')) return 0
  return change.from.zone === 'starter' && change.to.zone === 'starter' ? 1 : 2
}

/** Every player whose spot differs from ESPN's. Two starters trading slots of the same label
 * (RB#0 and RB#1) is no change on ESPN, so it isn't listed. */
export function stagedChanges(
  baseline: Placement,
  placement: Placement,
  players: Record<string, LineupPlayerLine>,
  slots: StartingSlot[],
): StagedChange[] {
  const changes: StagedChange[] = []
  for (const [id, to] of Object.entries(placement)) {
    const from = baseline[id]
    const line = players[id]
    if (!from || !line || sameSpot(from, to)) continue
    if (from.zone === 'starter' && to.zone === 'starter' && where(from, slots) === where(to, slots)) continue
    changes.push({ playerId: id, line, from, to, text: describe(line.name, from, to, slots) })
  }
  return changes.sort((a, b) => changeRank(a) - changeRank(b))
}

/** One trigger entry per moved player, addressed by ESPN id. The worker plans the whole
 * batch against ESPN's roster and orders it so no slot overfills partway through. */
export function lineupInstructions(changes: StagedChange[], slots: StartingSlot[]): LineupSwapInstruction[] {
  return changes.map((change): LineupSwapInstruction => {
    const player_id = change.line.espn_id
    const player_name = change.line.name
    if (change.to.zone === 'ir') return { kind: 'ir', player_id, player_name, slot: 'IR' }
    if (change.from.zone === 'ir') return { kind: 'activate_ir', player_id, player_name, slot: triggerSlot(change.to, slots) }
    return { kind: 'move', player_id, player_name, slot: triggerSlot(change.to, slots) }
  })
}

/** One user action, saved as where each player it moved ends up: a drag, a tap-to-move, an
 * Undo on a review line, or a suggested move, which may shift several players. Undo last move
 * takes back a whole step. End spots rather than "trade with Y" keep a saved step meaning the
 * same thing after the roster changes underneath it. */
export interface StepMove {
  player: string
  to: Spot
}
export type Step = StepMove[]

/** The step that turns one placement into another: every player whose spot changed. */
export function stepBetween(before: Placement, after: Placement): Step {
  return Object.keys(after)
    .filter((id) => !sameSpot(before[id], after[id]))
    .map((id) => ({ player: id, to: after[id] }))
}

/** Applies a step relative to the placement, or returns null when it doesn't apply: a player or
 * a starting slot it names is gone, or it can't put everyone where it says. */
function applyStep(placement: Placement, step: Step, slots: StartingSlot[]): Placement | null {
  const keys = new Set(slots.map((slot) => slot.key))
  let next = placement
  for (const { player, to } of step) {
    if (!next[player] || (to.zone === 'starter' && !keys.has(to.slot))) return null
    if (sameSpot(next[player], to)) continue
    const moved = applyMove(next, player, to)
    if (!moved) return null
    next = moved
  }
  return step.every(({ player, to }) => sameSpot(next[player], to)) ? next : null
}

/** Whether every player a step moves is already where it puts them. */
export function stepSatisfied(placement: Placement, step: Step): boolean {
  return step.every(({ player, to }) => sameSpot(placement[player], to))
}

/** The staged placement: the steps replayed on ESPN's lineup. A step that no longer applies, or
 * that ESPN's lineup already matches (the same move made in the ESPN app), is skipped whole
 * and left out of `applied`, so a changed roster prunes it instead of half-applying it or
 * staging its reverse. */
export function replaySteps(baseline: Placement, steps: Step[], slots: StartingSlot[]): { placement: Placement; applied: Step[] } {
  let placement = baseline
  const applied: Step[] = []
  for (const step of steps) {
    if (stepSatisfied(placement, step)) continue
    const next = applyStep(placement, step, slots)
    if (!next) continue
    placement = next
    applied.push(step)
  }
  return { placement, applied }
}

/** The starting slot a suggested move means by a trigger slot name (`RB`, `FLEX`): the one
 * `prefer` holds, else an empty one, else the first. */
function slotNamed(placement: Placement, slots: StartingSlot[], name: string, prefer: string): StartingSlot | null {
  const matching = slots.filter((slot) => slot.label === name || slotLabel(slot.label) === name)
  return matching.find((slot) => occupantOf(placement, slot.key) === prefer)
    ?? matching.find((slot) => occupantOf(placement, slot.key) === null)
    ?? matching[0]
    ?? null
}

/** A suggested move as one step: each displaced starter shifts to its new slot first, then the
 * add takes the dropped starter's place and the dropped starter goes where the add was. */
export function hintStep(
  plan: { moves: { player: LineupPlayerLine; slot: string }[] },
  drop: LineupPlayerLine,
  add: LineupPlayerLine,
  placement: Placement,
  slots: StartingSlot[],
): Step | null {
  let current = placement
  for (const move of plan.moves) {
    const slot = slotNamed(current, slots, move.slot, drop.player_id)
    if (!slot) return null
    current = applyMove(current, move.player.player_id, { zone: 'starter', slot: slot.key }) ?? current
  }
  const next = applyMove(current, add.player_id, { player: drop.player_id })
  return next ? stepBetween(placement, next) : null
}
