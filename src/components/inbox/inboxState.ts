import { useSyncExternalStore } from 'react'
import { ApiError } from '../../api/client'
import { retryableResponse } from '../../api/tradeResponseRetry'
import type { DraftConfig } from '../../api/types'
import type { InboxAction, InboxPublication, IncomingTrade, PublicationReceipt } from '../../api/tradeInboxTypes'
import { isScoringVersion } from '../tradeScore/tradeScoreFormat'
export function inboxScope(config: DraftConfig) {
  return `${config.league_id}:${config.team_id}:${config.season}:${config.mode}`
}
export function reviewSignature(row: IncomingTrade) {
  return JSON.stringify([
    row.review_token,
    row.espn_transaction_id,
    row.league_id,
    row.season,
    row.our_team_id,
    row.proposing_team_id,
    row.fingerprint,
    row.send_espn_ids,
    row.receive_espn_ids,
    row.comment,
    row.expiration_date,
    row.other_items,
  ])
}
export function actionReason(
  row: IncomingTrade,
  config: DraftConfig,
  week: number | undefined,
  action: InboxAction,
  now = Date.now(),
): string | null {
  if (
    row.league_id !== config.league_id ||
    row.season !== config.season ||
    row.our_team_id !== config.team_id ||
    !row.proposing_team_id ||
    row.proposing_team_id === config.team_id
  )
    return 'Offer does not match your configured league, season and team.'
  if (
    row.status !== 'open' ||
    row.parse_issues.length ||
    row.espn_type !== 'TRADE_PROPOSAL' ||
    row.espn_status !== 'PENDING' ||
    !/^[a-f0-9]{64}$/.test(row.fingerprint ?? '')
  )
    return 'Only open, parsed offers are actionable.'
  if (!/^[a-f0-9]{64}$/.test(row.review_token ?? ''))
    return 'Offer review version is unavailable. Refresh and review again.'
  const expiry = Date.parse(row.expiration_date ?? '')
  if (!Number.isFinite(expiry) || expiry <= now + 300000)
    return 'Offer is expired, has no verified expiry, or expires within five minutes.'
  const ids = [...row.send_espn_ids, ...row.receive_espn_ids]
  if (ids.some((id) => !/^-?[1-9]\d*$/.test(id)) || new Set(ids).size !== ids.length)
    return 'Player identities are invalid or duplicated.'
  if (row.publications.some((p) => p.status !== 'failed_before_publish'))
    return 'An action is queued, pending or unknown. Reconciliation is required.'
  if (row.response || (row.decision && Object.keys(row.decision).length > 0))
    return 'Worker response evidence requires reconciliation before another action.'
  if (action === 'decline') return null
  const score = row.score
  if (
    !score ||
    !isScoringVersion(score.scoring_version) ||
    score.scored_fingerprint !== row.fingerprint
  )
    return 'Score evidence for this offer is unavailable.'
  if (action === 'accept') {
    if (
      score.stale ||
      !week ||
      score.as_of_week !== week ||
      typeof score.final_score !== 'number' ||
      !Number.isFinite(score.final_score)
    )
      return 'Accept requires a current, non-stale final score.'
    if (score.exceeds_roster_limit)
      return 'Accept would exceed the roster limit; drops are not simulated.'
  } else {
    if (!week || score.as_of_week !== week)
      return 'Counter requires mappings scored for the selected current week.'
    const mapped = ids.map((id) => score.players[id]?.player_id)
    if (
      !row.send_espn_ids.length ||
      !row.receive_espn_ids.length ||
      mapped.some((id) => !id || id !== id.trim()) ||
      new Set(mapped).size !== mapped.length ||
      score.unmapped_espn_ids.length
    )
      return 'Counter unavailable: players are unmapped or mappings overlap.'
  }
  return null
}
export function outcomeCopy(row: IncomingTrade): string {
  const outcome =
    row.response?.status === 'response_unknown'
      ? 'unknown'
      : row.response?.status === 'responding'
        ? 'pending'
        : (row.decision?.outcome ?? (row.response?.status === 'rejected' ? 'rejected' : null))
  if (outcome === 'unknown')
    return 'Outcome unknown — manual verification required in Activity and ESPN. Once ESPN shows the offer unanswered, it can be retried.'
  if (outcome === 'blocked')
    return `Response blocked — closed locks: ${Array.isArray(row.decision?.closed_locks) ? row.decision.closed_locks.join(', ') : 'unavailable'}. No confirmed ESPN response.`
  if (outcome === 'rejected')
    return 'ESPN rejected the response, so it was not processed. Retry it explicitly to send it again.'
  if (row.status === 'responding' || outcome === 'pending')
    return 'Worker responding — ESPN outcome unconfirmed.'
  const confirmed: Record<string, string> = {
    accepted_pending_processing: 'Responded — accepted, pending processing in ESPN.',
    accepted: 'Responded — accepted in ESPN.',
    declined: 'Responded — declined in ESPN.',
  }
  if (typeof outcome === 'string' && confirmed[outcome]) {
    if (
      confirmed[row.status] &&
      row.status !== outcome &&
      !(row.status === 'accepted' && outcome === 'accepted_pending_processing')
    )
      return 'Conflicting worker outcomes — reconciliation required.'
    return row.status === 'accepted' ? confirmed.accepted : confirmed[outcome]
  }
  if (outcome != null)
    return `Unrecognized worker outcome ${String(outcome)} — reconciliation required.`
  if (confirmed[row.status]) return confirmed[row.status]
  if (row.response?.status === 'responded')
    return 'Worker recorded a response — confirmed outcome details unavailable. Verify in Activity.'
  const statuses: Record<string, string> = {
    open: 'Open',
    unparsed: 'Unparsed — actions unavailable',
    countered: 'Countered — recorded by worker',
    vetoed: 'Vetoed',
    expired: 'Expired',
    withdrawn: 'Withdrawn',
    closed_unknown: 'Closed with unknown outcome — manual verification required.',
  }
  return statuses[row.status] ?? `Unrecognized state ${row.status} — reconciliation required.`
}
export interface InboxAttempt {
  message: string
  transactionId?: string
  signature: string
  action: InboxAction
  comment: string | null
  priorTrackingIds: string[]
  startedAt: string
  approvedBy: string
  decisionKey?: string
  response?: PublicationReceipt
  /** Set when the request came back with an error: `failed` when the server refused it (nothing
   * was queued), `uncertain` when it may or may not have been queued. */
  outcome?: 'failed' | 'uncertain'
}
const prefix = 'fantasy-web-ui.inbox-action.'
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function attemptKey(config: DraftConfig, id: string) {
  return `${prefix}${inboxScope(config)}:${id}`
}
export function readAttempt(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return JSON.stringify({
      message: 'Cannot retain safety state. Actions are blocked.',
    })
  }
}
export function saveAttempt(key: string, value: InboxAttempt | null) {
  if (value) sessionStorage.setItem(key, JSON.stringify(value))
  else sessionStorage.removeItem(key)
  listeners.forEach((fn) => fn())
}
export function recordAttempt(key: string, value: InboxAttempt | null) {
  try {
    saveAttempt(key, value)
  } catch {
    /* Keep the durable pre-request uncertainty marker if storage stops accepting updates. */
  }
}
function parseAttempt(raw: string): InboxAttempt {
  const unknown = { message: 'Stored outcome is unknown. Reconciliation required.' } as InboxAttempt
  try {
    const value = JSON.parse(raw) as Partial<InboxAttempt> | null
    if (!value || typeof value !== 'object' || typeof value.message !== 'string') return unknown
    if (
      value.decisionKey &&
      (!Array.isArray(value.priorTrackingIds) ||
        typeof value.signature !== 'string' ||
        typeof value.startedAt !== 'string')
    )
      return unknown
    return value as InboxAttempt
  } catch {
    return unknown
  }
}
export function useAttempt(key: string): InboxAttempt | null {
  const raw = useSyncExternalStore(subscribe, () => readAttempt(key))
  return raw ? parseAttempt(raw) : null
}
export function retryProven(attempt: InboxAttempt, row: IncomingTrade): boolean {
  if (
    !attempt.decisionKey ||
    attempt.response ||
    attempt.action === 'counter' ||
    attempt.signature !== reviewSignature(row)
  )
    return false
  return (
    row.publications.some(
      (p) =>
        p.status === 'failed_before_publish' &&
        p.kind === 'decision' &&
        p.action === attempt.action &&
        p.fingerprint === row.fingerprint &&
        p.decision_key === attempt.decisionKey &&
        p.approved_by === attempt.approvedBy &&
        !attempt.priorTrackingIds.includes(p.tracking_id) &&
        Date.parse(p.approved_at) >= Date.parse(attempt.startedAt),
    ) && row.publications.every((p) => p.status === 'failed_before_publish')
  )
}
export async function decisionKey(row: IncomingTrade, action: InboxAction, comment: string | null) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      'trade-response-v1',
      row.league_id,
      String(row.season),
      row.our_team_id,
      row.espn_transaction_id,
      action,
      row.fingerprint,
      comment?.trim() || null,
    ]),
  )
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const subscribeAttempts = subscribe
export function snapshotAttempts(scope: string) {
  try {
    const start = `${prefix}${scope}:`
    return JSON.stringify(
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith(start))
        .sort()
        .map((key) => {
          const value = parseAttempt(sessionStorage.getItem(key) ?? 'null')
          return [key.slice(start.length), value]
        }),
    )
  } catch {
    return '[]'
  }
}

