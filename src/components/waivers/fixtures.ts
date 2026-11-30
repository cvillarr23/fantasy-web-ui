import type { DraftConfig, FreeAgentsResponse, RosterDeficitsResponse, WaiverPlayerSummary, WaiverRecommendation, WaiverRecommendationsResponse } from '../../api/types'

// Synthetic players only: the component library is published.

export const waiverConfig: DraftConfig = { league_id: '901', team_id: '4', season: 2026, mode: 'live' }

const espn = (rank: number, started: number, change: number) => ({
  pos_rank: rank, percent_owned: started + 20, percent_started: started, percent_bench: 20, percent_change: change,
})

function player(overrides: Partial<WaiverPlayerSummary> & Pick<WaiverPlayerSummary, 'name'>): WaiverPlayerSummary {
  return { espn_id: null, position: 'RB', pro_team: 'KC', injury_status: null, net_vorp: 0, bye_week: 11, ...overrides }
}

const none = { rumor_sentiment: null, rumor_confidence: null, rumor_suggested_action: null }

/** A swap that starts in three of four weeks and covers the week 9 bye crunch. */
export const swapRec: WaiverRecommendation = {
  ...none, kind: 'swap', position: 'RB', vorp_delta: 3.4,
  free_agent: player({ espn_id: '5001', core_player_id: '501', name: 'Rory Dalton', pro_team: 'DAL', bye_week: 10, net_vorp: 3.9, projected_points: 11.2, espn: espn(24, 41, 9) }),
  bench_player: player({ espn_id: '5002', core_player_id: '502', name: 'Zane Mosley', pro_team: 'CIN', bye_week: 12, net_vorp: 0.5, projected_points: 6.0, espn: espn(47, 8, -6) }),
  weekly_lineup_gains: [{ week: 7, delta: 2.1 }, { week: 8, delta: 1.8 }, { week: 9, delta: 2.3 }, { week: 10, delta: 0 }],
  horizon_lineup_gain: 6.2,
  bye_fill: { week: 9, lineup_gain: 2.3 },
}

/** Worth more than the bench, but never starts: the lineup gain is +0.0 every week. */
export const depthOnlyRec: WaiverRecommendation = {
  ...none, kind: 'add', position: 'WR', vorp_delta: 2.9, bench_player: null,
  free_agent: player({ espn_id: '5003', core_player_id: '503', name: 'Jalen Marsh', position: 'WR', pro_team: 'TB', net_vorp: 2.9, projected_points: 9.8, espn: espn(52, 18, 4) }),
  weekly_lineup_gains: [{ week: 7, delta: 0 }, { week: 8, delta: 0 }, { week: 9, delta: 0 }, { week: 10, delta: 0 }],
  horizon_lineup_gain: 0,
}

/** An Out add: no help this week, and the gain comes later. */
export const outRec: WaiverRecommendation = {
  ...none, kind: 'swap', position: 'WR', vorp_delta: 2.4,
  free_agent: player({ espn_id: '5004', core_player_id: '504', name: 'Tavon Bell', position: 'WR', pro_team: 'HOU', bye_week: 14, injury_status: 'OUT', net_vorp: 2.8, projected_points: null, espn: espn(31, 35, -2) }),
  bench_player: player({ espn_id: '5005', core_player_id: '505', name: 'Cole Kessler', position: 'TE', pro_team: 'CHI', bye_week: 7, net_vorp: 0.4, espn: espn(22, 12, -3) }),
  weekly_lineup_gains: [{ week: 7, delta: null }, { week: 8, delta: 1.2 }, { week: 9, delta: 1.5 }, { week: 10, delta: 1.4 }],
  horizon_lineup_gain: 4.1,
}

/** Move an injured receiver to IR, then add into the freed spot. */
export const irAndAddRec: WaiverRecommendation = {
  ...none, kind: 'ir_and_add', position: 'WR', vorp_delta: 1.9, bench_player: null,
  free_agent: player({ espn_id: '5006', name: 'Dion Robb', position: 'WR', pro_team: 'LAR', bye_week: 6, net_vorp: 1.9, espn: espn(58, 9, 3) }),
  ir_player: player({ espn_id: '5007', name: 'Chris Kirby', position: 'WR', pro_team: 'JAX', bye_week: 12, injury_status: 'INJURY_RESERVE', net_vorp: 0 }),
  weekly_lineup_gains: [{ week: 7, delta: 0.9 }, { week: 8, delta: 0.8 }, { week: 9, delta: 1.3 }, { week: 10, delta: 0 }],
  horizon_lineup_gain: 3.0,
}

export function waiverResponse(overrides: Partial<WaiverRecommendationsResponse> = {}): WaiverRecommendationsResponse {
  return {
    season: 2026, week: 7,
    recommendations: [swapRec, depthOnlyRec, outRec, irAndAddRec],
    open_roster_slots: 1,
    open_ir_slots: 1,
    ir_moves: [{ action: 'move_to_ir', position: 'RB', player: player({ espn_id: '5008', name: 'Isaac Pace', pro_team: 'KC', injury_status: 'INJURY_RESERVE' }) }],
    horizon_weeks: [7, 8, 9, 10],
    bye_crunch_weeks: [9],
    ...overrides,
  }
}

export const waiverDeficits = { season: 2026, week: 7, teams: [] } as unknown as RosterDeficitsResponse

export const freeAgents: FreeAgentsResponse = {
  season: 2026, week: 7, total: 2, limit: 25, offset: 0, source_mode: 'target_week', source_weeks: [7],
  free_agents: [
    { player_id: '501', espn_id: '5001', name: 'Rory Dalton', position: 'RB', pro_team: 'DAL', injury_status: null, projected_points: 11.2, vorp_score: 3.9, espn: espn(24, 41, 9),
      bench_player: { player_id: '502', espn_id: '5002', name: 'Zane Mosley', position: 'RB', pro_team: 'CIN', injury_status: null, projected_points: 6, vorp_score: 0.5 }, vorp_delta: 3.4 },
    { player_id: '509', espn_id: '5009', name: 'Milo Gessner', position: 'TE', pro_team: 'CIN', injury_status: 'QUESTIONABLE', projected_points: 7.4, vorp_score: 0.8, espn: espn(14, 22, 1) },
  ],
}
