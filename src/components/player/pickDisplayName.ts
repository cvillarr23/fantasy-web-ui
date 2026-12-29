import type { DraftPickSummary } from '../../api/types'

/** A pick with no internal id is normal, not an error: show the ESPN id rather than a bare
 * "Unknown player" so the pick is still identifiable against the draft board. */
export function pickDisplayName(detailsName: string | undefined, pick: DraftPickSummary): string {
  return detailsName ?? pick.name ?? (pick.espn_player_id ? `ESPN player ${pick.espn_player_id}` : 'Unknown player')
}