export function retryReason(
  row: IncomingTrade,
  config: DraftConfig,
  week: number | undefined,
): string | null {
  const kind = retryableResponse(row.response)
  if (!kind || (row.response?.action !== 'accept' && row.response?.action !== 'decline'))
    return 'No retryable worker response.'
  if (
    (kind === 'rejected' && row.status !== 'open') ||
    (kind === 'unknown' && row.status !== 'responding')
  )
    return 'Worker response does not match the current offer state.'
  if (
    row.publications.some(
      (p) =>
        p.status !== 'failed_before_publish' &&
        (p.status === 'pending' ||
          p.kind !== 'decision' ||
          p.decision_key !== row.response?.decision_key ||
          p.retry_of === row.response?.id),
    )
  )
    return 'A publication is pending, queued for this retry, or requires reconciliation.'
  return actionReason(
    { ...row, status: 'open', publications: [], decision: null, response: null },
    config,
    week,
    row.response.action,
  )
}

export function reviewConflict(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 409 &&
    err.message.startsWith('The offer changed since it was reviewed')
  )
}

/** A decision is queued and the worker has not reported an ESPN outcome. */
export const DECISION_QUEUED = 'Queued, not sent to ESPN yet. To act on this offer now, respond in ESPN directly.'

/** Where a response this browser sent stands: queued (the server took it), retryable (proven to
 * have failed before publication), failed (refused, nothing queued) or uncertain (no answer). */
