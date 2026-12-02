import type { ActivityAction } from '../api/dashboard'
import type { Spot } from './lineupModel'

/** One Submit: what was sent, and the Activity action that tracks it. */
export interface SubmittedBatch {
  trackingId: string
  /** The moves in plain words, as the review list showed them. */
  lines: string[]
  /** Each moved player (roster `player_id`) and where the batch puts him, so Retry can stage
   * the same lineup again and the lock knows whom to hold. */
  moves: { player: string; to: Spot; line: string }[]
  submittedAt: string
}

export type BatchState = 'queued' | 'sending' | 'done' | 'refused' | 'stuck'

export interface BatchStatus {
  state: BatchState
  /** Why ESPN or the worker refused it, when known. */
  reason?: string
}

const REFUSED_OUTCOMES = new Set(['rejected', 'cancelled', 'expired'])

function evidenceMessage(action: ActivityAction): string | undefined {
  const message = action.evidence?.message
  if (typeof message === 'string' && message.trim()) return message
  const event = [...(action.events ?? [])].reverse().find((e) => typeof e.detail?.message === 'string')
  return event ? String(event.detail.message) : undefined
}

/** How long a submit may stay queued or sending before the page stops waiting on it. A message
 * the worker dead-lettered, or a failure it never marked permanent, would otherwise lock its
 * players for the rest of the week. */
export const STUCK_AFTER_MS = 20 * 60 * 1000
/** How long Activity may have no record of a submit before it counts as lost. */
export const MISSING_AFTER_MS = 2 * 60 * 1000

/** Where a submit stands, given when it was sent. Past the deadlines above it is stuck: the
 * locks are released and the user is told to check ESPN. `action` is null when Activity
 * answered 404 and undefined while it hasn't answered yet. */
export function trackedStatus(action: ActivityAction | null | undefined, submittedAt: string, now: number): BatchStatus {
  const status = batchStatus(action)
  if (!isActive(status)) return status
  const age = now - Date.parse(submittedAt)
  if (age > STUCK_AFTER_MS) {
    return { state: 'stuck', reason: 'No answer from ESPN after 20 minutes. Check your roster on ESPN, then dismiss this.' }
  }
  if (action === null && age > MISSING_AFTER_MS) {
    return { state: 'stuck', reason: "Activity has no record of this submit. Check your roster on ESPN, then dismiss this." }
  }
  return status
}

/**
 * Where a submit stands, read from its Activity action. Queued until the worker picks it up
 * (and while Activity hasn't recorded it yet), sending while the worker runs and ESPN
 * verifies, done once the move is verified on ESPN's roster. A permanent failure, or one that
 * needs a person to check ESPN, is refused. A transient failure is retried by the worker, so
 * it still reads as sending.
 */
export function batchStatus(action: ActivityAction | null | undefined): BatchStatus {
  if (!action) return { state: 'queued' }
  if (action.outcome === 'verified_complete') return { state: 'done' }
  const manualCheck = action.events?.some((e) => e.stage === 'manual_verification_required')
  if (REFUSED_OUTCOMES.has(action.outcome) || action.execution === 'skipped') {
    return { state: 'refused', reason: evidenceMessage(action) ?? `The move was ${action.outcome === 'unknown' ? 'skipped' : action.outcome}.` }
  }
  if (action.execution === 'failed' && (action.evidence?.permanent === true || manualCheck)) {
    return {
      state: 'refused',
      reason: evidenceMessage(action) ?? 'ESPN may or may not have applied this. Check your roster on ESPN before retrying.',
    }
  }
  if (action.execution === 'queued') return { state: 'queued' }
  return { state: 'sending' }
}

export const isActive = (status: BatchStatus) => status.state === 'queued' || status.state === 'sending'

const POLL_MS = 5000

/** Polls a submit's action while it is queued or sending, and stops once ESPN has answered or
 * the submit is stuck. */
export const pollInterval = (action: ActivityAction | null | undefined, submittedAt: string, now: number): number | false =>
  isActive(trackedStatus(action, submittedAt, now)) ? POLL_MS : false

export function submittedKey(leagueId: string, teamId: string, season: number | string, week: number | string): string {
  return `fantasy.lineup-submitted:${leagueId}:${teamId}:${season}:${week}`
}

function isBatch(value: unknown): value is SubmittedBatch {
  const batch = value as SubmittedBatch | null
  return Boolean(batch && typeof batch.trackingId === 'string' && Array.isArray(batch.lines)
    && Array.isArray(batch.moves) && typeof batch.submittedAt === 'string')
}

/** Submits survive a reload in this browser; the Activity page holds the full record. */
export function loadBatches(key: string): SubmittedBatch[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isBatch) : []
  } catch {
    return []
  }
}

export function saveBatches(key: string, batches: SubmittedBatch[]) {
  try {
    if (batches.length) window.localStorage.setItem(key, JSON.stringify(batches))
    else window.localStorage.removeItem(key)
  } catch { /* The card still works for this visit without storage. */ }
}
