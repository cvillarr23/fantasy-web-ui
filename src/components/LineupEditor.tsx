import { useCurrentWeek } from '../hooks/useCurrentWeek'
import { Link } from 'react-router-dom'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Checkbox, Group, Modal, Radio, Stack, Text, Tooltip } from '@mantine/core'
import { describeSwap, movesStillValid, planHint, swapSignature, type HintMove } from './lineupSuggestions'
import { ApiError, getCurrentWeek, triggerLineupSwap } from '../api/client'
import { queryClient } from '../api/queryClient'
import { lineupRosterQuery } from '../api/weekReads'
import { useToast } from '../hooks/useToast'
import { RosterQuickActions } from './RosterQuickActions'
import { irMoveIdempotencyKey, irMoveInstruction, irSwapCandidates, irSwapIdempotencyKey, irSwapInstructions } from './irMoves'
import { lineupSections } from './lineupSections'
import { LineupSuggestionPanel, LineupSuggestionPanelSkeleton } from './LineupSuggestionPanel'
import { useLivePlayers } from '../hooks/useLivePlayers'
import { useOpenGame } from '../hooks/useOpenGame'
import { useOpenScoringGuide } from '../hooks/useOpenScoringGuide'
import { useRecentNews } from '../hooks/useRecentNews'
import { corePlayerIds, playerOpener } from './player/corePlayerIds'
import { LiveBadge, NewsBadge } from './player/LiveBadge'
import { LiveGameLine } from './player/LiveGameLine'
import { liveState } from './player/liveGameState'
import { PlayerCard } from './player/PlayerCard'
import { PlayerNameButton } from './player/PlayerNameButton'
import { PlayerSummaryPopover } from './player/PlayerSummaryPopover'
import { PlayerRowSkeleton, SkeletonRegion } from './skeletons'
import type { DraftConfig, LineupPlayerLine, LineupRosterResponse, LineupSwapInstruction, LiveBlock } from '../api/types'
import { ToastLine } from './ui/ToastLine'
import { InfoTip } from './ui/InfoTip'
import { PageHeader } from './ui/PageHeader'
import { ScoreValue } from './ui/ScoreValue'
import { lineupGlossary } from './lineupGlossary'
import { PlayerStatusBadges } from './player/PlayerStatusBadges'
import { HEALTHY_STATUSES } from './player/InjuryBadge'
import { sortBySlot } from './player/positionOrder'
import { EmptyState } from './ui/EmptyState'
import { formatNumber } from './ui/formatNumber'

interface Props {
  config: DraftConfig
  week?: number | string
  /** Shown under the heading, such as the bye-week crunch alert. */
  banner?: ReactNode
  /** Actual points by ESPN id for a week other than the current one, from that week's matchup.
   * When set, cards show these instead of live data, which only covers the current week. */
  weekPoints?: Record<string, number | null> | null
}

interface PendingSwap {
  id: string
  dropPlayer: LineupPlayerLine
  addPlayer: LineupPlayerLine
  slot: string
  /** Starters displaced by the add, sent after the swap; the chain is one pending item. */
  moves: HintMove[]
}

interface QueuedIrMove {
  trackingId: string
  duplicate: boolean
}

interface IrAction {
  label: string
  disabledReason: string | null
  queued: QueuedIrMove | null
  onClick: () => void
}

/** A failure before anything was sent, so its message can be shown as-is. */
class IrMoveNotSentError extends Error {}

interface IrMoveRequest {
  line: LineupPlayerLine
  /** The injured bench player who takes the IR spot when an activation needs bench room. */
  toIr: LineupPlayerLine | null
}

/** What to send for an IR move, and the key its card looks up to show it queued. A paired
 * swap sends under its own key, so it can't be answered as a duplicate of a lone activation. */
function irMovePlan(config: DraftConfig, week: number | string, { line, toIr }: IrMoveRequest) {
  const instruction = irMoveInstruction(line)
  if (!instruction) return null
  const cardKey = irMoveIdempotencyKey(config, week, instruction.player_id, instruction.kind)
  if (!toIr) return { instructions: [instruction], sendKey: cardKey, cardKey }
  return {
    instructions: irSwapInstructions(line, toIr),
    sendKey: irSwapIdempotencyKey(config, week, line.espn_id, toIr.espn_id),
    cardKey,
  }
}

// Only a 4xx proves the gateway refused the move. A timeout, a 5xx or a network failure may
// have happened after the message was queued, so the wording stays uncertain and the retry
// relies on the move's stable idempotency key.
function irErrorMessage(err: unknown): string {
  if (err instanceof IrMoveNotSentError) return err.message
  if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
    return `The lineup service rejected this IR move: ${err.message}. Nothing was queued.`
  }
  return "We couldn't confirm the IR move was queued. Retrying is safe; it reuses the same request id."
}

