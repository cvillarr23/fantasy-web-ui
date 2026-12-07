import type { ActivityAction, LlmSession } from '../../api/dashboard'

const MINUTE = 60_000
/** A time this many minutes before the story or test runs, so day groups stay "Today". */
export const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()

export function activityAction(overrides: Partial<ActivityAction> = {}): ActivityAction {
  return {
    id: 'trk_claim',
    title: 'waiver actions · Rico Danvers',
    kind: 'waiver_actions',
    execution: 'submitted',
    outcome: 'verified_complete',
    created_at: ago(30),
    updated_at: ago(30),
    attempts: 1,
    unread: false,
    payload: { name: 'Rico Danvers', team: 'DAL', player_id: '4361', drop_player_id: '3912' },
    evidence: {},
    events: [],
    sessions: [],
    ...overrides,
  }
}

const lineup = (swaps: Record<string, unknown>[]) => ({ team_id: '7', optimized_swaps: swaps })

/** One page of submissions, shaped like core's list rows: three that need attention, work in progress, a held claim,
 * finished work and imported historical runs. */
export function activityPage(): ActivityAction[] {
  const rows = [
    activityAction({
      id: 'trk_refused', execution: 'skipped', outcome: 'rejected', unread: true, updated_at: ago(10), created_at: ago(12),
      evidence: { message: "ESPN refused the claim: roster is full after Tuesday's lineup move." },
    }),
    activityAction({
      id: 'trk_lineup', kind: 'lineup_updates', title: 'lineup updates · 7', execution: 'submitted', outcome: 'unknown',
      attempts: 3, unread: true, updated_at: ago(62), created_at: ago(64),
      payload: lineup([
        { kind: 'move', player_name: 'Marcus Hale', slot: 'FLEX' },
        { kind: 'swap', add_player_name: 'Jordan Avery', drop_player_name: 'Dev Okafor', slot: 'WR2' },
        { kind: 'ir', player_name: 'Theo Brandt', slot: 'IR' },
      ]),
    }),
    // A list row as core sends it: no timeline, only the manual-check flag. The worker marked
    // it permanent, but ESPN may still have applied it.
    activityAction({
      id: 'trk_response', kind: 'trade_responses', title: 'trade responses · Background task', execution: 'failed', outcome: 'unknown',
      updated_at: ago(40), created_at: ago(41), manual_verification_required: true, events: [],
      payload: { action: 'accept', espn_transaction_id: '41207' },
      evidence: { permanent: true, message: 'ESPN timed out after the accept was sent.' },
    }),
    activityAction({
      id: 'trk_offer', kind: 'trade_submissions', title: 'trade submissions · Background task', execution: 'running', outcome: 'unknown',
      updated_at: ago(4), created_at: ago(5),
      payload: { to_team_id: '3', incoming_player_ids: ['1'], outgoing_player_ids: ['2', '3'] },
    }),
    activityAction({
      id: 'trk_held', title: 'waiver actions · Joel Imari', execution: 'queued', outcome: 'unknown', unread: true, attempts: 0,
      updated_at: ago(90), created_at: ago(90),
      payload: { name: 'Joel Imari', team: 'MIA', player_id: '5012', after_tracking_id: 'trk_ir' },
      events: [{ id: 1, stage: 'held_for_dependency', detail: { depends_on: 'trk_ir' }, created_at: ago(90) }],
    }),
    activityAction({
      id: 'trk_ir', kind: 'lineup_updates', title: 'lineup updates · 7', updated_at: ago(91), created_at: ago(92),
      payload: lineup([{ kind: 'ir', player_name: 'Dev Okafor', slot: 'IR' }]),
      evidence: { items: [{ player: '3044', kind: 'ir', confirmed: true }], source: 'ESPN current roster' },
    }),
    activityAction({
      id: 'trk_inbox', kind: 'trade_inbox', title: 'trade inbox · Background task', execution: 'finished', outcome: 'unknown',
      updated_at: ago(26 * 60), created_at: ago(26 * 60), payload: {},
    }),
    activityAction({
      id: 'legacy-execution-41', kind: 'trade_builder', title: 'Historical run · trade_builder', execution: 'finished', outcome: 'unknown',
      updated_at: ago(9 * 24 * 60), created_at: ago(9 * 24 * 60),
      payload: { historical: true, recorded_status: 'success', player_name: null, note: 'Completion evidence was not captured for this historical record.' },
    }),
    activityAction({
      id: 'legacy-execution-40', kind: 'waiver_gain', title: 'Historical run · waiver_gain', execution: 'failed', outcome: 'unknown',
      updated_at: ago(10 * 24 * 60), created_at: ago(10 * 24 * 60),
      payload: { historical: true, recorded_status: 'failure', player_name: 'Marcus Hale' },
    }),
  ]
  // Core lists newest submissions first.
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/** What core's attention list returns for that page: failures, unconfirmed work older than
 * five minutes and the imported runs. */
export const attentionPage = () =>
  activityPage().filter((a) => a.execution === 'failed' || a.outcome === 'unknown' || ['rejected'].includes(a.outcome))

export const activityBots = () => ({
  items: [
    { kind: 'lineup_updates', title: 'lineup updates · 7', execution: 'submitted', outcome: 'unknown', updated_at: ago(62), active_count: 0 },
    { kind: 'waiver_actions', title: 'waiver actions · Rico Danvers', execution: 'skipped', outcome: 'rejected', updated_at: ago(10), active_count: 1 },
    { kind: 'trade_submissions', title: 'trade submissions · Background task', execution: 'running', outcome: 'unknown', updated_at: ago(4), active_count: 1 },
    { kind: 'trade_inbox', title: 'trade inbox · Background task', execution: 'finished', outcome: 'unknown', updated_at: ago(26 * 60), active_count: 0 },
    { kind: 'trade_builder', title: 'Historical run · trade_builder', execution: 'finished', outcome: 'unknown', updated_at: ago(9 * 24 * 60), active_count: 0 },
  ],
})

export const activitySessions = (): { items: LlmSession[] } => ({
  items: [
    { id: 'ses_1', title: 'Why did the waiver claim for Rico Danvers fail?', status: 'finished', updated_at: ago(8) },
    { id: 'ses_2', title: 'Week 14 lineup suggestions', status: 'running', updated_at: ago(2) },
  ],
})

/** The lineup submission that went unconfirmed, as its detail page reads it. */
export const unconfirmedDetail = () => activityAction({
  ...activityPage().find((a) => a.id === 'trk_lineup')!,
  evidence: {
    items: [{ player: '4040', kind: 'move', confirmed: false }],
    source: 'ESPN current roster',
    message: 'Roster did not match after submit.',
  },
  events: [
    { id: 1, stage: 'queued', detail: {}, created_at: ago(64) },
    { id: 2, stage: 'delivered', detail: {}, created_at: ago(63) },
    { id: 3, stage: 'status_checked', detail: { items: [{ player: '4040', confirmed: false }] }, created_at: ago(62) },
  ],
  sessions: [{ id: 'ses_2', title: 'Week 14 lineup suggestions', status: 'finished' }],
})
