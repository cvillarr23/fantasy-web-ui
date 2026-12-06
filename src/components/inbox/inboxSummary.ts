import type { DraftConfig } from '../../api/types'
import type { IncomingTrade } from '../../api/tradeInboxTypes'
import { actionReason, type AttemptKind } from './inboxState'

const HOUR = 3_600_000

/** Statuses where an offer can still be answered, or is being answered. Finished offers shown
 * with "Include past offers" never count as in progress. */
export const isLive = (row: IncomingTrade) => row.status === 'open' || row.status === 'responding'

/** The worker's own evidence that a response was queued, is being sent, or needs reconciling. */
export function responseInProgress(row: IncomingTrade): boolean {
  return (
    isLive(row) &&
    (row.status === 'responding' ||
      Boolean(row.response) ||
      Boolean(row.decision && Object.keys(row.decision).length > 0) ||
      row.publications.some((p) => p.status !== 'failed_before_publish'))
  )
}

/** Whether an offer has a response in flight, from the worker or from this browser's attempt. */
export function inProgress(row: IncomingTrade, kind: AttemptKind | null): boolean {
  return isLive(row) && (kind === 'queued' || kind === 'uncertain' || responseInProgress(row))
}

export interface InboxCounts {
  fresh: number
  awaiting: number
  inProgress: number
  expiresToday: number
}

/** The PageHeader pills. `kinds` holds this browser's attempts by ESPN offer id. Awaiting counts
 * only offers you could decline right now: Decline has the fewest requirements, so an offer that
 * fails them (expired, inside the five-minute gate, another team's) has nothing to respond with. */
export function inboxCounts(
  rows: IncomingTrade[],
  kinds: ReadonlyMap<string, AttemptKind>,
  config: DraftConfig,
  week: number | undefined,
  now: number,
): InboxCounts {
  const counts: InboxCounts = { fresh: 0, awaiting: 0, inProgress: 0, expiresToday: 0 }
  const endOfDay = new Date(now)
  endOfDay.setHours(23, 59, 59, 999)
  for (const row of rows) {
    const kind = kinds.get(row.espn_transaction_id) ?? null
    if (inProgress(row, kind)) counts.inProgress += 1
    if (row.status !== 'open') continue
    if ((row.triage?.state ?? 'new') === 'new') counts.fresh += 1
    if ((kind === null || kind === 'retryable') && actionReason(row, config, week, 'decline', now) === null)
      counts.awaiting += 1
    const expires = Date.parse(row.expiration_date ?? '')
    if (Number.isFinite(expires) && expires > now && expires <= endOfDay.getTime()) counts.expiresToday += 1
  }
  return counts
}

/** Time left on an offer. Under a day reads as a warning. */
export function expiryLabel(date: string | null, now: number): { text: string; warn: boolean } {
  const expires = Date.parse(date ?? '')
  if (!Number.isFinite(expires)) return { text: 'Expiry unavailable', warn: false }
  const left = expires - now
  // The worker closes expired offers at its next check, so the row can outlive its expiry.
  if (left <= 0) return { text: 'Expired, waiting for the next check', warn: true }
  if (left < HOUR) return { text: `Expires in ${Math.max(1, Math.floor(left / 60_000))}m`, warn: true }
  if (left < 24 * HOUR) return { text: `Expires in ${Math.floor(left / HOUR)}h`, warn: true }
  const hours = Math.floor(left / HOUR)
  return { text: `Expires in ${Math.floor(hours / 24)}d ${hours % 24}h`, warn: false }
}

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  responding: 'Response queued',
  accepted: 'Accepted',
  accepted_pending_processing: 'Accepted',
  declined: 'Declined',
  countered: 'Countered',
  vetoed: 'Vetoed',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
  unparsed: 'Unreadable',
  closed_unknown: 'Outcome unknown',
}

/** The offer's state pill: open offers are teal, a queued response yellow, a refused one red. */
export function statusPill(row: IncomingTrade, kind: AttemptKind | null = null): { label: string; color: string } {
  if (isLive(row)) {
    if (kind === 'failed') return { label: 'Response not sent', color: 'red' }
    if (kind === 'uncertain' || row.publications.some((p) => p.status === 'pending'))
      return { label: 'Outcome unknown', color: 'yellow' }
    if (inProgress(row, kind)) return { label: 'Response queued', color: 'yellow' }
  }
  if (row.status === 'open') return { label: 'Open', color: 'teal' }
  const label = STATUS_LABELS[row.status] ?? row.status.replaceAll('_', ' ')
  return { label, color: row.status === 'closed_unknown' || row.status === 'unparsed' ? 'yellow' : 'gray' }
}

/** Draft picks, FAAB and similar non-player items, as readable text rather than raw JSON. */
export function otherItemsText(items: Record<string, unknown>[]): string {
  return items
    .map((item) =>
      Object.entries(item)
        .map(([key, value]) => `${key.replaceAll('_', ' ').toLowerCase()} ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
        .join(', '),
    )
    .join('; ')
}

/** Short local date and time, such as "Tue 9:14 AM". */
export function shortTime(value: string | null | undefined): string | null {
  const date = new Date(value ?? '')
  if (!Number.isFinite(date.getTime())) return null
  return date.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
}
