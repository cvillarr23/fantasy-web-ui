import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AreaChart, BarChart, LineChart, ScatterChart } from '@mantine/charts'
import { Chip, Group, Select, Skeleton, Stack, Text } from '@mantine/core'
import { queryClient } from '../../api/queryClient'
import type { BacktestResultDetail } from '../../api/types'
import { ChartSkeleton, SkeletonRegion } from '../skeletons'
import { EmptyState } from '../ui/EmptyState'
import { ErrorAlert } from '../ui/ErrorAlert'
import { InfoTip } from '../ui/InfoTip'
import { formatNumber } from '../ui/formatNumber'
import { analyticsGlossary } from './analyticsGlossary'
import { backtestDetailQuery, backtestRunsQuery, backtestSummary, lineupWeeks, waiverWeeks } from './backtestData'

const CHART_HEIGHT = 260
const OURS = 'var(--accent)'
const BASELINE = 'var(--muted)'
const OPTIMAL = 'var(--incoming)'

const points = (value: number) => value.toFixed(1)
const percent = (value: number) => `${value.toFixed(0)}%`
const whole = (value: number) => value.toFixed(0)
// Percent axes run from a round ten below the lowest week up to 100%, a tick every 10%.
const percentFloor = (lowest: number) => Math.max(0, Math.floor(lowest / 10) * 10)
const percentTicks = (lowest: number) => Array.from({ length: (100 - percentFloor(lowest)) / 10 + 1 }, (_, i) => percentFloor(lowest) + i * 10)
// Point axes show whole numbers; tooltips keep the decimal.
const pointAxis = { tickFormatter: whole }

type LineupChart = 'percent' | 'bench' | 'spread' | 'points'
type WaiverChart = 'advantage' | 'points'
const LINEUP_CHARTS: { value: LineupChart; label: string }[] = [
  { value: 'percent', label: 'Percent of optimal' },
  { value: 'bench', label: 'Points left on bench' },
  { value: 'spread', label: 'Weekly spread' },
  { value: 'points', label: 'Raw points' },
]
const WAIVER_CHARTS: { value: WaiverChart; label: string }[] = [
  { value: 'advantage', label: 'Cumulative advantage' },
  { value: 'points', label: 'Raw points' },
]

interface ChartCardProps<T extends string> {
  title: string
  caption: string
  options?: { value: T; label: string }[]
  value?: T
  onChange?: (value: T) => void
  children: ReactNode
}

function ChartCard<T extends string>({ title, caption, options, value, onChange, children }: ChartCardProps<T>) {
  const pick = (next: string) => onChange?.(next as T)
  return (
    <section className="backtest-chart" aria-label={title}>
      <h3>{title}</h3>
      {/* Chips wrap, so the picker fits a narrow card or a phone. */}
      {options && value && (
        <Chip.Group value={value} onChange={pick}>
          <Group gap={6} role="radiogroup" aria-label={`${title} chart`}>
            {options.map((o) => <Chip key={o.value} value={o.value} size="xs" variant="outline">{o.label}</Chip>)}
          </Group>
        </Chip.Group>
      )}
      <Text size="xs" c="dimmed">{caption}</Text>
      {children}
    </section>
  )
}

