import type { ScoreboardMatchup, ScoreboardResponse, ScoreboardTeamInfo } from '../../api/types'

function team(team_id: string, name: string, score: number, projected: number | null, win_probability: number | null = null, logo_url = ''): ScoreboardTeamInfo {
  return { team_id, name, logo_url, score, projected, win_probability }
}

/** Synthetic week-7 league in progress. Our team is id 7 (see `matchupConfig`). Blitz Brigade
 * has not scored yet, one team has a logo URL that will not load, and one team is on bye. */
export function scoreboardFixture(): ScoreboardResponse {
  return {
    season: 2026,
    week: 7,
    matchups: [
      { home: team('3', 'Red Zone Raiders', 88.1, 109.0, 0.46), away: team('4', 'Pigskin Prophets', 86.4, 111.7, 0.54) },
      { home: team('7', 'Gridiron Gang', 74.6, 112.4, 0.63), away: team('8', 'Hail Mary Heroes', 61.0, 103.8, 0.37) },
      { home: team('5', 'Blitz Brigade', 0, 101.4, 0.38), away: team('6', 'Sunday Scaries', 42.3, 98.2, 0.62) },
      { home: team('1', 'Touchdown Turtles', 120.5, 121.0, 0.97, 'https://invalid.example/missing-logo.png'), away: team('2', 'End Zone Express Delivery Co.', 95.2, 100.6, 0.03) },
      { home: team('9', 'Fourth and Forever', 55.0, 104.4), away: null },
    ],
  }
}

/** The same league before kickoff: no actual points and no ESPN win probability. */
export function upcomingScoreboardFixture(): ScoreboardResponse {
  const live = scoreboardFixture()
  const reset = (side: ScoreboardTeamInfo | null) => side && { ...side, score: 0, win_probability: null }
  return { ...live, week: 8, matchups: live.matchups.map((m): ScoreboardMatchup => ({ home: reset(m.home), away: reset(m.away) })) }
}

/** The same league once the week is over. */
export function finalScoreboardFixture(): ScoreboardResponse {
  const live = scoreboardFixture()
  const done = (side: ScoreboardTeamInfo | null) => side && { ...side, score: side.score || 97.3, win_probability: null }
  return { ...live, week: 6, matchups: live.matchups.map((m): ScoreboardMatchup => ({ home: done(m.home), away: done(m.away) })) }
}