function IrMoveAction({ action }: { action: IrAction }) {
  if (action.queued) {
    return (
      <Group gap="xs" mb="xs">
        <Badge color="gray" size="xs">Queued</Badge>
        <Text size="xs" c="dimmed">
          {action.queued.duplicate ? 'Already queued for ESPN, not confirmed yet.' : 'Queued for ESPN, not confirmed yet.'}
        </Text>
        <Button component={Link} to={`/activity/actions/${action.queued.trackingId}`} variant="subtle" size="xs">
          Track IR move
        </Button>
      </Group>
    )
  }
  const button = (
    <Button size="xs" variant="light" color="yellow" mb="xs" disabled={action.disabledReason !== null} onClick={action.onClick}>
      {action.label}
    </Button>
  )
  // Disabled buttons swallow pointer events, so the tooltip needs a wrapper to anchor to.
  return action.disabledReason
    ? <Tooltip label={action.disabledReason}><span>{button}</span></Tooltip>
    : button
}

// The week being viewed, so a player's bye in that week shows as BYE on his card.
const ViewedWeekContext = createContext<number | null>(null)
// Both keyed by core player id.
const LivePlayersContext = createContext<Record<string, LiveBlock | null>>({})
// Set for a week other than the current one: actual points by ESPN id from that week's matchup.
const WeekPointsContext = createContext<Record<string, number | null> | null>(null)
const RecentNewsContext = createContext<Record<string, boolean>>({})
const OpenPlayerContext = createContext<((playerId: string) => void) | undefined>(undefined)

// The whole card is the drag handle, so controls inside it must not start a drag.
function NoDrag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={className}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') event.stopPropagation() }}
    >
      {children}
    </span>
  )
}

/** The player's points so far: core's live total once his game has started, otherwise unknown. */
function actualPoints(live: LiveBlock | null | undefined): number | null {
  const state = liveState(live)
  return state === 'live' || state === 'final' ? live?.live_points ?? null : null
}

function CardPoints({ line, actual, starter }: { line: LineupPlayerLine; actual: number | null; starter: boolean }) {
  return (
    <span className="score-pair">
      <ScoreValue value={actual} />
      {/* A starter projected 0.0 is usually out; the red number replaces a separate badge. */}
      <ScoreValue value={line.projected_points} projected flagZero={starter} />
    </span>
  )
}

/** Undefined without a game, so the card falls back to the player's position and team. */
function cardGameLine(live: LiveBlock | null | undefined, team: LineupPlayerLine['pro_team']) {
  return liveState(live) === 'none' ? undefined : <LiveGameLine live={live} team={team} />
}

function DraggablePlayerCard({ line, irAction, starter = false }: { line: LineupPlayerLine; irAction?: IrAction | null; starter?: boolean }) {
  const viewedWeek = useContext(ViewedWeekContext)
  const coreId = line.core_player_id ?? ''
  const weekPoints = useContext(WeekPointsContext)
  const liveNow = useContext(LivePlayersContext)[coreId]
  // Live data is this week's; another week's points come from its matchup, matched by ESPN id.
  const live = weekPoints ? undefined : liveNow
  const actual = weekPoints ? (line.espn_id ? weekPoints[line.espn_id] ?? null : null) : actualPoints(live)
  const hasRecentNews = useContext(RecentNewsContext)[coreId]
  const open = playerOpener(line, useContext(OpenPlayerContext))
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: line.player_id,
    data: { line },
  })
  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 10 : undefined,
      }
    : undefined

  return (
    <div className="lineup-player-details" data-espn-id={line.espn_id || undefined}>
      <PlayerCard
        variant="card"
        innerRef={setNodeRef}
        style={style}
        dragHandleProps={{ ...listeners, ...attributes }}
        player={{
          id: line.player_id,
          name: line.name,
          position: line.position,
          team: line.pro_team,
          headshotUrl: line.headshot_url,
          espn: line.espn,
          live,
        }}
        meta={cardGameLine(live, line.pro_team)}
        nameContent={open && <NoDrag><PlayerNameButton name={line.name} onOpen={open} /></NoDrag>}
        after={<CardPoints line={line} actual={actual} starter={starter} />}
        badges={
          <NoDrag className="player-card-badges">
            <LiveBadge live={live} />
            <NewsBadge hasRecentNews={hasRecentNews} />
            <PlayerStatusBadges
              player={line}
              week={viewedWeek}
              extra={line.ir_suggestion && (
                <Badge color="yellow" size="xs">
                  {line.ir_suggestion.action === 'move_to_ir' ? 'Move to IR' : 'Activate from IR'}
                </Badge>
              )}
            />
          </NoDrag>
        }
        stats={line.net_vorp !== null ? (
          <NoDrag>VORP {line.net_vorp.toFixed(1)} <InfoTip label="VORP">{lineupGlossary.vorp}</InfoTip></NoDrag>
        ) : null}
      />
      {line.ir_suggestion && (
        <Text size="xs" c="dimmed" mt={4} mb="xs">{line.ir_suggestion.reason}</Text>
      )}
      {irAction && <IrMoveAction action={irAction} />}
    </div>
  )
}

