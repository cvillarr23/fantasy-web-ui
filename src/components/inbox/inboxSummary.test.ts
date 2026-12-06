import { expect, it } from 'vitest'
import { expiryLabel, inboxCounts, otherItemsText, statusPill } from './inboxSummary'
import { config, offer } from './inboxFixtures'

const NOW = new Date(2026, 9, 7, 9, 0).getTime()
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString()

const WEEK = 5
const live = (id: string, extra: Partial<typeof offer> = {}) => ({ ...offer, espn_transaction_id: id, expiration_date: at(40), ...extra })

it('counts new, awaiting, in-progress and expiring offers', () => {
  const rows = [
    live('1', { expiration_date: at(5) }),
    live('2', { triage: { state: 'seen' as const } }),
    live('3'),
    live('4', { status: 'responding', expiration_date: at(5) }),
    live('5', { status: 'expired', expiration_date: at(-1) }),
  ]
  expect(inboxCounts(rows, new Map([['3', 'queued' as const]]), config, WEEK, NOW))
    .toEqual({ fresh: 2, awaiting: 2, inProgress: 2, expiresToday: 1 })
})

it('counts a queued publication as in progress, not awaiting', () => {
  const queued = live('1', { publications: [{ kind: 'decision' as const, status: 'queued' as const, tracking_id: 't', approved_by: 'M', approved_at: at(0), fingerprint: 'a' }] })
  expect(inboxCounts([queued], new Map(), config, WEEK, NOW)).toMatchObject({ awaiting: 0, inProgress: 1 })
  expect(statusPill(queued)).toEqual({ label: 'Response queued', color: 'yellow' })
})

it('awaits a response only where Decline is available', () => {
  const rows = [
    live('1'),
    live('2', { expiration_date: at(0.05) }), // inside the five-minute gate
    live('3', { our_team_id: '9' }), // another team's offer
    live('4', { status: 'unparsed' }),
  ]
  expect(inboxCounts(rows, new Map(), config, WEEK, NOW).awaiting).toBe(1)
  expect(inboxCounts([live('1')], new Map([['1', 'failed' as const]]), config, WEEK, NOW))
    .toMatchObject({ awaiting: 0, inProgress: 0 })
  expect(inboxCounts([live('1')], new Map([['1', 'retryable' as const]]), config, WEEK, NOW).awaiting).toBe(1)
})

it('expires today only before local midnight', () => {
  const late = new Date(2026, 9, 7, 23, 30).getTime()
  const rows = [
    live('1', { expiration_date: new Date(2026, 9, 7, 23, 59).toISOString() }),
    live('2', { expiration_date: new Date(2026, 9, 8, 0, 1).toISOString() }),
  ]
  expect(inboxCounts(rows, new Map(), config, WEEK, late).expiresToday).toBe(1)
})

it('never counts past offers as in progress', () => {
  const past = [
    live('1', { status: 'accepted', decision: { outcome: 'accepted' }, response: { id: 1, status: 'responded', action: 'accept', decision_key: null } }),
    live('2', { status: 'declined', publications: [{ kind: 'decision' as const, status: 'queued' as const, tracking_id: 't', approved_by: 'M', approved_at: at(0), fingerprint: 'a' }] }),
  ]
  expect(inboxCounts(past, new Map([['1', 'queued' as const]]), config, WEEK, NOW))
    .toEqual({ fresh: 0, awaiting: 0, inProgress: 0, expiresToday: 0 })
  expect(statusPill(past[0], 'queued')).toEqual({ label: 'Accepted', color: 'gray' })
})

it('labels a refused or uncertain response on an open offer', () => {
  expect(statusPill(offer, 'failed')).toEqual({ label: 'Response not sent', color: 'red' })
  expect(statusPill(offer, 'uncertain')).toEqual({ label: 'Outcome unknown', color: 'yellow' })
})

it('labels time left, warning under a day', () => {
  expect(expiryLabel(at(18.5), NOW)).toEqual({ text: 'Expires in 18h', warn: true })
  expect(expiryLabel(at(0.5), NOW)).toEqual({ text: 'Expires in 30m', warn: true })
  expect(expiryLabel(at(52), NOW)).toEqual({ text: 'Expires in 2d 4h', warn: false })
  expect(expiryLabel(at(-1), NOW).text).toBe('Expired, waiting for the next check')
  expect(expiryLabel(null, NOW)).toEqual({ text: 'Expiry unavailable', warn: false })
})

it('shows closed offers by their outcome', () => {
  expect(statusPill(offer)).toEqual({ label: 'Open', color: 'teal' })
  expect(statusPill({ ...offer, status: 'declined' })).toEqual({ label: 'Declined', color: 'gray' })
  expect(statusPill({ ...offer, status: 'closed_unknown' }).color).toBe('yellow')
})

it('describes non-player items without raw JSON', () => {
  expect(otherItemsText([{ draft_pick: 2 }, { type: 'FAAB', amount: 10 }])).toBe('draft pick 2; type FAAB, amount 10')
})
