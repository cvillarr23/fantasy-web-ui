import { useMemo, useState, type MouseEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Group, SegmentedControl, Skeleton, Stack } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { queryClient } from '../api/queryClient'
import { scoreboardQuery } from '../api/weekReads'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { useSelectedWeek } from '../hooks/useSelectedWeek'
import { useTeamNames } from '../hooks/useTeamNames'
import { useTradeContext } from '../hooks/useTradeContext'
import { PageSkeleton, SkeletonRegion, TableSkeleton } from './skeletons'
import { EmptyState } from './ui/EmptyState'
import { ErrorAlert } from './ui/ErrorAlert'
import { LeagueNotConfigured } from './ui/LeagueNotConfigured'
import { PageHeader } from './ui/PageHeader'
import { formatNumber } from './ui/formatNumber'
import { StandingsTable } from './league/StandingsTable'
import { PlayerLeaders } from './league/PlayerLeaders'
import { standingsQuery } from './league/leagueQueries'
import { difficultyWord, formatRecord, horizonLabel, ordinal, standingsRowId, strongestTeam, teamIdsByName } from './league/leagueFormat'

const TITLE = 'Standings & leaders'
// Below this width the standings table turns into one card per team.
const CARDS_QUERY = '(max-width: 720px)'
// Upcoming matchup difficulty covers the same four weeks the Trades page values by default.
const DIFFICULTY_HORIZON = 4
const STANDINGS_HEADERS = ['Rank', 'Team', 'Record', 'Points for', 'Points against', 'Strength', 'Upcoming matchup difficulty', '']

type View = 'standings' | 'player-leaders'

function StandingsSkeleton({ cards }: { cards: boolean }) {
  if (!cards) return <TableSkeleton label="Loading standings" columns={STANDINGS_HEADERS.length} rows={10} headers={STANDINGS_HEADERS} />
  return (
    <SkeletonRegion label="Loading standings" className="standings-cards">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="standings-card">
          <Skeleton height={20} width="70%" />
          <Skeleton height={14} width="50%" />
          <Skeleton height={22} width="80%" radius="xl" />
        </div>
      ))}
    </SkeletonRegion>
  )
}