function StarterSlot({
  line,
  bench,
  starters,
  irAction,
  onApplyHint,
}: {
  line: LineupPlayerLine
  bench: LineupPlayerLine[]
  starters: LineupPlayerLine[]
  irAction: IrAction | null
  onApplyHint: (starter: LineupPlayerLine, benchPlayer: LineupPlayerLine) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: line.player_id, data: { line } })
  const hintedBenchPlayer = line.suggested_swap
    ? bench.find((p) => p.player_id === line.suggested_swap!.add_player_id)
    : undefined

  return (
    <div ref={setNodeRef} className={`lineup-slot ${isOver ? 'lineup-slot-over' : ''}`} data-flags={starterFlags(line)}>
      <span className="lineup-slot-label">{line.slot}</span>
      <DraggablePlayerCard line={line} irAction={irAction} starter />
      {line.deficit_flag && (
        <Tooltip label="This position is a structural deficit on your roster">
          <Badge color="yellow" size="xs">thin</Badge>
        </Tooltip>
      )}
      {hintedBenchPlayer && (
        <div className="lineup-hint-row" data-flags="suggested">
          <span className="lineup-hint-text">
            <span className="lineup-hint-label">Suggested move</span>{' '}
            Start <strong>{hintedBenchPlayer.name}</strong> for {line.name}
            {projectionComparison(hintedBenchPlayer, line) && ` · ${projectionComparison(hintedBenchPlayer, line)}`}
          </span>
          {planHint(line, hintedBenchPlayer, starters) ? (
            <Button size="xs" variant="light" fw={700} onClick={() => onApplyHint(line, hintedBenchPlayer)}>
              Start {hintedBenchPlayer.name}
            </Button>
          ) : (
            // The add can't fill this slot (the optimizer's plan shifts other starters), so a
            // button would stage a swap ESPN rejects; show the suggestion as text only.
            <Text size="xs" c="dimmed">Needs other starters moved, so it can't be staged here.</Text>
          )}
        </div>
      )}
    </div>
  )
}

/** Marks a starter row for the summary pills that jump to it: projected 0.0 or injured. */
function starterFlags(line: LineupPlayerLine): string | undefined {
  const flags = [
    line.projected_points === 0 && 'zero',
    line.injury_status && !HEALTHY_STATUSES.has(line.injury_status) && 'injured',
  ].filter(Boolean)
  return flags.length ? flags.join(' ') : undefined
}

/** "Proj 12.4 vs 0.0 (+12.4)", with a dash for one unknown projection and no difference then;
 * null when neither is known, so the row doesn't read "Proj — vs —". */
function projectionComparison(add: LineupPlayerLine, drop: LineupPlayerLine): string | null {
  const a = add.projected_points ?? null
  const b = drop.projected_points ?? null
  if (a === null && b === null) return null
  const text = `Proj ${formatNumber(a)} vs ${formatNumber(b)}`
  return a === null || b === null ? text : `${text} (${formatNumber(a - b, { signed: true })})`
}

/** Starters' projected total before and after the staged swaps; null when any projection is unknown. */
function projectedTotals(starters: LineupPlayerLine[], swaps: PendingSwap[]): { before: number; after: number } | null {
  const lines = [...starters, ...swaps.map((swap) => swap.addPlayer)]
  if (lines.some((line) => line.projected_points == null)) return null
  const before = starters.reduce((total, line) => total + (line.projected_points ?? 0), 0)
  const after = swaps.reduce((total, swap) => total - (swap.dropPlayer.projected_points ?? 0) + (swap.addPlayer.projected_points ?? 0), before)
  return { before, after }
}

function sectionTitle(label: string, filled: number, capacity: number | null): string {
  return capacity === null ? label : `${label} ${filled}/${capacity}`
}

function OpenBenchSpot({ week }: { week: number | string }) {
  const query = week ? `?week=${week}` : ''
  return (
    <Link className="lineup-open-spot" to={`/waivers${query}#free-agents`}>
      Open bench spot — find a free agent
    </Link>
  )
}

function OpenIrSpot() {
  return <div className="lineup-open-spot">Open IR spot</div>
}

function LineupHelp() {
  return (
    <p className="muted">
      Drag a bench player onto a starting slot to stage a swap, review the list, then submit
      them together.
    </p>
  )
}

