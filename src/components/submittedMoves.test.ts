import { afterEach, describe, expect, it } from 'vitest'
import type { ActivityAction } from '../api/dashboard'
import {
  batchStatus, isActive, loadBatches, pollInterval, saveBatches, submittedKey, trackedStatus, type SubmittedBatch,
} from './submittedMoves'

const action = (over: Partial<ActivityAction>): ActivityAction => ({
  id: 'lineup-1', title: 'lineup updates', kind: 'lineup_updates', execution: 'queued', outcome: 'unknown',
  created_at: '', updated_at: '', attempts: 0, unread: false, payload: {}, evidence: {}, ...over,
})

describe('batchStatus', () => {
  it('reads a submit Activity hasn\'t recorded yet as queued', () => {
    expect(batchStatus(null)).toEqual({ state: 'queued' })
    expect(batchStatus(action({ execution: 'queued' }))).toEqual({ state: 'queued' })
  })

  it('reads the worker running, ESPN processing, and a transient failure as sending', () => {
    expect(batchStatus(action({ execution: 'delivered' })).state).toBe('sending')
    expect(batchStatus(action({ execution: 'running' })).state).toBe('sending')
    expect(batchStatus(action({ execution: 'submitted', outcome: 'awaiting_processing' })).state).toBe('sending')
    expect(batchStatus(action({ execution: 'failed', evidence: { message: 'timeout', permanent: false } })).state).toBe('sending')
  })

  it('reads a move verified on ESPN as done', () => {
    expect(batchStatus(action({ execution: 'submitted', outcome: 'verified_complete' }))).toEqual({ state: 'done' })
  })

  it('reads a permanent failure as refused, with the worker\'s reason', () => {
    expect(batchStatus(action({
      execution: 'failed', evidence: { message: 'Swap #1: player 12 is locked by ESPN', permanent: true },
    }))).toEqual({ state: 'refused', reason: 'Swap #1: player 12 is locked by ESPN' })
  })

  it('reads a failure that needs a manual check as refused', () => {
    const status = batchStatus(action({
      execution: 'failed', events: [{ id: 1, stage: 'manual_verification_required', detail: {}, created_at: '' }],
    }))
    expect(status.state).toBe('refused')
    expect(status.reason).toMatch(/Check your roster on ESPN/)
  })

  it('reads a rejected, cancelled or expired move as refused', () => {
    for (const outcome of ['rejected', 'cancelled', 'expired']) {
      expect(batchStatus(action({ execution: 'skipped', outcome })).state).toBe('refused')
    }
  })
})

describe('trackedStatus and pollInterval', () => {
  const sent = '2026-12-01T12:00:00Z'
  const at = (minutes: number) => Date.parse(sent) + minutes * 60_000

  it('polls while queued or sending and stops once ESPN has answered', () => {
    expect(pollInterval(undefined, sent, at(1))).toBe(5000)
    expect(pollInterval(action({ execution: 'running' }), sent, at(1))).toBe(5000)
    expect(pollInterval(action({ execution: 'submitted', outcome: 'verified_complete' }), sent, at(1))).toBe(false)
    expect(pollInterval(action({ execution: 'failed', evidence: { permanent: true } }), sent, at(1))).toBe(false)
  })

  it('gives up on a submit with no answer after 20 minutes, releasing its locks', () => {
    // A failure the worker never marked permanent stays "sending" until then.
    const stalled = action({ execution: 'failed', evidence: { message: 'timeout', permanent: false } })
    expect(trackedStatus(stalled, sent, at(19)).state).toBe('sending')
    const status = trackedStatus(stalled, sent, at(21))
    expect(status.state).toBe('stuck')
    expect(isActive(status)).toBe(false)
    expect(pollInterval(stalled, sent, at(21))).toBe(false)
  })

  it('treats a submit Activity still has no record of after 2 minutes as stuck', () => {
    expect(trackedStatus(null, sent, at(1)).state).toBe('queued')
    expect(trackedStatus(null, sent, at(3))).toEqual({
      state: 'stuck', reason: 'Activity has no record of this submit. Check your roster on ESPN, then dismiss this.',
    })
    // Not answered yet is not the same as not found.
    expect(trackedStatus(undefined, sent, at(3)).state).toBe('queued')
  })

  it('keeps an answered submit\'s status however old it is', () => {
    expect(trackedStatus(action({ outcome: 'verified_complete' }), sent, at(60)).state).toBe('done')
  })
})

describe('loadBatches and saveBatches', () => {
  afterEach(() => localStorage.clear())
  const key = submittedKey('1', '7', 2026, 9)
  const batch: SubmittedBatch = {
    trackingId: 't1', lines: ['Bench A'], moves: [{ player: 'a', to: { zone: 'bench' }, line: 'Bench A' }], submittedAt: '2026-12-01T12:00:00Z',
  }

  it('keeps submits per week and drops anything unreadable', () => {
    saveBatches(key, [batch])
    expect(loadBatches(key)).toEqual([batch])
    expect(loadBatches(submittedKey('1', '7', 2026, 10))).toEqual([])
    localStorage.setItem(key, JSON.stringify([batch, { trackingId: 3 }]))
    expect(loadBatches(key)).toEqual([batch])
    localStorage.setItem(key, '{not json')
    expect(loadBatches(key)).toEqual([])
  })

  it('removes the entry when the last submit is dismissed', () => {
    saveBatches(key, [batch])
    saveBatches(key, [])
    expect(localStorage.getItem(key)).toBeNull()
  })
})
