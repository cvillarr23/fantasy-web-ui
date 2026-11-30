import type { WaiverPlayerSummary, WaiverRecommendation } from '../../api/types'

// Matches scoreTone's neutral zone, so "depth only" agrees with the colour the tiles show.
const NEUTRAL = 0.05

/** "Wk 7" or "Wk 7–10". */
export function weekRange(weeks: number[]): string {
  return weeks.length > 1 ? `Wk ${weeks[0]}–${weeks[weeks.length - 1]}` : `Wk ${weeks[0]}`
}

/** True when the add is worth more than the player it replaces but would not change our best
 * starting lineup in any scored week, so the lineup gain reads +0.0 next to a positive VORP. */
export function isDepthOnly(rec: WaiverRecommendation): boolean {
  if (Math.abs(Number(rec.vorp_delta.toFixed(1))) <= NEUTRAL || rec.vorp_delta < 0) return false
  const scored = (rec.weekly_lineup_gains ?? []).filter((gain) => gain.delta != null)
  if (!scored.length) return false
  return scored.every((gain) => Math.abs(Number(gain.delta!.toFixed(1))) <= NEUTRAL)
}

const UNAVAILABLE_STATUSES: Record<string, string> = {
  OUT: 'Out',
  IR: 'on IR',
  INJURY_RESERVE: 'on IR',
  SUSPENSION: 'suspended',
}

export interface Availability {
  /** `out`: he can't play this week. `doubtful`: he probably won't, but might. */
  kind: 'out' | 'doubtful'
  reason: string
}

/** Whether an added player can help in the viewed week; null when nothing stands in his way. */
export function availability(player: WaiverPlayerSummary, week: number | null): Availability | null {
  const injury = (player.injury_status ?? '').toUpperCase()
  const status = UNAVAILABLE_STATUSES[injury]
  if (status) return { kind: 'out', reason: `${player.name} is listed ${status}` }
  if (week != null && player.bye_week === week) return { kind: 'out', reason: `${player.name} is on bye` }
  if (injury === 'DOUBTFUL') return { kind: 'doubtful', reason: `${player.name} is listed Doubtful` }
  return null
}
