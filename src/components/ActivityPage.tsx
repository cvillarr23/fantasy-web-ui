import { useEffect, useRef, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Group, SegmentedControl, Skeleton, Stack, Text, TextInput } from '@mantine/core'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CardListSkeleton, SkeletonRegion, TextSkeleton } from './skeletons'
import {
  checkAction,
  getAction,
  getActions,
  getSession,
  getSessions,
  markActivityRead,
  type ActivityAction,
} from '../api/dashboard'
import { request } from '../api/client'
import { queryClient, invalidateRoster } from '../api/queryClient'
import { actionDependency, dependencyEvent, isHeldAction } from './activityDependency'
import { Pager } from './ui/Pager'
import { PageHeader } from './ui/PageHeader'
import { ErrorAlert } from './ui/ErrorAlert'
import { EmptyState } from './ui/EmptyState'
import { InfoTip } from './ui/InfoTip'
import { RunsPanel } from './RunsPanel'
import { statusLabel } from './runFormat'
import {
  actionStatus,
  isActiveAction,
  isHistorical,
  matchesStatus,
  needsAttention,
  STATUS_FILTERS,
  type StatusFilter,
} from './activity/actionStatus'
import { actionDetail, actionTitle, botLabel } from './activity/actionSummary'
import { activityGlossary } from './activity/activityGlossary'
import {
  ActionStatusBadge,
  ActivityList,
  AttentionCard,
  StatusInfo,
} from './activity/ActivityRows'
import { dayLabel, ESPN_URL, shortTime, toEntries, type ActionEntry } from './activity/activityFormat'

const TITLE = 'Submissions & sessions'
const PAGE_SIZE = 50
/** Enough cards to show what needs a look without pushing the list off the first screen. */
const ATTENTION_CARDS = 4
const label = (value: string) => value.replaceAll('_', ' ')
const stamp = (value: string) => new Date(value).toLocaleString()
const ACTIVE = ['queued', 'delivered', 'running']

function Payload({ value }: { value: unknown }) {
  return (
    <pre className="payload">
      {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
    </pre>
  )
}
// Title, status badges and a few timeline events: the shape shared by both detail pages.
function ActivityDetailSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <Stack>
        <Skeleton height={30} width="50%" />
        <Group>
          <Skeleton height={20} width={90} radius="xl" />
          <Skeleton height={20} width={90} radius="xl" />
        </Group>
        <TextSkeleton lines={2} />
        {Array.from({ length: 3 }, (_, i) => (
          <div className="timeline-event" key={i}>
            <TextSkeleton lines={2} />
          </div>
        ))}
      </Stack>
    </SkeletonRegion>
  )
}

export function ActivityIndicator() {
  const query = useQuery({
    queryKey: ['activity-indicator'],
    queryFn: () => getActions(0, false, false),
    refetchInterval: 30_000,
  })
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!query.data) return
    const verified = new Set(
      query.data.items
        .filter((item) => item.outcome === 'verified_complete')
        .map((item) => item.id),
    )
    if (seen.current && [...verified].some((id) => !seen.current!.has(id))) void invalidateRoster()
    seen.current = verified
  }, [query.data])
  if (!query.data)
    return (
      <Button component={Link} to="/activity" variant="subtle" size="xs">
        Activity
      </Button>
    )
  const active = query.data.items.filter((a) =>
    ['queued', 'delivered', 'running'].includes(a.execution),
  ).length
  const unread = query.data.items.filter((a) => a.unread).length
  return (
    <Button component={Link} to="/activity" variant="light" size="xs">
      {active ? `${active} working` : 'Activity'}
      {unread ? ` · ${unread} unread` : ''}
    </Button>
  )
}

interface BotRow {
  kind: string
  title: string
  execution: string
  outcome: string
  updated_at: string
  active_count: number
}

