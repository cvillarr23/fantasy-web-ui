import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryClient } from '../api/queryClient'
import { Badge, Group, Skeleton } from '@mantine/core'
import { scoreboardQuery } from '../api/weekReads'
import { useSelectedWeek } from '../hooks/useSelectedWeek'
import { useCurrentWeek } from '../hooks/useCurrentWeek'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { WeekSelector } from './ui/WeekSelector'
import { PageSkeleton, SkeletonRegion } from './skeletons'
import { LeagueNotConfigured } from './ui/LeagueNotConfigured'
import { PageHeader } from './ui/PageHeader'
import { ErrorAlert } from './ui/ErrorAlert'
import { EmptyState } from './ui/EmptyState'
import { InfoTip } from './ui/InfoTip'
import { formatNumber } from './ui/formatNumber'
import { ScoreboardCard, ScoreboardFeature } from './scoreboard/ScoreboardCard'
import { closestMatchup, ourMatchupPill, splitMatchups, weekStatus, weekStatusLabel, type PillTone } from './scoreboard/scoreboardFormat'
import { scoreboardGlossary } from './scoreboard/scoreboardGlossary'

const pillColor: Record<PillTone, string> = { good: 'teal', bad: 'red', neutral: 'gray' }

function SkeletonSide() {
  return (
    <div className="scoreboard-side">
      <Skeleton height={32} width={32} radius={6} />
      <div className="scoreboard-side-name"><Skeleton height={14} width="60%" /></div>
      <Skeleton height={32} width={110} />
    </div>
  )
}

// Same blocks as the loaded page (our matchup, then the league grid) so nothing jumps on load.
function ScoreboardSkeleton() {
  return (
    <SkeletonRegion label="Loading scoreboard" className="scoreboard-sections">
      <section className="scoreboard-feature">
        <div className="scoreboard-feature-sides"><SkeletonSide /><SkeletonSide /></div>
        <div className="scoreboard-feature-aside"><Skeleton height={64} /><Skeleton height={36} /></div>
      </section>
      <div className="scoreboard-grid">
        {Array.from({ length: 4 }, (_, card) => (
          <section key={card} className="scoreboard-matchup-card"><SkeletonSide /><SkeletonSide /></section>
        ))}
      </div>
    </SkeletonRegion>
  )
}

export function ScoreboardPage() {
  const { config, loading: configLoading } = useDraftConfig()
  const isConfigured = Boolean(config.league_id && config.team_id)

  const [week, setWeek, { isOverride, reset }] = useSelectedWeek()
  const currentWeek = useCurrentWeek()
  const weekValue = Number(week)
  const validWeek = Number.isFinite(weekValue) && weekValue > 0

  // Previous week's cards stay up (dimmed via aria-busy) while the next week loads.
  const query = useQuery({ ...scoreboardQuery(config, weekValue), placeholderData: keepPreviousData }, queryClient)
  const data = query.data ?? null
  const matchups = data?.matchups ?? null
  const error = query.error ? String(query.error) : null
  // A failed refresh keeps the last scoreboard on screen, dimmed, under an error with Retry.
  const stale = Boolean(error && matchups)
  const pending = query.isPending && validWeek

  if (!isConfigured) {
    if (configLoading) return <PageSkeleton title="Scoreboard" />
    return <LeagueNotConfigured title="Scoreboard" />
  }

  const shownWeek = data?.week ?? weekValue
  const status = matchups ? weekStatus(shownWeek, currentWeek, matchups) : null
  const { ours, others } = matchups ? splitMatchups(matchups, config.team_id) : { ours: null, others: [] }
  const played = matchups?.filter((m) => m.home && m.away).length ?? 0
  const ourPill = matchups ? ourMatchupPill(ours, config.team_id, status) : null
  const closest = matchups ? closestMatchup(matchups) : null

  const subtitle = matchups
    ? [`Week ${shownWeek}`, `${played} ${played === 1 ? 'matchup' : 'matchups'}`, status && weekStatusLabel[status]].filter(Boolean).join(' · ')
    : validWeek ? `Week ${weekValue}` : undefined

  return (
    <div className="dashboard">
      <PageHeader title="Scoreboard" level={1} subtitle={subtitle} />
      {(matchups || pending || error) && (
        <Group gap="xs" my="md" className="scoreboard-pills">
          {pending && <Badge size="lg" variant="light" color="gray">Your matchup …</Badge>}
          {!matchups && error && <Badge size="lg" variant="light" color="red">Scores unavailable</Badge>}
          {ourPill && (
            <Badge component="a" href="#scoreboard-yours" size="lg" variant="light" color={pillColor[ourPill.tone]}>{ourPill.text}</Badge>
          )}
          {closest && closest.matchup.home && closest.matchup.away && (
            <Badge component="a" href="#scoreboard-league" size="lg" variant="light" color="gray">
              Closest: {closest.matchup.home.name} vs {closest.matchup.away.name}, {formatNumber(closest.gap)} pts
            </Badge>
          )}
        </Group>
      )}
      <Group justify="space-between" align="center" mb="md">
        <WeekSelector week={week} onChange={setWeek} isOverride={isOverride} onReset={reset} />
      </Group>
      {error && (
        <ErrorAlert mb="md" onRetry={() => void query.refetch()}>
          {stale ? `Could not refresh the scoreboard. Showing the last data loaded. ${error}` : `Couldn't load the scoreboard. ${error}`}
        </ErrorAlert>
      )}
      {pending && <ScoreboardSkeleton />}
      {matchups && matchups.length === 0 && (
        <EmptyState tone="alert">No matchups in week {shownWeek}. ESPN has none for this week, usually because the season is over.</EmptyState>
      )}
      {matchups && matchups.length > 0 && (
        <div className={stale ? 'scoreboard-sections matchup-stale' : 'scoreboard-sections'} aria-busy={query.isPlaceholderData || undefined}>
          {ours && (
            <section id="scoreboard-yours" aria-labelledby="scoreboard-yours-heading">
              <h2 id="scoreboard-yours-heading" className="scoreboard-heading">Your matchup</h2>
              <ScoreboardFeature matchup={ours} teamId={config.team_id} status={status} week={shownWeek} />
            </section>
          )}
          {others.length > 0 && (
            <section id="scoreboard-league" aria-labelledby="scoreboard-league-heading">
              <h2 id="scoreboard-league-heading" className="scoreboard-heading">
                League Matchups{' '}
                <InfoTip label="actual and projected points" href={scoreboardGlossary.points.href}>{scoreboardGlossary.points.text}</InfoTip>
              </h2>
              <div className="scoreboard-grid">
                {others.map((matchup, index) => (
                  <ScoreboardCard key={matchup.home?.team_id ?? matchup.away?.team_id ?? index} matchup={matchup} status={status} week={shownWeek} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
