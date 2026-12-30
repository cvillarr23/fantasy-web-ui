import { useState } from 'react'
import { Button, TextInput } from '@mantine/core'
import { InjuryBadge } from './player/InjuryBadge'
import { PlayerCard } from './player/PlayerCard'
import type { PlayerSearchResult } from '../api/types'
import { formatNumber } from './ui/formatNumber'

interface Props {
  query: string
  onQueryChange: (query: string) => void
  results: PlayerSearchResult[]
  isSearching: boolean
  onSelect: (player: PlayerSearchResult) => void
  selected: PlayerSearchResult | null
  onClear: () => void
}

function PlayerStats({ player }: { player: PlayerSearchResult }) {
  return (
    <span className="player-picker-stats">
      {player.vorp_score !== null && <span className="candidate-score">VORP {formatNumber(player.vorp_score)}</span>}
      {player.projected_points !== null && <span className="candidate-score">Proj {formatNumber(player.projected_points)}</span>}
      <InjuryBadge status={player.injury_status} />
    </span>
  )
}

export function PlayerPicker({ query, onQueryChange, results, isSearching, onSelect, selected, onClear }: Props) {
  const [open, setOpen] = useState(false)
  const hasQuery = query.trim().length >= 2

  if (selected) {
    return (
      <div className="player-picker-selected">
        <PlayerCard
          variant="row"
          player={{ id: selected.player_id, name: selected.name, position: selected.position, team: selected.team, espn: selected.espn }}
          stats={<PlayerStats player={selected} />}
        />
        <Button variant="subtle" size="xs" onClick={onClear}>Change</Button>
      </div>
    )
  }

  return (
    <div className="player-picker">
      <TextInput
        placeholder="Search player by name…"
        value={query}
        onChange={(e) => {
          onQueryChange(e.currentTarget.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && results.length > 0 && (
        <ul className="player-picker-results">
          {results.map((p) => (
            <li
              key={p.player_id}
              onMouseDown={() => {
                onSelect(p)
                onQueryChange('')
                setOpen(false)
              }}
            >
              <PlayerCard
                variant="row"
                player={{ id: p.player_id, name: p.name, position: p.position, team: p.team, espn: p.espn }}
                stats={<PlayerStats player={p} />}
              />
            </li>
          ))}
        </ul>
      )}
      {open && hasQuery && !isSearching && results.length === 0 && (
        <div className="player-picker-empty">No matches.</div>
      )}
    </div>
  )
}
