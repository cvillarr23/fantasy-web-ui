import { useEffect, useMemo, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Checkbox, Group, Stack, Text } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { useLinkedOffer } from '../linkedOffer'
import { getCurrentWeek, getTeamNames } from '../../api/client'
import { getIncomingTrades } from '../../api/tradeInbox'
import { queryClient } from '../../api/queryClient'
import { scoreboardQuery } from '../../api/weekReads'
import { useDraftConfig } from '../../hooks/useDraftConfig'
import { useTradeContext } from '../../hooks/useTradeContext'
import type { TradeContextPlayer } from '../../api/types'
import { PageSkeleton } from '../skeletons'
import { PageHeader } from '../ui/PageHeader'
import { ErrorAlert } from '../ui/ErrorAlert'
import { EmptyState } from '../ui/EmptyState'
import { InfoTip } from '../ui/InfoTip'
import { IncomingTradeActions } from './IncomingTradeActions'
import { RetryResponseButton } from './RetryResponseButton'
import { IncomingTradeTriage } from './IncomingTradeTriage'
import { IncomingOfferCard, ResponseProgress } from './IncomingOfferCard'
import { InboxSkeleton } from './InboxSkeleton'
import { inboxGlossary } from './inboxGlossary'
import { inboxCounts, otherItemsText, shortTime } from './inboxSummary'
import {
  inboxScope,
  outcomeCopy,
  reviewSignature,
  subscribeAttempts,
  snapshotAttempts,
  retryReason,
  attemptKey,
  attemptKind,
} from './inboxState'
import type { IncomingTrade } from '../../api/tradeInboxTypes'
import type { InboxAttempt } from './inboxState'

