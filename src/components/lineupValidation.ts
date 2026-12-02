import type { LineupPlayerLine } from '../api/types'
import { canFillSlot } from './lineupSuggestions'
import { canSendToSlot, occupantOf, sameSpot, slotLabel, type Placement, type Spot, type StartingSlot } from './lineupModel'

export interface LineupIssue {
  /** An error blocks Submit; a warning is allowed but worth knowing. */
  level: 'error' | 'warning'
  /** Where it shows: a starting slot key, `bench`, `ir`, or a player id. */
  at: string
  text: string
}

export interface LineupLimits {
  /** null when the league's slot counts aren't synced, so capacity can't be checked. */
  benchCapacity: number | null
  irCapacity: number | null
}

// ESPN's IR-eligible statuses, matching irMoves.ts, core's ir_eligibility and the worker.
const IR_ELIGIBLE_STATUSES = new Set(['OUT', 'INJURY_RESERVE'])

function statusWords(status: string | null): string {
  if (!status || status === 'ACTIVE' || status === 'NORMAL') return 'healthy'
  return status.toLowerCase().replace(/_/g, ' ')
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

interface OrderItem {
  id: string
  from: string
  to: string
}

/**
 * Problems in the order the worker would apply the moves. It sends the items of one ESPN
 * transaction leaving IR first, then fills a starting slot only once it has room (bench and IR
 * always count as having room), so two starters trading differently named slots can never be
 * ordered, and a player sent to IR while the IR player is waiting for a full starting slot
 * briefly puts two players in IR. ESPN is only known to check each step, so both are blocked.
 * Mirrors fantasy-browser-worker's planSwaps and orderByRoom.
 */
function orderingIssues(
  slots: StartingSlot[],
  baseline: Placement,
  placement: Placement,
  players: Record<string, LineupPlayerLine>,
  irCapacity: number | null,
): LineupIssue[] {
  const keyOf = (spot: Spot) =>
    spot.zone === 'bench' ? 'BENCH' : spot.zone === 'ir' ? 'IR' : slots.find((slot) => slot.key === spot.slot)?.label ?? ''
  const capacity: Record<string, number> = {}
  for (const slot of slots) capacity[slot.label] = (capacity[slot.label] ?? 0) + 1
  const occupancy: Record<string, number> = {}
  const items: OrderItem[] = []
  for (const [id, spot] of Object.entries(baseline)) {
    const from = keyOf(spot)
    occupancy[from] = (occupancy[from] ?? 0) + 1
    const to = placement[id] ? keyOf(placement[id]) : from
    if (to !== from) items.push({ id, from, to })
  }
  const hasRoom = (key: string) => key === 'BENCH' || key === 'IR' || (occupancy[key] ?? 0) < (capacity[key] ?? 0)
  const remaining = [...items.filter((item) => item.from === 'IR'), ...items.filter((item) => item.from !== 'IR')]
  const endIr = Object.values(placement).filter((spot) => spot.zone === 'ir').length
  const issues: LineupIssue[] = []
  const name = (id: string) => players[id]?.name ?? 'This player'
  while (remaining.length > 0) {
    const index = remaining.findIndex((item) => hasRoom(item.to))
    const [item] = remaining.splice(index === -1 ? 0 : index, 1)
    if (index === -1) {
      const partner = remaining.find((other) => other.from === item.to && other.to === item.from)
      issues.push({
        level: 'error', at: item.id,
        text: partner
          ? `${name(item.id)} and ${name(partner.id)} can't trade the ${slotLabel(item.from)} and ${slotLabel(item.to)} slots in one submit: ESPN takes the moves one at a time and neither slot is free first. Bench one of them first, then start the other.`
          : `${name(item.id)} can't move into the ${slotLabel(item.to)} slot in this submit, because it never frees up first. Bench a player there first, then start ${name(item.id)}.`,
      })
    }
    occupancy[item.from] -= 1
    occupancy[item.to] = (occupancy[item.to] ?? 0) + 1
    // An over-full IR at the end is already its own error; this is IR over-filling on the way.
    if (item.to === 'IR' && irCapacity !== null && endIr <= irCapacity && occupancy.IR > irCapacity) {
      const leaving = remaining.find((other) => other.from === 'IR')
      issues.push({
        level: 'error', at: 'ir',
        text: leaving
          ? `${name(item.id)} would reach IR before ${name(leaving.id)} leaves it, so IR would briefly hold too many players. Activate ${name(leaving.id)} to the bench first (Activate from IR pairs a bench player for the IR spot), then start them.`
          : `${name(item.id)} would reach IR before it has room.`,
      })
    }
  }
  return issues
}

/**
 * What's wrong with the staged lineup, checked after every move: a player in a slot his
 * position can't fill, an over-full bench or IR, a player on IR whom ESPN won't keep there,
 * and a moved player whose game has started. An empty starting slot is only a warning: ESPN
 * accepts it, but the slot scores 0.
 */
export function lineupIssues(
  slots: StartingSlot[],
  baseline: Placement,
  placement: Placement,
  players: Record<string, LineupPlayerLine>,
  limits: LineupLimits,
  gameStarted: ReadonlySet<string> = new Set(),
): LineupIssue[] {
  const issues: LineupIssue[] = []
  for (const slot of slots) {
    const id = occupantOf(placement, slot.key)
    const line = id ? players[id] : undefined
    const label = slotLabel(slot.label)
    if (!line) {
      issues.push({ level: 'warning', at: slot.key, text: `The ${label} slot is empty, so it will score 0. Move a player into it.` })
    } else if (!canFillSlot(line.position, slot.label)) {
      issues.push({ level: 'error', at: slot.key, text: `${line.name} is a ${line.position} and can't fill the ${label} slot.` })
    } else if (!canSendToSlot(slot.label) && !sameSpot(baseline[line.player_id], placement[line.player_id])) {
      issues.push({ level: 'error', at: slot.key, text: `The ${label} slot can't be set from here yet. Make this move in the ESPN app.` })
    }
  }

  const ids = Object.keys(placement)
  const bench = ids.filter((id) => placement[id].zone === 'bench')
  const ir = ids.filter((id) => placement[id].zone === 'ir')
  if (limits.benchCapacity !== null && bench.length > limits.benchCapacity) {
    const over = bench.length - limits.benchCapacity
    issues.push({
      level: 'error', at: 'bench',
      text: `The bench has ${bench.length} players and the limit is ${limits.benchCapacity}. Start or move ${plural(over, 'one player', `${over} players`)} off the bench.`,
    })
  }
  if (limits.irCapacity !== null && ir.length > limits.irCapacity) {
    issues.push({
      level: 'error', at: 'ir',
      text: `IR has ${ir.length} players and the limit is ${limits.irCapacity}. Move ${plural(ir.length - limits.irCapacity, 'one player', 'players')} off IR.`,
    })
  }
  // Moving a player onto IR who isn't listed Out is refused. One ESPN already has there is
  // left to the user: it doesn't block unrelated moves, but ESPN wants them activated.
  for (const id of ir) {
    const line = players[id]
    if (!line || IR_ELIGIBLE_STATUSES.has(line.injury_status ?? '')) continue
    issues.push(sameSpot(baseline[id], placement[id])
      ? { level: 'warning', at: id, text: `${line.name} is ${statusWords(line.injury_status)} but on IR. ESPN wants them activated: use Activate to bench.` }
      : { level: 'error', at: id, text: `${line.name} is ${statusWords(line.injury_status)}. ESPN only allows players listed Out on IR.` })
  }
  for (const id of ids) {
    const line = players[id]
    if (line && gameStarted.has(id) && !sameSpot(baseline[id], placement[id])) {
      issues.push({ level: 'error', at: id, text: `${line.name}'s game has started, so ESPN won't move them. Undo this move.` })
    }
  }
  issues.push(...orderingIssues(slots, baseline, placement, players, limits.irCapacity))
  return issues
}