function LineupCard({ detail }: { detail: BacktestResultDetail }) {
  const [chart, setChart] = useState<LineupChart>('percent')
  const weeks = lineupWeeks(detail)
  const lowest = Math.min(...weeks.flatMap((w) => [w.oursPct ?? 100, w.naivePct ?? 100]))
  const common = { h: CHART_HEIGHT, data: weeks, dataKey: 'week', withLegend: true, curveType: 'monotone' as const }
  const captions: Record<LineupChart, string> = {
    percent: 'Our lineup and the naive baseline as a share of the best possible lineup each week, so high- and low-scoring weeks compare evenly.',
    bench: 'Points the best possible lineup would have added each week. Shorter bars are better.',
    spread: "Each dot is one week's percent of optimal. A tight cluster near 100% means consistently good lineups.",
    points: 'Fantasy points per week for each lineup.',
  }
  let body: ReactNode
  if (chart === 'percent') {
    body = (
      <LineChart {...common} valueFormatter={percent}
        yAxisProps={{ domain: [percentFloor(lowest), 100], ticks: percentTicks(lowest) }}
        referenceLines={[{ y: 100, label: 'Hindsight optimal', color: OPTIMAL }]}
        series={[{ name: 'oursPct', label: 'Ours', color: OURS }, { name: 'naivePct', label: 'Naive baseline', color: BASELINE, strokeDasharray: '5 5' }]} />
    )
  } else if (chart === 'bench') {
    body = (
      <BarChart {...common} valueFormatter={points} yAxisProps={pointAxis}
        series={[{ name: 'oursBench', label: 'Ours', color: OURS }, { name: 'naiveBench', label: 'Naive baseline', color: BASELINE }]} />
    )
  } else if (chart === 'spread') {
    // Two rows of dots, ours above the baseline; a small offset keeps equal weeks apart.
    const row = (y: number, i: number) => y + ((i % 3) - 1) * 0.12
    const rowName = (v: number) => (Math.round(v) === 2 ? 'Ours' : 'Naive baseline')
    const mean = (values: (number | null)[]) => {
      const known = values.filter((v): v is number => v != null)
      return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null
    }
    const oursMean = mean(weeks.map((w) => w.oursPct))
    const naiveMean = mean(weeks.map((w) => w.naivePct))
    body = (
      <ScatterChart h={CHART_HEIGHT} dataKey={{ x: 'pct', y: 'row' }} withLegend
        labels={{ x: 'Percent of optimal', y: 'Lineup' }}
        valueFormatter={{ x: percent, y: rowName }}
        xAxisProps={{ domain: [percentFloor(lowest), 100], ticks: percentTicks(lowest), type: 'number' }}
        yAxisProps={{ domain: [0.5, 2.5], ticks: [1, 2], tickFormatter: rowName, width: 110 }}
        referenceLines={[
          ...(oursMean != null ? [{ x: oursMean, color: OURS, label: `avg ${percent(oursMean)}` }] : []),
          ...(naiveMean != null ? [{ x: naiveMean, color: BASELINE, label: `avg ${percent(naiveMean)}` }] : []),
        ]}
        data={[
          { name: 'Ours', color: OURS, data: weeks.flatMap((w, i) => (w.oursPct == null ? [] : [{ pct: w.oursPct, row: row(2, i) }])) },
          { name: 'Naive baseline', color: BASELINE, data: weeks.flatMap((w, i) => (w.naivePct == null ? [] : [{ pct: w.naivePct, row: row(1, i) }])) },
        ]} />
    )
  } else {
    body = (
      <LineChart {...common} valueFormatter={points} yAxisProps={pointAxis}
        series={[
          { name: 'ours', label: 'Ours', color: OURS },
          { name: 'optimal', label: 'Hindsight optimal', color: OPTIMAL },
          { name: 'naive', label: 'Naive baseline', color: BASELINE, strokeDasharray: '5 5' },
        ]} />
    )
  }
  return (
    <ChartCard title="Weekly lineup" caption={captions[chart]} options={LINEUP_CHARTS} value={chart} onChange={setChart}>
      {body}
    </ChartCard>
  )
}

function WaiverCard({ detail }: { detail: BacktestResultDetail }) {
  const [chart, setChart] = useState<WaiverChart>('advantage')
  const weeks = waiverWeeks(detail)
  const caption = chart === 'advantage'
    ? 'Running total of points our waiver moves added over keeping the drafted roster.'
    : 'Fantasy points per week with our waiver moves and with the drafted roster kept all season.'
  return (
    <ChartCard title="Waiver moves" caption={caption} options={WAIVER_CHARTS} value={chart} onChange={setChart}>
      {chart === 'advantage' ? (
        <AreaChart h={CHART_HEIGHT} data={weeks} dataKey="week" withLegend curveType="monotone" valueFormatter={(v) => formatNumber(v, { signed: true })}
          yAxisProps={{ tickFormatter: (v: number) => formatNumber(v, { signed: true, digits: 0 }) }}
          referenceLines={[{ y: 0, color: BASELINE }]}
          series={[{ name: 'advantage', label: 'Ours minus no moves, running total', color: OPTIMAL }]} />
      ) : (
        <LineChart h={CHART_HEIGHT} data={weeks} dataKey="week" withLegend curveType="monotone" valueFormatter={points} yAxisProps={pointAxis}
          series={[{ name: 'ours', label: 'Ours', color: OURS }, { name: 'noMoves', label: 'No moves', color: BASELINE, strokeDasharray: '5 5' }]} />
      )}
    </ChartCard>
  )
}

