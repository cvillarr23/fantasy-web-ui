import type { FeedItem, PlayType } from '../../api/types'

export type FeedFilter = 'all' | 'mine' | 'theirs' | 'touchdowns' | 'news'

export const FEED_FILTERS: { value: FeedFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mine', label: 'My players' },
  { value: 'theirs', label: 'Opponent' },
  { value: 'touchdowns', label: 'Touchdowns' },
  { value: 'news', label: 'News' },
]

/** Narrows plays by kind of play; combines with the side/touchdown/news filter. */
export type PlayTypeFilter = 'any' | 'rushing' | 'receiving' | 'passing' | 'turnovers' | 'special'

export const PLAY_TYPE_FILTERS: { value: PlayTypeFilter; label: string }[] = [
  { value: 'any', label: 'Any play' },
  { value: 'rushing', label: 'Rushing' },
  { value: 'receiving', label: 'Receiving' },
  { value: 'passing', label: 'Passing' },
  { value: 'turnovers', label: 'Turnovers' },
  { value: 'special', label: 'Kicking & D/ST' },
]

const PLAY_TYPES: Record<Exclude<PlayTypeFilter, 'any'>, PlayType[]> = {
  rushing: ['rush'],
  receiving: ['reception'],
  passing: ['pass'],
  turnovers: ['turnover'],
  special: ['kick', 'defense'],
}

/** Whether core sent a play type on any item; the play-type row is pointless without one. */
export function hasPlayTypes(items: FeedItem[]): boolean {
  return items.some((item) => item.play_type != null)
}

function matchesPlayType(item: FeedItem, playType: PlayTypeFilter): boolean {
  if (playType === 'any') return true
  return item.type === 'play' && item.play_type != null && PLAY_TYPES[playType].includes(item.play_type)
}

function matches(item: FeedItem, filter: FeedFilter): boolean {
  if (filter === 'mine' || filter === 'theirs') return item.side === filter
  if (filter === 'touchdowns') return item.type === 'play' && item.scoring === true
  if (filter === 'news') return item.type === 'news'
  return true
}

export function filterFeed(items: FeedItem[], filter: FeedFilter, playType: PlayTypeFilter = 'any'): FeedItem[] {
  return items.filter((item) => matches(item, filter) && matchesPlayType(item, playType))
}

const PLAY_TYPE_NOUN: Record<Exclude<PlayTypeFilter, 'any'>, string> = {
  rushing: 'rushing plays',
  receiving: 'receiving plays',
  passing: 'passing plays',
  turnovers: 'turnovers',
  special: 'kicking or D/ST plays',
}

/** The empty-list text for a filter, worded by the play type too when one is chosen. */
export function emptyFeedText(filter: FeedFilter, playType: PlayTypeFilter = 'any'): string {
  if (playType === 'any') return filter === 'all' ? 'No plays or news yet.' : 'Nothing matches this filter yet.'
  const noun = PLAY_TYPE_NOUN[playType]
  return filter === 'all' ? `No ${noun} yet.` : `No ${noun} match this filter yet.`
}
