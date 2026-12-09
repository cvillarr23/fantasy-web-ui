import { useId, type KeyboardEvent } from 'react'
import type { MovePlayer } from '../../api/dashboard'
import type { LineupPlayerLine } from '../../api/types'
import { MovePlayerCard } from './MovePlayerCard'
import { rosterGroups } from './moveReviewModel'

interface Props {
  /** The roster before the move, with each player's slot. */
  roster: MovePlayer[]
  /** ESPN id of the chosen drop; null for none. */
  value: string | null
  onChange: (espnId: string | null) => void
  /** The player being added and the slot he starts in, shown under the player he replaces. */
  incoming?: { player: MovePlayer; slot: string | null; replaces: string | null }
  lines?: Map<string, LineupPlayerLine>
  week?: number | null
  disabled?: boolean
}

/** The roster as a lineup the user picks the drop from: starters, bench and IR, plus "Nobody"
 * for a claim that fills an open spot. Each option is a native radio. */
export function DropPicker({ roster, value, onChange, incoming, lines, week, disabled }: Props) {
  const name = useId()
  // Each pick re-runs the comparison, so arrow keys only move focus; Space or Enter picks.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, espnId: string | null) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (step) {
      event.preventDefault()
      const inputs = [...(event.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLInputElement>('input[type="radio"]:not(:disabled)') ?? [])]
      const next = inputs[(inputs.indexOf(event.currentTarget) + step + inputs.length) % inputs.length]
      next?.focus()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      onChange(espnId)
    }
  }
  const { starters, bench, ir } = rosterGroups(roster)
  const option = (player: MovePlayer) => {
    const chosen = value === player.espn_id
    const replaced = incoming?.replaces === player.espn_id
    return (
      <div key={player.espn_id} className={replaced ? 'move-slot-change' : undefined}>
        <label className={`move-pick${chosen ? ' is-chosen' : ''}`}>
          <input
            type="radio"
            className="move-pick-input"
            name={name}
            checked={chosen}
            disabled={disabled}
            aria-label={`Drop ${player.name}`}
            onChange={() => onChange(player.espn_id)}
            onKeyDown={(event) => onKeyDown(event, player.espn_id)}
          />
          <span className="lineup-slot-label">{player.slot}</span>
          <MovePlayerCard
            player={player}
            line={lines?.get(player.espn_id)}
            week={week}
            tag={chosen ? 'drop' : replaced ? 'bench' : undefined}
          />
        </label>
        {replaced && incoming && (
          <div className="move-slot-in">→ {incoming.player.name} starts here</div>
        )}
      </div>
    )
  }
  return (
    <div className="move-pick-list" role="radiogroup" aria-label="Player to drop">
      <label className={`move-pick move-pick-nobody${value == null ? ' is-chosen' : ''}`}>
        <input
          type="radio"
          className="move-pick-input"
          name={name}
          checked={value == null}
          disabled={disabled}
          onChange={() => onChange(null)}
          onKeyDown={(event) => onKeyDown(event, null)}
        />
        <span className="lineup-slot-label">—</span>
        <span>Nobody. Use an open roster spot.</span>
      </label>
      {starters.length > 0 && <div className="move-pick-group">Starters{week ? ` · week ${week}` : ''}</div>}
      {starters.map(option)}
      {bench.length > 0 && <div className="move-pick-group">Bench</div>}
      {bench.map(option)}
      {ir.length > 0 && <div className="move-pick-group">Injured reserve</div>}
      {ir.map(option)}
    </div>
  )
}
