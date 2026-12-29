import { useMemo, useState } from 'react'
import { useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Checkbox, Group, Stack, Switch, Text } from '@mantine/core'
import { ErrorAlert } from './ui/ErrorAlert'
import { useGuardedAction } from '../hooks/useGuardedAction'
import { ConfirmModal } from './ui/ConfirmModal'
import { Link, useSearchParams } from 'react-router-dom'
import { getAction, type MovePlayer, type MovePreview, previewMove } from '../api/dashboard'
import { triggerWaiverClaim } from '../api/client'
import { lineupRosterQuery, scoreboardQuery } from '../api/weekReads'
import type { LineupPlayerLine, LineupRosterResponse } from '../api/types'
import { useDraftConfig } from '../hooks/useDraftConfig'
import { useSelectedWeek } from '../hooks/useSelectedWeek'
import { WeekSelector } from './ui/WeekSelector'
import { ChartSkeleton, MoveSidesSkeleton, OperationProgress, SkeletonRegion } from './skeletons'
import { EmptyState } from './ui/EmptyState'
import { InfoTip } from './ui/InfoTip'
import { StatTile } from './ui/StatTile'
import { chainedClaimIdempotencyKey, irChainProblem } from './irMoves'
import { PageHeader } from './ui/PageHeader'
import { shortTime } from './inbox/inboxSummary'
import { signedScore } from './tradeScore/tradeScoreFormat'
import { DropPicker } from './moveReview/DropPicker'
import { LineupImpactTable } from './moveReview/LineupImpactTable'
import { MovePlayerCard } from './moveReview/MovePlayerCard'
import { moveGlossary } from './moveReview/moveGlossary'
import { flipsToWin, knownOpponent, marginVs, opponentFrom, starterDiff, totalChange, type OpponentState } from './moveReview/moveReviewModel'

/** Our players' Lineup page lines by ESPN id. */
function linesById(roster: LineupRosterResponse | undefined): Map<string, LineupPlayerLine> | undefined {
  if (!roster) return undefined
  return new Map([...roster.starters, ...roster.bench].map((line) => [line.espn_id, line]))
}

function SideCards({ title, side, players, lines, week, empty }: {
  title: string
  side: 'incoming' | 'outgoing'
  players: MovePlayer[]
  lines?: Map<string, LineupPlayerLine>
  week: number
  empty: string
}) {
  return (
    <section className={`move-side ${side}`} aria-label={title}>
      <h3>{title}</h3>
      <Stack gap="xs">
        {players.map((p) => <MovePlayerCard key={p.espn_id} player={p} line={lines?.get(p.espn_id)} week={week} />)}
        {players.length === 0 && <Text size="sm" c="dimmed">{empty}</Text>}
      </Stack>
    </section>
  )
}

