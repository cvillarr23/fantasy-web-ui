import type { MovePlayer, MovePreview } from '../../api/dashboard'
import type { DraftConfig, LineupPlayerLine, LineupRosterResponse, ScoreboardResponse } from '../../api/types'

/** Synthetic league for Move review stories and tests. Our team is id 7. */
export const moveConfig: DraftConfig = { league_id: '123', team_id: '7', season: 2026, mode: 'live' }

function player(espn_id: string, name: string, position: string, pro_team: string, slot: string, overrides: Partial<MovePlayer> = {}): MovePlayer {
  return { espn_id, name, position, pro_team, slot, injury_status: null, bye_week: 9, net_vorp: 1, ...overrides }
}

export const addPlayer = player('901', 'Dorian Vale', 'WR', 'SEA', 'FA', { bye_week: 9, net_vorp: 3.4, projected_points: 14.1 })
export const dropPlayer = player('105', 'Jalen Pike', 'WR', 'TEN', 'WR', { injury_status: 'QUESTIONABLE', bye_week: 7, net_vorp: 0.8 })

export const rosterBefore: MovePlayer[] = [
  player('101', 'Ellis Rourke', 'QB', 'DAL', 'QB', { bye_week: 10, net_vorp: 4.2 }),
  player('102', 'Tomas Greer', 'RB', 'DET', 'RB', { bye_week: 8, net_vorp: 5 }),
  player('103', 'Kade Monroe', 'RB', 'ARI', 'RB', { bye_week: 11, net_vorp: 1.9 }),
  player('104', 'Rey Castillo', 'WR', 'MIA', 'WR', { bye_week: 6, net_vorp: 3.1 }),
  dropPlayer,
  player('106', 'Owen Mabry', 'TE', 'KC', 'TE', { bye_week: 10, net_vorp: 1.2 }),
  player('107', 'Ty Holloway', 'WR', 'GB', 'FLEX', { bye_week: 5, net_vorp: 2.2 }),
  player('108', 'Cole Basset', 'RB', 'NYJ', 'BE', { bye_week: 12, net_vorp: 0.4 }),
  player('109', 'Nico Ferris', 'WR', 'LV', 'BE', { bye_week: 8, net_vorp: 0.2 }),
  player('110', 'Dante Ruiz', 'TE', 'CHI', 'IR', { injury_status: 'OUT', bye_week: 7, net_vorp: 0 }),
]

const starters = rosterBefore.filter((p) => !['BE', 'IR'].includes(p.slot ?? ''))
const withAdd = starters.map((p) => (p.espn_id === dropPlayer.espn_id ? { ...addPlayer, slot: 'WR' } : p))

function week(n: number, before: number | null, after: number | null, source = 'projection') {
  return { week: n, before, after, delta: before != null && after != null ? after - before : null, source, before_lineup: starters, after_lineup: withAdd }
}

/** Add Dorian Vale and drop Jalen Pike, weeks 14–17; week 17 is missing projections. */
export function movePreviewFixture(overrides: Partial<MovePreview> = {}): MovePreview {
  return {
    before: rosterBefore,
    after: rosterBefore.map((p) => (p.espn_id === dropPlayer.espn_id ? { ...addPlayer, slot: 'WR' } : p)),
    incoming: [addPlayer],
    outgoing: [dropPlayer],
    warnings: ['Jalen Pike is questionable for week 14; his projection assumes he plays.', 'Week 17 projections are not published yet.'],
    weeks: [week(14, 112.4, 118.9), week(15, 108.1, 113), week(16, 115.6, 115.2), week(17, 104.9, null, 'incomplete')],
    updated_at: '2026-12-08T19:42:00Z',
    ...overrides,
  }
}

/** The same move evaluated through week 18. */
export function restOfSeasonFixture(): MovePreview {
  const base = movePreviewFixture()
  return { ...base, weeks: [...base.weeks, week(18, 110.3, 116)] }
}

const opponents: Record<number, [string, string, number | null]> = {
  14: ['3', 'Red Zone Raiders', 115.7],
  15: ['4', 'Pigskin Prophets', 104.2],
  16: ['8', 'Hail Mary Heroes', 121.8],
  17: ['5', 'Blitz Brigade', null],
  18: ['9', 'Fourth and Long', 112.9],
}

/** A scoreboard for `week` with our team against that week's opponent. */
export function moveScoreboard(weekNumber: number): ScoreboardResponse {
  const [id, name, projected] = opponents[weekNumber] ?? ['2', 'End Zone Express', 100]
  const team = (team_id: string, teamName: string, p: number | null) => ({ team_id, name: teamName, logo_url: '', score: 0, projected: p })
  return { season: 2026, week: weekNumber, matchups: [{ home: team('7', 'Gridiron Gang', null), away: team(id, name, projected) }] }
}

function line(p: MovePlayer, projected: number | null): LineupPlayerLine {
  return {
    player_id: p.espn_id, espn_id: p.espn_id, name: p.name, position: p.position, jersey: null, slot: p.slot ?? 'BE',
    pro_team: p.pro_team, injury_status: p.injury_status, bye_week: p.bye_week, headshot_url: '', deficit_flag: false,
    suggested_swap: null, net_vorp: p.net_vorp ?? null, projected_points: projected, rumor_sentiment: null,
    rumor_confidence: null, rumor_suggested_action: null,
    espn: { pos_rank: Number(p.espn_id) - 90, percent_owned: 80, percent_started: 60, percent_bench: 20, percent_change: 0.4 },
  }
}

const projections: Record<string, number> = { 101: 21.3, 102: 17.2, 103: 12.4, 104: 15, 105: 9.8, 106: 9.1, 107: 11, 108: 7.3, 109: 6.8, 110: 0 }

/** Our roster as the Lineup page reads it, with projections and ESPN market lines. */
export function moveLineupRoster(): LineupRosterResponse {
  return {
    starters: starters.map((p) => line(p, projections[p.espn_id] ?? null)),
    bench: rosterBefore.filter((p) => ['BE', 'IR'].includes(p.slot ?? '')).map((p) => line(p, projections[p.espn_id] ?? null)),
  }
}
