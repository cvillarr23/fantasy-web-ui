import { useState, type MouseEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge, Group, SegmentedControl } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { queryClient } from '../api/queryClient'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { BacktestResultsPanel } from './analytics/BacktestResultsPanel'
import { VorpBrowserPanel } from './analytics/VorpBrowserPanel'
import { backtestRunsQuery, percentOfOptimal } from './analytics/backtestData'
import { useVorpBrowser } from './analytics/useVorpBrowser'
import { vorpRowId } from './analytics/vorpData'
import { PageHeader } from './ui/PageHeader'
import { formatNumber, formatPercent } from './ui/formatNumber'

// Below this width the VORP table turns into one card per player.
const CARDS_QUERY = '(max-width: 720px)'

type Section = 'vorp' | 'backtest'

export function AnalyticsPage() {
  const { config } = useDraftConfig()
  const [section, setSection] = useState<Section>('vorp')
  const cards = useMediaQuery(CARDS_QUERY, false, { getInitialValueInEffect: false })
  const browser = useVorpBrowser(config.season)
  const runs = useQuery(backtestRunsQuery, queryClient)
  const latestRun = runs.data?.[0]
  const latestPct = latestRun ? percentOfOptimal(latestRun) : null

  const { rows, top, allWeeks, week, position } = browser
  const players = position ? `${position} players` : 'players'
  const subtitle = [`Season ${config.season}`, allWeeks ? 'All weeks' : week && `Week ${week}`].filter(Boolean).join(' · ')

  // The top player is on the first page once the table is back in VORP order.
  const jumpToTop = (event: MouseEvent) => {
    event.preventDefault()
    if (!top) return
    setSection('vorp')
    browser.setSort({ key: 'vorp', direction: 'desc' })
    requestAnimationFrame(() => document.getElementById(vorpRowId(top.playerId))?.scrollIntoView({ block: 'center' }))
  }
  const showBacktest = (event: MouseEvent) => {
    event.preventDefault()
    setSection('backtest')
  }

  return (
    <div className="dashboard">
      <PageHeader title="Analytics" level={1} subtitle={subtitle} />
      <Group gap="xs" my="md" className="analytics-pills">
        {browser.pending && <Badge size="lg" variant="light" color="gray">… {players} valued</Badge>}
        {!rows && browser.error && <Badge size="lg" variant="light" color="red">VORP unavailable</Badge>}
        {rows && <Badge size="lg" variant="light" color="gray">{rows.length} {players} valued</Badge>}
        {top && (
          <Badge component="a" href={`#${vorpRowId(top.playerId)}`} onClick={jumpToTop} size="lg" variant="light">
            Top VORP: {top.name} {formatNumber(top.vorp, { signed: true })}
          </Badge>
        )}
        {runs.isPending && <Badge size="lg" variant="light" color="gray">Backtest …</Badge>}
        {!runs.data && runs.error && <Badge size="lg" variant="light" color="red">Backtest unavailable</Badge>}
        {latestRun && latestPct != null && (
          <Badge component="a" href="#backtest-results" onClick={showBacktest} size="lg" variant="light">
            Backtest {latestRun.season}: {formatPercent(latestPct)} of optimal
          </Badge>
        )}
      </Group>
      <SegmentedControl mb="md" value={section} onChange={(value) => setSection(value as Section)}
        data={[{ value: 'vorp', label: 'VORP Browser' }, { value: 'backtest', label: 'Backtest results' }]} />
      {/* Wrapped so the sections sit on the page ground, not the surface fill a direct
          `.dashboard > section` child gets. */}
      <div id={section === 'vorp' ? 'vorp-browser' : 'backtest-results'}>
        {section === 'vorp' ? <VorpBrowserPanel browser={browser} cards={cards} /> : <BacktestResultsPanel />}
      </div>
    </div>
  )
}