/** Each bot's latest run, with the same status badge as the list. */
function BackgroundBots({ bots }: { bots: BotRow[] }) {
  const working = bots.reduce((sum, bot) => sum + bot.active_count, 0)
  return (
    <details className="activity-panel">
      <summary>
        <span>Background bots</span>
        <Text span size="xs" c="dimmed">
          {bots.length} reporting{working ? ` · ${working} working now` : ''}
        </Text>
      </summary>
      <div className="activity-bots">
        {bots.map((bot) => {
          const latest = {
            id: bot.kind, kind: bot.kind, title: bot.title, execution: bot.execution, outcome: bot.outcome,
            created_at: bot.updated_at, updated_at: bot.updated_at, attempts: 0, unread: false, evidence: {}, events: [],
            payload: { historical: bot.title.startsWith('Historical run') },
          } satisfies ActivityAction
          return (
            <div className="activity-bot" key={bot.kind}>
              <Group justify="space-between" gap="xs">
                <Text fw={600} c="var(--text-h)">{botLabel(bot.kind)}</Text>
                <ActionStatusBadge status={actionStatus(latest)} />
              </Group>
              <Text size="xs" c="dimmed">
                {bot.active_count ? `${bot.active_count} working now · ` : 'Last run · '}
                {dayLabel(bot.updated_at)} {shortTime(bot.updated_at)}
              </Text>
            </div>
          )
        })}
      </div>
    </details>
  )
}

/** Imported runs from the old run log: kept, but out of the way. */
function HistoricalRuns({ actions }: { actions: ActivityAction[] }) {
  return (
    <details className="activity-panel">
      <summary>
        <span>Historical runs</span>
        <Badge variant="light" color="gray">{actions.length}</Badge>
        <Text span size="xs" c="dimmed">Imported from the old run log. Completion wasn't recorded.</Text>{' '}
        <InfoTip label="Historical runs" href={activityGlossary.historical.href}>{activityGlossary.historical.text}</InfoTip>
      </summary>
      <div className="activity-historical">
        {actions.map((action) => (
          <Link key={action.id} to={`/activity/actions/${encodeURIComponent(action.id)}`} className="activity-historical-row">
            <span>{actionTitle(action)}</span>
            <Text span size="xs" c="dimmed">
              {[actionDetail(action), stamp(action.updated_at)].filter(Boolean).join(' · ')}
            </Text>
          </Link>
        ))}
      </div>
    </details>
  )
}

function SubmissionsSkeleton() {
  return (
    <SkeletonRegion label="Loading submissions">
      <Stack>
        <div className="activity-attention">
          <Skeleton height={130} radius="md" />
          <Skeleton height={130} radius="md" />
        </div>
        <CardListSkeleton label="Loading submission rows" cardClassName="activity-row-skeleton" count={6} lineHeight={18} />
      </Stack>
    </SkeletonRegion>
  )
}

const TABS = [
  { value: 'submissions', label: 'Submissions' },
  { value: 'sessions', label: 'LLM sessions' },
  { value: 'runs', label: 'Runs' },
]

type Filter = StatusFilter | 'attention'