// Mirrors the editor's columns: a standard ESPN lineup has 9 starting slots and 6-7 bench spots.
function LineupEditorSkeleton({ week, banner }: { week: number | string; banner?: ReactNode }) {
  return (
    <section className="lineup-editor" id="set-lineup">
      <PageHeader title="Set your lineup" actions={<RosterQuickActions page="lineup" week={week} />} />
      {banner}
      <LineupHelp />
      <SkeletonRegion label="Loading your roster">
        <LineupSuggestionPanelSkeleton />
        <div className="lineup-editor-columns">
          <div className="lineup-editor-starters">
            <h3>Starters</h3>
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="lineup-slot">
                <span className="lineup-slot-label" />
                <PlayerRowSkeleton />
              </div>
            ))}
          </div>
          <div className="lineup-editor-reserves">
            <div className="lineup-editor-bench">
              <h3>Bench</h3>
              {Array.from({ length: 6 }, (_, i) => <PlayerRowSkeleton key={i} />)}
            </div>
            <div className="lineup-editor-ir">
              <h3>IR</h3>
              <PlayerRowSkeleton />
            </div>
          </div>
        </div>
      </SkeletonRegion>
    </section>
  )
}

function rosterPlayerIds(roster: LineupRosterResponse | null): string[] {
  return roster ? corePlayerIds([...roster.starters, ...roster.bench]) : []
}

