import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { queryClient } from '../api/queryClient'
import type { MatchupTeamSide } from '../api/types'
import { matchupQuery, scoreboardQuery } from '../api/weekReads'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { useOpenGame } from '../hooks/useOpenGame'
import { useOpenScoringGuide } from '../hooks/useOpenScoringGuide'
import { useRecentNews } from '../hooks/useRecentNews'
import { useSelectedWeek } from '../hooks/useSelectedWeek'
import { RailSkeleton, SummarySkeleton } from './gamedaySkeletons'
import { MatchupSummary } from './matchup/MatchupSummary'
import { MatchupTeamCard } from './matchup/MatchupTeamCard'
import { sideCounts } from './matchup/matchupLive'
import { corePlayerIds } from './player/corePlayerIds'
import { PlayerSummaryPopover } from './player/PlayerSummaryPopover'
import { hasTeam, isBye } from './scoreboard/scoreboardFormat'
import { PageSkeleton } from './skeletons'
import { EmptyState } from './ui/EmptyState'
import { ErrorAlert } from './ui/ErrorAlert'
import { LeagueNotConfigured } from './ui/LeagueNotConfigured'
import { PageHeader } from './ui/PageHeader'
import { WeekSelector } from './ui/WeekSelector'

function sideIds(side: MatchupTeamSide | undefined): string[] {
  return side ? corePlayerIds([...side.starters, ...side.bench]) : []
}

/** Another team's matchup for a week, read-only: both teams' totals and starters, labelled Home
 * and Away. It has no lineup editor, lineup checks or live feed, which are about our team. */
export function GamedayTeamView({ teamId }: { teamId: string }) {
  const { config, loading: configLoading } = useDraftConfig()
  const isConfigured = Boolean(config.league_id && config.team_id)
  const [week, setWeek, { isOverride, reset }] = useSelectedWeek()
  const weekValue = Number(week)
  const validWeek = Number.isFinite(weekValue) && weekValue > 0
  const openGame = useOpenGame()
  const openScoringGuide = useOpenScoringGuide()

  const query = useQuery({ ...matchupQuery(config, weekValue, teamId), placeholderData: keepPreviousData }, queryClient)
  const matchup = query.data ?? null
  // Home and Away, and whether a 404 is a bye, come from the week's scoreboard (cached by the
  // Scoreboard page, which links here).
  const scoreboard = useQuery(scoreboardQuery(config, weekValue), queryClient)
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)
  const firstNews = useRecentNews(sideIds(matchup?.our_team))
  const secondNews = useRecentNews(sideIds(matchup?.opponent))

  if (!isConfigured) {
    if (configLoading) return <PageSkeleton title="Gameday" />
    return <LeagueNotConfigured title="Gameday" />
  }

  const entry = scoreboard.data?.matchups.find((m) => hasTeam(m, teamId)) ?? null
  const role = (id: string) => entry?.home?.team_id === id ? 'Home' : entry?.away?.team_id === id ? 'Away' : null
  const firstLabel = role(teamId) ?? 'Team'
  const secondLabel = firstLabel === 'Home' ? 'Away' : firstLabel === 'Away' ? 'Home' : 'Opponent'
  const teamName = matchup?.our_team.team.name ?? (entry ? (entry.home?.team_id === teamId ? entry.home : entry.away)?.name : undefined)

  const error = query.error ? String(query.error) : null
  const stale = Boolean(error && matchup)
  const pending = validWeek && query.isPending && !matchup
  const notFound = query.data === null
  const shownWeek = matchup?.week ?? (validWeek ? weekValue : null)
  const subtitle = matchup
    ? `Week ${matchup.week} · ${matchup.our_team.team.name} vs ${matchup.opponent.team.name} · read-only`
    : shownWeek === null ? undefined : `Week ${shownWeek} · read-only`
  const ourMatchup = `/gameday${validWeek ? `?week=${weekValue}` : ''}`

  return (
    <div className="dashboard gameday">
      <PageHeader title="Gameday" level={1} subtitle={subtitle} actions={<WeekSelector week={week} onChange={setWeek} isOverride={isOverride} onReset={reset} />} />
      <div className="gameday-team-note" role="note">
        <Text size="sm">
          Viewing the matchup for {teamName ?? 'another team'}. It's read-only: nothing here changes a lineup.
        </Text>
        <Button component={Link} to={ourMatchup} size="xs" variant="light">Back to your matchup</Button>
      </div>
      {error && (
        <ErrorAlert mb="md" onRetry={() => void query.refetch()}>
          {stale ? `Could not refresh this matchup. Showing the last data loaded. ${error}` : `Couldn't load this matchup. ${error}`}
        </ErrorAlert>
      )}
      {pending && (
        <>
          <SummarySkeleton />
          <div className="matchup-columns"><RailSkeleton label="Home" /><RailSkeleton label="Away" /></div>
        </>
      )}
      {notFound && (
        <EmptyState tone="alert">
          {entry && isBye(entry)
            ? `${teamName ?? 'This team'} has a bye in week ${shownWeek}: no opponent.`
            : `No matchup for this team in week ${shownWeek}. The team may not be in this league, or the week is outside the season.`}
        </EmptyState>
      )}
      {matchup && (
        <div className={stale ? 'matchup-stale' : undefined} aria-busy={query.isPlaceholderData || undefined}>
          <MatchupSummary
            ours={matchup.our_team.team}
            opponent={matchup.opponent.team}
            oursCounts={sideCounts(matchup.our_team)}
            opponentCounts={sideCounts(matchup.opponent)}
            labels={{ ours: firstLabel, opponent: secondLabel }}
          />
          <div className="matchup-columns">
            <MatchupTeamCard id="matchup-first" side={matchup.our_team} label={firstLabel} onOpenPlayer={setOpenPlayerId} recentNews={firstNews} />
            <MatchupTeamCard id="matchup-second" side={matchup.opponent} label={secondLabel} onOpenPlayer={setOpenPlayerId} recentNews={secondNews} />
          </div>
        </div>
      )}
      {openPlayerId && (
        <PlayerSummaryPopover
          playerId={openPlayerId}
          onClose={() => setOpenPlayerId(null)}
          onOpenGame={openGame}
          onOpenScoringGuide={openScoringGuide}
        />
      )}
    </div>
  )
}
