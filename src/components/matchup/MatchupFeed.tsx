import { useState } from 'react'
import type { FeedItem } from '../../api/types'
import { emptyFeedText, FEED_FILTERS, filterFeed, hasPlayTypes, PLAY_TYPE_FILTERS, type FeedFilter, type PlayTypeFilter } from './feedFilter'
import { FeedRow, type FeedContext } from './FeedRow'
import { useFreshCursors } from './useFreshCursors'

interface Props {
  items: FeedItem[]
  onOpenPlayer: (playerId: string) => void
  /** Team chips, slots and "Show in lineup" on each row. */
  context?: FeedContext
}

/** Plays and news for both sides' players, newest first, with filter pills. Rows that arrived
 * since the previous poll are highlighted briefly. */
export function MatchupFeed({ items, onOpenPlayer, context }: Props) {
  const [filter, setFilter] = useState<FeedFilter>('all')
  const [chosenPlayType, setPlayType] = useState<PlayTypeFilter>('any')
  const fresh = useFreshCursors(items)
  const showPlayTypes = hasPlayTypes(items)
  // A play type only applies while the row offering it is visible.
  const playType = showPlayTypes ? chosenPlayType : 'any'
  const shown = filterFeed(items, filter, playType)

  return (
    <section className="matchup-feed" aria-label="Live feed">
      <div className="feed-filters" role="group" aria-label="Filter the feed">
        {FEED_FILTERS.map(({ value, label }) => (
          <button key={value} type="button" className="feed-pill" aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>
      {showPlayTypes && (
        <div className="feed-filters" role="group" aria-label="Filter by play type">
          {PLAY_TYPE_FILTERS.map(({ value, label }) => (
            <button key={value} type="button" className="feed-pill" aria-pressed={playType === value} onClick={() => setPlayType(value)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="feed-empty">{emptyFeedText(filter, playType)}</p>
      ) : (
        <ul className="feed-list">
          {shown.map((item) => <FeedRow key={item.cursor} item={item} fresh={fresh.has(item.cursor)} onOpenPlayer={onOpenPlayer} context={context} />)}
        </ul>
      )}
      <div className="feed-legend" aria-hidden="true">
        <span><i className="feed-stripe-mine" />Your player</span>
        <span><i className="feed-stripe-theirs" />Opponent's player</span>
        <span><i className="feed-stripe-news" />News</span>
      </div>
    </section>
  )
}
