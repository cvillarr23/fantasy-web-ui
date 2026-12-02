import { useCurrentWeek } from '../hooks/useCurrentWeek'
import { Link } from 'react-router-dom'
import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  DndContext, PointerSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from '@dnd-kit/core'
import { useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Checkbox, Group, Modal, Radio, Stack, Text, Tooltip } from '@mantine/core'
import { buildSuggestions, planHint } from './lineupSuggestions'
import { ApiError, getCurrentWeek, triggerLineupSwap } from '../api/client'
import { getAction, type ActivityAction } from '../api/dashboard'
import { queryClient } from '../api/queryClient'
import { lineupRosterQuery } from '../api/weekReads'
import { useToast } from '../hooks/useToast'
import { RosterQuickActions } from './RosterQuickActions'
import { irMoveIdempotencyKey, irMoveInstruction, irSwapCandidates, irSwapIdempotencyKey, irSwapInstructions } from './irMoves'
import { lineupSections } from './lineupSections'
import {
  applyMove, baselinePlacement, dragMove, hintStep, lineupInstructions, replaySteps, sameSpot, slotLabel, stagedChanges, stepBetween,
  startingSlots, occupantOf, type MoveIntent, type MoveTarget, type Placement, type Spot, type StagedChange, type StartingSlot, type Step,
} from './lineupModel'
import { lineupIssues, type LineupIssue } from './lineupValidation'
import {
  isActive, loadBatches, pollInterval, saveBatches, submittedKey, trackedStatus, type SubmittedBatch,
} from './submittedMoves'
import { SubmittedMovesCard } from './SubmittedMovesCard'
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
import type { DraftConfig, LineupPlayerLine, LineupRosterResponse, LiveBlock } from '../api/types'
import { ToastLine } from './ui/ToastLine'
import { InfoTip } from './ui/InfoTip'
import { PageHeader } from './ui/PageHeader'
import { ScoreValue } from './ui/ScoreValue'
import { lineupGlossary } from './lineupGlossary'
import { PlayerStatusBadges } from './player/PlayerStatusBadges'
import { HEALTHY_STATUSES } from './player/InjuryBadge'
import { sortByPosition } from './player/positionOrder'
import { EmptyState } from './ui/EmptyState'
import { formatNumber } from './ui/formatNumber'

/** What the page's summary pills count from the staged lineup. */
export interface LineupStatus {
  /** Errors that keep Submit off. */
  problems: number
  /** Suggested moves that can still be staged. */
  suggested: number
  /** Submitted moves still waiting on ESPN. */
  pending: number
}

interface Props {
  config: DraftConfig
  week?: number | string
  /** Shown under the heading, such as the bye-week crunch alert. */
  banner?: ReactNode
  /** Actual points by ESPN id for a week other than the current one, from that week's matchup.
   * When set, cards show these instead of live data, which only covers the current week. */
  weekPoints?: Record<string, number | null> | null
  onStatusChange?: (status: LineupStatus) => void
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

/** How a card takes part in moving players: the player picked to move, why a player can't be
 * moved, and what a tap or Enter on a card or a target does. */
interface MoveControls {
  picked: string | null
  locks: ReadonlyMap<string, string>
  /** The submitted move each waiting player is locked by, in plain words. */
  pending: ReadonlyMap<string, string>
  onCard: (playerId: string) => void
  onTarget: (target: MoveTarget) => void
}
const MoveContext = createContext<MoveControls>({ picked: null, locks: new Map(), pending: new Map(), onCard: () => {}, onTarget: () => {} })

// The whole card is the drag handle and the tap-to-move target, so controls inside it must not
// start a drag or pick the player.
function NoDrag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={className}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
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

const activateKey = (event: KeyboardEvent, action: () => void) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  action()
}

function IssueLines({ issues }: { issues: LineupIssue[] }) {
  return issues.map((issue) => (
    <p key={`${issue.at}:${issue.text}`} className={`lineup-issue lineup-issue-${issue.level}`}>{issue.text}</p>
  ))
}

