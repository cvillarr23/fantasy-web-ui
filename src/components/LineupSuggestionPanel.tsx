import { Badge, Button, Text } from '@mantine/core'
import { PlayerCard } from './player/PlayerCard'
import { PlayerListSkeleton } from './skeletons'
import type { LineupPlayerLine, LineupRosterResponse } from '../api/types'
import { buildSuggestions, type Suggestion } from './lineupSuggestions'
import { PlayerStatusBadges } from './player/PlayerStatusBadges'
import { EmptyState } from './ui/EmptyState'
import { formatNumber } from './ui/formatNumber'

interface Props {
  roster: LineupRosterResponse
  /** The suggestions still open to stage; defaults to every suggestion on the roster. */
  suggestions?: Suggestion[]
  onApply: (starter: LineupPlayerLine, benchPlayer: LineupPlayerLine) => void
}

export function LineupSuggestionPanel({ roster, suggestions = buildSuggestions(roster), onApply }: Props) {

  return (
    <section className="lineup-suggestion-panel">
      <h3>Suggested moves</h3>
      {suggestions.length === 0 ? (
        <EmptyState>No suggested moves this week.</EmptyState>
      ) : (
        <ul className="lineup-suggestion-list">
          {suggestions.map(({ starter, benchPlayer, vorpDelta, explanation, applicable }) => (
            <li key={starter.player_id} className="lineup-suggestion-row">
              <span className="lineup-suggestion-players">
                <PlayerCard
                  variant="row"
                  player={{ id: starter.player_id, name: starter.name, position: starter.position, espn: starter.espn }}
                  meta={`(${starter.slot})`}
                  badges={
                    <PlayerStatusBadges player={starter} />
                  }
                />
                <span aria-hidden="true"> → </span>
                <PlayerCard
                  variant="row"
                  player={{ id: benchPlayer.player_id, name: benchPlayer.name, position: benchPlayer.position, espn: benchPlayer.espn }}
                  badges={
                    <PlayerStatusBadges player={benchPlayer} />
                  }
                />
              </span>
              <Badge color={vorpDelta > 0 ? 'green' : 'gray'} size="sm">
                VORP {formatNumber(vorpDelta, { signed: true })}
              </Badge>
              {applicable && (
                <Button size="xs" variant="light" onClick={() => onApply(starter, benchPlayer)}>
                  Apply
                </Button>
              )}
              {explanation && (
                <Text c="dimmed" size="xs" className="lineup-suggestion-explanation">
                  {explanation}
                </Text>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Shown while the roster (which carries the optimizer's suggestions) is still loading.
export function LineupSuggestionPanelSkeleton() {
  return (
    <section className="lineup-suggestion-panel">
      <h3>Suggested moves</h3>
      <PlayerListSkeleton rows={2} variant="row" label="Loading suggestions" />
    </section>
  )
}