export function MoveOverviewPage() {
  const { config } = useDraftConfig()
  const [params, setParams] = useSearchParams()
  const [week, setWeek, { isOverride, reset }] = useSelectedWeek()
  const kind = params.get('kind') === 'trade' ? 'trade' : 'waiver'
  const incoming = params.getAll('add')
  const outgoing = params.getAll('drop')
  // The IR move this add waits for, when the add fills the spot that move frees.
  const afterIrMove = kind === 'waiver' ? params.get('after') : null
  const [rest, setRest] = useState(false)
  const [confirmation, setConfirmed] = useState<{ scope: string; move: MovePreview } | null>(null)
  const invalidWaiver = kind === 'waiver' && (incoming.length !== 1 || outgoing.length > (afterIrMove ? 0 : 1))
  const [error, setError] = useState<string | null>(null)
  const [tracking, setTracking] = useState<string | null>(null)
  const payload = {
    kind,
    season: config.season,
    start_week: Number(week),
    end_week: rest ? 18 : Math.min(18, Number(week) + 3),
    incoming_espn_ids: incoming,
    outgoing_espn_ids: outgoing,
  }
  const scope = JSON.stringify([config.league_id, config.team_id, payload])
  // Only the exact roster scope and proposal reviewed may be confirmed.
  const confirmed = confirmation?.scope === scope ? confirmation.move : null
  const query = useQuery({
    queryKey: ['move-preview', config.league_id, config.team_id, payload],
    queryFn: () => previewMove(payload),
    enabled: Boolean(week && incoming.length),
    staleTime: 30_000,
    // Toggling the week or rest-of-season keeps the current comparison up (dimmed) while the
    // solver reruns; a different set of players starts clean so stale sides never show.
    placeholderData: (previous, previousQuery) => {
      const prev = previousQuery?.queryKey[3] as typeof payload | undefined
      return prev &&
        prev.incoming_espn_ids.join() === incoming.join() &&
        prev.outgoing_espn_ids.join() === outgoing.join()
        ? previous
        : undefined
    },
  })
  const randomKey = useMemo(
    () => crypto.randomUUID(),
    [config.league_id, config.team_id, params.toString()],
  )
  // A claim held for an IR move skips core's add/drop dedupe, so its key must survive a reload.
  const submissionKey = afterIrMove && incoming[0]
    ? chainedClaimIdempotencyKey(afterIrMove, incoming[0], week)
    : randomKey
  const irMoveQuery = useQuery({
    queryKey: ['activity-action', afterIrMove],
    queryFn: () => getAction(afterIrMove!),
    enabled: Boolean(afterIrMove),
  })
  const chainProblem = !afterIrMove
    ? null
    : irMoveQuery.error
      ? "Couldn't check the IR move this claim waits for. Reload to try again."
      : irMoveQuery.data
        ? irChainProblem(irMoveQuery.data, Number(week))
        : null
  const chainUnchecked = Boolean(afterIrMove) && (irMoveQuery.isPending || chainProblem !== null)
  const data = query.data
  const weekNumber = Number(week)
  // The Lineup page's lines for our players, which carry the headshot, projection and ESPN
  // market line that move-preview leaves out.
  // No placeholder: another week's points must never show on this week's cards.
  const rosterQuery = useQuery({ ...lineupRosterQuery(config, weekNumber), placeholderData: undefined, enabled: Boolean(config.league_id && config.team_id && weekNumber && incoming.length) })
  const rosterLines = linesById(rosterQuery.data)
  const shownWeeks = data?.weeks ?? []
  const opponentQueries = useQueries({
    queries: shownWeeks.map((w) => scoreboardQuery(config, w.week)),
  })
  const opponents: Record<number, OpponentState> = Object.fromEntries(shownWeeks.map((w, i) => {
    const q = opponentQueries[i]
    const state: OpponentState = q.data
      ? opponentFrom(q.data, config.team_id)
      : q.error ? 'unavailable' : q.isPending && q.fetchStatus !== 'idle' ? undefined : null
    return [w.week, state]
  }))
  const [expanded, setExpanded] = useState<{ scope: string; weeks: number[] } | null>(null)
  // The first week opens by default, so the swap behind the headline number is visible. A
  // different move or week window starts over from that default.
  const openWeeks = expanded?.scope === scope ? expanded.weeks : shownWeeks[0] ? [shownWeeks[0].week] : []
  const expandedQueries = useQueries({
    queries: openWeeks.map((w) => ({ ...lineupRosterQuery(config, w), placeholderData: undefined })),
  })
  const weekLines = Object.fromEntries(openWeeks.map((w, i) => [w, linesById(expandedQueries[i]?.data)]))
  const [dryRun, setDryRun] = useState(false)
  // Another manager's player can only be acquired by trade; ESPN rejects the claim.
  const rosteredElsewhere = (preview: MovePreview | undefined) =>
    kind === 'waiver'
      ? (preview?.incoming ?? []).filter(
          (p) => p.on_team_id && p.on_team_id !== String(config.team_id),
        )
      : []
  const blocked = rosteredElsewhere(data)
  const tradeParams = new URLSearchParams(params)
  tradeParams.set('kind', 'trade')
  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (invalidWaiver)
        throw new Error('A waiver claim must add one player and drop at most one player.')
      const fresh = await previewMove(payload)
      if (
        fresh.incoming.map((p) => p.espn_id).join() !== incoming.join() ||
        fresh.outgoing.map((p) => p.espn_id).join() !== outgoing.join()
      )
        throw new Error('The proposal changed. Review your selections again.')
      const taken = rosteredElsewhere(fresh)
      if (taken.length)
        throw new Error(
          `${taken.map((p) => p.name).join(', ')} is on another team's roster. Propose a trade instead.`,
        )
      return { scope, move: fresh }
    },
    onMutate: () => setError(null),
    onSuccess: (fresh) => setConfirmed(fresh),
    onError: (e) => setError(String(e)),
  })
  const submitMutation = useMutation({
    mutationFn: (move: MovePreview) => {
      const add = move.incoming[0]
      const drop = move.outgoing[0]
      return triggerWaiverClaim(
        config,
        { ...add, net_vorp: add.net_vorp ?? 0 },
        drop ? { ...drop, net_vorp: drop.net_vorp ?? 0 } : undefined,
        submissionKey,
        dryRun,
        afterIrMove ?? undefined,
      )
    },
    onMutate: () => setError(null),
    onSuccess: (result) => {
      setTracking(result.tracking_id)
      setConfirmed(null)
    },
    onError: (e) => setError(String(e)),
  })
  // The mutation's pending state reaches the render a tick late, so the guard stops a fast
  // second click from sending a second claim.
  const submitGuard = useGuardedAction()
  const busy = reviewMutation.isPending || submitMutation.isPending || submitGuard.busy
  function review() {
    reviewMutation.mutate()
  }
  function submit() {
    if (!confirmed || invalidWaiver || chainUnchecked) return
    // Failures are reported by the mutation's onError.
    void submitGuard.run(() => submitMutation.mutateAsync(confirmed).catch(() => undefined))
  }
  function chooseDrop(espnId: string | null) {
    setTracking(null)
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('drop')
      if (espnId) next.append('drop', espnId)
      return next
    })
  }
  const toggleWeek = (w: number) =>
    setExpanded({ scope, weeks: openWeeks.includes(w) ? openWeeks.filter((x) => x !== w) : [...openWeeks, w] })
  const stale = Boolean(query.error && data)
  const change = data ? totalChange(data.weeks) : null
  const flips = data ? data.weeks.filter((w) => flipsToWin(marginVs(w, knownOpponent(opponents[w.week])))).map((w) => w.week) : []
  // The roster slot the added player takes in the first week, under the player he replaces.
  const firstWeek = data?.weeks[0]
  const addSwap = firstWeek && incoming.length === 1
    ? starterDiff(firstWeek.before_lineup, firstWeek.after_lineup).swaps.find((s) => s.in?.espn_id === incoming[0])
    : undefined
  const pickDrop = kind === 'waiver' && !afterIrMove
  const title = kind === 'waiver' ? 'Review waiver move' : 'Review trade'
  const back = (
    <Button
      component={Link}
      to={kind === 'waiver' ? `/waivers?week=${week}` : `/trades?week=${week}`}
      variant="subtle"
    >
      Back to {kind === 'waiver' ? 'waivers' : 'trade builder'}
    </Button>
  )
  if (!incoming.length) {
    return (
      <div className="dashboard">
        <Stack>
          <PageHeader title={title} level={1} subtitle="Current roster · before and after · projected fantasy points" actions={back} />
          <EmptyState tone="alert">
            <Stack gap="xs" align="flex-start">
              <span>Choose a move from Waivers or the trade builder first.</span>
              <Group gap="xs">
                <Button component={Link} to={`/waivers?week=${week}`} variant="light" size="xs">Go to Waivers</Button>
                <Button component={Link} to={`/trades?week=${week}`} variant="light" size="xs">Open Trades</Button>
              </Group>
            </Stack>
          </EmptyState>
        </Stack>
      </div>
    )
  }
  const names = (players: MovePlayer[] | undefined, fallback: string) =>
    players?.length ? players.map((p) => p.name).join(', ') : fallback
  return (
    <div className="dashboard">
      <Stack>
        <PageHeader title={title} level={1} subtitle="Current roster · before and after · projected fantasy points" actions={back} />
        <Group gap="xs" className="move-review-pills">
          {query.isPending && <Badge size="lg" variant="light" color="gray">Comparing lineups …</Badge>}
          {!data && query.error && <Badge size="lg" variant="light" color="red">Comparison failed</Badge>}
          {data && (
            <>
              <Badge component="a" href="#move-review-move" size="lg" variant="light" color="gray">
                {kind === 'waiver'
                  ? `Add ${names(data.incoming, '…')} · Drop ${names(data.outgoing, 'nobody')}`
                  : `Receive ${names(data.incoming, 'nobody')} · Send ${names(data.outgoing, 'nobody')}`}
              </Badge>
              <Badge component="a" href="#move-review-impact" size="lg" variant="light" color="gray">
                Weeks {payload.start_week}–{payload.end_week}
              </Badge>
              <Badge
                component="a"
                href="#move-review-impact"
                size="lg"
                variant="light"
                color={change?.total == null ? 'gray' : change.total > 0.05 ? 'teal' : change.total < -0.05 ? 'red' : 'gray'}
              >
                {change?.total == null ? 'Projected change unavailable' : `Projected change ${signedScore(change.total)} pts`}
              </Badge>
              {flips.length > 0 && (
                <Badge component="a" href="#move-review-impact" size="lg" variant="light" color="teal">
                  {flips.length === 1 ? `Week ${flips[0]} flips` : `Weeks ${flips.join(', ')} flip`} to a projected win
                </Badge>
              )}
              <Badge size="lg" variant="outline" color={stale ? 'yellow' : 'gray'}>
                Last checked {shortTime(data.updated_at) ?? 'unavailable'}
              </Badge>
            </>
          )}
        </Group>
        <Group gap="lg" align="center" className="move-review-controls">
          <WeekSelector week={week} onChange={setWeek} isOverride={isOverride} onReset={reset} />
          <Switch
            label="Show rest of season"
            checked={rest}
            onChange={(e) => setRest(e.currentTarget.checked)}
          />
        </Group>
        {/* Problems with the move itself show whether or not the comparison loaded. */}
        {invalidWaiver && (
          <ErrorAlert>
            {afterIrMove
              ? 'A claim that waits for an IR move adds one player and drops nobody.'
              : 'Waivers support one addition and at most one drop per claim.'}
          </ErrorAlert>
        )}
        {afterIrMove && (
          <Alert color="blue" title="Held for your IR move">
            Chained to IR move {afterIrMove}: the claim is held until ESPN confirms it.
          </Alert>
        )}
        {chainProblem && <ErrorAlert>{chainProblem}</ErrorAlert>}
        {query.isPending && Boolean(week) && (
          <SkeletonRegion label="Comparing eligible lineups">
            <Stack>
              <MoveSidesSkeleton />
              <h2 className="move-review-heading">Projected lineup impact</h2>
              <ChartSkeleton height={240} />
            </Stack>
          </SkeletonRegion>
        )}
        {query.isPlaceholderData && <OperationProgress label="Comparing eligible lineups" />}
        {query.error && (
          <ErrorAlert title={stale ? "Couldn't refresh the comparison" : "Couldn't compare lineups"} onRetry={() => void query.refetch()}>
            {stale ? `Showing the last one loaded. ${query.error.message}` : query.error.message}
          </ErrorAlert>
        )}
        {data && (
          <Stack aria-busy={query.isPlaceholderData || undefined} className={stale ? 'matchup-stale' : undefined}>
            <section className="move-review-section" id="move-review-move" aria-labelledby="move-review-move-title">
              <h2 className="move-review-heading" id="move-review-move-title">Your move</h2>
              {blocked.length > 0 && (
                <Alert color="orange" title="Not available on waivers">
                  <Stack gap="xs">
                    <Text size="sm">
                      {blocked.map((p) => p.name).join(', ')} is on another team&apos;s roster,
                      so they can&apos;t be claimed. Propose a trade instead.
                    </Text>
                    <Group>
                      <Button
                        component={Link}
                        to={`/moves/review?${tradeParams.toString()}`}
                        variant="light"
                        size="xs"
                      >
                        Evaluate as a trade
                      </Button>
                    </Group>
                  </Stack>
                </Alert>
              )}
              <div className="move-review-ready">
                <Stack gap="md" className="move-review-sides">
                  <SideCards
                    title={kind === 'waiver' ? 'Add to your roster' : 'You receive'}
                    side="incoming"
                    players={data.incoming}
                    lines={rosterLines}
                    week={weekNumber}
                    empty="Nobody"
                  />
                  {pickDrop ? (
                    <section className="move-side outgoing" aria-label="Drop from your roster">
                      <h3>
                        Drop from your roster{' '}
                        <Text component="span" size="xs" c="dimmed">(optional if you have an open roster spot)</Text>
                      </h3>
                      <DropPicker
                        roster={data.before}
                        value={outgoing[0] ?? null}
                        onChange={chooseDrop}
                        incoming={addSwap?.in ? { player: addSwap.in, slot: addSwap.slot, replaces: addSwap.out?.espn_id ?? null } : undefined}
                        lines={rosterLines}
                        week={weekNumber}
                        disabled={busy}
                      />
                    </section>
                  ) : (
                    <SideCards
                      title={kind === 'waiver' ? 'Drop from your roster' : 'You send'}
                      side="outgoing"
                      players={data.outgoing}
                      lines={rosterLines}
                      week={weekNumber}
                      empty={afterIrMove ? 'Nobody. The IR move frees the spot.' : 'Nobody'}
                    />
                  )}
                </Stack>
                <div className="move-review-act">
                  <StatTile
                    label="Projected change"
                    value={change?.total}
                    unknownText="—"
                    info={moveGlossary.lineupImpact.text}
                    infoHref={moveGlossary.lineupImpact.href}
                    caption={change && change.counted.length > 0
                      ? `Best starting lineup, weeks ${change.counted.join(', ')}.${change.incomplete.length ? ` Week ${change.incomplete.join(', ')} incomplete, not counted.` : ''}`
                      : 'No week has complete data.'}
                  />
                  {kind === 'waiver' && !tracking && (
                    <Button
                      onClick={() => void review()}
                      loading={busy}
                      disabled={invalidWaiver || blocked.length > 0 || chainUnchecked}
                      fullWidth
                    >
                      Review and submit ESPN claim
                    </Button>
                  )}
                  {reviewMutation.isPending && (
                    <OperationProgress label="Checking the latest roster before you confirm" />
                  )}
                  {kind === 'trade' && (
                    <Alert color="blue">This is an evaluation. No trade has been submitted.</Alert>
                  )}
                  {tracking && (
                    <Alert color="teal">
                      {dryRun ? 'Dry run queued. Nothing will be submitted to ESPN.' : 'Claim queued.'}{' '}
                      <Link to={`/activity/actions/${tracking}`}>
                        Track this submission and final outcome
                      </Link>
                    </Alert>
                  )}
                  {error && !confirmed && <ErrorAlert>{error}</ErrorAlert>}
                </div>
              </div>
            </section>
            <section className="move-review-section" id="move-review-impact" aria-labelledby="move-review-impact-title">
              <h2 className="move-review-heading" id="move-review-impact-title">
                Projected lineup impact{' '}
                <InfoTip label="Projected points" href={moveGlossary.projectedPoints.href}>{moveGlossary.projectedPoints.text}</InfoTip>
              </h2>
              <Text size="sm" c="dimmed">
                Best eligible starting lineup for each roster, in projected fantasy points. Margin is
                each lineup&apos;s total minus your opponent&apos;s that week. Open a week to see which
                starters change. A VORP gain is a separate player-value measure, not a predicted
                score gain.
              </Text>
              <Group gap="md" className="move-margin-legend" aria-hidden="true">
                <span><span className="move-legend-dot is-before" /> Before</span>
                <span><span className="move-legend-dot is-after" /> After</span>
                <span>Right of the line is a projected win</span>
              </Group>
              {data.weeks.length > 0 ? (
                <LineupImpactTable
                  weeks={data.weeks}
                  opponents={opponents}
                  expanded={openWeeks}
                  onToggle={toggleWeek}
                  weekLines={weekLines}
                />
              ) : (
                <EmptyState>No weeks to compare.</EmptyState>
              )}
            </section>
            <section className="move-review-section" aria-labelledby="move-review-warnings-title">
              <h2 className="move-review-heading" id="move-review-warnings-title">Warnings and assumptions</h2>
              {data.warnings.map((warning, i) => (
                <Alert key={i} color="yellow">
                  {warning}
                </Alert>
              ))}
              {data.warnings.length === 0 && <EmptyState>No warnings for this move.</EmptyState>}
            </section>
            <Text size="xs" c="dimmed">
              Evaluated {new Date(data.updated_at).toLocaleString()}
            </Text>
          </Stack>
        )}
        {error && !data && <ErrorAlert>{error}</ErrorAlert>}
        <ConfirmModal
          opened={Boolean(confirmed)}
          onClose={() => setConfirmed(null)}
          title={dryRun ? 'Confirm waiver dry run' : 'Confirm live waiver claim'}
          busy={busy}
          error={error ?? undefined}
          actions={
            <>
              <Button loading={busy} onClick={() => void submit()}>
                {dryRun ? 'Run dry run' : 'Confirm claim'}
              </Button>
              {submitMutation.isPending && <OperationProgress label="Submitting claim to ESPN" />}
            </>
          }
        >
          <Text>
            Add <strong>{confirmed?.incoming[0]?.name}</strong>
            {confirmed?.outgoing[0] ? (
              <>
                {' '}
                and drop <strong>{confirmed.outgoing[0].name}</strong>
              </>
            ) : (
              ' without dropping a player'
            )}
            .{' '}
            {dryRun
              ? 'The worker checks your roster and logs the claim without submitting it.'
              : 'This submits a real ESPN claim against your current roster.'}
          </Text>
          {afterIrMove && (
            <Text size="sm">
              This claim waits for your IR move to be verified on ESPN, and is cancelled if that move fails.
            </Text>
          )}
          <Checkbox
            label="Dry run (don't submit to ESPN)"
            checked={dryRun}
            onChange={(e) => setDryRun(e.currentTarget.checked)}
            disabled={busy}
          />
          {confirmed?.warnings.map((warning, i) => (
            <Alert color="yellow" key={i}>
              {warning}
            </Alert>
          ))}
        </ConfirmModal>
      </Stack>
    </div>
  )
}
