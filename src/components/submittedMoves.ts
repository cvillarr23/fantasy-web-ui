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

export type BatchState = 'queued' | 'sending' | 'done' | 'refused'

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

/** Polls a submit's action while it is queued or sending, and stops once ESPN has answered. */
export const pollInterval = (action: ActivityAction | null | undefined): number | false =>
  isActive(batchStatus(action)) ? POLL_MS : false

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
