import type { LeagueResponse, LeagueRow } from '../../api/dashboard'
import type { LeagueTradeContext, TradeContextTeam } from '../../api/types'

// The same synthetic league as the scoreboard fixtures, so logos and names line up. Our team is
// id 7 (see `matchupConfig`).
const teams: [id: string, name: string, wins: number, losses: number, ties: number, pf: number, pa: number, z: number | null, difficulty: number | null][] = [
  ['3', 'Red Zone Raiders', 6, 1, 0, 842.6, 701.2, 1.32, -0.21],
  ['4', 'Pigskin Prophets', 5, 2, 0, 811.0, 742.8, 0.84, 0.12],
  ['7', 'Gridiron Gang', 5, 2, 0, 798.4, 760.1, 0.61, 0.62],
  ['1', 'Touchdown Turtles', 4, 3, 0, 770.9, 755.0, 0.18, -0.04],
  ['5', 'Blitz Brigade', 4, 3, 0, 752.3, 748.6, 0.02, 0.55],
  ['8', 'Hail Mary Heroes', 3, 3, 1, 741.7, 739.9, -0.11, -0.62],
  ['2', 'End Zone Express Delivery Co.', 3, 4, 0, 728.2, 777.4, -0.33, 0.08],
  ['6', 'Sunday Scaries', 2, 4, 1, 701.5, 790.3, -0.71, null],
  ['9', 'Fourth and Forever', 1, 6, 0, 640.9, 812.5, -1.29, 0.27],
]

export function standingsFixture(): LeagueResponse {
  const items: LeagueRow[] = teams.map(([id, name, wins, losses, ties, points, points_against], i) => (
    { rank: i + 1, id, name, wins, losses, ties, points, points_against }
  ))
  return { items, total: items.length, updated_at: '2026-10-25T16:41:00Z', scoring: 'Half PPR' }
}

export const leagueTeamNames: Record<string, string> = Object.fromEntries(teams.map(([id, name]) => [id, name]))

export function tradeContextFixture(): LeagueTradeContext {
  const entries = teams.map(([team_id, name, , , , , , z_score, difficulty]): [string, TradeContextTeam] => [team_id, {
    team_id, name, roster: [],
    strength: { points_per_week: null, completed_matchups: 7, completed_scoring_weeks: 7, unavailable_history_periods: 0, z_score },
    schedule: [],
    schedule_coverage: { scheduled_weeks: 4, bye_weeks: 0, unavailable_weeks: 0, strength_known_weeks: difficulty == null ? 0 : 4 },
    schedule_strength_z: difficulty,
  }])
  return {
    league_id: '123', season: 2026, as_of_week: 7, start_week: 7, end_week: 10, regular_season_end_week: 14,
    lineup_slot_counts: {},
    roster_snapshot: { kind: 'current', source: 'espn', fetched_at: '2026-10-25T16:40:00Z', observed_week: 7, matches_as_of_week: true },
    strength_metric: { name: 'completed_fantasy_points_per_week_z', source: 'Stored ESPN completed regular-season scoring weeks', league_mean: 110, league_stddev: 9, teams_with_strength: 9 },
    coverage: { unmapped_espn_ids: [], missing_metric_count: 0 },
    teams: Object.fromEntries(entries),
  }
}

export function leadersFixture(total = 312): LeagueResponse {
  const players: [string, string, string, string | undefined, number, number][] = [
    ['Sample Running Back', 'RB', 'SF', 'Gridiron Gang', 31.4, 22.8],
    ['Sample Receiver', 'WR', 'CIN', 'Red Zone Raiders', 28.9, 18.1],
    ['Sample Quarterback', 'QB', 'BUF', 'Pigskin Prophets', 27.6, 24.3],
    ['Sample Free Agent', 'WR', 'LAR', undefined, 24.2, 15.9],
    ['Sample Tight End', 'TE', 'KC', 'Blitz Brigade', 18.7, 13.2],
  ]
  const items: LeagueRow[] = players.map(([name, position, team, owner, points, projected], i) => (
    { rank: i + 1, id: `p${i + 1}`, name, position, team, owner, points, projected }
  ))
  return { items, total, updated_at: '2026-10-25T16:41:00Z', scoring: 'Half PPR' }
}