function DraftCard({ detail }: { detail: BacktestResultDetail }) {
  return (
    <ChartCard title="Draft" caption="Season points of our drafted roster and of a roster drafted by average draft position (ADP) alone.">
      <BarChart h={CHART_HEIGHT} dataKey="category" withLegend valueFormatter={points} yAxisProps={pointAxis}
        data={[{ category: 'Season points', ours: detail.our_draft_points, adp: detail.pure_adp_draft_points }]}
        series={[{ name: 'ours', label: 'Ours', color: OURS }, { name: 'adp', label: 'Pure ADP', color: BASELINE }]} />
    </ChartCard>
  )
}

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="backtest-tile">
      <span className="backtest-tile-label">{label}</span>
      <strong>{value}</strong>
      {detail && <span className="backtest-tile-detail">{detail}</span>}
    </div>
  )
}

function SummaryTiles({ detail }: { detail: BacktestResultDetail }) {
  const s = backtestSummary(detail)
  const signed = (v: number | null) => formatNumber(v, { signed: true })
  return (
    <div className="backtest-tiles">
      <Tile label="Lineup vs hindsight optimal" value={s.lineupPct == null ? '—' : percent(s.lineupPct)}
        detail={s.lineupVsNaivePerWeek == null ? undefined : `${signed(s.lineupVsNaivePerWeek)} pts/wk vs naive`} />
      <Tile label="Waiver moves vs no moves" value={signed(s.waiverPerWeek)} detail="pts/wk" />
      <Tile label="Draft vs pure ADP" value={signed(s.draftVsAdp)} detail="season pts" />
    </div>
  )
}

// Summary tiles, then the three chart cards, matching the loaded layout.
function BacktestSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <Stack gap="md">
        <div className="backtest-tiles">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="backtest-tile"><Skeleton height={12} width="70%" /><Skeleton height={22} width="40%" mt={6} /></div>
          ))}
        </div>
        <div className="backtest-charts">
          {Array.from({ length: 3 }, (_, i) => <ChartSkeleton key={i} height={CHART_HEIGHT} />)}
        </div>
      </Stack>
    </SkeletonRegion>
  )
}

export function BacktestResultsPanel() {
  const runsQuery = useQuery(backtestRunsQuery, queryClient)
  const runs = runsQuery.data ?? null
  const [selectedSeason, setSeason] = useState<string | null>(null)
  // Default to the newest run until the user picks one.
  const season = selectedSeason ?? (runs?.[0] ? String(runs[0].season) : null)
  const detailQuery = useQuery(backtestDetailQuery(season == null ? null : Number(season)), queryClient)
  const detail = detailQuery.data ?? null
  const runsError = runsQuery.error ? String(runsQuery.error) : null
  const detailError = detailQuery.error ? String(detailQuery.error) : null
  const stale = Boolean(detailError && detail)

  let content: ReactNode
  if (runsQuery.isPending) {
    content = <BacktestSkeleton label="Loading backtest results" />
  } else if (!runs) {
    content = <ErrorAlert onRetry={() => void runsQuery.refetch()}>Couldn't load backtest results. {runsError}</ErrorAlert>
  } else if (runs.length === 0) {
    content = <EmptyState tone="alert">No backtest runs yet. A run replays a past season week by week, and its results appear here when it finishes.</EmptyState>
  } else {
    content = (
      <>
        <Select label="Season" w={140} allowDeselect={false} value={season} onChange={setSeason}
          data={runs.map((run) => ({ value: String(run.season), label: String(run.season) }))} />
        {runsError && (
          <ErrorAlert onRetry={() => void runsQuery.refetch()}>Could not refresh the list of backtest runs. Showing the last list loaded. {runsError}</ErrorAlert>
        )}
        {detailError && (
          <ErrorAlert onRetry={() => void detailQuery.refetch()}>
            {stale ? `Could not refresh the ${season} backtest. Showing the last data loaded. ${detailError}` : `Couldn't load the ${season} backtest. ${detailError}`}
          </ErrorAlert>
        )}
        {detailQuery.isPending && !detailError && <BacktestSkeleton label="Loading backtest results" />}
        {detail && (
          <Stack gap="md" className={stale || detailQuery.isPlaceholderData ? 'matchup-stale' : undefined} aria-busy={detailQuery.isPlaceholderData || undefined}>
            <SummaryTiles detail={detail} />
            <div className="backtest-charts">
              <LineupCard detail={detail} />
              <WaiverCard detail={detail} />
              <DraftCard detail={detail} />
            </div>
          </Stack>
        )}
      </>
    )
  }

  return (
    <section className="backtest-results-panel" aria-label="Backtest results">
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          How our lineup, waiver and draft choices did when a past season was replayed.{' '}
          <InfoTip label="a backtest" href={analyticsGlossary.backtest.href}>{analyticsGlossary.backtest.text}</InfoTip>
        </Text>
        {content}
      </Stack>
    </section>
  )
}
