import type { IncomingTrade } from '../../api/tradeInboxTypes'

const HOUR = 3_600_000

/** A response was queued, is being sent, or left evidence that still needs reconciling.
 * `hasAttempt` is this browser's own record of a response it sent for the offer. */
export function responseInProgress(row: IncomingTrade, hasAttempt = false): boolean {
  return (
    hasAttempt ||
    row.status === 'responding' ||
    Boolean(row.response) ||
    Boolean(row.decision && Object.keys(row.decision).length > 0) ||
    row.publications.some((p) => p.status !== 'failed_before_publish')
  )
}

export interface InboxCounts {
  fresh: number
  awaiting: number
  inProgress: number
  expiresToday: number
}

/** The PageHeader pills. Only open offers count as new, awaiting or expiring. */
export function inboxCounts(rows: IncomingTrade[], attemptIds: ReadonlySet<string>, now: number): InboxCounts {
  const counts: InboxCounts = { fresh: 0, awaiting: 0, inProgress: 0, expiresToday: 0 }
  const endOfDay = new Date(now)
  endOfDay.setHours(23, 59, 59, 999)
  for (const row of rows) {
    const busy = responseInProgress(row, attemptIds.has(row.espn_transaction_id))
    if (busy) counts.inProgress += 1
    if (row.status !== 'open') continue
    if ((row.triage?.state ?? 'new') === 'new') counts.fresh += 1
    if (!busy) counts.awaiting += 1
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

/** The offer's state pill: open offers are teal, anything waiting on a response is yellow. */
export function statusPill(row: IncomingTrade, hasAttempt = false): { label: string; color: string } {
  if (responseInProgress(row, hasAttempt) && (row.status === 'open' || row.status === 'responding'))
    return { label: 'Response queued', color: 'yellow' }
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
