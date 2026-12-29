import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryClient } from '../api/queryClient'
import { Badge, Group } from '@mantine/core'
import { getWaiverRecommendations } from '../api/client'
import { rosterDeficitsQuery } from '../api/weekReads'
import { useSelectedWeek } from '../hooks/useSelectedWeek'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { useOpenGame } from '../hooks/useOpenGame'
import { useOpenScoringGuide } from '../hooks/useOpenScoringGuide'
import { RosterDeficitsGrid } from './RosterDeficitsGrid'
import { WaiverRecommendationPanel } from './WaiverRecommendationPanel'
import { FreeAgentBrowser } from './FreeAgentBrowser'
import { RosterQuickActions } from './RosterQuickActions'
import { PlayerSummaryPopover } from './player/PlayerSummaryPopover'
import { WeekSelector } from './ui/WeekSelector'
import { PageSkeleton } from './skeletons'
import { ErrorAlert } from './ui/ErrorAlert'
import { InfoTip } from './ui/InfoTip'
import { LeagueNotConfigured } from './ui/LeagueNotConfigured'
import { PageHeader } from './ui/PageHeader'
import { waiverGlossary } from './waivers/waiverGlossary'
import { weekRange } from './waivers/waiverFormat'

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

export function WaiverPage() {
  const { config, loading: configLoading } = useDraftConfig()
  const isConfigured = Boolean(config.league_id && config.team_id)

  const [week, setWeek, { isOverride, reset }] = useSelectedWeek()
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)
  const openGame = useOpenGame()
  const openScoringGuide = useOpenScoringGuide()
  // The free-agent pool is only fetched once the manager opens the browser, or arrives from
  // a link to it (the lineup page's open bench spots, or the empty state here).
  const hash = useLocation().hash
  const linkedToBrowser = hash === '#free-agents'
  const [browseOpen, setBrowseOpen] = useState(linkedToBrowser)
  // A link to #free-agents from this page (the empty state) opens the browser too.
  const [seenHash, setSeenHash] = useState(hash)
  if (hash !== seenHash) {
    setSeenHash(hash)
    if (linkedToBrowser) setBrowseOpen(true)
  }
  const browseRef = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (linkedToBrowser) browseRef.current?.scrollIntoView?.({ block: 'start' })
  }, [linkedToBrowser, isConfigured])
  const weekValue = Number(week)
  const enabled = isConfigured && Number.isInteger(weekValue) && weekValue > 0
  const deficitsQuery = useQuery(
    { ...rosterDeficitsQuery(config, weekValue), refetchInterval: 60_000, placeholderData: keepPreviousData },
    queryClient,
  )
  const recommendationsQuery = useQuery(
    {
      queryKey: ['waiver-recommendations', config.league_id, config.season, weekValue],
      queryFn: () => getWaiverRecommendations(config.season, weekValue),
      enabled,
      refetchInterval: 60_000,
      placeholderData: keepPreviousData,
    },
    queryClient,
  )
  const deficits = deficitsQuery.data ?? null
  const data = recommendationsQuery.data
  const recommendations = data?.recommendations ?? []
  const loading = deficitsQuery.isLoading
  const deficitsError = deficitsQuery.error ? errorMessage(deficitsQuery.error) : null
  const recommendationsError = recommendationsQuery.error ? errorMessage(recommendationsQuery.error) : null
  // A failed refresh keeps the last list on screen, dimmed, under the error.
  const stale = Boolean(recommendationsError && data)

  if (!isConfigured) {
    if (configLoading) return <PageSkeleton title="Waivers" />
    return <LeagueNotConfigured title="Waivers" />
  }

  const horizon = data?.horizon_weeks?.length ? data.horizon_weeks : null
  const subtitle = horizon && horizon.length > 1
    ? `Week ${weekValue} · valued over the next ${horizon.length} weeks (${weekRange(horizon).replace('Wk ', '')})`
    : `Week ${weekValue}`
  const recsLoading = recommendationsQuery.isLoading
  const failed = Boolean(recommendationsError && !data)
  const openSlots = data?.open_roster_slots ?? 0
  const irMoves = data?.ir_moves ?? []
  const crunch = data?.bye_crunch_weeks ?? []

  return (
    <div className="dashboard waiver-page">
      <PageHeader
        title="Waivers"
        level={1}
        subtitle={subtitle}
        actions={
          <Group gap="sm" align="flex-end">
            <WeekSelector week={week} onChange={setWeek} isOverride={isOverride} onReset={reset} />
            <RosterQuickActions page="waivers" week={week} />
          </Group>
        }
      />
      <Group gap="xs" my="md" className="waiver-pills">
        <Badge component="a" href="#waiver-upgrades" size="lg" variant="light" color={failed ? 'red' : 'teal'}>
          {recsLoading ? '… waiver upgrades' : failed ? 'Upgrades unavailable' : recommendations.length ? plural(recommendations.length, 'waiver upgrade', 'waiver upgrades') : 'No waiver upgrades'}
        </Badge>
        {openSlots > 0 && (
          <Badge component="a" href="#waiver-upgrades" size="lg" variant="light" color="gray">
            {plural(openSlots, 'open roster slot', 'open roster slots')}
          </Badge>
        )}
        {irMoves.length > 0 && (
          <Badge component="a" href="#ir-moves" size="lg" variant="light" color="gray">
            {plural(irMoves.length, 'suggested IR move', 'suggested IR moves')}
          </Badge>
        )}
        {crunch.length > 0 && (
          <Group gap={4} wrap="nowrap">
            <Badge size="lg" variant="light" color="yellow">
              Bye crunch: {crunch.length === 1 ? `week ${crunch[0]}` : `weeks ${crunch.join(', ')}`}
            </Badge>
            <InfoTip label="a bye crunch" href={waiverGlossary.byeCrunch.href}>{waiverGlossary.byeCrunch.text}</InfoTip>
          </Group>
        )}
      </Group>
      {deficitsError && <ErrorAlert mb="md" onRetry={() => void deficitsQuery.refetch()}>{deficitsError}</ErrorAlert>}
      {recommendationsError && (
        <ErrorAlert mb="md" title={stale ? "Couldn't refresh waiver upgrades" : "Couldn't load waiver upgrades"} onRetry={() => void recommendationsQuery.refetch()}>
          {stale ? `Showing the last list. ${recommendationsError}` : recommendationsError}
        </ErrorAlert>
      )}
      {/* Not the panel when nothing loaded: its empty state would misread a failed load as
          "nothing worth claiming". */}
      {!failed && (
        <WaiverRecommendationPanel
          recommendations={recommendations}
          openIrSlots={data?.open_ir_slots}
          irMoves={irMoves}
          horizonWeeks={data?.horizon_weeks}
          config={config}
          week={weekValue}
          loading={recsLoading}
          updating={recommendationsQuery.isPlaceholderData || stale}
          onOpenPlayer={setOpenPlayerId}
        />
      )}
      <details
        id="free-agents"
        ref={browseRef}
        className="trade-section"
        open={browseOpen}
        onToggle={(e) => setBrowseOpen(e.currentTarget.open)}
      >
        <summary>Browse free agents</summary>
        {browseOpen && (
          <FreeAgentBrowser
            config={config}
            week={weekValue}
            openRosterSlots={openSlots}
            onOpenPlayer={setOpenPlayerId}
          />
        )}
      </details>
      <details className="trade-section">
        <summary>League position depth</summary>
        {(loading || deficits) && (
          <RosterDeficitsGrid
            deficits={deficits}
            myTeamId={config.team_id}
            loading={loading}
            updating={deficitsQuery.isPlaceholderData}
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
