import type { IncomingTrade, InboxScore, NegotiationThread } from '../../api/tradeInboxTypes'
import type { LeagueTradeContext, TradeContextPlayer } from '../../api/types'
import { tradeContextFixture } from '../league/fixtures'

// Offers to our team (id 7) from the synthetic league in the Standings and Scoreboard fixtures,
// so team names and logos line up. Names and players are examples only.
const HOUR = 3_600_000
export const INBOX_WEEK = 7

type Player = [espnId: string, name: string, position: string, nflTeam: string]
const players: Player[] = [
  ['4001', 'Jordan Avery', 'WR', 'CHI'],
  ['4002', 'Marcus Hale', 'RB', 'DEN'],
  ['4003', 'Dev Okafor', 'WR', 'ATL'],
  ['4004', 'Theo Brandt', 'TE', 'KC'],
  ['4005', 'Luis Ferreira', 'RB', 'SEA'],
  ['4006', 'Sam Whitlock', 'QB', 'BUF'],
  ['4007', 'Ari Castellanos', 'K', 'DAL'],
  ['4008', 'Pete Lindqvist', 'D/ST', 'NYJ'],
]
const byId = new Map(players.map((p) => [p[0], p]))
const side = (ids: string[]) => ids.map((id) => ({ espn_id: id, name: byId.get(id)![1] }))

function score(ids: string[], final: number | null, vorp: number | null, overrides: Partial<InboxScore> = {}): InboxScore {
  return {
    state: 'scored',
    scoring_version: 'trade-score-v1',
    as_of_week: INBOX_WEEK,
    final_score: final,
    complete_horizon: true,
    unavailable_reasons: [],
    raw_delta_vorp: vorp,
    exceeds_roster_limit: false,
    unmapped_espn_ids: [],
    partial_reasons: [],
    players: Object.fromEntries(ids.map((id) => [id, { player_id: `core-${id}`, name: byId.get(id)![1] }])),
    scored_fingerprint: '',
    scored_at: new Date(Date.now() - 2 * HOUR).toISOString(),
    retry: false,
    stale: false,
    error: null,
    ...overrides,
  }
}

function incoming(n: number, team: string, receive: string[], send: string[], expiresIn: number, extra: Partial<IncomingTrade>): IncomingTrade {
  const fingerprint = String(n).repeat(64).slice(0, 64).replace(/\d/g, (d) => 'abcdef0123'[Number(d)])
  const row: IncomingTrade = {
    id: n,
    status: 'open',
    league_id: '123',
    season: 2026,
    our_team_id: '7',
    proposing_team_id: team,
    executed_at: new Date(Date.now() - 30 * HOUR).toISOString(),
    espn_transaction_id: `4120${n}`,
    espn_type: 'TRADE_PROPOSAL',
    espn_status: 'PENDING',
    fingerprint,
    review_token: fingerprint.split('').reverse().join(''),
    send_espn_ids: send,
    receive_espn_ids: receive,
    send_players: side(send),
    receive_players: side(receive),
    other_items: [],
    parse_issues: [],
    comment: null,
    proposed_date: new Date(Date.now() - (n * 20) * HOUR).toISOString(),
    expiration_date: new Date(Date.now() + expiresIn * HOUR).toISOString(),
    last_seen_at: new Date(Date.now() - HOUR).toISOString(),
    publications: [],
    decision: null,
    triage: { state: 'new' },
    score: score([...receive, ...send], 1.84, 0.92),
    shadow_policy: null,
    ...extra,
  }
  if (row.score) row.score.scored_fingerprint = fingerprint
  return row
}

/** Three open offers: a new one, a reply in a negotiation, and one whose score is out of date. */
export function inboxOffers(): IncomingTrade[] {
  return [
    incoming(1, '3', ['4001', '4002'], ['4003'], 18, {
      comment: 'Need a WR1 for the playoff push. Happy to talk if you want a different RB.',
      shadow_policy: { would: 'accept', reason: 'score above threshold', thresholds: { accept_min: 1, decline_max: -1 }, policy_version: 'shadow-v1' },
    }),
    incoming(2, '8', ['4004'], ['4005', '4006'], 52, {
      triage: { state: 'seen', by: 'Manager' },
      related_transaction_id: '41150',
      score: score(['4004', '4005', '4006'], -2.31, -1.4),
    }),
    incoming(3, '5', ['4007'], ['4008'], 70, {
      comment: 'Swap kickers for defenses?',
      score: score(['4007', '4008'], null, null, { stale: true, state: 'unavailable', as_of_week: INBOX_WEEK - 1 }),
    }),
  ]
}

export function inboxThread(): NegotiationThread {
  const [, reply] = inboxOffers()
  return {
    thread_root_id: '41150',
    state: 'awaiting_us',
    our_counters: 1,
    counter_limit: 2,
    turns: [
      { side: 'ours', espn_transaction_id: '41150', status: 'countered', proposing_team_id: '7', counters: null, comment: null,
        send_players: side(['4005']), receive_players: side(['4004']), proposed_date: new Date(Date.now() - 60 * HOUR).toISOString(), expiration_date: null, exit_reason: null },
      { side: 'theirs', espn_transaction_id: reply.espn_transaction_id, status: 'open', proposing_team_id: '8', counters: '41150', comment: null,
        send_players: reply.send_players, receive_players: reply.receive_players, proposed_date: reply.proposed_date ?? null, expiration_date: reply.expiration_date, exit_reason: null },
    ],
  }
}

/** League rosters with each offered player, one of them out until week 9. */
export function inboxTradeContext(): LeagueTradeContext {
  const context = tradeContextFixture()
  const owners: Record<string, string[]> = { '3': ['4001', '4002'], '8': ['4004'], '5': ['4007'], '7': ['4003', '4005', '4006', '4008'] }
  for (const [team, ids] of Object.entries(owners)) {
    context.teams[team].roster = ids.map((id): TradeContextPlayer => {
      const [, name, position, nfl_team] = byId.get(id)!
      const out = id === '4002'
      return {
        espn_id: id, player_id: `core-${id}`, name, position, nfl_team, slot: null, eligible_slots: [],
        injury_status: out ? 'OUT' : 'ACTIVE',
        injury: out ? { status: 'OUT', fantasy_status: 'OUT', injury_type: 'Ankle', return_date: null, expected_return_week: 9, reported_at: null } : null,
        metrics: {},
      }
    })
  }
  return context
}
