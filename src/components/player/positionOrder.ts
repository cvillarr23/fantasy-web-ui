/** One display order for every list of players: QB, RB, WR, TE, flex slots, D/ST, K. Bench
 * and IR come after the starters, and within the bench players go by position, then by
 * projection. Pages sort with these helpers instead of trusting ESPN's response order. */
const SLOT_ORDER = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'RB/WR', 'WR/TE', 'RB/WR/TE', 'OP', 'D/ST', 'DST', 'K']
const POSITION_ORDER = ['QB', 'RB', 'WR', 'TE', 'D/ST', 'DST', 'K']

// Unknown labels sort last, keeping their original order.
const rank = (order: string[], value: string | null | undefined) => {
  const index = value ? order.indexOf(value.toUpperCase()) : -1
  return index === -1 ? order.length : index
}

/** Starters in slot order (QB, RB, WR, TE, FLEX, D/ST, K). Players sharing a slot keep their order. */
export function sortBySlot<T extends { slot: string }>(lines: readonly T[]): T[] {
  return [...lines].sort((a, b) => rank(SLOT_ORDER, a.slot) - rank(SLOT_ORDER, b.slot))
}

/** Bench players by position, then highest projection first; an unknown projection sorts last. */
export function sortByPosition<T extends { position: string; projected_points?: number | null }>(lines: readonly T[]): T[] {
  return [...lines].sort((a, b) =>
    rank(POSITION_ORDER, a.position) - rank(POSITION_ORDER, b.position)
    || (b.projected_points ?? -Infinity) - (a.projected_points ?? -Infinity))
}
