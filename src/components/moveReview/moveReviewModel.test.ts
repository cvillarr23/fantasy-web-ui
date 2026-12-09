import { describe, expect, it } from 'vitest'
import type { MovePlayer } from '../../api/dashboard'
import { flipsToWin, marginVs, opponentFrom, rosterGroups, starterDiff, totalChange } from './moveReviewModel'

const p = (espn_id: string, slot: string): MovePlayer => ({ espn_id, name: espn_id, position: 'WR', pro_team: 'KC', injury_status: null, slot })
const week = (n: number, before: number | null, after: number | null) => ({ week: n, before, after, delta: null, source: '', before_lineup: [], after_lineup: [] })

describe('totalChange', () => {
  it('sums only weeks with both totals and lists the rest', () => {
    expect(totalChange([week(1, 100, 105), week(2, 90, null), week(3, 80, 78)])).toEqual({ total: 3, counted: [1, 3], incomplete: [2] })
  })
  it('is unknown, not zero, when no week is complete', () => {
    expect(totalChange([week(1, null, 100)]).total).toBeNull()
  })
})

describe('opponentFrom', () => {
  const team = (team_id: string, projected: number | null) => ({ team_id, name: `Team ${team_id}`, logo_url: '', score: 0, projected })
  it('finds our opponent on either side of the matchup', () => {
    const board = { season: 2026, week: 1, matchups: [{ home: team('3', 90), away: team('7', 100) }] }
    expect(opponentFrom(board, 7)).toEqual({ name: 'Team 3', projected: 90 })
  })
  it("treats ESPN's 0 for an unprojected week as unknown, so no margin is drawn", () => {
    const board = { season: 2026, week: 18, matchups: [{ home: team('7', 0), away: team('3', 0) }] }
    const opponent = opponentFrom(board, '7')
    expect(opponent).toEqual({ name: 'Team 3', projected: null })
    expect(marginVs(week(18, 110, 116), opponent)).toBeNull()
  })
  it('is null on a bye', () => {
    expect(opponentFrom({ season: 2026, week: 1, matchups: [{ home: team('7', 100), away: null }] }, '7')).toBeNull()
  })
})

describe('marginVs', () => {
  it('needs both totals and the opponent projection', () => {
    expect(marginVs(week(1, 100, 110), { name: 'x', projected: 105 })).toEqual({ before: -5, after: 5 })
    expect(marginVs(week(1, 100, 110), { name: 'x', projected: null })).toBeNull()
    expect(flipsToWin({ before: -5, after: 5 })).toBe(true)
    expect(flipsToWin({ before: 1, after: 5 })).toBe(false)
  })
})

describe('starterDiff', () => {
  it('pairs the player who leaves with the one who takes his slot', () => {
    const before = [p('a', 'QB'), p('b', 'WR'), p('c', 'WR')]
    const after = [p('a', 'QB'), p('d', 'WR'), p('c', 'WR')]
    expect(starterDiff(before, after)).toEqual({ swaps: [{ slot: 'WR', out: before[1], in: after[1] }], unchanged: 2 })
  })
})

describe('rosterGroups', () => {
  it('splits starters, bench and IR', () => {
    const groups = rosterGroups([p('a', 'QB'), p('b', 'BE'), p('c', 'IR')])
    expect(groups.starters.map((x) => x.espn_id)).toEqual(['a'])
    expect(groups.bench.map((x) => x.espn_id)).toEqual(['b'])
    expect(groups.ir.map((x) => x.espn_id)).toEqual(['c'])
  })
})