export type AttemptKind = 'queued' | 'retryable' | 'failed' | 'uncertain'
export function attemptKind(attempt: InboxAttempt, row?: IncomingTrade): AttemptKind {
  if (row && retryProven(attempt, row)) return 'retryable'
  if (attempt.response) return 'queued'
  if (
    row &&
    attempt.decisionKey &&
    row.publications.some(
      (p) => p.kind === 'decision' && p.status === 'queued' && p.decision_key === attempt.decisionKey,
    )
  )
    return 'queued'
  return attempt.outcome === 'failed' ? 'failed' : 'uncertain'
}

/** What a response this browser sent says now: the worker's outcome when it has one, then a
 * matching queued decision, then the message stored with the attempt. */
export function attemptStatus(row: IncomingTrade, attempt: InboxAttempt): string {
  if (retryProven(attempt, row)) return 'Failed before publication — review the same request again to retry.'
  const workerCopy = outcomeCopy(row)
  if (workerCopy !== 'Open') return workerCopy
  const matchedQueue =
    attempt.decisionKey &&
    row.publications.some(
      (p) => p.kind === 'decision' && p.status === 'queued' && p.decision_key === attempt.decisionKey,
    )
  return matchedQueue ? DECISION_QUEUED : attempt.message
}

/** One line per publication the worker recorded for the offer. */
export function publicationCopy(p: InboxPublication): string {
  if (p.status === 'queued')
    return p.kind === 'counter'
      ? 'Negotiation queued. No counter is sent to ESPN.'
      : 'Decision queued, not sent to ESPN yet. To act on this offer now, respond in ESPN directly.'
  if (p.status === 'pending') return 'Sending or outcome unknown. Do not respond again.'
  return 'Failed before it was sent. Review it again to retry.'
}
