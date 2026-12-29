import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Checkbox, Group, Select, Table, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { queryClient } from '../../api/queryClient'
import type { DraftConfig } from '../../api/types'
import { TableSkeleton } from '../skeletons'
import { EmptyState } from '../ui/EmptyState'
import { ErrorAlert } from '../ui/ErrorAlert'
import { InfoTip } from '../ui/InfoTip'
import { Pager } from '../ui/Pager'
import { WeekSelector } from '../ui/WeekSelector'
import { formatNumber } from '../ui/formatNumber'
import { gamedayHref } from './leagueFormat'
import { leagueGlossary } from './leagueGlossary'
import { leadersQuery } from './leagueQueries'

const PAGE_SIZE = 50
const HEADERS = ['Rank', 'Player', 'Pos · NFL', 'Fantasy team', 'Points', 'Projected']

interface Props {
  config: DraftConfig
  week: number | string
  onWeekChange: (week: number | string) => void
  isOverride: boolean
  onReset: () => void
  /** Fantasy team name to ESPN team id, so a rostered player links to that team's matchup. */
  teamIds: Map<string, string>
}

export function PlayerLeaders({ config, week, onWeekChange, isOverride, onReset, teamIds }: Props) {
  const weekValue = Number(week)
  const [search, setSearch] = useState('')
  const [q] = useDebouncedValue(search, 300)
  const [position, setPosition] = useState('')
  const [owner, setOwner] = useState('')
  const [totals, setTotals] = useState(false)
  const [offset, setOffset] = useState(0)
  const query = useQuery(leadersQuery(config, weekValue, { offset, q, position, owner, totals }), queryClient)
  const data = query.data
  const error = query.error ? String(query.error) : null
  const matchupHref = (ownerName: string | undefined) => {
    const id = ownerName ? teamIds.get(ownerName) : undefined
    return id ? gamedayHref(weekValue, id, config.team_id) : null
  }
  // Every filter change starts again at the first page.
  const filter = <T,>(set: (value: T) => void) => (value: T) => { set(value); setOffset(0) }

  return (
    <section aria-label="Player leaders" className="league-leaders">
      <Group align="end" mb="md" gap="md">
        <WeekSelector week={week} onChange={onWeekChange} isOverride={isOverride} onReset={onReset} />
        <TextInput label="Player" placeholder="Search by name" value={search} onChange={(e) => filter(setSearch)(e.currentTarget.value)} />
        <Select label="Position" value={position} onChange={(v) => filter(setPosition)(v ?? '')}
          data={[{ value: '', label: 'All' }, 'QB', 'RB', 'WR', 'TE', 'K', 'D/ST']} allowDeselect={false} />
        <Select label="Roster" value={owner} onChange={(v) => filter(setOwner)(v ?? '')} allowDeselect={false}
          data={[
            { value: '', label: 'Everyone' },
            { value: 'mine', label: 'My team' },
            { value: 'free', label: 'Free agents' },
            { value: 'rostered', label: 'Rostered' },
          ]} />
        <Checkbox label="Season totals" checked={totals} onChange={(e) => filter(setTotals)(e.currentTarget.checked)} />
      </Group>
      {error && (
        <ErrorAlert mb="md" onRetry={() => void query.refetch()}>
          {data ? `Could not refresh player leaders. Showing the last data loaded. ${error}` : `Couldn't load player leaders. ${error}`}
        </ErrorAlert>
      )}
      {query.isPending && Number.isInteger(weekValue) && weekValue > 0 && (
        <TableSkeleton label="Loading player leaders" columns={HEADERS.length} rows={12} headers={HEADERS} />
      )}
      {data && data.items.length === 0 && (
        <EmptyState tone="alert">No players match this selection. Clear the player search, or pick another position or roster.</EmptyState>
      )}
      {data && data.items.length > 0 && (
        <>
          {data.scoring && <p className="standings-meta">{data.scoring} · {totals ? 'Season totals' : `Week ${weekValue}`}</p>}
          <Table.ScrollContainer minWidth={640}>
            <Table className={error ? 'standings-table matchup-stale' : 'standings-table'} aria-busy={query.isPlaceholderData || undefined}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Rank</Table.Th>
                  <Table.Th>Player</Table.Th>
                  <Table.Th>Pos · NFL</Table.Th>
                  <Table.Th>Fantasy team</Table.Th>
                  <Table.Th className="standings-num">
                    Points <InfoTip label="points and projected" href={leagueGlossary.leaderPoints.href}>{leagueGlossary.leaderPoints.text}</InfoTip>
                  </Table.Th>
                  <Table.Th className="standings-num">Projected</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.items.map((row) => {
                  const href = matchupHref(row.owner)
                  return (
                    <Table.Tr key={row.id}>
                      <Table.Td className="standings-rank">{row.rank}</Table.Td>
                      <Table.Td>{href ? <Link to={href} className="standings-team-name">{row.name}</Link> : row.name}</Table.Td>
                      <Table.Td className="standings-dim">{[row.position, row.team].filter(Boolean).join(' · ')}</Table.Td>
                      <Table.Td className="standings-dim">
                        {!row.owner ? 'Free agent' : href ? <Link to={href} className="standings-owner-link">{row.owner}</Link> : row.owner}
                      </Table.Td>
                      <Table.Td className="standings-num">{formatNumber(row.points)}</Table.Td>
                      <Table.Td className="standings-num standings-projected">{formatNumber(row.projected)}</Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {(offset > 0 || data.total > PAGE_SIZE) && (
            <Pager
              previousDisabled={!offset}
              nextDisabled={offset + PAGE_SIZE >= data.total}
              onPrevious={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              onNext={() => setOffset(offset + PAGE_SIZE)}
              summary={`${offset + 1}–${Math.min(offset + PAGE_SIZE, data.total)} of ${data.total} players`}
            />
          )}
        </>
      )}
    </section>
  )
}
