import type { ActivityAction } from '../../api/dashboard'
import { isHistorical } from './actionStatus'

const BOT_LABELS: Record<string, string> = {
  lineup_updates: 'Lineup',
  waiver_actions: 'Waivers',
  trade_submissions: 'Trade offers',
  trade_responses: 'Trade responses',
  trade_inbox: 'Trade inbox',
  draft_targets: 'Draft picks',
  trade_builder: 'Trade builder',
  waiver_gain: 'Waiver gain',
  waiver_sniper: 'Waiver sniper',
  lineup_points: 'Lineup points',
}

/** A bot's name as people know it, from its queue or job name. */
export function botLabel(kind: string) {
  const known = BOT_LABELS[kind]
  if (known) return known
  const words = kind.replaceAll('_', ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Background task'
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
const list = (value: unknown) => (Array.isArray(value) ? value : [])
/** ESPN numbers repeated slots (RB1, WR2); people read the position. */
const slot = (value: unknown) => text(value)?.replace(/\d+$/, '').toUpperCase()

interface LineupEntry {
  kind?: string
  slot?: string
  player_name?: string
  add_player_name?: string
  drop_player_name?: string
}

function lineupMove(entry: LineupEntry) {
  const to = slot(entry.slot)
  switch (entry.kind) {
    case 'ir': return `${text(entry.player_name) ?? 'A player'} to IR`
    case 'activate_ir': return `${text(entry.player_name) ?? 'A player'} off IR${to ? ` to ${to}` : ''}`
    case 'move': return `${text(entry.player_name) ?? 'A player'}${to ? ` to ${to}` : ' moved'}`
    default: {
      const add = text(entry.add_player_name) ?? 'a player'
      const drop = text(entry.drop_player_name)
      return `${add}${to ? ` at ${to}` : ''}${drop ? ` for ${drop}` : ''}`
    }
  }
}

const moves = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`
const players = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`

/** The row's main line. Core's own titles carry the queue name, so known bots get one
 * built from what was sent. */
export function actionTitle(action: ActivityAction) {
  const p = action.payload ?? {}
  if (isHistorical(action)) {
    const who = text(p.player_name)
    return who ? `${botLabel(action.kind)} · ${who}` : botLabel(action.kind)
  }
  switch (action.kind) {
    case 'waiver_actions': {
      const name = text(p.name)
      return name ? `Claim ${name}` : 'Waiver claim'
    }
    case 'lineup_updates': {
      const entries = list(p.optimized_swaps) as LineupEntry[]
      if (entries.length === 1) return lineupMove(entries[0])
      return entries.length ? `Lineup · ${moves(entries.length)}` : 'Lineup change'
    }
    case 'trade_submissions': return 'Trade offer'
    case 'draft_targets': {
      const name = text(p.name)
      return name ? `Draft ${name}` : 'Draft pick'
    }
    default: {
      // Core titles unknown work "<queue name> · <name or Background task>".
      const [, rest] = action.title.split(' · ')
      return rest && rest !== 'Background task' && !/^\d+$/.test(rest) ? `${botLabel(action.kind)} · ${rest}` : botLabel(action.kind)
    }
  }
}

/** One short line of what was sent, from the fields the payload carries. Empty when it
 * carries nothing worth showing. */
export function actionDetail(action: ActivityAction) {
  const p = action.payload ?? {}
  if (isHistorical(action)) {
    const recorded = text(p.recorded_status)
    return recorded ? `Recorded: ${recorded}` : ''
  }
  switch (action.kind) {
    case 'waiver_actions': return [
      text(p.team),
      p.drop_player_id ? 'with a drop' : 'no drop',
      p.after_tracking_id ? 'after an IR move' : undefined,
      p.dry_run === true ? 'dry run' : undefined,
    ].filter(Boolean).join(' · ')
    case 'lineup_updates': {
      const entries = list(p.optimized_swaps) as LineupEntry[]
      return entries.length > 1 ? entries.map(lineupMove).join(', ') : ''
    }
    case 'trade_submissions': {
      const incoming = list(p.incoming_player_ids).length
      const outgoing = list(p.outgoing_player_ids).length
      return incoming || outgoing ? `You receive ${players(incoming)}, send ${players(outgoing)}` : ''
    }
    case 'draft_targets': return [text(p.position), text(p.pro_team)].filter(Boolean).join(' · ')
    default: return ''
  }
}
