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
  DOUBTFUL: 'Doubtful',
  SUSPENSION: 'suspended',
}

/** Why an added player won't help in the viewed week, or null when nothing stops him. */
export function unavailableReason(player: WaiverPlayerSummary, week: number | null): string | null {
  const status = UNAVAILABLE_STATUSES[(player.injury_status ?? '').toUpperCase()]
  if (status) return `${player.name} is listed ${status}`
  if (week != null && player.bye_week === week) return `${player.name} is on bye`
  return null
}
