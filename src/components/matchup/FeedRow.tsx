import type { FeedItem } from '../../api/types'
import { formatNumber } from '../ui/formatNumber'
import { feedClock, feedText } from './feedFormat'

function stripeClass(item: FeedItem): string {
  if (item.type === 'news') return 'feed-stripe-news'
  return item.side === 'mine' ? 'feed-stripe-mine' : 'feed-stripe-theirs'
}

/** Points are coloured by who they help: our gains and the opponent's losses are good for us. */
function Delta({ item }: { item: FeedItem }) {
  if (item.type === 'news') return <span className="feed-delta feed-delta-news">News</span>
  const delta = item.fantasy_delta
  const goodForUs = delta != null && (item.side === 'mine' ? delta >= 0 : delta < 0)
  const tone = delta == null || delta === 0 ? '' : goodForUs ? 'feed-delta-positive' : 'feed-delta-negative'
  return <span className={`feed-delta ${tone}`}>{formatNumber(delta, { signed: true })}</span>
}

/** The matchup score after a play, such as "GRG 66.3 – 62.1 LKH"; nothing where core sent none. */
function Score({ item, teams }: { item: FeedItem; teams: FeedContext['teams'] }) {
  if (item.type !== 'play' || !item.score_after) return null
  const { mine, theirs } = item.score_after
  return <span className="feed-score">{teams.mine} {formatNumber(mine)} – {formatNumber(theirs)} {teams.theirs}</span>
}

/** Team chips and lineup slots for each side; omitted where the row's context says it already. */
export interface FeedContext {
  /** Short labels for our team and the opponent, such as team initials. */
  teams: { mine: string; theirs: string }
  /** Lineup slot (QB, FLEX, BE, ...) by ESPN player id. */
  slots: Record<string, string>
  /** Scrolls to the player's row in the lineup or the opponent column. */
  onShowPlayer?: (item: FeedItem) => void
}

interface Props {
  item: FeedItem
  /** Highlights a row that arrived since the previous poll. */
  fresh: boolean
  onOpenPlayer: (playerId: string) => void
  /** Off where every row belongs to the same game. */
  showGame?: boolean
  context?: FeedContext
}

/** One play or news story; goes inside a `feed-list`. */
export function FeedRow({ item, fresh, onOpenPlayer, showGame = true, context }: Props) {
  // Keyed by ESPN id only; core's player_id is a different id space.
  const slot = context && item.espn_id ? context.slots[item.espn_id] : undefined
  const team = context ? (item.side === 'mine' ? context.teams.mine : context.teams.theirs) : null
  return (
    <li className={fresh ? 'feed-row feed-row-new' : 'feed-row'} data-side={item.side} data-type={item.type}>
      <span className="feed-clock">{feedClock(item)}</span>
      <span className={`feed-stripe ${stripeClass(item)}`} aria-hidden="true" />
      <span className="feed-text">
        {team && <span className={`feed-team feed-team-${item.side}`} title={item.side === 'mine' ? 'Your team' : 'Opponent'}>{team}</span>}
        {slot && <span className="feed-slot">{slot}</span>}
        <button type="button" className="feed-player" onClick={() => onOpenPlayer(item.player_id)}>
          {item.player_name ?? 'Unknown player'}
        </button>{' '}
        <span>{feedText(item)}</span>
        {showGame && item.game_label && <span className="feed-game">{item.game_label}</span>}
        {context && <Score item={item} teams={context.teams} />}
        {slot && context?.onShowPlayer && (
          <button type="button" className="feed-show" onClick={() => context.onShowPlayer?.(item)}
            aria-label={`Show ${item.player_name ?? 'this player'} in ${item.side === 'mine' ? 'your lineup' : "the opponent's lineup"}`}>
            Show in lineup
          </button>
        )}
      </span>
      <Delta item={item} />
    </li>
  )
}