function DraggablePlayerCard({
  line, irAction, starter = false, issues = [], moved = false, extra,
}: {
  line: LineupPlayerLine
  irAction?: IrAction | null
  starter?: boolean
  issues?: LineupIssue[]
  moved?: boolean
  extra?: ReactNode
}) {
  const viewedWeek = useContext(ViewedWeekContext)
  const coreId = line.core_player_id ?? ''
  const weekPoints = useContext(WeekPointsContext)
  const liveNow = useContext(LivePlayersContext)[coreId]
  // Live data is this week's; another week's points come from its matchup, matched by ESPN id.
  const live = weekPoints ? undefined : liveNow
  const actual = weekPoints ? (line.espn_id ? weekPoints[line.espn_id] ?? null : null) : actualPoints(live)
  const hasRecentNews = useContext(RecentNewsContext)[coreId]
  const open = playerOpener(line, useContext(OpenPlayerContext))
  const { picked, locks, pending, onCard } = useContext(MoveContext)
  const lock = locks.get(line.player_id) ?? null
  const pendingMove = pending.get(line.player_id) ?? null
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: line.player_id,
    data: { line },
    disabled: lock !== null,
  })
  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 10 : undefined,
      }
    : undefined
  const isPicked = picked === line.player_id

  return (
    <div className="lineup-player-details" data-espn-id={line.espn_id || undefined} data-flags={pendingMove ? 'pending' : undefined}>
      <PlayerCard
        variant="card"
        innerRef={setNodeRef}
        style={style}
        className={[isPicked && 'is-picked', moved && 'is-moved', lock && 'is-locked'].filter(Boolean).join(' ')}
        dragHandleProps={{
          ...listeners,
          ...attributes,
          'aria-pressed': isPicked,
          onClick: () => onCard(line.player_id),
          onKeyDown: (event: KeyboardEvent) => activateKey(event, () => onCard(line.player_id)),
        }}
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
            {moved && <Badge color="orange" variant="light" size="xs">Moved</Badge>}
            {pendingMove && <Badge color="gray" variant="light" size="xs">Pending</Badge>}
          </NoDrag>
        }
        stats={line.net_vorp !== null ? (
          <NoDrag>VORP {line.net_vorp.toFixed(1)} <InfoTip label="VORP">{lineupGlossary.vorp}</InfoTip></NoDrag>
        ) : null}
      />
      {line.ir_suggestion && (
        <Text size="xs" c="dimmed" mt={4} mb="xs">{line.ir_suggestion.reason}</Text>
      )}
      {pendingMove && (
        <p className="lineup-issue lineup-issue-info">
          Pending: waiting on ESPN to confirm “{pendingMove}”. {line.name} is locked until then.
        </p>
      )}
      <IssueLines issues={issues} />
      {!pendingMove && extra}
      {irAction && <IrMoveAction action={irAction} />}
    </div>
  )
}

/** A bench or IR card, which is also a drop target: dropping a player on it trades their places. */
function ReserveCard(props: Parameters<typeof DraggablePlayerCard>[0]) {
  const target: MoveTarget = { player: props.line.player_id }
  const { setNodeRef, isOver } = useDroppable({ id: `player:${props.line.player_id}`, data: { target } })
  return (
    <div
      ref={setNodeRef}
      className={isOver ? 'lineup-reserve-card lineup-slot-over' : 'lineup-reserve-card'}
      data-flags={props.issues?.some((issue) => issue.level === 'error') ? 'err' : undefined}
    >
      <DraggablePlayerCard {...props} />
    </div>
  )
}

/** Where a picked player can go when the spot has nobody to tap: an empty slot, an open bench
 * or IR spot, or a full section's heading. */
function PlaceHere({ target, label }: { target: MoveTarget; label: string }) {
  const { onTarget } = useContext(MoveContext)
  return (
    <Button size="xs" variant="light" onClick={() => onTarget(target)}>{label}</Button>
  )
}

interface Hint {
  benchPlayer: LineupPlayerLine
  applicable: boolean
}