export function LeaguePage() {
  const { config, loading: configLoading } = useDraftConfig()
  const isConfigured = Boolean(config.league_id && config.team_id)
  const [week, setWeek, { isOverride, reset }] = useSelectedWeek()
  const weekValue = Number(week)
  const validWeek = Number.isInteger(weekValue) && weekValue > 0
  const [view, setView] = useState<View>('standings')
  const cards = useMediaQuery(CARDS_QUERY, false, { getInitialValueInEffect: false })

  const standings = useQuery(standingsQuery(config, weekValue), queryClient)
  const context = useTradeContext(config, week, DIFFICULTY_HORIZON)
  // Standings carry no logos; the scoreboard for the same week does, and is usually cached.
  const scoreboard = useQuery(scoreboardQuery(config, weekValue), queryClient)
  const teamNames = useTeamNames()
  const teamIds = useMemo(() => teamIdsByName(teamNames), [teamNames])
  const logos = useMemo(() => {
    const map = new Map<string, string>()
    for (const matchup of scoreboard.data?.matchups ?? []) {
      for (const side of [matchup.home, matchup.away]) if (side?.logo_url) map.set(side.team_id, side.logo_url)
    }
    return map
  }, [scoreboard.data])

  if (!isConfigured) {
    if (configLoading) return <PageSkeleton title={TITLE} />
    return <LeagueNotConfigured title={TITLE} />
  }

  const data = standings.data ?? null
  const rows = data?.items ?? []
  const error = standings.error ? String(standings.error) : null
  // A failed refresh keeps the last standings on screen, dimmed, under an error with Retry.
  const stale = Boolean(error && data)
  const pending = standings.isPending && validWeek
  const contextError = context.error ? String(context.error) : null
  const strengthData = context.data

  const ours = rows.find((row) => row.id === config.team_id)
  const strongest = strongestTeam(rows, strengthData)
  const ourDifficulty = strengthData?.teams[config.team_id]?.schedule_strength_z
  const horizon = strengthData ? horizonLabel(strengthData) : null

  // Pills point at a standings row; from Player leaders they switch views first.
  const jumpToRow = (teamId: string) => (event: MouseEvent) => {
    if (view === 'standings') return
    event.preventDefault()
    setView('standings')
    requestAnimationFrame(() => document.getElementById(standingsRowId(teamId))?.scrollIntoView({ block: 'center' }))
  }
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['league', config.league_id] })
    void context.refetch()
  }

  const subtitle = [
    validWeek && `Week ${weekValue}`,
    'Season to date',
    data && `Updated ${new Date(data.updated_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="dashboard">
      <PageHeader title={TITLE} level={1} subtitle={subtitle}
        actions={<Button variant="default" onClick={refresh}>Refresh</Button>} />
      <Group gap="xs" my="md" className="standings-pills">
        {pending && <Badge size="lg" variant="light" color="gray">Your rank …</Badge>}
        {!data && error && <Badge size="lg" variant="light" color="red">Standings unavailable</Badge>}
        {ours && (
          <Badge component="a" href={`#${standingsRowId(ours.id)}`} onClick={jumpToRow(ours.id)} size="lg" variant="light"
            color={ours.rank <= Math.ceil(rows.length / 2) ? 'teal' : 'gray'}>
            You: {ordinal(ours.rank)} · {formatRecord(ours)}
          </Badge>
        )}
        {data && rows.length > 0 && context.isPending && <Badge size="lg" variant="light" color="gray">Strength …</Badge>}
        {data && rows.length > 0 && !strengthData && contextError && <Badge size="lg" variant="light" color="red">Strength unavailable</Badge>}
        {strongest && (
          <Badge component="a" href={`#${standingsRowId(strongest.row.id)}`} onClick={jumpToRow(strongest.row.id)} size="lg" variant="light" color="gray">
            Strongest: {strongest.row.name} {formatNumber(strongest.z, { digits: 2, signed: true })}
          </Badge>
        )}
        {ours && horizon && ourDifficulty != null && Number.isFinite(ourDifficulty) && (
          <Badge size="lg" variant="light" color="gray">
            {horizon}: {difficultyWord(ourDifficulty)} matchups ({formatNumber(ourDifficulty, { digits: 2, signed: true })})
          </Badge>
        )}
      </Group>
      <SegmentedControl mb="md" value={view} onChange={(value) => setView(value as View)}
        data={[{ value: 'standings', label: 'Team standings' }, { value: 'player-leaders', label: 'Player leaders' }]} />
      {view === 'player-leaders' ? (
        <Stack gap="md">
          <PlayerLeaders
            config={config}
            week={week}
            onWeekChange={setWeek}
            isOverride={isOverride}
            onReset={reset}
            teamIds={teamIds}
          />
        </Stack>
      ) : (
        <Stack gap="md">
          {error && (
            <ErrorAlert onRetry={() => void standings.refetch()}>
              {stale ? `Could not refresh the standings. Showing the last data loaded. ${error}` : `Couldn't load the standings. ${error}`}
            </ErrorAlert>
          )}
          {data && rows.length > 0 && !strengthData && contextError && (
            <ErrorAlert onRetry={() => void context.refetch()}>
              Strength and upcoming matchup difficulty could not be loaded, so those columns show unknown. {contextError}
            </ErrorAlert>
          )}
          {pending && <StandingsSkeleton cards={cards} />}
          {data && rows.length === 0 && (
            <EmptyState tone="alert">No standings yet. ESPN has none for this season, usually because the draft has not happened.</EmptyState>
          )}
          {data && rows.length > 0 && (
            <section aria-label="Team standings" className={stale ? 'matchup-stale' : undefined}>
              <p className="standings-meta">{[data.scoring, 'Official ESPN standings'].filter(Boolean).join(' · ')}</p>
              {data.coverage && <p className="standings-meta">{data.coverage}</p>}
              <StandingsTable rows={rows} context={strengthData} logos={logos} week={validWeek ? weekValue : 1} ourTeamId={config.team_id} cards={cards} />
            </section>
          )}
        </Stack>
      )}
    </div>
  )
}
