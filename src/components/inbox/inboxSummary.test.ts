import { expect, it } from 'vitest'
import { expiryLabel, inboxCounts, otherItemsText, statusPill } from './inboxSummary'
import { offer } from './inboxFixtures'

const NOW = new Date(2026, 9, 7, 9, 0).getTime()
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString()

it('counts new, awaiting, in-progress and expiring offers', () => {
  const rows = [
    { ...offer, espn_transaction_id: '1', expiration_date: at(5) },
    { ...offer, espn_transaction_id: '2', triage: { state: 'seen' as const }, expiration_date: at(40) },
    { ...offer, espn_transaction_id: '3', expiration_date: at(40) },
    { ...offer, espn_transaction_id: '4', status: 'responding', expiration_date: at(5) },
    { ...offer, espn_transaction_id: '5', status: 'expired', expiration_date: at(-1) },
  ]
  expect(inboxCounts(rows, new Set(['3']), NOW)).toEqual({ fresh: 2, awaiting: 2, inProgress: 2, expiresToday: 1 })
})

it('counts a queued publication as in progress, not awaiting', () => {
  const queued = { ...offer, publications: [{ kind: 'decision' as const, status: 'queued' as const, tracking_id: 't', approved_by: 'M', approved_at: at(0), fingerprint: 'a' }] }
  expect(inboxCounts([queued], new Set(), NOW)).toMatchObject({ awaiting: 0, inProgress: 1 })
  expect(statusPill(queued)).toEqual({ label: 'Response queued', color: 'yellow' })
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
