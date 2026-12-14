import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button, Group, Select, Stack, Table, Text, TextInput, UnstyledButton } from '@mantine/core'
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks'
import { Link } from 'react-router-dom'
import { queryClient } from '../api/queryClient'
import { getWaiverFreeAgents } from '../api/client'
import type { DraftConfig, FreeAgentEntry, FreeAgentSort } from '../api/types'
import { EspnCells, EspnHeaders } from './player/EspnColumns'
import { ESPN_COLUMN_COUNT, useEspnSort } from './player/useEspnSort'
import { InjuryBadge } from './player/InjuryBadge'
import { PlayerNameButton } from './player/PlayerNameButton'
import { formatPosRank, type EspnSortKey } from './player/espnMarket'
import { TableRowsSkeleton } from './skeletons'
import { Pager } from './ui/Pager'
import { ErrorAlert } from './ui/ErrorAlert'
import { formatNumber } from './ui/formatNumber'
import { EmptyState } from './ui/EmptyState'

export const FREE_AGENT_PAGE_SIZE = 25
const POSITIONS = ['', 'QB', 'RB', 'WR', 'TE', 'K', 'D/ST']
// Player, Projected, VORP, Suggested drop and the actions; the ESPN block sits between the
// suggested drop and the action buttons.
const COLUMN_COUNT = 5 + ESPN_COLUMN_COUNT
const SERVER_SORTS: { key: FreeAgentSort; label: string }[] = [
  { key: 'projected', label: 'Projected' },
  { key: 'vorp', label: 'VORP' },
]
const PHONE_ESPN_SORTS: { value: EspnSortKey; label: string }[] = [
  { value: 'rank', label: 'ESPN rank' },
  { value: 'start', label: 'ESPN start %' },
  { value: 'bench', label: 'ESPN bench %' },
  { value: 'change', label: 'ESPN 1-day change' },
]
// Below this width the table turns into one card per player.
const CARDS_QUERY = '(max-width: 720px)'

interface Props {
  config: DraftConfig
  week: number
  openRosterSlots: number
  /** Opens a player's popover by core player id. */
  onOpenPlayer?: (playerId: string) => void
}

function signed(value: number): string {
  return formatNumber(value, { signed: true, signZero: true })
}

function reviewLink(week: number, player: FreeAgentEntry, dropEspnId?: string): string {
  const params = new URLSearchParams({ kind: 'waiver', week: String(week), add: player.espn_id })
  if (dropEspnId) params.set('drop', dropEspnId)
  return `/moves/review?${params}`
}