export function ActivityPage() {
  const [params, setParams] = useSearchParams()
  // ?tab=attention is the older link to the attention list; it is now a status filter.
  const rawTab = params.get('tab') ?? 'submissions'
  const tab = rawTab === 'attention' ? 'submissions' : rawTab
  const filter: Filter = rawTab === 'attention' ? 'attention'
    : (STATUS_FILTERS.some((f) => f.value === params.get('status')) ? params.get('status') as StatusFilter : 'any')
  const attentionMode = filter === 'attention'
  const bot = params.get('bot') ?? 'all'
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const show = (next: Record<string, string>) => {
    setOffset(0)
    setParams(next)
  }
  const bots = useQuery({
    queryKey: ['activity-bots'],
    queryFn: () => request<{ items: BotRow[] }>('/v1/activity/bots'),
    refetchInterval: 30_000,
    enabled: tab === 'submissions',
  })
  const actions = useQuery({
    queryKey: ['activity', attentionMode ? 'attention' : 'submissions', offset],
    queryFn: () => getActions(offset, attentionMode),
    enabled: tab === 'submissions',
    // Paging keeps the current page up while the next loads; switching list starts clean.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === (attentionMode ? 'attention' : 'submissions') ? previous : undefined,
    refetchInterval: (q) =>
      q.state.data?.items.some((a) => ACTIVE.includes(a.execution)) ? 5000 : 30_000,
  })
  const attention = useQuery({
    queryKey: ['activity-attention'],
    queryFn: () => getActions(0, true),
    enabled: tab === 'submissions' && !attentionMode,
    refetchInterval: 30_000,
  })
  const sessions = useQuery({
    queryKey: ['sessions', offset],
    queryFn: () => getSessions(offset),
    enabled: tab === 'sessions',
    placeholderData: keepPreviousData,
    refetchInterval: 5000,
  })
  const query = tab === 'sessions' ? sessions : actions
  const refresh = () => {
    void query.refetch()
    if (tab === 'submissions') {
      void bots.refetch()
      if (!attentionMode) void attention.refetch()
    }
  }
  // Unconfirmed time is measured to when the list was read, which each refetch moves on.
  const now = actions.dataUpdatedAt
  const pageItems = actions.data?.items ?? []
  const historical = attentionMode ? [] : pageItems.filter(isHistorical)
  // Core's attention list also holds held claims and imported runs, neither of which a
  // person can act on.
  const current = toEntries(pageItems.filter((a) => !isHistorical(a) && (!attentionMode || !isHeldAction(a))), now)
  const attentionEntries = toEntries(attention.data?.items ?? [], now).filter((e) => needsAttention(e.status))
  const term = search.trim().toLowerCase()
  const visible = current.filter(({ action, status }) =>
    (bot === 'all' || action.kind === bot)
    && (attentionMode || matchesStatus(status, filter as StatusFilter))
    && (!term || `${actionTitle(action)} ${actionDetail(action)} ${botLabel(action.kind)} ${action.title}`.toLowerCase().includes(term)))
  const kinds = [...new Set(current.map((e) => e.action.kind))]
  const failed = query.isError && !query.data
  const stale = query.isError && Boolean(query.data)
  return (
    <div className="dashboard activity-page">
      <Stack gap="md">
        <div>
          <PageHeader
            title={TITLE}
            level={1}
            subtitle="What the bots sent to ESPN, and whether ESPN confirmed it."
            actions={<Button variant="default" loading={query.isFetching} onClick={refresh}>Refresh</Button>}
          />
          {tab === 'submissions' && (
            <SummaryPills
              actions={actions}
              attention={attention}
              attentionCount={attentionEntries.length}
              attentionMode={attentionMode}
              current={current}
              onProgress={() => show({ status: 'progress' })}
            />
          )}
        </div>
        <SegmentedControl
          fullWidth
          value={tab}
          onChange={(v) => show({ tab: v })}
          data={TABS}
        />
        {tab === 'runs' ? (
          <RunsPanel />
        ) : (
          <>
            {failed && (
              <ErrorAlert title={tab === 'sessions' ? 'Could not load LLM sessions' : 'Could not load submissions'} onRetry={refresh}>
                <Text size="sm">{query.error.message}. Nothing was changed. Retry, or check ESPN directly.</Text>
              </ErrorAlert>
            )}
            {stale && (
              <ErrorAlert title="Could not refresh" onRetry={refresh}>
                <Text size="sm">
                  Showing {tab === 'sessions' ? 'sessions' : 'submissions'} from {shortTime(query.dataUpdatedAt)}.
                  Statuses may have changed since. {query.error?.message}
                </Text>
              </ErrorAlert>
            )}
            {tab === 'sessions' ? (
              <SessionsList search={search} setSearch={setSearch} sessions={sessions} stale={stale} />
            ) : (
              <>
                {actions.isPending && <SubmissionsSkeleton />}
                {actions.data && pageItems.length === 0 && offset === 0 && !attentionMode && (
                  <EmptyState tone="alert">
                    <Text fw={600}>Nothing submitted yet</Text>
                    <Text size="sm">Lineup moves, waiver claims and trade responses appear here once a bot sends them to ESPN.</Text>
                    <Group gap="xs" mt="xs">
                      <Button component={Link} to="/gameday" variant="subtle" size="compact-sm">Go to Gameday ›</Button>
                      <Button component={Link} to="/waivers" variant="subtle" size="compact-sm">Go to Waivers ›</Button>
                    </Group>
                  </EmptyState>
                )}
                {actions.data && (pageItems.length > 0 || offset > 0 || attentionMode) && (
                  <div className={`activity-body${stale ? ' activity-stale' : ''}`}>
                    {!attentionMode && attentionEntries.length > 0 && (
                      <section aria-labelledby="activity-attention-heading" className="activity-section" id="attention">
                        <div className="activity-section-heading">
                          <h2 id="activity-attention-heading">Needs attention</h2>
                          <Text span size="xs" c="dimmed">Refused or not confirmed · newest first</Text>
                        </div>
                        <div className="activity-attention">
                          {attentionEntries.slice(0, ATTENTION_CARDS).map((entry) => <AttentionCard key={entry.action.id} entry={entry} />)}
                        </div>
                        {attentionEntries.length > ATTENTION_CARDS && (
                          <Button variant="subtle" size="compact-sm" className="activity-more" onClick={() => show({ tab: 'attention' })}>
                            Show all {attentionEntries.length} that need attention ›
                          </Button>
                        )}
                      </section>
                    )}
                    <section aria-labelledby="activity-list-heading" className="activity-section" id="submissions">
                      <div className="activity-section-heading">
                        <h2 id="activity-list-heading">{attentionMode ? 'Needs attention' : 'All submissions'}</h2>
                        <Text span size="xs" c="dimmed">This page · {PAGE_SIZE} at a time</Text>
                      </div>
                      <div className="activity-filters">
                        <div className="activity-filter-row" role="group" aria-label="Bot">
                          <Text span size="xs" c="dimmed" className="activity-filter-label">Bot</Text>
                          <FilterPill pressed={bot === 'all'} onClick={() => setParams({ ...Object.fromEntries(params), bot: 'all' })}>
                            All <span className="activity-pill-count">{current.length}</span>
                          </FilterPill>
                          {kinds.map((kind) => (
                            <FilterPill key={kind} pressed={bot === kind} onClick={() => setParams({ ...Object.fromEntries(params), bot: kind })}>
                              {botLabel(kind)} <span className="activity-pill-count">{current.filter((e) => e.action.kind === kind).length}</span>
                            </FilterPill>
                          ))}
                        </div>
                        <div className="activity-filter-row" role="group" aria-label="Status">
                          <Text span size="xs" c="dimmed" className="activity-filter-label">Status <StatusInfo /></Text>
                          {STATUS_FILTERS.map((f) => (
                            <FilterPill key={f.value} pressed={filter === f.value} onClick={() => show({ ...botParam(bot), status: f.value })}>
                              {f.label}
                            </FilterPill>
                          ))}
                          <FilterPill pressed={attentionMode} onClick={() => show({ ...botParam(bot), tab: 'attention' })}>
                            Needs attention
                          </FilterPill>
                        </div>
                        <TextInput
                          className="activity-search"
                          label="Search this page"
                          placeholder="Player or team"
                          value={search}
                          onChange={(e) => setSearch(e.currentTarget.value)}
                        />
                      </div>
                      {visible.length > 0 && <ActivityList entries={visible} />}
                      {visible.length === 0 && (attentionMode && bot === 'all' && !term ? (
                        <EmptyState>No items need attention on this page.</EmptyState>
                      ) : (
                        <EmptyState tone="alert">
                          <Text size="sm">No submissions on this page match these filters.</Text>
                          <Button variant="subtle" size="compact-sm" mt="xs" onClick={() => { setSearch(''); show({}) }}>Clear filters</Button>
                        </EmptyState>
                      ))}
                    </section>
                    {historical.length > 0 && <HistoricalRuns actions={historical} />}
                    {bots.data && bots.data.items.length > 0 && <BackgroundBots bots={bots.data.items} />}
                    <Pager
                      previousDisabled={!offset}
                      nextDisabled={pageItems.length < PAGE_SIZE}
                      onPrevious={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                      onNext={() => setOffset(offset + PAGE_SIZE)}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Stack>
    </div>
  )
}

const botParam = (bot: string): Record<string, string> => (bot === 'all' ? {} : { bot })

function FilterPill({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Badge component="button" type="button" size="lg" variant={pressed ? 'light' : 'outline'} color={pressed ? 'clay' : 'gray'}
      className="activity-filter-pill" aria-pressed={pressed} onClick={onClick}>
      {children}
    </Badge>
  )
}

interface PillsProps {
  actions: { isPending: boolean; isError: boolean; data?: { items: ActivityAction[] }; dataUpdatedAt: number }
  attention: { isPending: boolean; isError: boolean; data?: { items: ActivityAction[] } }
  attentionCount: number
  attentionMode: boolean
  current: ActionEntry[]
  onProgress: () => void
}

/** Summary counts for the page that is loaded. Loading and failed counts say so. */
function SummaryPills({ actions, attention, attentionCount, attentionMode, current, onProgress }: PillsProps) {
  const inProgress = current.filter((e) => isActiveAction(e.action) || e.status.state === 'held').length
  const unread = current.filter((e) => e.action.unread).length
  const more = (attention.data?.items.length ?? 0) >= PAGE_SIZE ? '+' : ''
  return (
    <Group gap="xs" mt="sm" className="activity-pills">
      {actions.isPending && <Badge size="lg" variant="light" color="gray">… submissions</Badge>}
      {actions.isError && !actions.data && <Badge size="lg" variant="light" color="red">Counts unavailable</Badge>}
      {actions.data && actions.data.items.length === 0 && !attentionMode && (
        <Badge size="lg" variant="light" color="gray">Nothing submitted yet</Badge>
      )}
      {actions.data && current.length > 0 && (
        <>
          {!attentionMode && attention.isPending && <Badge size="lg" variant="light" color="gray">… need attention</Badge>}
          {!attentionMode && attention.isError && <Badge size="lg" variant="light" color="red">Attention count unavailable</Badge>}
          {!attentionMode && attention.data && (
            <Badge component="a" href="#attention" size="lg" variant="light" color={attentionCount ? 'red' : 'gray'}>
              {attentionCount}{more} need attention
            </Badge>
          )}
          <Badge component="button" type="button" onClick={onProgress} size="lg" variant="light" color="blue">
            {inProgress} in progress
          </Badge>
          {unread > 0 && <Badge size="lg" variant="light" color="clay">{unread} unread</Badge>}
          <Badge size="lg" variant="outline" color="gray">Last checked {shortTime(actions.dataUpdatedAt)}</Badge>
        </>
      )}
    </Group>
  )
}

interface SessionsListProps {
  search: string
  setSearch: (value: string) => void
  sessions: { isPending: boolean; data?: { items: { id: string; title: string; status: string; updated_at: string }[] } }
  stale: boolean
}

function SessionsList({ search, setSearch, sessions, stale }: SessionsListProps) {
  const term = search.trim().toLowerCase()
  const items = sessions.data?.items.filter((s) => s.title.toLowerCase().includes(term)) ?? []
  return (
    <>
      <TextInput className="activity-search" label="Search this page" placeholder="Session title" value={search}
        onChange={(e) => setSearch(e.currentTarget.value)} />
      {sessions.isPending && <CardListSkeleton label="Loading LLM sessions" cardClassName="activity-row-skeleton" count={6} lineHeight={18} />}
      {sessions.data && sessions.data.items.length === 0 && (
        <EmptyState tone="alert">
          <Text fw={600}>No LLM sessions yet</Text>
          <Text size="sm">When a bot asks the model for help, the conversation is kept here with credentials removed.</Text>
        </EmptyState>
      )}
      {sessions.data && sessions.data.items.length > 0 && items.length === 0 && <EmptyState>No sessions on this page match “{search}”.</EmptyState>}
      {items.length > 0 && (
        <div className={`activity-list${stale ? ' activity-stale' : ''}`}>
          {items.map((s) => (
            <Link className="activity-row activity-session-row" key={s.id} to={`/activity/sessions/${s.id}`}>
              <span className="activity-row-main"><span className="activity-row-title">{s.title}</span></span>
              <span className="activity-row-status">
                <Badge variant="light" color={s.status === 'running' ? 'blue' : s.status === 'failed' ? 'red' : 'gray'}>{statusLabel(s.status)}</Badge>
              </span>
              <span className="activity-row-when">{stamp(s.updated_at)}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export function ActionDetailPage() {
  const { id = '' } = useParams()
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['action', id],
    queryFn: () => getAction(id),
    refetchInterval: (q) =>
      ['verified_complete', 'rejected', 'cancelled', 'expired'].includes(
        q.state.data?.outcome ?? '',
      ) || q.state.data?.execution === 'skipped'
        ? false
        : 5000,
  })
  const action = query.data
  const dependency = action && actionDependency(action)
  const status = action && actionStatus(action)
  async function markRead() {
    setCheckError(null)
    try {
      await markActivityRead(id)
      await queryClient.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith('activity'),
      })
    } catch (e) {
      setCheckError(`Could not mark read: ${String(e)}`)
    }
  }
  async function check() {
    setChecking(true)
    setCheckError(null)
    try {
      const result = await checkAction(id)
      if (result.outcome === 'verified_complete') await invalidateRoster()
      await query.refetch()
    } catch (e) {
      setCheckError(String(e))
    } finally {
      setChecking(false)
    }
  }
  const detail = action && actionDetail(action)
  return (
    <div className="dashboard activity-page">
      <PageHeader title={TITLE} level={1} />
      <Stack className="activity-detail">
        <Button component={Link} to="/activity" variant="subtle" className="activity-back">
          ← All submissions
        </Button>
        {query.error && !action && (
          <ErrorAlert title="Could not load this submission" onRetry={() => void query.refetch()}>
            <Text size="sm">{query.error.message}. Open ESPN to check your roster in the meantime.</Text>
          </ErrorAlert>
        )}
        {query.error && action && (
          <ErrorAlert title="Could not refresh" onRetry={() => void query.refetch()}>
            <Text size="sm">Showing this submission as of {shortTime(query.dataUpdatedAt)}. {query.error.message}</Text>
          </ErrorAlert>
        )}
        {!action && !query.error && <ActivityDetailSkeleton label="Loading submission" />}
        {action && status && (
          <>
            <div>
              <h2>{actionTitle(action)}</h2>
              <Text size="sm" c="dimmed">{[botLabel(action.kind), detail, `Tracking ID ${action.id}`].filter(Boolean).join(' · ')}</Text>
            </div>
            <Group gap="sm">
              <ActionStatusBadge status={status} />
              <StatusInfo />
              <Text size="sm">Last updated {stamp(action.updated_at)}</Text>
              <Text size="sm" c="dimmed">
                {action.attempts} {action.attempts === 1 ? 'attempt' : 'attempts'}{' '}
                <InfoTip label="Attempts" href={activityGlossary.attempts.href}>{activityGlossary.attempts.text}</InfoTip>
              </Text>
            </Group>
            <Text size="sm" c="dimmed">
              {isHeldAction(action)
                ? 'This claim is held and has not been sent to ESPN. It is waiting for its IR move.'
                : isHistorical(action)
                  ? 'This run was imported from the old run log, which recorded only whether the bot ran.'
                  : 'Sending to ESPN and confirming the change are tracked separately.'}
            </Text>
            {status.reason && (status.state === 'check' || status.state === 'refused') && !dependency && (
              <Alert color={status.state === 'check' ? 'yellow' : 'red'}
                title={status.state === 'check' ? "ESPN hasn't confirmed this" : 'ESPN or the worker refused this'}>
                <Text size="sm">{status.reason}</Text>
              </Alert>
            )}
            {dependency && (
              <Alert color={dependency.color} title={dependency.label}>
                <Text size="sm">{dependency.description}</Text>
                {dependency.reason && <Text size="sm">{dependency.reason}</Text>}
                {dependency.parentId && (
                  <Link to={`/activity/actions/${encodeURIComponent(dependency.parentId)}`}>View IR move</Link>
                )}
              </Alert>
            )}
            <Group>
              <Button loading={checking} onClick={() => void check()}>
                Check status
              </Button>
              <Button variant="default" onClick={() => void markRead()}>
                Mark read
              </Button>
              <Button component="a" href={ESPN_URL} target="_blank" rel="noreferrer" variant="subtle">
                Open ESPN ↗
              </Button>
            </Group>
            {checkError && <ErrorAlert>{checkError}</ErrorAlert>}
            <h3>Progress</h3>
            {action.events?.length ? action.events.map((e) => {
              const eventDependency = dependencyEvent(e)
              return (
                <div className="timeline-event" key={e.id}>
                  <Text fw={600}>{eventDependency?.label ?? statusLabel(label(e.stage))}</Text>
                  <Text size="xs" c="dimmed">
                    {stamp(e.created_at)}
                  </Text>
                  {eventDependency ? (
                    <>
                      <Text size="sm">{eventDependency.description}</Text>
                      {eventDependency.reason && <Text size="sm">{eventDependency.reason}</Text>}
                      {eventDependency.parentId && (
                        <Link to={`/activity/actions/${encodeURIComponent(eventDependency.parentId)}`}>View IR move</Link>
                      )}
                    </>
                  ) : Object.keys(e.detail).length > 0 && <Payload value={e.detail} />}
                </div>
              )
            }) : <EmptyState>No progress recorded yet.</EmptyState>}
            <details className="activity-panel" open>
              <summary>
                Latest verification evidence{' '}
                <InfoTip label="Verification evidence" href={activityGlossary.evidence.href}>{activityGlossary.evidence.text}</InfoTip>
              </summary>
              {Object.keys(action.evidence ?? {}).length > 0
                ? <Payload value={action.evidence} />
                : <EmptyState>No evidence yet.</EmptyState>}
            </details>
            <details className="activity-panel">
              <summary>What was submitted</summary>
              <Payload value={action.payload} />
            </details>
            <Group gap="xs">
              <Button component={Link} to={`/activity/trace/activity_action/${encodeURIComponent(action.id)}`} variant="subtle">
                Trace what triggered this ›
              </Button>
              {action.sessions?.map((s) => (
                <Button key={s.id} component={Link} to={`/activity/sessions/${s.id}`} variant="light">
                  LLM session: {s.title}
                </Button>
              ))}
            </Group>
          </>
        )}
      </Stack>
    </div>
  )
}
export function SessionDetailPage() {
  const { id = '' } = useParams()
  const query = useQuery({
    queryKey: ['session', id],
    queryFn: () => getSession(id),
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 5000 : false),
  })
  const session = query.data
  return (
    <div className="dashboard activity-page">
      <PageHeader title={TITLE} level={1} />
      <Stack className="activity-detail">
        <Button component={Link} to="/activity?tab=sessions" variant="subtle" className="activity-back">
          ← LLM sessions
        </Button>
        {query.error && (
          <ErrorAlert title={session ? 'Could not refresh' : 'Could not load this session'} onRetry={() => void query.refetch()}>
            <Text size="sm">{query.error.message}</Text>
          </ErrorAlert>
        )}
        {!session && !query.error && <ActivityDetailSkeleton label="Loading session" />}
        {session && (
          <>
            <h2>{session.title}</h2>
            <Group gap="sm">
              <Badge variant="light" color={session.status === 'running' ? 'blue' : session.status === 'failed' ? 'red' : 'gray'}>
                {statusLabel(session.status)}
              </Badge>
              <Text size="sm" c="dimmed">Last updated {stamp(session.updated_at)}</Text>
            </Group>
            <Text size="sm" c="dimmed">
              Application messages, supplied context and observable results. Credentials are
              redacted.
            </Text>
            {session.content?.map((message, i) => (
              <section className="timeline-event" key={i}>
                <Text fw={600}>{statusLabel(label(message.role))}</Text>
                <Payload value={message.content} />
              </section>
            ))}
            <Group gap="xs">
              <Button component={Link} to={`/chat?session=${id}`}>
                Ask a follow-up
              </Button>
              {session.action_id && (
                <Button component={Link} to={`/activity/actions/${session.action_id}`} variant="light">
                  View resulting submission
                </Button>
              )}
            </Group>
          </>
        )}
      </Stack>
    </div>
  )
}
