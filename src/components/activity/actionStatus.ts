import type { ActivityAction } from '../../api/dashboard'
import { isHeldAction } from '../activityDependency'

/** Where one submission stands, in the words the Gameday Submitted moves card uses. */
export type ActionState =
  | 'queued'
  | 'sending'
  | 'done'
  | 'refused'
  | 'check'
  | 'held'
  | 'approval'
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
/** Core checks these kinds against the ESPN roster. Other bots finish without a check. */
const VERIFIED_KINDS = new Set(['waiver_actions', 'lineup_updates', 'trade_submissions'])
/** How long a sent change may go unconfirmed before the page asks the user to look at ESPN.
 * Matches the Gameday Submitted moves card. */
export const UNCONFIRMED_AFTER_MS = 20 * 60 * 1000

/** The worker's or ESPN's own words for the latest result, when it left any. */
export function evidenceMessage(action: ActivityAction): string | undefined {
  const message = action.evidence?.message
  if (typeof message === 'string' && message.trim()) return message
  const event = [...(action.events ?? [])].reverse().find((e) => typeof e.detail?.message === 'string')
  return event ? String(event.detail.message) : undefined
}

/** Rows core imported from the old run log. They never recorded whether ESPN changed. */
export const isHistorical = (action: Pick<ActivityAction, 'payload'>) => action.payload?.historical === true

export const isActiveAction = (action: Pick<ActivityAction, 'execution'>) => ACTIVE_EXECUTIONS.has(action.execution)

export function actionStatus(action: ActivityAction, now = Date.now()): ActionStatus {
  if (isHistorical(action)) return { state: 'history' }
  if (isHeldAction(action)) return { state: 'held' }
  if (action.outcome === 'verified_complete') return { state: 'done' }
  if (action.outcome === 'awaiting_approval') return { state: 'approval' }
  if (REFUSED_OUTCOMES.has(action.outcome) || action.execution === 'skipped') {
    return { state: 'refused', reason: evidenceMessage(action) ?? `It was ${action.outcome === 'unknown' ? 'skipped' : action.outcome}.` }
  }
  const manualCheck = action.events?.some((e) => e.stage === 'manual_verification_required')
  if (action.execution === 'failed') {
    if (manualCheck) {
      return { state: 'check', reason: evidenceMessage(action) ?? 'ESPN may or may not have applied this. Check your roster on ESPN before retrying.' }
    }
    if (action.evidence?.permanent === true) return { state: 'refused', reason: evidenceMessage(action) ?? 'The worker gave up on it.' }
    // The worker retries a transient failure on its own.
    return { state: 'sending', reason: evidenceMessage(action) }
  }
  if (action.execution === 'queued') return { state: 'queued' }
  if (isActiveAction(action)) return { state: 'sending' }
  if (!VERIFIED_KINDS.has(action.kind)) return { state: 'finished' }
  if (now - Date.parse(action.updated_at) > UNCONFIRMED_AFTER_MS) {
    return { state: 'check', reason: evidenceMessage(action) ?? "ESPN hasn't confirmed this. Check your roster on ESPN, then run Check status." }
  }
  return { state: 'sending' }
}

/** Refused, or sent without a confirmation: the rows the user has to look at. */
export const needsAttention = (status: ActionStatus) =>
  status.state === 'refused' || status.state === 'check' || status.state === 'approval'

/** The status pills above the list. In progress covers everything still moving. */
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
    case 'progress': return ['queued', 'sending', 'held', 'approval'].includes(status.state)
    case 'done': return status.state === 'done' || status.state === 'finished'
    default: return status.state === filter
  }
}