const TITLE = 'Inbox'
// Rosters for position, NFL team and injury; the horizon only matters to other pages' scores.
const CONTEXT_HORIZON = 4

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function jumpToOffers(event: MouseEvent) {
  event.preventDefault()
  document.getElementById('offers')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function TradeInboxPage() {
  const { config, loading } = useDraftConfig()
  const [params] = useSearchParams()
  const linked = useLinkedOffer(params.get('offer'))
  const [changedReview, setChangedReview] = useState<IncomingTrade | null>(null)
  const [hidden, setHidden] = useState(false)
  const [history, setHistory] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const scope = inboxScope(config)
  const attempts = JSON.parse(
    useSyncExternalStore(subscribeAttempts, () => snapshotAttempts(scope)),
  ) as [string, InboxAttempt][]
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  const configured = Boolean(config.league_id && config.team_id)
  const query = useQuery(
    {
      queryKey: ['trade-inbox', scope, hidden, history],
      queryFn: () =>
        getIncomingTrades(config, history ? 'all' : 'live', hidden ? 'all' : 'visible'),
      enabled: configured,
      staleTime: 0,
      retry: false,
      refetchInterval: attempts.length ? 10000 : 60000,
      refetchIntervalInBackground: false,
    },
    queryClient,
  )
  const week = useQuery(
    {
      queryKey: ['inbox-week', scope],
      queryFn: () => getCurrentWeek(config.season),
      enabled: configured,
      staleTime: 0,
      retry: false,
    },
    queryClient,
  )
  const names = useQuery(
    {
      queryKey: ['trade-team-names', config.league_id],
      queryFn: () => getTeamNames(config.league_id),
      enabled: configured,
      staleTime: 900000,
    },
    queryClient,
  )
  const outcomes = useQuery(
    {
      queryKey: ['inbox-outcomes', scope],
      queryFn: () => getIncomingTrades(config, 'all', 'all'),
      enabled: configured && attempts.length > 0,
      staleTime: 0,
      retry: false,
      refetchInterval: 10000,
      refetchIntervalInBackground: false,
    },
    queryClient,
  )
  const currentWeek = !week.isError ? week.data?.week : undefined
  // Logos and roster details only decorate the cards; when either read fails the cards show
  // team initials and player names.
  const scoreboard = useQuery({ ...scoreboardQuery(config, currentWeek ?? 0), retry: false }, queryClient)
  const context = useTradeContext(config, currentWeek ?? '', CONTEXT_HORIZON)
  const logos = useMemo(() => {
    const map = new Map<string, string>()
    for (const matchup of scoreboard.data?.matchups ?? []) {
      for (const side of [matchup.home, matchup.away]) if (side?.logo_url) map.set(side.team_id, side.logo_url)
    }
    return map
  }, [scoreboard.data])
  const players = useMemo(() => {
    const map = new Map<string, TradeContextPlayer>()
    for (const team of Object.values(context.data?.teams ?? {})) for (const p of team.roster) map.set(p.espn_id, p)
    return map
  }, [context.data])
  const refresh = () => {
    void query.refetch()
    void week.refetch()
    if (attempts.length) void outcomes.refetch()
  }
  const offerChanged = (row: IncomingTrade) => {
    setChangedReview(row)
    refresh()
  }
  const teamName = (id: string | null | undefined) => names.data?.[id ?? ''] ?? `Team ${id ?? 'unknown'}`
  if (!configured)
    return loading ? (
      <PageSkeleton title={TITLE} />
    ) : (
      <Stack className="dashboard">
        <PageHeader title={TITLE} level={1} />
        <Text>Configure your league and team to view incoming offers.</Text>
        <Button component={Link} to="/settings">
          Go to Settings
        </Button>
      </Stack>
    )
  const rows = query.data ?? []
  const failed = query.isError && !query.data
  const stale = query.isError && Boolean(query.data)
  const kinds = new Map(
    attempts.map(([id, attempt]) => {
      const transactionId = attempt.transactionId ?? id
      return [transactionId, attemptKind(attempt, rows.find((r) => r.espn_transaction_id === transactionId))] as const
    }),
  )
  const counts = inboxCounts(rows, kinds, config, currentWeek, now)
  const openCount = rows.filter((r) => r.status === 'open').length
  return (
    <div className="dashboard inbox-page">
      <Stack gap="md">
        <div>
          <PageHeader title={TITLE} level={1} subtitle="Trade offers other managers sent you"
            actions={
              <Group gap="xs">
                <Button variant="default" loading={query.isFetching} onClick={refresh}>Refresh</Button>
                <Button component={Link} to="/trades" variant="subtle">Your outgoing proposals ›</Button>
              </Group>
            } />
          <Group gap="xs" mt="sm" className="inbox-pills">
            {query.isPending && <Badge size="lg" variant="light" color="gray">… offers</Badge>}
            {failed && <Badge size="lg" variant="light" color="red">Offer count unavailable</Badge>}
            {query.data && rows.length === 0 && <Badge size="lg" variant="light" color="gray">No offers</Badge>}
            {rows.length > 0 && (
              <>
                <Badge component="a" href="#offers" onClick={jumpToOffers} size="lg" variant="light" color="clay">
                  {counts.fresh} new
                </Badge>
                <Badge component="a" href="#offers" onClick={jumpToOffers} size="lg" variant="light" color="blue">
                  {counts.awaiting} awaiting your response
                </Badge>
                {counts.inProgress > 0 && (
                  <Badge component="a" href="#offers" onClick={jumpToOffers} size="lg" variant="light" color="yellow">
                    {plural(counts.inProgress, 'response', 'responses')} in progress
                  </Badge>
                )}
                {counts.expiresToday > 0 && (
                  <Badge component="a" href="#offers" onClick={jumpToOffers} size="lg" variant="light" color="yellow">
                    {counts.expiresToday} {counts.expiresToday === 1 ? 'expires' : 'expire'} today
                  </Badge>
                )}
              </>
            )}
          </Group>
        </div>
        {!failed && (
          <Alert color="blue" title="Responses are queued, not sent yet">
            Accept, decline and counter are queued, not sent to ESPN yet. To act on an offer now,
            respond in ESPN directly.
          </Alert>
        )}
        {/* Kept on failure too, so a filter whose read failed can be turned back off. */}
        <Group justify="space-between" gap="sm" className="inbox-toolbar">
          <Group gap="lg">
            <Checkbox
              label="Show snoozed and dismissed"
              checked={hidden}
              onChange={(e) => setHidden(e.currentTarget.checked)}
            />
            <Checkbox
              label="Include past offers"
              checked={history}
              onChange={(e) => setHistory(e.currentTarget.checked)}
            />
          </Group>
          <Text size="xs" c="dimmed" span>
            Offers are checked every two hours, 8 AM–10 PM Central{' '}
            <InfoTip label="Last checked" href={inboxGlossary.lastChecked.href}>{inboxGlossary.lastChecked.text}</InfoTip>
          </Text>
        </Group>
        {failed && (
          <ErrorAlert title="Could not load your offers" onRetry={refresh}>
            <Text size="sm">{query.error.message}. Responses are paused until offers load.</Text>
          </ErrorAlert>
        )}
        {stale && (
          <ErrorAlert title="Could not refresh" onRetry={refresh}>
            <Text size="sm">
              Showing offers from {shortTime(new Date(query.dataUpdatedAt).toISOString()) ?? 'earlier'}. Responses
              are paused until the inbox refreshes. {query.error?.message}
            </Text>
          </ErrorAlert>
        )}
        {week.isError && (
          <Alert color="yellow">
            The current week could not be read, so Accept and Counter are off. Decline still works.
          </Alert>
        )}
        {changedReview && (
          <Alert color="yellow" role="status"
            title={`${teamName(changedReview.proposing_team_id)} changed this offer after you reviewed it`}>
            <Text size="sm">Nothing was queued. Check the updated players and note below, then review again.</Text>
            <details className="inbox-panel inbox-panel-plain">
              <summary>What you reviewed before</summary>
              <dl className="inbox-kv inbox-panel-body">
                <dt>You receive</dt>
                <dd>{changedReview.receive_players.map((p) => `${p.name || 'Unnamed player'} (ESPN ${p.espn_id})`).join(', ') || 'Nothing'}</dd>
                <dt>You send</dt>
                <dd>{changedReview.send_players.map((p) => `${p.name || 'Unnamed player'} (ESPN ${p.espn_id})`).join(', ') || 'Nothing'}</dd>
                <dt>Note</dt>
                <dd data-testid="previous-note" className="inbox-note-text">{changedReview.comment ?? 'No note.'}</dd>
                {changedReview.other_items.length > 0 && (
                  <>
                    <dt>Other items</dt>
                    <dd>{otherItemsText(changedReview.other_items)}</dd>
                  </>
                )}
              </dl>
            </details>
          </Alert>
        )}
        {query.isPending && <InboxSkeleton />}
        {query.data && !query.isError && rows.length === 0 && (
          <EmptyState tone="alert">
            <Text fw={600} c="var(--text-h)">No offers right now</Text>
            <Text size="sm">
              New offers appear here after the next check. Turn on “Include past offers” to see ones
              you already answered.
            </Text>
            <Button component={Link} to="/trades" variant="subtle" px={0}>Find a trade to propose ›</Button>
          </EmptyState>
        )}
        {attempts.map(([id, attempt]) => {
          const transactionId = attempt.transactionId ?? id
          const copies = outcomes.data?.filter((r) => r.espn_transaction_id === transactionId) ?? []
          const observed = copies.length === 1 ? copies[0] : undefined
          const copy = observed ? outcomeCopy(observed) : null
          const terminal = observed && observed.status !== 'open' && observed.status !== 'unparsed'
          if (rows.some((r) => r.espn_transaction_id === transactionId) && !terminal) return null
          return (
            <ResponseProgress key={id}
              title={observed ? `Your response to ${teamName(observed.proposing_team_id)}` : `Your response to offer ${transactionId}`}
              lines={[
                copy && copy !== 'Open' ? copy : attempt.message,
                ...(outcomes.isError
                  ? ['The current outcome could not be checked. What is shown may be out of date.']
                  : []),
                ...(!observed
                  ? ['This offer is no longer listed. That does not confirm what happened in ESPN.']
                  : []),
              ]}>
              {attempt.response && (
                <Text size="xs" c="dimmed">Queue tracking ID: {attempt.response.tracking_id}</Text>
              )}
            </ResponseProgress>
          )
        })}
        {rows.length > 0 && (
          <div className="inbox-section-heading" id="offers">
            <h2>Offers</h2>
            <Text size="sm" c="dimmed" span>{openCount} open</Text>
          </div>
        )}
        <div className={`inbox-offers${stale ? ' inbox-offers-stale' : ''}`}>
          {rows.map((row) => {
            const unique =
              rows.filter((r) => r.espn_transaction_id === row.espn_transaction_id).length === 1
            const name = teamName(row.proposing_team_id)
            return (
              <IncomingOfferCard
                key={row.id}
                row={row}
                config={config}
                teamName={name}
                logoUrl={logos.get(row.proposing_team_id ?? '') ?? ''}
                players={players}
                teamNames={names.data}
                now={now}
                cardRef={linked.refFor(row.espn_transaction_id)}
                linked={linked.isLinked(row.espn_transaction_id)}
                actions={
                  <IncomingTradeActions
                    key={`${scope}:${reviewSignature(row)}`}
                    row={row}
                    config={config}
                    teamName={name}
                    players={players}
                    week={currentWeek}
                    disabled={query.isError || query.isFetching || !unique}
                    paused={query.isError}
                    refresh={refresh}
                    onOfferChanged={offerChanged}
                    extra={
                      <>
                        <RetryResponseButton
                          key={`retry:${scope}:${reviewSignature(row)}:${row.response?.id ?? 'none'}`}
                          offer={{
                            ...row,
                            responseComment:
                              typeof row.decision?.comment === 'string' ? row.decision.comment : null,
                          }}
                          safetyKey={`${attemptKey(config, row.espn_transaction_id)}:retry:${row.response?.id}`}
                          disabled={
                            query.isError ||
                            query.isFetching ||
                            !unique ||
                            Boolean(retryReason(row, config, currentWeek))
                          }
                          verify={async () => {
                            const [latest, period] = await Promise.all([
                              getIncomingTrades(config, 'all', 'all'),
                              row.response?.action === 'accept'
                                ? getCurrentWeek(config.season)
                                : Promise.resolve({ week: week.data?.week }),
                            ])
                            const copies = latest.filter(
                              (r) => r.espn_transaction_id === row.espn_transaction_id,
                            )
                            if (copies.length !== 1) {
                              refresh()
                              throw new Error('Offer cannot be uniquely verified: it is missing or listed twice. Refresh and review again.')
                            }
                            if (
                              reviewSignature(copies[0]) !== reviewSignature(row) ||
                              JSON.stringify(copies[0].response) !== JSON.stringify(row.response) ||
                              (copies[0].decision?.comment ?? null) !== (row.decision?.comment ?? null)
                            ) {
                              offerChanged(row)
                              throw new Error('Offer changed or response cannot be uniquely verified. Refresh and review again.')
                            }
                            const reason = retryReason(copies[0], config, period.week)
                            if (reason) throw new Error(reason)
                          }}
                          onOfferChanged={() => offerChanged(row)}
                          onQueued={refresh}
                        />
                        <IncomingTradeTriage
                          key={`triage:${scope}:${row.espn_transaction_id}`}
                          row={row}
                          disabled={query.isError || query.isFetching || !unique}
                          refresh={refresh}
                        />
                      </>
                    }
                  />
                }
              />
            )
          })}
        </div>
      </Stack>
    </div>
  )
}
