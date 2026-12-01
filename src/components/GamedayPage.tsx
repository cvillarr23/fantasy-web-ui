import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryClient } from '../api/queryClient'
import { SegmentedControl, Skeleton } from '@mantine/core'
import { useLocation } from 'react-router-dom'
import type { FeedItem, MatchupResponse, MatchupTeamSide } from '../api/types'
import {
  lineupRosterQuery, matchupFeedQuery, matchupQuery, rosterDeficitsQuery, scoreboardQuery,
} from '../api/weekReads'
import { useSelectedWeek } from '../hooks/useSelectedWeek'
import { useCurrentWeek } from '../hooks/useCurrentWeek'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { useOpenGame } from '../hooks/useOpenGame'
import { useOpenScoringGuide } from '../hooks/useOpenScoringGuide'
import { useRecentNews } from '../hooks/useRecentNews'
import { ByeCrunchBanner } from './ByeCrunchBanner'
import { LineupEditor } from './LineupEditor'
import { LineupSummaryPills, type LineupJumpTarget } from './LineupSummaryPills'
import { buildSuggestions } from './lineupSuggestions'
import { injuredStarterCount, positionShortfalls, unavailableByPosition } from './lineupSummary'
import { RosterDeficitsGrid } from './RosterDeficitsGrid'
import { PageSkeleton, SkeletonRegion } from './skeletons'
import { LeagueNotConfigured } from './ui/LeagueNotConfigured'
import { PageHeader } from './ui/PageHeader'
import { EmptyState } from './ui/EmptyState'
import { ErrorAlert } from './ui/ErrorAlert'
import { WeekSelector } from './ui/WeekSelector'
import { GamesPanel } from './matchup/GamesPanel'
import { MatchupFeed } from './matchup/MatchupFeed'
import { MatchupSummary } from './matchup/MatchupSummary'
import { MatchupTeamCard } from './matchup/MatchupTeamCard'
import { latestUpdate, matchupGames, sideCounts } from './matchup/matchupLive'
import { knownScore, teamInitials } from './matchup/matchupFormat'
import type { FeedContext } from './matchup/FeedRow'
import { hasTeam, isBye } from './scoreboard/scoreboardFormat'
import { corePlayerIds } from './player/corePlayerIds'
import { gamePath } from './game/gameRoutes'
import { PlayerSummaryPopover } from './player/PlayerSummaryPopover'

/** Core ids of one side's players, for its News badges. */
function sideIds(side: MatchupTeamSide | undefined): string[] {
  return side ? corePlayerIds([...side.starters, ...side.bench]) : []
}

/** Lineup slot (QB, FLEX, BE, IR, ...) by ESPN id for both sides, so feed rows can say where a
 * player lines up. */
function slotsByEspnId(matchup: MatchupResponse): Record<string, string> {
  const slots: Record<string, string> = {}
  for (const side of [matchup.our_team, matchup.opponent]) {
    for (const line of side.starters) if (line.espn_id) slots[line.espn_id] = line.slot
    for (const line of side.bench) if (line.espn_id) slots[line.espn_id] = line.slot
  }
  return slots
}

/** Our actual points by ESPN id from a matchup, for a week other than the current one. */
function ourPointsByEspnId(matchup: MatchupResponse): Record<string, number | null> {
  const points: Record<string, number | null> = {}
  for (const line of [...matchup.our_team.starters, ...matchup.our_team.bench]) {
    if (line.espn_id) points[line.espn_id] = knownScore(line.points)
  }
  return points
}

const FLASH_MS = 1800

/** Scrolls to what a summary pill counts and briefly highlights it. */
function flash(elements: Element[]) {
  if (elements.length === 0) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  elements[0].scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
  // A data attribute rather than a class, so a React re-render doesn't wipe it mid-flash.
  for (const element of elements) (element as HTMLElement).dataset.flash = 'true'
  window.setTimeout(() => {
    for (const element of elements) delete (element as HTMLElement).dataset.flash
  }, FLASH_MS)
}

