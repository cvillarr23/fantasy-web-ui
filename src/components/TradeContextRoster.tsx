import { Table, Text } from '@mantine/core'
import type { TradeContextPlayer, TradeContextTeam } from '../api/types'

import { contextNumber } from './tradeContextFormat'
import { ByeBadge } from './player/ByeBadge'
import { InjuryBadge, injuryBadge } from './player/InjuryBadge'
import { EspnCells, EspnHeaders } from './player/EspnColumns'
import { useEspnSort } from './player/useEspnSort'
import { vorpCell, vorpSummary } from './player/vorpSummary'

export function TradeContextRoster({ team, week }: { team: TradeContextTeam; week: number }) {
  const espnSort = useEspnSort(team.roster, (player) => player.espn)
  return (
    <section aria-label="Counterparty roster">
      <h3>{team.name}: current roster</h3>
      <Text size="sm" c="dimmed">VORP and projections are for week {week}.</Text>
      {team.bye_outlook && team.bye_outlook.crunch_weeks.length > 0 && (
        <Text size="sm">
          Their byes leave them short in {team.bye_outlook.crunch_weeks.map((w) => `week ${w}`).join(', ')}: a player who plays then is worth more to them.
        </Text>
      )}
      {!team.roster.length ? <Text>No players in the current roster snapshot.</Text> : (
        <Table.ScrollContainer minWidth={900}>
          <Table>
            <Table.Thead><Table.Tr>
              {['Player', 'Position / NFL team', 'Slot / eligible', 'Injury', 'VORP', 'Projected points'].map((label) => <Table.Th key={label}>{label}</Table.Th>)}
              <EspnHeaders sort={espnSort.sort} onSort={espnSort.toggle} />
            </Table.Tr></Table.Thead>
            <Table.Tbody>{espnSort.sorted?.map((player) => (
              <Table.Tr key={player.espn_id}>
                <Table.Td>
                  <Text>{player.name || `ESPN player ${player.espn_id}`}</Text>
                  <Text size="xs" c="dimmed">ESPN {player.espn_id} · {player.player_id === null ? 'Internal mapping unavailable' : `Internal ${player.player_id}`}</Text>
                </Table.Td>
                <Table.Td>
                  {player.position ?? 'Unknown'} / {player.nfl_team ?? 'Unknown'}{' '}
                  <ByeBadge byeWeek={player.nfl_bye_week} week={week} />
                </Table.Td>
                <Table.Td>{player.slot ?? 'Unknown'} / {player.eligible_slots.join(', ') || 'Unknown'}</Table.Td>
                <Table.Td>{_injuryCell(player.injury_status)}</Table.Td>
                <Table.Td>{vorpCell(vorpSummary(player, week))}</Table.Td>
                <Table.Td>{_projectedCell(player, week)}</Table.Td>
                <EspnCells position={player.position} espn={player.espn} />
              </Table.Tr>
            ))}</Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </section>
  )
}

/** A badge for an injury; a healthy or missing status stays in words so the cell is never empty. */
function _injuryCell(status: string | null) {
  if (injuryBadge(status)) return <InjuryBadge status={status} />
  return status ?? 'Not reported'
}

/** Core writes no projection for a player's bye week, so say so instead of "Unknown". */
function _projectedCell(player: TradeContextPlayer, week: number): string {
  const projected = player.metrics[String(week)]?.projected_points
  return projected == null && player.nfl_bye_week === week ? 'Bye' : contextNumber(projected)
}