function StarterSlot({
  slot, line, moved, issues, playerIssues, hint, irAction, onApplyHint,
}: {
  slot: StartingSlot
  line: LineupPlayerLine | null
  moved: boolean
  issues: LineupIssue[]
  playerIssues: LineupIssue[]
  hint: Hint | null
  irAction: IrAction | null
  onApplyHint: (starter: LineupPlayerLine, benchPlayer: LineupPlayerLine) => void
}) {
  const target: MoveTarget = { zone: 'starter', slot: slot.key }
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${slot.key}`, data: { target } })
  const { picked } = useContext(MoveContext)
  const flags = [
    line && starterFlags(line),
    [...issues, ...playerIssues].some((issue) => issue.level === 'error') && 'err',
  ].filter(Boolean).join(' ')
  const label = slotLabel(slot.label)
  const className = [
    'lineup-slot', isOver && 'lineup-slot-over', !line && 'lineup-slot-empty', moved && 'lineup-slot-staged',
    issues.some((issue) => issue.level === 'error') && 'lineup-slot-invalid',
  ].filter(Boolean).join(' ')

  return (
    <div ref={setNodeRef} className={className} data-flags={flags || undefined}>
      <span className="lineup-slot-label">{label}</span>
      {line ? (
        <DraggablePlayerCard line={line} irAction={irAction} starter moved={moved} issues={playerIssues} />
      ) : picked ? (
        <PlaceHere target={target} label={`Move here (${label})`} />
      ) : (
        <span className="lineup-slot-empty-text">Empty · drag a player here</span>
      )}
      {line?.deficit_flag && (
        <Tooltip label="This position is a structural deficit on your roster">
          <Badge color="yellow" size="xs">thin</Badge>
        </Tooltip>
      )}
      {issues.length > 0 && <div className="lineup-slot-issues"><IssueLines issues={issues} /></div>}
      {line && hint && (
        <div className="lineup-hint-row" data-flags="suggested">
          <span className="lineup-hint-text">
            <span className="lineup-hint-label">Suggested move</span>{' '}
            Start <strong>{hint.benchPlayer.name}</strong> for {line.name}
            {projectionComparison(hint.benchPlayer, line) && ` · ${projectionComparison(hint.benchPlayer, line)}`}
          </span>
          {hint.applicable ? (
            <Button size="xs" variant="light" fw={700} onClick={() => onApplyHint(line, hint.benchPlayer)}>
              Start {hint.benchPlayer.name}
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

/** Starters' projected total for a placement; null when any starter's projection is unknown. */
function projectedTotal(placement: Placement, players: Record<string, LineupPlayerLine>): number | null {
  let total = 0
  for (const [id, spot] of Object.entries(placement)) {
    if (spot.zone !== 'starter') continue
    const points = players[id]?.projected_points
    if (points == null) return null
    total += points
  }
  return total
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

/** One section of reserves (bench or IR), which is itself a drop target. */
function ReserveSection({
  zone, title, issues, children,
}: {
  zone: 'bench' | 'ir'
  title: string
  issues: LineupIssue[]
  children: ReactNode
}) {
  const target: MoveTarget = { zone }
  const { setNodeRef, isOver } = useDroppable({ id: `zone:${zone}`, data: { target } })
  const { picked } = useContext(MoveContext)
  const headingId = `lineup-${zone}-heading`
  const invalid = issues.some((issue) => issue.level === 'error')
  return (
    <section
      ref={setNodeRef}
      className={[`lineup-editor-${zone}`, isOver && 'lineup-zone-over', invalid && 'lineup-zone-invalid'].filter(Boolean).join(' ')}
      aria-labelledby={headingId}
      data-flags={invalid ? 'err' : undefined}
    >
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <h3 id={headingId}>{title}</h3>
        {picked && <PlaceHere target={target} label={zone === 'bench' ? 'Move to bench' : 'Move to IR'} />}
      </Group>
      <IssueLines issues={issues} />
      {children}
    </section>
  )
}

function LineupHelp() {
  return (
    <p className="muted">
      Drag a player onto a starting slot, another player, the bench or IR, or tap a player and
      then where they go. Review the moves, then submit them together.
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

// Prefer a player under the pointer over the slot or section around him, so dropping onto a
// bench player trades places with him instead of only moving to the bench.
const DROP_PRIORITY = ['player:', 'slot:', 'zone:']
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  if (hits.length === 0) return rectIntersection(args)
  const rank = (id: string | number) => DROP_PRIORITY.findIndex((prefix) => String(id).startsWith(prefix))
  return [...hits].sort((a, b) => rank(a.id) - rank(b.id))
}

const DRAFT_VERSION = 3

function isSpot(value: unknown): value is Spot {
  if (!value || typeof value !== 'object') return false
  const spot = value as Record<string, unknown>
  if (spot.zone === 'bench' || spot.zone === 'ir') return true
  return spot.zone === 'starter' && typeof spot.slot === 'string'
}

/** Saved steps, or null for a draft this version can't read (including the swap list that
 * drafts held before free moves, and the relative steps of earlier free-move drafts). */
function parseDraft(raw: unknown): Step[] | null {
  if (!raw || typeof raw !== 'object' || (raw as { version?: unknown }).version !== DRAFT_VERSION) return null
  const steps = (raw as { steps?: unknown }).steps
  if (!Array.isArray(steps)) return null
  return steps.filter((step): step is Step => Array.isArray(step) && step.length > 0
    && step.every((move) => move && typeof move.player === 'string' && isSpot(move.to)))
}

/** The staged lineup and everything checked against it, derived fresh on every render. */
function deriveLineup(
  roster: LineupRosterResponse,
  steps: Step[],
  locks: ReadonlyMap<string, string>,
  gameStarted: ReadonlySet<string>,
  pendingSteps: Step[],
) {
  const slots = startingSlots(roster)
  // ESPN's lineup with submits still in flight applied: what the next submit lands on.
  const baseline = replaySteps(baselinePlacement(roster, slots), pendingSteps, slots).placement
  const players: Record<string, LineupPlayerLine> = {}
  for (const line of [...roster.starters, ...roster.bench]) players[line.player_id] = line
  const { placement } = replaySteps(baseline, steps, slots)
  const changes = stagedChanges(baseline, placement, players, slots)
  const sections = lineupSections(roster)
  const issues = lineupIssues(slots, baseline, placement, players, sections, gameStarted)
  // A suggestion still applies while both players sit where ESPN has them and neither is locked.
  const untouched = (id: string) => sameSpot(baseline[id], placement[id]) && !locks.has(id)
  const suggestions = buildSuggestions(roster)
    .filter((s) => untouched(s.starter.player_id) && untouched(s.benchPlayer.player_id))
  return { slots, baseline, players, placement, changes, sections, issues, suggestions }
}

export function LineupEditor({ config, week = '', banner, weekPoints = null, onStatusChange }: Props) {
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
  const [steps, setSteps] = useState<Step[]>([])
  // The latest steps for code that runs after an await, such as a submit that comes back while
  // more moves were staged.
  const stepsRef = useRef<Step[]>([])
  const [draftNotice, setDraftNotice] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [moveNotice, setMoveNotice] = useState<string | null>(null)
  // The confirmation covers the moves on screen when it was ticked, so any change to them
  // (see saveSteps) clears it.
  const [liveChangeConfirmed, setLiveChangeConfirmed] = useState(false)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  // Each Submit, tracked through Activity until ESPN answers. Kept per week in this browser.
  const batchKey = submittedKey(config.league_id, config.team_id, config.season, week)
  const [batchStore, setBatchStore] = useState(() => ({ key: batchKey, batches: loadBatches(batchKey) }))
  const batches = batchStore.key === batchKey ? batchStore.batches : loadBatches(batchKey)
  function saveBatchList(next: SubmittedBatch[]) {
    saveBatches(batchKey, next)
    setBatchStore({ key: batchKey, batches: next })
  }
  const actionQueries = useQueries({
    queries: batches.map((batch) => ({
      queryKey: ['lineup-submitted', batch.trackingId],
      // Activity may not have recorded a just-queued move yet, so a 404 still reads as queued.
      queryFn: async () => {
        try {
          return await getAction(batch.trackingId)
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) return null
          throw err
        }
      },
      refetchInterval: (query: { state: { data?: ActivityAction | null } }) =>
        pollInterval(query.state.data, batch.submittedAt, Date.now()),
    })),
  }, queryClient)
  // The clock that decides when a submit counts as stuck; it ticks only while one is waiting.
  const [now, setNow] = useState(() => Date.now())
  const entries = batches.map((batch, i) => ({ batch, status: trackedStatus(actionQueries[i]?.data, batch.submittedAt, now) }))
  const waiting = entries.some((entry) => isActive(entry.status))
  useEffect(() => {
    if (!waiting) return
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [waiting])
  // The roster refreshes once per submit ESPN has answered, verified or refused (a refusal
  // can still have changed part of the lineup), so the editor shows ESPN's slots.
  const refreshedFor = useRef(new Set<string>())
  const doneIds = entries.filter((e) => e.status.state === 'done' || e.status.state === 'refused')
    .map((e) => e.batch.trackingId).join(',')
  useEffect(() => {
    const fresh = doneIds.split(',').filter((id) => id && !refreshedFor.current.has(id))
    if (fresh.length === 0) return
    fresh.forEach((id) => refreshedFor.current.add(id))
    void queryClient.invalidateQueries({ queryKey: rosterOptions.queryKey })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneIds])
  const pending = new Map<string, string>()
  // Submits still waiting on ESPN, oldest first, as steps: the lineup is checked as if they had
  // landed, so a second submit can't over-fill IR or the bench behind one in flight.
  const pendingSteps: Step[] = []
  for (const { batch, status } of [...entries].reverse()) {
    if (!isActive(status)) continue
    for (const move of batch.moves) pending.set(move.player, move.line)
    pendingSteps.push(batch.moves.map(({ player, to }) => ({ player, to })))
  }
  const pendingStepsRef = useRef(pendingSteps)
  pendingStepsRef.current = pendingSteps

  // ESPN locks a player once his game kicks off. Live data only covers the current week.
  const gameStarted = new Set<string>()
  if (roster && !weekPoints) {
    for (const line of [...roster.starters, ...roster.bench]) {
      const state = liveState(livePlayers[line.core_player_id ?? ''])
      if (line.core_player_id && (state === 'live' || state === 'final')) gameStarted.add(line.player_id)
    }
  }
  const locks = new Map<string, string>()
  const nameOf = (id: string) =>
    [...(roster?.starters ?? []), ...(roster?.bench ?? [])].find((l) => l.player_id === id)?.name ?? 'This player'
  for (const id of gameStarted) locks.set(id, `${nameOf(id)}'s game has started, so ESPN won't move them.`)
  for (const id of pending.keys()) {
    locks.set(id, `${nameOf(id)} is waiting on ESPN for your last submitted move. Try again once it's done.`)
  }
  const lineup = roster ? deriveLineup(roster, steps, locks, gameStarted, pendingSteps) : null
  const errors = lineup?.issues.filter((issue) => issue.level === 'error') ?? []
  const changeCount = lineup?.changes.length ?? 0
  const confirmed = liveChangeConfirmed && changeCount > 0 && errors.length === 0

  const problemCount = errors.length
  const suggestedCount = lineup?.suggestions.length ?? 0
  const pendingCount = pending.size
  useEffect(() => {
    if (lineup) onStatusChange?.({ problems: problemCount, suggested: suggestedCount, pending: pendingCount })
    // Only the counts matter to the page; the callback's identity doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(lineup), problemCount, suggestedCount, pendingCount])

  // Escape puts a picked player back.
  useEffect(() => {
    if (!picked) return
    const cancel = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') setPicked(null) }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [picked])

  function saveSteps(next: Step[]) {
    stepsRef.current = next
    setSteps(next)
    setLiveChangeConfirmed(false)
    try {
      window.sessionStorage.setItem(draftKey, JSON.stringify({ version: DRAFT_VERSION, steps: next }))
    } catch { /* The editor still works when session storage is unavailable. */ }
  }
  const { toast, showToast } = useToast()
  const submitMutation = useMutation({
    mutationFn: async (changes: StagedChange[]) => {
      const live = await getCurrentWeek(config.season)
      if (!canSubmit || live.week !== Number(week)) {
        throw new Error('Lineup changes can only be submitted for the current week. Return to the current week and review your moves.')
      }
      const instructions = lineupInstructions(changes, lineup?.slots ?? [])
      // A retry of the same moves reuses its idempotency key; any change gets a new one.
      const signature = JSON.stringify([draftKey, instructions])
      if (submissionAttempt.current?.signature !== signature) submissionAttempt.current = { signature, key: crypto.randomUUID() }
      return triggerLineupSwap(config.team_id, instructions, submissionAttempt.current.key)
    },
  }, queryClient)

  // Staged moves live in session storage; rebuild them only against a settled roster (not
  // another week's placeholder or a cached copy still being re-checked), because pruning
  // writes back to storage and would otherwise drop moves that are still valid.
  const rosterSettled = !rosterQuery.isPlaceholderData && !rosterQuery.isFetching
  useEffect(() => {
    stepsRef.current = []
    setSteps([])
    setPicked(null)
    const fresh = rosterQuery.data
    if (!fresh || !rosterSettled) return
    try {
      const raw = window.sessionStorage.getItem(draftKey)
      if (raw === null) return
      const parsed: unknown = JSON.parse(raw)
      const saved = parseDraft(parsed)
      // An older draft (a list of swaps) can't be read back, so it counts as removed.
      const savedCount = saved?.length ?? (Array.isArray(parsed) ? parsed.length : 0)
      const slots = startingSlots(fresh)
      const base = replaySteps(baselinePlacement(fresh, slots), pendingStepsRef.current, slots).placement
      const { applied } = replaySteps(base, saved ?? [], slots)
      setDraftNotice(applied.length !== savedCount)
      saveSteps(applied)
    } catch { /* Ignore unavailable or corrupt draft storage. */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterQuery.data, rosterSettled, draftKey])

  /** Stages moves as one step, unless one would move a player who can't be moved or names a
   * slot the lineup doesn't have. Putting a player back where ESPN has him is always allowed,
   * so Undo works even after kickoff. Returns null once staged, the refusal shown otherwise, or
   * an empty string when the moves change nothing. */
  function stage(moves: MoveIntent[] | null): string | null {
    setPicked(null)
    if (!lineup || !moves?.length) return ''
    const { placement, baseline, players, slots } = lineup
    const keys = new Set(slots.map((slot) => slot.key))
    let next = placement
    for (const { player, to } of moves) {
      if ('zone' in to && to.zone === 'starter' && !keys.has(to.slot)) {
        const notice = "That move names a lineup slot your league doesn't have any more, so it wasn't staged."
        setMoveNotice(notice)
        return notice
      }
      next = applyMove(next, player, to) ?? next
    }
    if (next === placement) return ''
    for (const id of Object.keys(next)) {
      const newlyMoved = !sameSpot(baseline[id], next[id]) && sameSpot(baseline[id], placement[id])
      if (!newlyMoved) continue
      const refusal = locks.get(id)
        ?? (players[id]?.espn_id ? null : `${players[id]?.name ?? 'This player'} has no ESPN id in our crosswalk. Make this change in ESPN directly.`)
      if (refusal) { setMoveNotice(refusal); return refusal }
    }
    setMoveNotice(null)
    saveSteps([...stepsRef.current, stepBetween(placement, next)])
    return null
  }

  // Applies a hint as the optimizer planned it; the buttons are hidden when it can't be.
  function stageHint(starter: LineupPlayerLine, benchPlayer: LineupPlayerLine) {
    if (!roster || !lineup) return
    const plan = planHint(starter, benchPlayer, roster.starters)
    if (plan) stage(hintStep(plan, starter, benchPlayer, lineup.placement, lineup.slots))
  }

  function handleDragEnd(event: DragEndEvent) {
    const move = dragMove(event.active.id, event.over?.data.current?.target as MoveTarget | undefined)
    if (move) stage([move])
  }

  /** A tap or Enter on a card: pick the player, put him back, or move the picked one here. */
  function onCard(playerId: string) {
    if (picked === playerId) { setPicked(null); return }
    if (picked) { stage([{ player: picked, to: { player: playerId } }]); return }
    const lock = locks.get(playerId)
    if (lock) { setMoveNotice(lock); return }
    setMoveNotice(null)
    setPicked(playerId)
  }

  function onTarget(target: MoveTarget) {
    if (picked) stage([{ player: picked, to: target }])
  }

  /** Puts a refused submit's moves back in the editor, to be checked and submitted again.
   * Moves ESPN has since made are left out. */
  function retryBatch(batch: SubmittedBatch) {
    if (!lineup) return
    const moves = batch.moves
      .filter((move) => !sameSpot(lineup.placement[move.player], move.to))
      .map(({ player, to }) => ({ player, to }))
    if (moves.length === 0) {
      setMoveNotice('Those moves are already in your lineup, so there is nothing to retry.')
      return
    }
    const refusal = stage(moves)
    // The entry stays until its moves are back in the editor, so a refused Retry loses nothing.
    if (refusal === null) saveBatchList(batches.filter((b) => b.trackingId !== batch.trackingId))
    else if (refusal === '') setMoveNotice("Those moves no longer fit your lineup, so they weren't staged.")
  }

  /** Puts one player back where ESPN has him. When the player he replaced is sitting where he
   * came from, the two trade back, so undoing a start doesn't leave the slot empty. */
  function undoChange(change: StagedChange) {
    if (!lineup) return
    const { baseline, placement } = lineup
    const spot = placement[change.playerId]
    const replaced = Object.keys(baseline).find((id) => id !== change.playerId && sameSpot(baseline[id], spot))
    const trade = replaced && sameSpot(placement[replaced], change.from)
    stage([{ player: change.playerId, to: trade ? { player: replaced } : change.from }])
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

  async function submitMoves() {
    if (!lineup || errors.length > 0) return
    const count = lineup.changes.length
    const sent = stepsRef.current
    try {
      const accepted = await submitMutation.mutateAsync(lineup.changes)
      submissionAttempt.current = null
      // A duplicate answers with the tracking id already on the card, so it isn't listed twice.
      if (!batches.some((batch) => batch.trackingId === accepted.tracking_id)) {
        saveBatchList([{
          trackingId: accepted.tracking_id,
          lines: lineup.changes.map((change) => change.text),
          moves: lineup.changes.map((change) => ({ player: change.playerId, to: change.to, line: change.text })),
          submittedAt: new Date().toISOString(),
        }, ...batches])
      }
      showToast('success', `Queued ${count} lineup ${count === 1 ? 'move' : 'moves'}. Waiting for verification.`)
      // Moves staged while the submit was in flight stay staged.
      saveSteps(stepsRef.current.filter((step) => !sent.includes(step)))
      void queryClient.invalidateQueries({ queryKey: rosterOptions.queryKey })
    } catch (err) {
      showToast('error', `Failed to submit lineup moves: ${String(err)}`)
    }
  }

  if (rosterQuery.isLoading) return <LineupEditorSkeleton week={week} banner={banner} />
  // A failed background refresh keeps showing the cached roster.
  if (!roster || !lineup) return error ? <>{banner}<Alert color="red">{error}</Alert></> : null
  if (roster.starters.length === 0 && roster.bench.length === 0) {
    return (
      <section className="lineup-editor" id="set-lineup">
        <PageHeader title="Set your lineup" actions={<RosterQuickActions page="lineup" week={week} />} />
        <EmptyState tone="alert">No roster for week {week} yet. ESPN hasn't published one, usually because the week is before the draft or after the season.</EmptyState>
      </section>
    )
  }

  const { slots, baseline, players, placement, changes, sections, issues } = lineup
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
    else if (locks.has(line.player_id)) disabledReason = locks.get(line.player_id)!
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
  // A suggested IR move describes ESPN's lineup, so it only shows on a player still there.
  function cardIrActionFor(line: LineupPlayerLine): IrAction | null {
    if (pendingActivations.includes(line) || !sameSpot(baseline[line.player_id], placement[line.player_id])) return null
    return irActionFor(line)
  }

  const irMoving = irTarget?.ir_suggestion?.action === 'move_to_ir'
  // Unsynced slot counts leave capacity unknown, so the activation goes alone as before.
  const activationNeedsSwap = !irMoving && sections.benchCapacity !== null && sections.openBench === 0
  // A locked player can't take the IR spot either.
  const irSwapOptions = activationNeedsSwap
    ? irSwapCandidates(sections.bench).filter((line) => !locks.has(line.player_id))
    : []
  const irSwapPartner = irSwapOptions.find((line) => line.player_id === irSwapPartnerId) ?? null
  const irConfirmBlocked = activationNeedsSwap && !irSwapPartner

  const inZone = (zone: 'bench' | 'ir') =>
    Object.keys(placement).filter((id) => placement[id].zone === zone).map((id) => players[id]).filter(Boolean)
  const bench = sortByPosition(inZone('bench'))
  const ir = inZone('ir')
  const issuesAt = (at: string) => issues.filter((issue) => issue.at === at)
  const isMoved = (id: string) => changes.some((change) => change.playerId === id)
  const benchTitle = sectionTitle('Bench', bench.length, sections.benchCapacity)
  const irTitle = sectionTitle('IR', ir.length, sections.irCapacity)
  const openBench = Math.max(0, (sections.benchCapacity ?? 0) - bench.length)
  const openIr = Math.max(0, (sections.irCapacity ?? 0) - ir.length)
  // A league with no IR slots has nothing to show unless someone is (or is being moved) there.
  const showIr = ir.length > 0 || (sections.irCapacity ?? 0) > 0
  const hints = new Map(lineup.suggestions.map((s) => [s.starter.player_id, { benchPlayer: s.benchPlayer, applicable: s.applicable }]))
  const before = projectedTotal(baseline, players)
  const after = projectedTotal(placement, players)
  const pickedLine = picked ? players[picked] : null
  const moveControls: MoveControls = { picked, locks, pending, onCard, onTarget }
  const problemsTitle = `${errors.length} lineup ${errors.length === 1 ? 'problem' : 'problems'}`

  return (
    <ViewedWeekContext.Provider value={Number(week) || currentWeek || null}>
    <LivePlayersContext.Provider value={livePlayers}>
    <WeekPointsContext.Provider value={weekPoints}>
    <RecentNewsContext.Provider value={recentNews}>
    <OpenPlayerContext.Provider value={setOpenPlayerId}>
    <MoveContext.Provider value={moveControls}>
    <section className="lineup-editor" id="set-lineup" aria-busy={loading || undefined}>
      <PageHeader title="Set your lineup" actions={<RosterQuickActions page="lineup" week={week} />} />
      {banner}
      {!canSubmit && <Alert color="yellow" mb="md">This week is for planning only. Return to the current week to submit lineup changes.</Alert>}
      {draftNotice && (
        <Alert color="yellow" mb="md">
          Some staged moves were removed because your roster changed. Review your lineup before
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
      <SubmittedMovesCard
        entries={entries}
        onRetry={retryBatch}
        onDismiss={(batch) => saveBatchList(batches.filter((b) => b.trackingId !== batch.trackingId))}
      />
      <LineupHelp />
      {[...roster.starters, ...roster.bench].some((line) => line.ir_suggestion) && (
        <Text size="sm" c="dimmed" mb="md">
          IR moves are sent to ESPN after you confirm. ESPN can still refuse one, so check your
          roster after it's queued.
        </Text>
      )}
      <LineupSuggestionPanel roster={roster} suggestions={lineup.suggestions} onApply={stageHint} />
      {(pickedLine || moveNotice) && (
        <div className={pickedLine ? 'lineup-pick-bar' : 'lineup-pick-bar lineup-pick-bar-notice'} role="status">
          {pickedLine ? (
            <span>Moving <strong>{pickedLine.name}</strong>. Tap a slot, a player, the bench or IR to place them. Esc cancels.</span>
          ) : (
            <span>{moveNotice}</span>
          )}
          <Button size="xs" variant="subtle" onClick={() => { setPicked(null); setMoveNotice(null) }}>
            {pickedLine ? 'Cancel' : 'Dismiss'}
          </Button>
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={() => setPicked(null)} onDragEnd={handleDragEnd}>
        <div className="lineup-editor-columns">
          <div className="lineup-editor-starters">
            <h3>Starters</h3>
            {slots.map((slot) => {
              const id = occupantOf(placement, slot.key)
              const line = id ? players[id] : null
              return (
                <StarterSlot
                  key={slot.key}
                  slot={slot}
                  line={line}
                  moved={Boolean(id && isMoved(id))}
                  issues={issuesAt(slot.key)}
                  playerIssues={id ? issuesAt(id) : []}
                  hint={id ? hints.get(id) ?? null : null}
                  irAction={line ? cardIrActionFor(line) : null}
                  onApplyHint={stageHint}
                />
              )
            })}
          </div>
          <div className="lineup-editor-reserves">
            <ReserveSection zone="bench" title={benchTitle} issues={issuesAt('bench')}>
              {bench.map((line) => (
                <ReserveCard
                  key={line.player_id}
                  line={line}
                  moved={isMoved(line.player_id)}
                  issues={issuesAt(line.player_id)}
                  irAction={cardIrActionFor(line)}
                />
              ))}
              {Array.from({ length: openBench }, (_, i) => <OpenBenchSpot key={i} week={week} />)}
            </ReserveSection>
            {showIr && (
              <ReserveSection zone="ir" title={irTitle} issues={issuesAt('ir')}>
                {ir.map((line) => (
                  <ReserveCard
                    key={line.player_id}
                    line={line}
                    moved={isMoved(line.player_id)}
                    issues={issuesAt(line.player_id)}
                    irAction={cardIrActionFor(line)}
                    extra={!locks.has(line.player_id) && (
                      <Button size="xs" variant="light" color="yellow" mb="xs" onClick={() => stage([{ player: line.player_id, to: { zone: 'bench' } }])}>
                        Activate to bench
                      </Button>
                    )}
                  />
                ))}
                {Array.from({ length: openIr }, (_, i) => <OpenIrSpot key={i} />)}
              </ReserveSection>
            )}
          </div>
        </div>
      </DndContext>

      <Stack gap="sm" className="lineup-submit">
        {changes.length > 0 && (
          <section className="lineup-review" aria-labelledby="lineup-review-heading">
            <div className="lineup-review-head">
              <h4 id="lineup-review-heading">
                Review before submitting · {changes.length} {changes.length === 1 ? 'move' : 'moves'}
              </h4>
              {before !== null && after !== null && (
                <Text size="sm" c="dimmed">
                  Starters projected {formatNumber(before)} → <strong>{formatNumber(after)}</strong>{' '}
                  ({formatNumber(after - before, { signed: true })})
                </Text>
              )}
            </div>
            <Text size="sm" c="dimmed">These moves haven't been sent to ESPN yet. Undo puts one player back.</Text>
            <ol className="lineup-swap-pending-list">
              {changes.map((change) => (
                <li key={change.playerId}>
                  <span>{change.text}</span>
                  <Button variant="subtle" size="xs" onClick={() => undoChange(change)} aria-label={`Undo: ${change.text}`}>
                    ✕ Undo
                  </Button>
                </li>
              ))}
            </ol>
          </section>
        )}
        {errors.length > 0 && (
          <Alert color="red" title={problemsTitle} aria-label={problemsTitle} role="group" data-flags="err">
            <ul className="lineup-problem-list">
              {errors.map((issue) => <li key={`${issue.at}:${issue.text}`}>{issue.text}</li>)}
            </ul>
            <Group gap="xs" mt="xs">
              <Button size="xs" variant="default" disabled={steps.length === 0} onClick={() => saveSteps(steps.slice(0, -1))}>
                Undo last move
              </Button>
              <Button size="xs" variant="subtle" disabled={steps.length === 0} onClick={() => saveSteps([])}>
                Reset lineup
              </Button>
            </Group>
          </Alert>
        )}
        {/* Not a live region: it is always on screen, so announcing it on load would be noise. */}
        <Alert color="yellow" title="This changes your real ESPN lineup" role="group">
          Submitting queues these moves for the browser worker to send on ESPN. It isn't a dry
          run, and ESPN can still refuse a move, so check your roster and Activity afterwards.
        </Alert>
        <Checkbox
          label="I've checked the moves and I'm ready to change my live ESPN lineup"
          checked={confirmed}
          disabled={changes.length === 0 || errors.length > 0 || submitMutation.isPending}
          onChange={(event) => setLiveChangeConfirmed(event.currentTarget.checked)}
        />
        <Group gap="sm">
          <Button onClick={submitMoves} loading={submitMutation.isPending} disabled={!confirmed || !canSubmit || loading}>
            Submit lineup changes
          </Button>
          {changes.length === 0 && <Text size="sm" c="dimmed">Move a player to enable submitting.</Text>}
          {changes.length > 0 && errors.length > 0 && <Text size="sm" c="dimmed">Fix the lineup problems to submit.</Text>}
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
    </MoveContext.Provider>
    </OpenPlayerContext.Provider>
    </RecentNewsContext.Provider>
    </WeekPointsContext.Provider>
    </LivePlayersContext.Provider>
    </ViewedWeekContext.Provider>
  )
}
