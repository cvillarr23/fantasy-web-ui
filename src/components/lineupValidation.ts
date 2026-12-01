import type { LineupPlayerLine } from '../api/types'
import { canFillSlot } from './lineupSuggestions'
import { occupantOf, sameSpot, slotLabel, type Placement, type StartingSlot } from './lineupModel'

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
  for (const id of ir) {
    const line = players[id]
    if (line && !IR_ELIGIBLE_STATUSES.has(line.injury_status ?? '')) {
      issues.push({ level: 'error', at: id, text: `${line.name} is ${statusWords(line.injury_status)}. ESPN only allows players listed Out on IR.` })
    }
  }
  for (const id of ids) {
    const line = players[id]
    if (line && gameStarted.has(id) && !sameSpot(baseline[id], placement[id])) {
      issues.push({ level: 'error', at: id, text: `${line.name}'s game has started, so ESPN won't move them. Undo this move.` })
    }
  }
  return issues
}