export function LineupEditor({ config, week = '', banner, weekPoints = null }: Props) {
  const currentWeek = useCurrentWeek()
  const canSubmit = Number(week) === currentWeek
  const submissionAttempt = useRef<{ signature: string; key: string } | null>(null)
  const rosterOptions = lineupRosterQuery(config, week)
  const rosterQuery = useQuery(rosterOptions, queryClient)
  const roster = rosterQuery.data ?? null
  // Also true during background refreshes of a cached roster, so submits wait for them.
  const loading = rosterQuery.isFetching
  // No live reads for another week: its points come from weekPoints.
  const livePlayers = useLivePlayers(weekPoints ? [] : rosterPlayerIds(roster))
  const recentNews = useRecentNews(rosterPlayerIds(roster))
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)
  const openGame = useOpenGame()
  const openScoringGuide = useOpenScoringGuide()
  const error = rosterQuery.error ? String(rosterQuery.error) : null
  // Only identifiers survive navigation; player details come from the fresh roster.
  const draftKey = `fantasy.lineup-draft:${config.league_id}:${config.team_id}:${config.season}:${week}`
  const [pendingSwaps, setPendingSwaps] = useState<PendingSwap[]>([])
  const [draftNotice, setDraftNotice] = useState(false)
  // The confirmation covers the swaps on screen when it was ticked, so any change to them
  // (see saveSwaps) clears it.
  const [liveChangeConfirmed, setLiveChangeConfirmed] = useState(false)
  const confirmed = liveChangeConfirmed && pendingSwaps.length > 0

  function saveSwaps(swaps: PendingSwap[]) {
    setPendingSwaps(swaps)
    setLiveChangeConfirmed(false)
    try {
      window.sessionStorage.setItem(draftKey, JSON.stringify(swaps.map((swap) => ({
        id: swap.id, dropId: swap.dropPlayer.player_id, dropSlot: swap.dropPlayer.slot,
        addId: swap.addPlayer.player_id, slot: swap.slot,
        moves: swap.moves.map((move) => ({ playerId: move.player.player_id, slot: move.slot, fromSlot: move.fromSlot })),
      }))))
    } catch { /* The editor still works when session storage is unavailable. */ }
  }
  const [trackingId, setTrackingId] = useState<string | null>(null)
  const { toast, showToast } = useToast()
  const submitMutation = useMutation({
    mutationFn: async () => {
      const live = await getCurrentWeek(config.season)
      if (!canSubmit || live.week !== Number(week)) {
        throw new Error('Lineup changes can only be submitted for the current week. Return to the current week and review your swaps.')
      }
      const signature = swapSignature(draftKey, pendingSwaps)
      if (submissionAttempt.current?.signature !== signature) submissionAttempt.current = {signature, key: crypto.randomUUID()}
      return triggerLineupSwap(
        config.team_id,
        // One request, in order: each swap is followed by the moves it displaces.
        pendingSwaps.flatMap((swap): LineupSwapInstruction[] => [
          { drop_player_id: swap.dropPlayer.espn_id, add_player_id: swap.addPlayer.espn_id, slot: swap.slot },
          ...swap.moves.map((move): LineupSwapInstruction => ({
            kind: 'move', player_id: move.player.espn_id, player_name: move.player.name, slot: move.slot,
          })),
        ]),
        submissionAttempt.current.key,
      )
    },
  }, queryClient)

  // Staged swaps live in session storage; rebuild them only against a settled roster (not
  // another week's placeholder or a cached copy still being re-checked), because pruning
  // writes back to storage and would otherwise drop swaps that are still valid.
  const rosterSettled = !rosterQuery.isPlaceholderData && !rosterQuery.isFetching
  useEffect(() => {
    setPendingSwaps([])
    const fresh = rosterQuery.data
    if (!fresh || !rosterSettled) return
    try {
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(draftKey) ?? '[]')
      if (!Array.isArray(saved)) return
      const restored: PendingSwap[] = []
      for (const item of saved) {
        if (!item || typeof item.id !== 'string') continue
        // A chain's slot is where the add lands, so the dropped starter's own slot is saved too.
        const dropPlayer = fresh.starters.find((p) => p.player_id === item.dropId && p.slot === (item.dropSlot ?? item.slot))
        // IR players can't be started, so a saved swap naming one no longer applies.
        const addPlayer = fresh.bench.find((p) => p.player_id === item.addId && p.slot !== 'IR')
        // A chain survives only whole: if any displaced starter is gone, the plan no longer holds.
        const savedMoves: unknown[] = Array.isArray(item.moves) ? item.moves : []
        const moves: HintMove[] = []
        for (const saved of savedMoves as { playerId?: unknown; slot?: unknown; fromSlot?: unknown }[]) {
          const player = fresh.starters.find((p) => p.player_id === saved?.playerId)
          if (player?.espn_id && typeof saved.slot === 'string') {
            moves.push({ player, slot: saved.slot, fromSlot: typeof saved.fromSlot === 'string' ? saved.fromSlot : player.slot })
          }
        }
        if (dropPlayer?.espn_id && addPlayer?.espn_id && moves.length === savedMoves.length
          && movesStillValid(dropPlayer, addPlayer, moves)) {
          restored.push({ id: item.id, slot: item.slot, dropPlayer, addPlayer, moves })
        }
      }
      setDraftNotice(restored.length !== saved.length)
      saveSwaps(restored)
    } catch { /* Ignore unavailable or corrupt draft storage. */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterQuery.data, rosterSettled, draftKey])

  function stageSwap(dropPlayer: LineupPlayerLine, addPlayer: LineupPlayerLine, slot: string, moves: HintMove[] = []) {
    if (!dropPlayer.espn_id || !addPlayer.espn_id) {
      showToast('error', 'One of these players has no ESPN id in our crosswalk — make this change in ESPN directly.')
      return
    }
    // A new plan replaces any pending one that touches the same players, mover or not.
    const touched = new Set([dropPlayer, addPlayer, ...moves.map((move) => move.player)].map((p) => p.player_id))
    saveSwaps([
      ...pendingSwaps.filter((swap) =>
        ![swap.dropPlayer, swap.addPlayer, ...swap.moves.map((move) => move.player)].some((p) => touched.has(p.player_id))),
      { id: crypto.randomUUID(), dropPlayer, addPlayer, slot, moves },
    ])
  }

  // Applies a hint as the optimizer planned it; the buttons are hidden when it can't be.
  function stageHint(starter: LineupPlayerLine, benchPlayer: LineupPlayerLine) {
    const plan = roster ? planHint(starter, benchPlayer, roster.starters) : null
    if (plan) stageSwap(starter, benchPlayer, plan.slot, plan.moves)
  }

  function handleDragEnd(event: DragEndEvent) {
    const draggedLine = event.active.data.current?.line as LineupPlayerLine | undefined
    const targetLine = event.over?.data.current?.line as LineupPlayerLine | undefined
    if (!draggedLine || !targetLine || !roster) return
    if (draggedLine.player_id === targetLine.player_id) return
    // Only a bench player dropped onto a starter slot is a supported swap - dragging a
    // starter anywhere (including onto another starter) is a no-op in v1.
    const isDraggedBench = lineupSections(roster).bench.some((p) => p.player_id === draggedLine.player_id)
    const isTargetStarter = roster.starters.some((p) => p.player_id === targetLine.player_id)
    if (!isDraggedBench || !isTargetStarter) return
    stageSwap(targetLine, draggedLine, targetLine.slot)
  }

  function removeSwap(id: string) {
    saveSwaps(pendingSwaps.filter((swap) => swap.id !== id))
  }

  const [irTarget, setIrTarget] = useState<LineupPlayerLine | null>(null)
  const [irError, setIrError] = useState<string | null>(null)
  const [irSwapPartnerId, setIrSwapPartnerId] = useState<string | null>(null)
  const [queuedIr, setQueuedIr] = useState<Record<string, QueuedIrMove>>({})
  // Mutation state reaches the render a tick late, so a fast second click would otherwise
  // start a second send before the Confirm button shows it is busy.
  const irInFlight = useRef(false)
  const irMutation = useMutation({
    mutationFn: async (request: IrMoveRequest) => {
      const plan = irMovePlan(config, week, request)
      if (!plan) throw new IrMoveNotSentError('This player has no ESPN id in our crosswalk. Make this move in ESPN.')
      const live = await getCurrentWeek(config.season)
      if (!canSubmit || live.week !== Number(week)) {
        throw new IrMoveNotSentError('IR moves can only be submitted for the current week. Return to the current week and review your roster.')
      }
      return { key: plan.cardKey, accepted: await triggerLineupSwap(config.team_id, plan.instructions, plan.sendKey) }
    },
  }, queryClient)

  function openIrMove(line: LineupPlayerLine) {
    setIrError(null)
    setIrSwapPartnerId(null)
    setIrTarget(line)
  }

  async function confirmIrMove(toIr: LineupPlayerLine | null) {
    if (!irTarget || irInFlight.current) return
    irInFlight.current = true
    setIrError(null)
    try {
      const { key, accepted } = await irMutation.mutateAsync({ line: irTarget, toIr })
      setQueuedIr((prev) => ({
        ...prev,
        [key]: { trackingId: accepted.tracking_id, duplicate: accepted.status === 'duplicate' },
      }))
      setIrTarget(null)
      // A 202 only means the lineup queue took the message. The worker and ESPN decide later,
      // out of this page's sight, so nothing here may say the player moved.
      showToast('success', `Queued IR move for ${irTarget.name}. Waiting for ESPN; check your roster to confirm.`)
      void queryClient.invalidateQueries({ queryKey: rosterOptions.queryKey })
    } catch (err) {
      setIrError(irErrorMessage(err))
    } finally {
      irInFlight.current = false
    }
  }

  async function submitSwaps() {
    try {
      const accepted = await submitMutation.mutateAsync()
      submissionAttempt.current = null
      setTrackingId(accepted.tracking_id)
      showToast(
        'success',
        `Queued ${pendingSwaps.length} lineup swap(s). Waiting for verification.`,
      )
      saveSwaps([])
      void queryClient.invalidateQueries({ queryKey: rosterOptions.queryKey })
    } catch (err) {
      showToast('error', `Failed to submit lineup swaps: ${String(err)}`)
    }
  }

  if (rosterQuery.isLoading) return <LineupEditorSkeleton week={week} banner={banner} />
  // A failed background refresh keeps showing the cached roster.
  if (!roster) return error ? <>{banner}<Alert color="red">{error}</Alert></> : null
  if (roster.starters.length === 0 && roster.bench.length === 0) {
    return (
      <section className="lineup-editor" id="set-lineup">
        <PageHeader title="Set your lineup" actions={<RosterQuickActions page="lineup" week={week} />} />
        <EmptyState tone="alert">No roster for week {week} yet. ESPN hasn't published one, usually because the week is before the draft or after the season.</EmptyState>
      </section>
    )
  }

  const blocked = Boolean(roster.ir_blocking_transactions)
  const pendingActivations = blocked
    ? [...roster.starters, ...roster.bench].filter((line) => line.ir_suggestion?.action === 'activate_from_ir')
    : []

  function irActionFor(line: LineupPlayerLine): IrAction | null {
    const suggestion = line.ir_suggestion
    if (!suggestion) return null
    const moving = suggestion.action === 'move_to_ir'
    const instruction = irMoveInstruction(line)
    const queued = instruction
      ? queuedIr[irMoveIdempotencyKey(config, week, instruction.player_id, instruction.kind)] ?? null
      : null
    let disabledReason: string | null = null
    if (!canSubmit) disabledReason = 'Return to the current week to submit IR moves.'
    else if (!line.espn_id) disabledReason = 'No ESPN id in our crosswalk. Make this move in ESPN.'
    else if (moving && blocked) disabledReason = 'Activate your IR player first. ESPN rejects other moves until then.'
    else if (loading) disabledReason = 'Refreshing your roster.'
    else if (irMutation.isPending) disabledReason = 'Another IR move is being sent.'
    return {
      label: moving ? `Move ${line.name} to IR` : `Activate ${line.name} from IR`,
      disabledReason,
      queued,
      onClick: () => openIrMove(line),
    }
  }

  // While blocked, activation lives in the warning at the top of the page instead of on the
  // card, so the one move ESPN will accept is the first thing on the page and isn't doubled.
  function cardIrActionFor(line: LineupPlayerLine): IrAction | null {
    return pendingActivations.includes(line) ? null : irActionFor(line)
  }

  const irMoving = irTarget?.ir_suggestion?.action === 'move_to_ir'
  const sections = lineupSections(roster)
  // Unsynced slot counts leave capacity unknown, so the activation goes alone as before.
  const activationNeedsSwap = !irMoving && sections.benchCapacity !== null && sections.openBench === 0
  const irSwapOptions = activationNeedsSwap ? irSwapCandidates(sections.bench) : []
  const irSwapPartner = irSwapOptions.find((line) => line.player_id === irSwapPartnerId) ?? null
  const irConfirmBlocked = activationNeedsSwap && !irSwapPartner
  const benchTitle = sectionTitle('Bench', sections.bench.length, sections.benchCapacity)
  const irTitle = sectionTitle('IR', sections.ir.length, sections.irCapacity)
  // A league with no IR slots has nothing to show unless ESPN still has someone there.
  const showIr = sections.ir.length > 0 || (sections.irCapacity ?? 0) > 0
  const totals = projectedTotals(roster.starters, pendingSwaps)

  return (
    <ViewedWeekContext.Provider value={Number(week) || currentWeek || null}>
    <LivePlayersContext.Provider value={livePlayers}>
    <WeekPointsContext.Provider value={weekPoints}>
    <RecentNewsContext.Provider value={recentNews}>
    <OpenPlayerContext.Provider value={setOpenPlayerId}>
    <section className="lineup-editor" id="set-lineup" aria-busy={loading || undefined}>
      <PageHeader title="Set your lineup" actions={<RosterQuickActions page="lineup" week={week} />} />
      {banner}
      {!canSubmit && <Alert color="yellow" mb="md">This week is for planning only. Return to the current week to submit lineup changes.</Alert>}
      {draftNotice && (
        <Alert color="yellow" mb="md">
          Some staged swaps were removed because your roster changed. Review your lineup before
          submitting.
        </Alert>
      )}
      {blocked && (
        <Alert color="yellow" title="IR player needs activation" mb="md">
          {pendingActivations.length > 0 ? (
            <Stack gap="xs">
              <Text size="sm">
                ESPN blocks lineup and waiver transactions while an active player is in IR.
                Activate them first.
              </Text>
              {pendingActivations.map((line) => {
                const action = irActionFor(line)
                return action && <IrMoveAction key={line.player_id} action={action} />
              })}
            </Stack>
          ) : (
            <>
              ESPN blocks lineup and waiver transactions while an active player is in IR.
              Activate the player directly in ESPN before submitting roster changes.
            </>
          )}
        </Alert>
      )}
      <LineupHelp />
      {[...roster.starters, ...roster.bench].some((line) => line.ir_suggestion) && (
        <Text size="sm" c="dimmed" mb="md">
          IR moves are sent to ESPN after you confirm. ESPN can still refuse one, so check your
          roster after it's queued.
        </Text>
      )}
      <LineupSuggestionPanel
        roster={roster}
        onApply={stageHint}
      />
      <DndContext onDragEnd={handleDragEnd}>
        <div className="lineup-editor-columns">
          <div className="lineup-editor-starters">
            <h3>Starters</h3>
            {sortBySlot(roster.starters).map((line) => (
              <StarterSlot
                key={line.player_id}
                line={line}
                bench={sections.bench}
                starters={roster.starters}
                irAction={cardIrActionFor(line)}
                onApplyHint={stageHint}
              />
            ))}
          </div>
          <div className="lineup-editor-reserves">
            <section className="lineup-editor-bench" aria-labelledby="lineup-bench-heading">
              <h3 id="lineup-bench-heading">{benchTitle}</h3>
              {sections.bench.map((line) => (
                <DraggablePlayerCard key={line.player_id} line={line} irAction={cardIrActionFor(line)} />
              ))}
              {Array.from({ length: sections.openBench }, (_, i) => <OpenBenchSpot key={i} week={week} />)}
            </section>
            {showIr && (
              // IR cards are draggable like bench cards, but handleDragEnd only stages swaps
              // from the bench, so an IR player can't be dropped into a starting slot.
              <section className="lineup-editor-ir" aria-labelledby="lineup-ir-heading">
                <h3 id="lineup-ir-heading">{irTitle}</h3>
                {sections.ir.map((line) => (
                  <DraggablePlayerCard key={line.player_id} line={line} irAction={cardIrActionFor(line)} />
                ))}
                {Array.from({ length: sections.openIr }, (_, i) => <OpenIrSpot key={i} />)}
              </section>
            )}
          </div>
        </div>
      </DndContext>

      <Stack gap="sm" className="lineup-submit">
        {pendingSwaps.length > 0 && (
          <section className="lineup-review" aria-labelledby="lineup-review-heading">
            <div className="lineup-review-head">
              <h4 id="lineup-review-heading">
                Review before submitting · {pendingSwaps.length} {pendingSwaps.length === 1 ? 'swap' : 'swaps'}
              </h4>
              {totals && (
                <Text size="sm" c="dimmed">
                  Starters projected {formatNumber(totals.before)} → <strong>{formatNumber(totals.after)}</strong>{' '}
                  ({formatNumber(totals.after - totals.before, { signed: true })})
                </Text>
              )}
            </div>
            <Text size="sm" c="dimmed">These swaps haven't been sent to ESPN yet. Undo removes one.</Text>
            <ol className="lineup-swap-pending-list">
              {pendingSwaps.map((swap) => (
                <li key={swap.id}>
                  <span>{describeSwap(swap)}</span>
                  <Button variant="subtle" size="xs" onClick={() => removeSwap(swap.id)} aria-label={`Undo: ${describeSwap(swap)}`}>
                    ✕ Undo
                  </Button>
                </li>
              ))}
            </ol>
          </section>
        )}
        {/* Not a live region: it is always on screen, so announcing it on load would be noise. */}
        <Alert color="yellow" title="This changes your real ESPN lineup" role="group">
          Submitting queues these swaps for the browser worker to send on ESPN. It isn't a dry
          run, and ESPN can still refuse a move, so check your roster and Activity afterwards.
        </Alert>
        <Checkbox
          label="I've checked the swaps and I'm ready to change my live ESPN lineup"
          checked={confirmed}
          disabled={pendingSwaps.length === 0 || submitMutation.isPending}
          onChange={(event) => setLiveChangeConfirmed(event.currentTarget.checked)}
        />
        <Group gap="sm">
          <Button onClick={submitSwaps} loading={submitMutation.isPending} disabled={!confirmed || !canSubmit || loading}>
            Submit lineup changes
          </Button>
          {pendingSwaps.length === 0 && <Text size="sm" c="dimmed">Stage a swap to enable submitting.</Text>}
          {trackingId && (
            <Button component={Link} to={`/activity/actions/${trackingId}`} variant="subtle">
              Track lineup changes
            </Button>
          )}
        </Group>
      </Stack>
      <ToastLine toast={toast} />

      <Modal
        opened={irTarget !== null}
        onClose={() => !irMutation.isPending && setIrTarget(null)}
        title={irMoving ? 'Confirm live ESPN IR move' : 'Confirm live ESPN IR activation'}
      >
        {irTarget && (
          <Stack>
            <Text>
              {irMoving ? (
                <>Move <strong>{irTarget.name}</strong> ({irTarget.position}, {irTarget.pro_team}) from {irTarget.slot} to IR on ESPN.</>
              ) : (
                <>Move <strong>{irTarget.name}</strong> from IR to your bench on ESPN.</>
              )}{' '}
              This is a real change to your ESPN roster, not a dry run.
            </Text>
            {irTarget.ir_suggestion && <Text size="sm" c="dimmed">{irTarget.ir_suggestion.reason}</Text>}
            {/* A lone move doesn't fill the slot a starter leaves. A full bench needs an
                injured bench player to take the IR spot, which is the one paired move sent. */}
            <Text size="sm">
              {irMoving
                ? irTarget.slot === 'BE' || irTarget.slot === 'BENCH'
                  ? 'This frees a bench spot.'
                  : `This leaves the ${irTarget.slot} slot empty until you start someone there.`
                : activationNeedsSwap
                  ? 'Your bench is full, so an injured bench player has to take the IR spot in the same move.'
                  : 'ESPN needs an open bench spot for this, or it refuses the move.'}
            </Text>
            {activationNeedsSwap && (irSwapOptions.length > 0 ? (
              <Radio.Group label="Move to IR in their place" value={irSwapPartnerId} onChange={setIrSwapPartnerId}>
                <Stack gap="xs" mt="xs">
                  {irSwapOptions.map((line) => (
                    <Radio
                      key={line.player_id}
                      value={line.player_id}
                      label={`${line.name} (${line.position}, ${line.injury_status})`}
                      disabled={irMutation.isPending}
                    />
                  ))}
                </Stack>
              </Radio.Group>
            ) : (
              <Alert color="yellow">
                No bench player is listed OUT or on injured reserve, so nobody can take the IR spot.
                Drop a bench player in ESPN to make room.
              </Alert>
            ))}
            <Text size="sm">
              ESPN can still refuse it. For example, it only allows IR for players listed OUT or
              on injured reserve, and only with a free IR slot. This page can't see that answer,
              so check your roster and Activity after it's queued.
            </Text>
            {irError && <Alert color="red">{irError}</Alert>}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setIrTarget(null)} disabled={irMutation.isPending}>
                Cancel
              </Button>
              <Button onClick={() => void confirmIrMove(irSwapPartner)} loading={irMutation.isPending} disabled={irConfirmBlocked}>
                {irMoving ? 'Confirm IR move' : 'Confirm activation'}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
      {openPlayerId && (
        <PlayerSummaryPopover
          playerId={openPlayerId}
          onClose={() => setOpenPlayerId(null)}
          onOpenGame={openGame}
          onOpenScoringGuide={openScoringGuide}
        />
      )}
    </section>
    </OpenPlayerContext.Provider>
    </RecentNewsContext.Provider>
    </WeekPointsContext.Provider>
    </LivePlayersContext.Provider>
    </ViewedWeekContext.Provider>
  )
}
