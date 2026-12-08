import type { ActivityAction } from '../../api/dashboard'
import { isHeldAction } from '../activityDependency'

/** Where one submission stands, in the words the Gameday Submitted moves card uses, plus the
 * states of work that waits on someone else or never goes to ESPN. */
export type ActionState =
  | 'queued'
  | 'sending'
  | 'done'
  | 'refused'
  | 'check'
  | 'held'
  | 'approval'
  | 'waivers'
  | 'answer'
  | 'running'
  | 'failed'
  | 'finished'
  | 'history'

export const ACTION_BADGES: Record<ActionState, { label: string; color: string }> = {
  queued: { label: 'Queued', color: 'gray' },
  sending: { label: 'Sending to ESPN', color: 'blue' },
  done: { label: 'Done', color: 'teal' },
  refused: { label: 'Refused', color: 'red' },
  check: { label: 'Check ESPN', color: 'yellow' },
  held: { label: 'Held for IR move', color: 'blue' },
  approval: { label: 'Waiting for approval', color: 'yellow' },
  waivers: { label: 'Waiting for waivers', color: 'blue' },
  answer: { label: 'Waiting for their answer', color: 'blue' },
  running: { label: 'Running', color: 'blue' },
  failed: { label: 'Failed', color: 'red' },
  finished: { label: 'Finished', color: 'gray' },
  history: { label: 'No evidence', color: 'gray' },
}

export interface ActionStatus {
  state: ActionState
  /** Why it needs attention, in words, when known. */
  reason?: string
}

const REFUSED_OUTCOMES = new Set(['rejected', 'cancelled', 'expired'])
const ACTIVE_EXECUTIONS = new Set(['queued', 'delivered', 'running'])
/** The queues whose worker changes something on ESPN. Other bots only read or report. */
const ESPN_KINDS = new Set(['waiver_actions', 'lineup_updates', 'trade_submissions', 'trade_responses', 'draft_targets'])
/** How long a submission may go without an answer before the page asks the user to look at
 * ESPN. Matches the Gameday Submitted moves card. */
export const UNCONFIRMED_AFTER_MS = 20 * 60 * 1000

const NO_ANSWER = 'No answer from ESPN after 20 minutes. Check your roster on ESPN, then run Check status.'
const UNSURE = 'The worker stopped without confirming whether ESPN applied this. Check your roster on ESPN before sending it again.'

/** The worker's or ESPN's own words for the latest result, when it left any. */
export function evidenceMessage(action: ActivityAction): string | undefined {
  const message = action.evidence?.message
  if (typeof message === 'string' && message.trim()) return message
  const event = [...(action.events ?? [])].reverse().find((e) => typeof e.detail?.message === 'string')
  return event ? String(event.detail.message) : undefined
}

/** Rows core imported from the old run log. They never recorded whether ESPN changed. */
export const isHistorical = (action: Pick<ActivityAction, 'payload'>) => action.payload?.historical === true

const isActive = (execution: string) => ACTIVE_EXECUTIONS.has(execution)

/** Detail reads carry the full timeline; list rows carry core's flag instead. */
const manualCheck = (action: ActivityAction) =>
  action.manual_verification_required === true || Boolean(action.events?.some((e) => e.stage === 'manual_verification_required'))

export function actionStatus(action: ActivityAction, now = Date.now()): ActionStatus {
  if (isHistorical(action)) return { state: 'history' }
  if (isHeldAction(action)) return { state: 'held' }
  if (action.outcome === 'verified_complete') return { state: 'done' }
  if (action.outcome === 'awaiting_approval') return { state: 'approval' }
  if (!ESPN_KINDS.has(action.kind)) {
    if (action.execution === 'failed') return { state: 'failed', reason: evidenceMessage(action) ?? 'The bot failed.' }
    if (REFUSED_OUTCOMES.has(action.outcome) || action.execution === 'skipped') {
      return { state: 'refused', reason: evidenceMessage(action) ?? `It was ${action.outcome === 'unknown' ? 'skipped' : action.outcome}.` }
    }
    return { state: isActive(action.execution) ? 'running' : 'finished' }
  }
  // Checked before refused: a manual check can also be marked permanent, and ESPN may still
  // have applied it.
  if (manualCheck(action)) return { state: 'check', reason: evidenceMessage(action) ?? UNSURE }
  if (REFUSED_OUTCOMES.has(action.outcome) || action.execution === 'skipped') {
    return { state: 'refused', reason: evidenceMessage(action) ?? `It was ${action.outcome === 'unknown' ? 'skipped' : action.outcome}.` }
  }
  if (action.execution === 'failed') {
    if (action.evidence?.permanent === true) return { state: 'refused', reason: evidenceMessage(action) ?? 'The worker gave up on it.' }
    // A failure the worker never marked permanent ended its retries without saying whether
    // ESPN applied it.
    return { state: 'check', reason: evidenceMessage(action) ?? UNSURE }
  }
  const stale = now - Date.parse(action.updated_at) > UNCONFIRMED_AFTER_MS
  if (isActive(action.execution)) {
    if (stale) return { state: 'check', reason: NO_ANSWER }
    return { state: action.execution === 'queued' ? 'queued' : 'sending' }
  }
  // Sent, waiting on ESPN. Claims clear when waivers run and offers when the other manager
  // answers, often days later; neither is a problem.
  if (action.kind === 'waiver_actions') return { state: 'waivers' }
  if (action.kind === 'trade_submissions') return { state: 'answer' }
  return stale ? { state: 'check', reason: evidenceMessage(action) ?? NO_ANSWER } : { state: 'sending' }
}

/** A bot's latest run, as the background bots panel reports it. */
export function botStatus(bot: { title: string; execution: string; outcome: string }): ActionStatus {
  if (bot.title.startsWith('Historical run')) return { state: 'history' }
  if (bot.execution === 'failed') return { state: 'failed' }
  if (isActive(bot.execution)) return { state: 'running' }
  if (bot.outcome === 'verified_complete') return { state: 'done' }
  if (REFUSED_OUTCOMES.has(bot.outcome) || bot.execution === 'skipped') return { state: 'refused' }
  return { state: 'finished' }
}

/** Refused, failed or unconfirmed: the rows the user has to look at. */
export const needsAttention = (status: ActionStatus) =>
  ['refused', 'check', 'approval', 'failed'].includes(status.state)

/** Still moving: the "in progress" pill and filter both use this. */
export const inProgress = (status: ActionStatus) =>
  ['queued', 'sending', 'held', 'approval', 'waivers', 'answer', 'running'].includes(status.state)

/** The status pills above the list. */
export type StatusFilter = 'any' | 'progress' | 'done' | 'refused' | 'check'

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'refused', label: 'Refused' },
  { value: 'check', label: 'Check ESPN' },
]

export function matchesStatus(status: ActionStatus, filter: StatusFilter) {
  switch (filter) {
    case 'any': return true
    case 'progress': return inProgress(status)
    case 'done': return status.state === 'done' || status.state === 'finished'
    case 'refused': return status.state === 'refused' || status.state === 'failed'
    default: return status.state === filter
  }
}
