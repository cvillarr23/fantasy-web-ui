import { describe, expect, it } from 'vitest'
import { actionStatus, matchesStatus, needsAttention, UNCONFIRMED_AFTER_MS } from './actionStatus'
import { actionDetail, actionTitle, botLabel } from './actionSummary'
import { activityAction, activityPage } from './activityFixtures'

const NOW = Date.parse('2026-12-07T20:00:00Z')
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString()

describe('actionStatus', () => {
  it.each([
    [{ outcome: 'verified_complete' }, 'done'],
    [{ execution: 'queued', outcome: 'unknown' }, 'queued'],
    [{ execution: 'delivered', outcome: 'unknown' }, 'sending'],
    [{ execution: 'running', outcome: 'unknown' }, 'sending'],
    [{ execution: 'skipped', outcome: 'rejected' }, 'refused'],
    [{ execution: 'skipped', outcome: 'cancelled' }, 'refused'],
    [{ execution: 'skipped', outcome: 'unknown' }, 'refused'],
    [{ execution: 'submitted', outcome: 'awaiting_approval' }, 'approval'],
    // The worker retries a short failure on its own.
    [{ execution: 'failed', outcome: 'unknown' }, 'sending'],
    [{ execution: 'failed', outcome: 'unknown', evidence: { permanent: true } }, 'refused'],
  ] as const)('maps %j to %s', (fields, state) => {
    expect(actionStatus(activityAction({ ...fields, updated_at: at(60_000) }), NOW).state).toBe(state)
  })

  it('asks for an ESPN check when the worker could not tell whether ESPN applied it', () => {
    const action = activityAction({
      execution: 'failed', outcome: 'unknown',
      events: [{ id: 1, stage: 'manual_verification_required', detail: {}, created_at: at(0) }],
    })
    expect(actionStatus(action, NOW)).toEqual({
      state: 'check', reason: 'ESPN may or may not have applied this. Check your roster on ESPN before retrying.',
    })
  })

  it('keeps a sent change sending until it goes unconfirmed for 20 minutes', () => {
    const sent = (ago: number) => activityAction({ execution: 'submitted', outcome: 'unknown', updated_at: at(ago) })
    expect(actionStatus(sent(UNCONFIRMED_AFTER_MS - 1000), NOW).state).toBe('sending')
    expect(actionStatus(sent(UNCONFIRMED_AFTER_MS + 1000), NOW).state).toBe('check')
  })

  it('calls work core never checks against ESPN finished, not unknown', () => {
    const inbox = activityAction({ kind: 'trade_inbox', execution: 'finished', outcome: 'unknown', updated_at: at(3_600_000) })
    expect(actionStatus(inbox, NOW).state).toBe('finished')
  })

  it('labels imported runs and held claims before their raw states', () => {
    const [, , , held, , , historical] = activityPage()
    expect(actionStatus(held, NOW).state).toBe('held')
    expect(actionStatus(historical, NOW).state).toBe('history')
  })

  it('uses the worker message as the refusal reason', () => {
    const refused = activityAction({ execution: 'skipped', outcome: 'rejected', evidence: { message: 'Roster is full.' } })
    expect(actionStatus(refused, NOW).reason).toBe('Roster is full.')
  })

  it('flags only refused, unconfirmed and approval-waiting work for attention', () => {
    expect(['refused', 'check', 'approval'].every((state) => needsAttention({ state: state as 'refused' }))).toBe(true)
    expect(['queued', 'sending', 'done', 'held', 'finished', 'history'].some((state) => needsAttention({ state: state as 'done' }))).toBe(false)
  })

  it('groups queued, sending and held work as in progress', () => {
    expect(matchesStatus({ state: 'held' }, 'progress')).toBe(true)
    expect(matchesStatus({ state: 'finished' }, 'done')).toBe(true)
    expect(matchesStatus({ state: 'done' }, 'refused')).toBe(false)
  })
})

describe('actionSummary', () => {
  it('names bots the way people know them, with a readable fallback', () => {
    expect(botLabel('waiver_actions')).toBe('Waivers')
    expect(botLabel('trade_inbox')).toBe('Trade inbox')
    expect(botLabel('weekly_recap')).toBe('Weekly recap')
  })

  it('describes a waiver claim from its payload', () => {
    const claim = activityPage()[0]
    expect(actionTitle(claim)).toBe('Claim Rico Danvers')
    expect(actionDetail(claim)).toBe('DAL · with a drop')
  })

  it('names one lineup move, and lists several', () => {
    const [, several, , , one] = activityPage()
    expect(actionTitle(one)).toBe('Dev Okafor to IR')
    expect(actionDetail(one)).toBe('')
    expect(actionTitle(several)).toBe('Lineup · 3 moves')
    expect(actionDetail(several)).toBe('Marcus Hale to FLEX, Jordan Avery at WR for Dev Okafor, Theo Brandt to IR')
  })

  it("replaces core's queue-name titles", () => {
    const [, , offer, , , inbox, builder, gain] = activityPage()
    expect(actionTitle(offer)).toBe('Trade offer')
    expect(actionDetail(offer)).toBe('You receive 1 player, send 2 players')
    expect(actionTitle(inbox)).toBe('Trade inbox')
    expect(actionTitle(builder)).toBe('Trade builder')
    expect(actionDetail(builder)).toBe('Recorded: success')
    expect(actionTitle(gain)).toBe('Waiver gain · Marcus Hale')
  })

  it('keeps the useful part of an unknown bot title', () => {
    const recap = activityAction({ kind: 'weekly_recap', title: 'weekly recap · Week 14', payload: {} })
    expect(actionTitle(recap)).toBe('Weekly recap · Week 14')
  })
})
