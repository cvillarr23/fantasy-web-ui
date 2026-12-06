import type { TradeContextPlayer } from '../../api/types'
import type { InboxPlayer } from '../../api/tradeInboxTypes'
import { InjuryBadge } from '../player/InjuryBadge'

interface Props {
  receive: InboxPlayer[]
  send: InboxPlayer[]
  /** League rosters by ESPN id, for position, NFL team and injury. Players missing from it show
   * their name only. */
  players?: ReadonlyMap<string, TradeContextPlayer>
  /** Review dialogs show ESPN ids so the exact players can be checked before acting. */
  showIds?: boolean
}

function PlayerRow({ player, details, showIds }: { player: InboxPlayer; details?: TradeContextPlayer; showIds?: boolean }) {
  const where = [details?.position, details?.nfl_team].filter(Boolean).join(' · ')
  // No injury field means core sent no timeline, so the badge stays the plain status.
  const returnWeek = details?.injury === undefined ? undefined : details.injury?.expected_return_week ?? null
  return (
    <li>
      <span className="inbox-player-name">
        {player.name || details?.name || (showIds ? 'Unnamed player' : `ESPN player ${player.espn_id}`)}
        {showIds && <span className="inbox-player-id"> (ESPN {player.espn_id})</span>}
      </span>
      <span className="inbox-player-meta">
        <InjuryBadge status={details?.injury_status} returnWeek={returnWeek} />
        {where && <span>{where}</span>}
      </span>
    </li>
  )
}

/** The players on each side of an incoming offer, from our side: what we get and what we give. */
export function OfferSides({ receive, send, players, showIds }: Props) {
  return (
    <>
      {([['receive', receive], ['send', send]] as const).map(([side, list]) => (
        <section key={side} className={`inbox-side inbox-side-${side}`} aria-label={`You ${side}`}>
          <h3>You {side}</h3>
          <ul>
            {list.map((p) => <PlayerRow key={p.espn_id} player={p} details={players?.get(p.espn_id)} showIds={showIds} />)}
            {list.length === 0 && <li className="inbox-player-meta">Nothing</li>}
          </ul>
        </section>
      ))}
    </>
  )
}
