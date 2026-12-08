import { describe, expect, it } from 'vitest'
import { actionStatus, botStatus, inProgress, matchesStatus, needsAttention, UNCONFIRMED_AFTER_MS } from './actionStatus'
import { actionDetail, actionTitle, botLabel } from './actionSummary'
import { activityAction, activityPage } from './activityFixtures'

const row = (id: string) => activityPage().find((a) => a.id === id)!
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
    // Retries ended without a permanent verdict: ESPN may or may not have applied it.
    [{ execution: 'failed', outcome: 'unknown' }, 'check'],
    [{ execution: 'failed', outcome: 'unknown', evidence: { permanent: true } }, 'refused'],
    [{ execution: 'submitted', outcome: 'unknown' }, 'waivers'],
    [{ kind: 'trade_submissions', execution: 'submitted', outcome: 'unknown' }, 'answer'],
  ] as const)('maps %j to %s', (fields, state) => {
    expect(actionStatus(activityAction({ ...fields, updated_at: at(60_000) }), NOW).state).toBe(state)
  })

  it('asks for an ESPN check when the worker could not tell whether ESPN applied it', () => {
    const action = activityAction({
      execution: 'failed', outcome: 'unknown',
      events: [{ id: 1, stage: 'manual_verification_required', detail: {}, created_at: at(0) }],
    })
    expect(actionStatus(action, NOW).state).toBe('check')
  })

  it("reads core's manual-check flag on list rows, which carry no timeline, before a permanent refusal", () => {
    const row = activityAction({
      kind: 'trade_responses', execution: 'failed', outcome: 'unknown', events: [],
      manual_verification_required: true, evidence: { permanent: true, message: 'Response may have been sent.' },
    })
    expect(actionStatus(row, NOW)).toEqual({ state: 'check', reason: 'Response may have been sent.' })
  })

  it.each(['queued', 'delivered', 'running'])('asks for an ESPN check when %s work goes 20 minutes without an answer', (execution) => {
    const work = (ago: number) => activityAction({ kind: 'lineup_updates', execution, outcome: 'unknown', updated_at: at(ago) })
    expect(actionStatus(work(UNCONFIRMED_AFTER_MS - 1000), NOW).state).toBe(execution === 'queued' ? 'queued' : 'sending')
    expect(actionStatus(work(UNCONFIRMED_AFTER_MS + 1000), NOW).state).toBe('check')
  })

  it('keeps a sent lineup change sending until it goes unconfirmed for 20 minutes', () => {
    const sent = (ago: number) => activityAction({ kind: 'lineup_updates', execution: 'submitted', outcome: 'unknown', updated_at: at(ago) })
    expect(actionStatus(sent(UNCONFIRMED_AFTER_MS - 1000), NOW).state).toBe('sending')
    expect(actionStatus(sent(UNCONFIRMED_AFTER_MS + 1000), NOW).state).toBe('check')
  })

  it('lets a sent waiver claim wait for waivers for days without calling it a problem', () => {
    const claim = activityAction({ execution: 'submitted', outcome: 'unknown', updated_at: at(3 * 24 * 3_600_000) })
    expect(actionStatus(claim, NOW).state).toBe('waivers')
    expect(needsAttention(actionStatus(claim, NOW))).toBe(false)
  })

  it('never says Queued or Sending to ESPN for bots that do not send to ESPN', () => {
    const bot = (execution: string) => activityAction({ kind: 'waiver_gain', execution, outcome: 'unknown', updated_at: at(60_000) })
    expect(actionStatus(bot('queued'), NOW).state).toBe('running')
    expect(actionStatus(bot('running'), NOW).state).toBe('running')
    expect(actionStatus(bot('failed'), NOW).state).toBe('failed')
    expect(actionStatus(bot('finished'), NOW).state).toBe('finished')
  })

  it('calls work core never checks against ESPN finished, not unknown', () => {
    const inbox = activityAction({ kind: 'trade_inbox', execution: 'finished', outcome: 'unknown', updated_at: at(3_600_000) })
    expect(actionStatus(inbox, NOW).state).toBe('finished')
  })

  it('labels imported runs and held claims before their raw states', () => {
    const held = row('trk_held')
    const historical = row('legacy-execution-41')
    expect(actionStatus(held, NOW).state).toBe('held')
    expect(actionStatus(historical, NOW).state).toBe('history')
  })

  it('uses the worker message as the refusal reason', () => {
    const refused = activityAction({ execution: 'skipped', outcome: 'rejected', evidence: { message: 'Roster is full.' } })
    expect(actionStatus(refused, NOW).reason).toBe('Roster is full.')
  })

  it('flags only refused, failed, unconfirmed and approval-waiting work for attention', () => {
    expect(['refused', 'check', 'approval', 'failed'].every((state) => needsAttention({ state: state as 'refused' }))).toBe(true)
    expect(['queued', 'sending', 'done', 'held', 'waivers', 'answer', 'running', 'finished', 'history']
      .some((state) => needsAttention({ state: state as 'done' }))).toBe(false)
  })

  it('reports a bot by its last run, so a failed run reads Failed', () => {
    const bot = (execution: string, outcome = 'unknown', title = 'lineup updates · 7') => botStatus({ title, execution, outcome })
    expect(bot('failed').state).toBe('failed')
    expect(bot('running').state).toBe('running')
    expect(bot('queued').state).toBe('running')
    expect(bot('submitted', 'verified_complete').state).toBe('done')
    expect(bot('skipped', 'rejected').state).toBe('refused')
    expect(bot('finished').state).toBe('finished')
    expect(bot('finished', 'unknown', 'Historical run · trade_builder').state).toBe('history')
  })

  it('uses one definition of in progress for the pill and the filter', () => {
    for (const state of ['queued', 'sending', 'held', 'waivers', 'answer', 'running', 'done', 'check'] as const) {
      expect(matchesStatus({ state }, 'progress')).toBe(inProgress({ state }))
    }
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
    const claim = row('trk_refused')
    expect(actionTitle(claim)).toBe('Claim Rico Danvers')
    expect(actionDetail(claim)).toBe('DAL · with a drop')
    expect(actionDetail(row('trk_held'))).toBe('MIA · no drop')
  })

  it('names one lineup move, and lists several', () => {
    const several = row('trk_lineup')
    const one = row('trk_ir')
    expect(actionTitle(one)).toBe('Dev Okafor to IR')
    expect(actionDetail(one)).toBe('')
    expect(actionTitle(several)).toBe('Lineup · 3 moves')
    expect(actionDetail(several)).toBe('Marcus Hale to FLEX, Jordan Avery at WR for Dev Okafor, Theo Brandt to IR')
  })

  it("replaces core's queue-name titles", () => {
    const [offer, inbox, builder, gain] = ['trk_offer', 'trk_inbox', 'legacy-execution-41', 'legacy-execution-40'].map(row)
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