export function FreeAgentBrowser({ config, week, openRosterSlots, onOpenPlayer }: Props) {
  const cards = useMediaQuery(CARDS_QUERY, false, { getInitialValueInEffect: false })
  const [search, setSearch] = useState('')
  const [q] = useDebouncedValue(search, 300)
  const [position, setPosition] = useState('')
  const [sort, setSort] = useState<FreeAgentSort>('vorp')
  const [offset, setOffset] = useState(0)
  const query = useQuery(
    {
      queryKey: ['waiver-free-agents', config.league_id, config.season, week, position, q, sort, offset],
      queryFn: () => getWaiverFreeAgents({
        season: config.season, week, position, q, sort, limit: FREE_AGENT_PAGE_SIZE, offset,
      }),
      enabled: Number.isInteger(week) && week > 0,
      // Paging, searching and re-sorting keep the current rows up (dimmed) instead of blanking.
      placeholderData: keepPreviousData,
    },
    queryClient,
  )
  const data = query.data
  const espnSort = useEspnSort(data?.free_agents, (player) => player.espn)
  // Projected and VORP sort the whole pool on the server, best first; the ESPN columns
  // re-sort the page on screen. Picking a server sort drops the on-screen one.
  const sortServer = (key: FreeAgentSort) => {
    espnSort.reset()
    setSort(key)
    setOffset(0)
  }
  const actions = (player: FreeAgentEntry) => (
    <Group gap="xs" wrap="nowrap">
      {openRosterSlots > 0 && (
        <Button component={Link} to={reviewLink(week, player)} size="xs">
          Add to open slot
        </Button>
      )}
      {/* Defaults to the suggested drop; the review page can change it. */}
      <Button
        component={Link}
        to={reviewLink(week, player, player.bench_player?.espn_id)}
        size="xs"
        variant={openRosterSlots > 0 ? 'default' : 'filled'}
      >
        Claim with drop
      </Button>
    </Group>
  )
  const name = (player: FreeAgentEntry) => (
    <PlayerNameButton name={player.name} onOpen={onOpenPlayer ? () => onOpenPlayer(player.player_id) : undefined} />
  )
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        Every unrostered player with an ESPN identity. Each claim opens the same review and
        confirmation step as a recommendation.
      </Text>
      <Group align="flex-end">
        <TextInput
          label="Search by name"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value)
            setOffset(0)
          }}
        />
        <Select
          label="Position"
          data={POSITIONS.map((p) => ({ value: p, label: p || 'All' }))}
          value={position}
          allowDeselect={false}
          onChange={(v) => {
            setPosition(v ?? '')
            setOffset(0)
          }}
        />
        {cards && (
          <Select
            label="Sort by"
            // Every sort the table offers, so the picker always names the active one, including
            // an ESPN column picked before the viewport narrowed.
            data={[...SERVER_SORTS.map(({ key, label }) => ({ value: key, label })), ...PHONE_ESPN_SORTS]}
            value={espnSort.sort?.key ?? sort}
            allowDeselect={false}
            onChange={(v) => {
              const espnKey = PHONE_ESPN_SORTS.find((option) => option.value === v)?.value
              if (espnKey) espnSort.pick(espnKey)
              else if (v) sortServer(v as FreeAgentSort)
            }}
          />
        )}
      </Group>
      {data?.source_mode === 'rolling_prior_weeks' && (
        <Text size="xs" c="dimmed">
          Using prior-week averages (weeks {data.source_weeks?.join(', ')}) until this week&apos;s
          projections land.
        </Text>
      )}
      {query.error ? (
        // Not the empty state: a failed load must not read as "nobody is available".
        <ErrorAlert onRetry={() => void query.refetch()}>{query.error.message}</ErrorAlert>
      ) : (
        <>
          {cards ? (
            <ul className="free-agent-cards" aria-label="Free agents" aria-busy={query.isPlaceholderData || query.isLoading || undefined}>
              {query.isLoading ? <li className="free-agent-card">Loading free agents…</li> : espnSort.sorted?.map((player) => (
                <li className="free-agent-card" key={player.espn_id}>
                  <Group justify="space-between" gap="xs">
                    <Text fw={700} size="sm" component="span">{name(player)}</Text>
                    <Group gap={6}>
                      <Text size="xs">{player.position} · {player.pro_team}</Text>
                      <InjuryBadge status={player.injury_status} />
                    </Group>
                  </Group>
                  <dl className="free-agent-card-stats">
                    <div><dt>Projected</dt><dd className="waiver-projected">{formatNumber(player.projected_points)}</dd></div>
                    <div><dt>VORP</dt><dd>{formatNumber(player.vorp_score)}</dd></div>
                    <div><dt>ESPN rank</dt><dd>{formatPosRank(player.position, player.espn?.pos_rank) ?? '—'}</dd></div>
                    <div><dt>Started</dt><dd>{player.espn?.percent_started == null ? '—' : `${Math.round(player.espn.percent_started)}%`}</dd></div>
                  </dl>
                  <Text size="xs">
                    Drop: {player.bench_player ? player.bench_player.name : '—'}
                    {player.bench_player && player.vorp_delta != null && ` (swap ${signed(player.vorp_delta)} VORP)`}
                  </Text>
                  {actions(player)}
                </li>
              ))}
            </ul>
          ) : (
          <Table.ScrollContainer minWidth={940}>
            <Table aria-label="Free agents" aria-busy={query.isPlaceholderData || query.isLoading || undefined}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Player</Table.Th>
                  {SERVER_SORTS.map(({ key, label }) => {
                    const active = sort === key && !espnSort.sort
                    return (
                      <Table.Th key={key} aria-sort={active ? 'descending' : 'none'}>
                        <UnstyledButton onClick={() => sortServer(key)} fz="inherit" fw="inherit">
                          {label}{active && ' ▾'}
                        </UnstyledButton>
                      </Table.Th>
                    )
                  })}
                  <Table.Th>Suggested drop</Table.Th>
                  <EspnHeaders sort={espnSort.sort} onSort={espnSort.toggle} />
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {query.isLoading ? (
                  <TableRowsSkeleton columns={COLUMN_COUNT} />
                ) : (
                  espnSort.sorted?.map((player) => (
                    <Table.Tr key={player.espn_id}>
                      <Table.Td>
                        <Text fw={700} size="sm" component="div">{name(player)}</Text>
                        <Group gap={6}>
                          <Text size="xs">{player.position} · {player.pro_team}</Text>
                          <InjuryBadge status={player.injury_status} />
                        </Group>
                      </Table.Td>
                      <Table.Td>{formatNumber(player.projected_points)}</Table.Td>
                      <Table.Td>{formatNumber(player.vorp_score)}</Table.Td>
                      <Table.Td>
                        {player.bench_player ? (
                          <>
                            <Text size="sm">{player.bench_player.name}</Text>
                            {player.vorp_delta != null && (
                              <Text size="xs" c="dimmed">Swap {signed(player.vorp_delta)} VORP</Text>
                            )}
                          </>
                        ) : (
                          <Text size="sm" c="dimmed">—</Text>
                        )}
                      </Table.Td>
                      <EspnCells position={player.position} espn={player.espn} />
                      <Table.Td>{actions(player)}</Table.Td>
                    </Table.Tr>
                  ))
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          )}
          {data && data.free_agents.length === 0 && (
            <EmptyState>No free agents match.</EmptyState>
          )}
          {data && data.total > 0 && (
            <Pager
              buttonVariant="default"
              previousDisabled={!offset}
              nextDisabled={offset + FREE_AGENT_PAGE_SIZE >= data.total}
              onPrevious={() => setOffset(Math.max(0, offset - FREE_AGENT_PAGE_SIZE))}
              onNext={() => setOffset(offset + FREE_AGENT_PAGE_SIZE)}
              summary={<>{offset + 1}–{Math.min(offset + data.free_agents.length, data.total)} of {data.total}</>}
            />
          )}
        </>
      )}
    </Stack>
  )
}
