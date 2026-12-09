import type { BacktestResultDetail, BacktestResultSummary, VorpStat } from '../../api/types'

// Synthetic data only: the component library is published.
const FIRST = ['Sample', 'Test', 'Demo', 'Mock', 'Example', 'Placeholder']
const LAST = ['Receiver', 'Runner', 'Passer', 'Catcher', 'Kicker', 'Blocker', 'Rusher', 'Returner']
const TEAMS = ['KC', 'BUF', 'PHI', 'SF', 'DET', 'MIA', 'DAL', 'BAL']
const POSITIONS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'K', 'D/ST']

/** One week of VORP rows in VORP order, the way core returns them. The first player is the
 * clear leader; every seventh row has no team, as core sends for some projection rows. */
export function vorpWeekFixture(week: number, count = 120, position?: string): VorpStat[] {
  return Array.from({ length: count }, (_, i) => {
    const pos = position ?? POSITIONS[i % POSITIONS.length]
    const projected = Math.round((24 - i * 0.15 + (i % 5) * 0.7) * 10) / 10
    return {
      player_id: `core-${pos}-${i + 1}`,
      name: `${FIRST[i % FIRST.length]} ${LAST[(i * 3) % LAST.length]} ${i + 1}`,
      position: pos,
      team: i % 7 === 6 ? null : TEAMS[i % TEAMS.length],
      season: 2026,
      week,
      projected_points: i === 4 ? null : projected,
      actual_points: Math.round((projected + ((i % 7) - 3) * 1.9) * 10) / 10,
      matchup_coefficient: null,
      adjusted_projected_points: null,
      vorp_base: null,
      scarcity_multiplier: null,
      defense_matchup_multiplier: null,
      vorp_score: i === 0 ? 7.4 : Math.round((6.2 - i * 0.09) * 10) / 10,
    }
  })
}

const SEASON_WEEKS = 17
export function backtestDetailFixture(season = 2025): BacktestResultDetail {
  const weeks = Array.from({ length: SEASON_WEEKS }, (_, i) => {
    const optimal = 120 + ((i * 7) % 30)
    return {
      week: i + 1,
      optimal_lineup_points: optimal,
      our_lineup_points: Math.round(optimal * (0.86 + ((i * 3) % 10) / 100) * 10) / 10,
      naive_baseline_points: Math.round(optimal * (0.74 + ((i * 5) % 12) / 100) * 10) / 10,
      our_waiver_points: Math.round((106 + i * 0.8 + (i % 4)) * 10) / 10,
      no_moves_points: Math.round((104 + (i % 5)) * 10) / 10,
    }
  })
  const sum = (key: keyof (typeof weeks)[number]) => Math.round(weeks.reduce((a, w) => a + w[key], 0) * 10) / 10
  return {
    season,
    run_at: `${season + 1}-02-15T12:00:00Z`,
    our_lineup_points: sum('our_lineup_points'),
    optimal_lineup_points: sum('optimal_lineup_points'),
    naive_baseline_points: sum('naive_baseline_points'),
    our_waiver_points: sum('our_waiver_points'),
    no_moves_points: sum('no_moves_points'),
    our_draft_points: 1792,
    pure_adp_draft_points: 1650,
    summary_json: { weeks },
  }
}

export function backtestRunsFixture(): BacktestResultSummary[] {
  return [2025, 2024].map((season) => {
    const { summary_json: _weeks, ...summary } = backtestDetailFixture(season)
    return summary
  })
}