function SummarySkeleton() {
  return (
    <SkeletonRegion label="Loading matchup">
      <div className="matchup-summary">
        {[0, 1].map((i) => (
          <div key={i} className="matchup-summary-team">
            <Skeleton height={40} width={40} radius={6} />
            <div>
              <Skeleton height={12} width={72} mb={6} />
              <Skeleton height={20} width={140} mb={6} />
              <Skeleton height={28} width={120} />
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  )
}

function RailSkeleton() {
  return (
    <SkeletonRegion label="Loading opponent">
      <section className="matchup-team-card">
        <header className="matchup-team-header">
          <Skeleton height={40} width={40} radius={6} />
          <div>
            <div className="matchup-team-label">Opponent</div>
            <Skeleton height={20} width={140} mt={4} />
          </div>
        </header>
        {Array.from({ length: 9 }, (_, i) => <Skeleton key={i} height={18} my={12} />)}
      </section>
    </SkeletonRegion>
  )
}

/** This week for our team: the matchup summary, our lineup editor beside the opponent's
 * starters, then the live feed and roster depth. Replaces the Lineup and Matchup pages. */
export function GamedayPage() {
  const { config, loading: configLoading } = useDraftConfig()
  const isConfigured = Boolean(config.league_id && config.team_id)

  const [week, setWeek] = useSelectedWeek()
  const currentWeek = useCurrentWeek()
  const { search } = useLocation()
  const openGame = useOpenGame()
  const openScoringGuide = useOpenScoringGuide()
  const weekValue = Number(week)
  const validWeek = Number.isFinite(weekValue) && weekValue > 0

  // The previous week stays visible (dimmed) while the next one loads.
  const query = useQuery({ ...matchupQuery(config, weekValue), placeholderData: keepPreviousData }, queryClient)
  const matchup = query.data ?? null
  // null is a cached "no matchup" (404): a bye, or a week outside the season.
  const notFound = query.data === null
  // The scoreboard tells a bye (our team listed without an opponent) from a week with no games.
  // Same cache entry as the Scoreboard page.
  const scoreboardOptions = scoreboardQuery(config, weekValue)
  const scoreboard = useQuery({ ...scoreboardOptions, enabled: scoreboardOptions.enabled && notFound }, queryClient)
  // The feed is secondary: if it fails the rest of the page still shows, with Retry.
  const feedQuery = useQuery(matchupFeedQuery(config, weekValue), queryClient)
  // Same keys as Waivers, so moving between them reuses the cache.
  const deficitsQuery = useQuery({ ...rosterDeficitsQuery(config, weekValue), placeholderData: keepPreviousData }, queryClient)
  // The editor reads the same roster entry; the pills only count from it.
  const rosterQuery = useQuery(lineupRosterQuery(config, week), queryClient)
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)
  const theirNews = useRecentNews(sideIds(matchup?.opponent))
  // Phones show one column at a time; wider screens show both and ignore this.
  const [tab, setTab] = useState<'lineup' | 'opponent'>('lineup')

  // The deficits panel is collapsed, so a pill (or a link with #deficits) has to open it.
  const deficitsRef = useRef<HTMLDetailsElement>(null)
  const openDeficits = () => { if (deficitsRef.current) deficitsRef.current.open = true }
  useEffect(() => {
    const openOnHash = () => { if (window.location.hash === '#deficits') openDeficits() }
    openOnHash()
    window.addEventListener('hashchange', openOnHash)
    return () => window.removeEventListener('hashchange', openOnHash)
    // The panel only renders once the league config has loaded, so check again then.
  }, [isConfigured])

  if (!isConfigured) {
    if (configLoading) return <PageSkeleton title="Gameday" />
    return <LeagueNotConfigured title="Gameday" />
  }

  function jumpTo(target: LineupJumpTarget) {
    if (target === 'deficits') {
      openDeficits()
      if (deficitsRef.current) flash([deficitsRef.current])
      return
    }
    setTab('lineup')
    // After the tab switch renders, so the rows are visible to scroll to.
    window.requestAnimationFrame(() => flash([...document.querySelectorAll(`[data-flags~="${target}"]`)]))
  }

  // From a feed row to that player's card: ours in the lineup, theirs in the opponent column.
  function showPlayer(item: FeedItem) {
    if (!item.espn_id) return
    const mine = item.side === 'mine'
    setTab(mine ? 'lineup' : 'opponent')
    window.requestAnimationFrame(() => {
      const column = document.querySelector(mine ? '.gameday-lineup' : '.gameday-rail')
      const card = column?.querySelector<HTMLElement>(`[data-espn-id="${CSS.escape(item.espn_id!)}"]`)
      if (!card) return
      const bench = card.closest('details')
      if (bench) bench.open = true
      flash([card])
    })
  }
  const feedContext: FeedContext | undefined = matchup ? {
    teams: { mine: teamInitials(matchup.our_team.team.name), theirs: teamInitials(matchup.opponent.team.name) },
    slots: slotsByEspnId(matchup),
    onShowPlayer: showPlayer,
  } : undefined

  const error = query.error ? String(query.error) : null
  // A failed refresh keeps the last matchup on screen, dimmed, under an error with Retry.
  const stale = Boolean(error && matchup)
  const pending = validWeek && query.isPending && !matchup
  const scoreboardMatchups = scoreboard.data?.matchups ?? null
  const ourScoreboardEntry = scoreboardMatchups?.find((m) => hasTeam(m, config.team_id)) ?? null
  const bye = notFound && ourScoreboardEntry !== null && isBye(ourScoreboardEntry)
  const noGames = notFound && scoreboardMatchups !== null && scoreboardMatchups.length === 0

  const roster = rosterQuery.data
  const rosterCount = <T,>(count: (r: NonNullable<typeof roster>) => T): T | null | undefined =>
    roster ? count(roster) : rosterQuery.isError ? null : undefined
  const deficits = deficitsQuery.data ?? null
  const myDeficits = deficits?.teams[config.team_id] ? deficits : null
  const deficitsLoading = deficitsQuery.isPending && validWeek

  const shownWeek = matchup?.week ?? (validWeek ? weekValue : null)
  // Our cards show live points only for the current week. Any other week takes them from its
  // matchup, and shows dashes while that week's matchup is loading or missing rather than another
  // week's numbers.
  const viewingCurrentWeek = currentWeek == null || !validWeek || weekValue === currentWeek
  const weekPoints = viewingCurrentWeek ? null
    : matchup && matchup.week === weekValue && !query.isPlaceholderData ? ourPointsByEspnId(matchup) : {}

  const subtitle = matchup
    ? `Week ${matchup.week} · ${matchup.our_team.team.name} vs ${matchup.opponent.team.name}`
    : shownWeek === null ? undefined : bye ? `Week ${shownWeek} · bye week` : `Week ${shownWeek}`

  let rail
  if (error && !matchup) {
    rail = (
      <ErrorAlert onRetry={() => void query.refetch()}>
        Couldn't load the matchup. Your lineup still works; the opponent's projections are missing until it loads. {error}
      </ErrorAlert>
    )
  } else if (pending) {
    rail = <RailSkeleton />
  } else if (notFound) {
    rail = (
      <EmptyState tone="alert">
        {bye
          ? `Bye week: no opponent in week ${shownWeek}. You can still set your lineup and make IR moves.`
          : noGames
            ? `No matchup in week ${shownWeek}. ESPN has none for this week, usually because the season is over.`
            : "No matchup found for this week (bye week, or the season hasn't reached it yet)."}
      </EmptyState>
    )
  } else if (matchup) {
    rail = (
      <MatchupTeamCard
        id="matchup-theirs"
        side={matchup.opponent}
        label="Opponent"
        onOpenPlayer={setOpenPlayerId}
        recentNews={theirNews}
      />
    )
  }

  return (
    <div className="dashboard gameday">
      <PageHeader title="Gameday" level={1} subtitle={subtitle} actions={<WeekSelector week={week} onChange={setWeek} />} />
      <div className="gameday-pills">
        <LineupSummaryPills
          zeroStarters={rosterCount((r) => r.starters.filter((line) => line.projected_points === 0).length)}
          suggestedMoves={rosterCount((r) => buildSuggestions(r).length)}
          injuredStarters={rosterCount(injuredStarterCount)}
          shortfalls={deficits
            ? (myDeficits ? positionShortfalls(myDeficits, config.team_id) : null)
            : deficitsQuery.isError ? null : undefined}
          onJump={jumpTo}
        />
      </div>
      {stale && (
        <ErrorAlert mb="md" onRetry={() => void query.refetch()}>
          Could not refresh this matchup. Showing the last data loaded. {error}
        </ErrorAlert>
      )}
      {pending && <SummarySkeleton />}
      {matchup && (
        <div className={stale ? 'matchup-stale' : undefined} aria-busy={query.isPlaceholderData || undefined}>
          <MatchupSummary
            ours={matchup.our_team.team}
            opponent={matchup.opponent.team}
            oursCounts={sideCounts(matchup.our_team)}
            opponentCounts={sideCounts(matchup.opponent)}
          />
        </div>
      )}
      <SegmentedControl
        className="gameday-switch"
        fullWidth
        value={tab}
        onChange={(value) => setTab(value as 'lineup' | 'opponent')}
        aria-label="Show"
        data={[
          { value: 'lineup', label: 'Your lineup' },
          { value: 'opponent', label: matchup ? `Opponent · ${matchup.opponent.team.name}` : bye ? 'Opponent (bye)' : 'Opponent' },
        ]}
      />
      <div className="gameday-body" data-tab={tab}>
        <div className="gameday-lineup">
          <LineupEditor
            key={`${config.league_id}:${config.team_id}:${config.season}`}
            config={config}
            week={week}
            banner={validWeek && <ByeCrunchBanner config={config} week={weekValue} />}
            weekPoints={weekPoints}
          />
        </div>
        <aside
          className={stale ? 'gameday-rail matchup-stale' : 'gameday-rail'}
          aria-label="Opponent"
          aria-busy={query.isPlaceholderData || undefined}
        >
          {rail}
        </aside>
      </div>
      {matchup && (
        <details className="trade-section" id="live">
          <summary>Live feed and games</summary>
          <div className="matchup-live">
            <div>
              {feedQuery.error && (
                <ErrorAlert mb="sm" onRetry={() => void feedQuery.refetch()}>Could not load the live feed. {String(feedQuery.error)}</ErrorAlert>
              )}
              {!feedQuery.error && feedQuery.isPending ? (
                <SkeletonRegion label="Loading live feed"><Skeleton height={14} width="80%" my="sm" /><Skeleton height={14} width="60%" /></SkeletonRegion>
              ) : (
                <MatchupFeed items={feedQuery.data?.items ?? []} onOpenPlayer={setOpenPlayerId} context={feedContext} />
              )}
            </div>
            <GamesPanel
              games={matchupGames(matchup)}
              updatedAt={latestUpdate(matchup)}
              gameHref={(eventId) => gamePath(eventId, search)}
              onOpenScoringGuide={openScoringGuide}
            />
          </div>
        </details>
      )}
      {deficitsQuery.error && !deficits && (
        // Outside the collapsed panel, so the failure is seen without opening it.
        <ErrorAlert mt="md" onRetry={() => void deficitsQuery.refetch()}>Couldn't load roster deficits. {String(deficitsQuery.error)}</ErrorAlert>
      )}
      <details className="trade-section" id="deficits" ref={deficitsRef}>
        <summary>Roster deficits</summary>
        {(deficitsLoading || deficits) && (
          <RosterDeficitsGrid
            deficits={deficits}
            myTeamId={config.team_id}
            loading={deficitsLoading}
            updating={deficitsQuery.isPlaceholderData}
            unavailable={roster && validWeek ? unavailableByPosition(roster, weekValue) : undefined}
          />
        )}
      </details>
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
