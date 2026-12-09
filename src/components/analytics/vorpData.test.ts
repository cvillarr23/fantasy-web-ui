import { afterEach, describe, expect, it, vi } from 'vitest'
import { getVorpStats } from '../../api/client'
import type { VorpStat } from '../../api/types'
import { aggregateSeasonTotals, fetchSeasonTotals, sortRows, topVorp, weekRows, type VorpRow } from './vorpData'

const stat = (overrides: Partial<VorpStat>): VorpStat => ({
  player_id: 'p1', name: 'Sample Player', position: 'WR', team: 'KC', season: 2026, week: 1,
  projected_points: 10, actual_points: 12, matchup_coefficient: null, adjusted_projected_points: null,
  vorp_base: null, scarcity_multiplier: null, defense_matchup_multiplier: null, vorp_score: 2,
  ...overrides,
})
const row = (overrides: Partial<VorpRow>): VorpRow => ({
  playerId: 'p', name: 'P', position: 'WR', team: null, projected: null, actual: null, vorp: null, weeks: null, ...overrides,
})

vi.mock('../../api/client', () => ({ getVorpStats: vi.fn() }))
afterEach(() => vi.mocked(getVorpStats).mockReset())

describe('aggregateSeasonTotals', () => {
  it('sums VORP and counts only weeks that have a score', () => {
    const [total] = aggregateSeasonTotals([
      [stat({ week: 1, vorp_score: 2 })],
      [stat({ week: 2, vorp_score: null })],
      [stat({ week: 3, vorp_score: 1.5, team: 'BUF' })],
    ])
    expect(total).toMatchObject({ playerId: 'p1', vorp: 3.5, weeks: 2, team: 'BUF' })
  })

  it('leaves the total unknown when no week was scored', () => {
    const [total] = aggregateSeasonTotals([[stat({ vorp_score: null })]])
    expect(total.vorp).toBeNull()
    expect(total.weeks).toBe(0)
  })

  it('keeps the last known team when a later week has none', () => {
    const [total] = aggregateSeasonTotals([[stat({ week: 1, team: 'KC' })], [stat({ week: 2, team: null })]])
    expect(total.team).toBe('KC')
  })
})

describe('fetchSeasonTotals', () => {
  it('sums the weeks that loaded when some fail', async () => {
    vi.mocked(getVorpStats).mockImplementation(async ({ week }) => {
      if (week === 2) throw new Error('boom')
      return week === 1 || week === 3 ? [stat({ week, vorp_score: 1 })] : []
    })
    const [total] = await fetchSeasonTotals(2026, undefined)
    expect(total).toMatchObject({ vorp: 2, weeks: 2 })
  })

  it('fails when every week fails', async () => {
    vi.mocked(getVorpStats).mockRejectedValue(new Error('core down'))
    await expect(fetchSeasonTotals(2026, 'RB')).rejects.toThrow('core down')
  })
})

describe('weekRows', () => {
  it('shows Actual as unknown for a week after the current one, since core stores 0.0 there', () => {
    expect(weekRows([stat({ week: 9, actual_points: 0 })], 9, 8)[0].actual).toBeNull()
  })

  it('keeps Actual for played weeks and when the current week is unknown', () => {
    expect(weekRows([stat({ actual_points: 12 })], 7, 8)[0].actual).toBe(12)
    expect(weekRows([stat({ actual_points: 12 })], 9, null)[0].actual).toBe(12)
  })

  it('keeps a missing team as null rather than guessing one', () => {
    expect(weekRows([stat({ team: null })], 1, 1)[0].team).toBeNull()
  })
})

describe('sortRows', () => {
  const rows = [
    row({ playerId: 'a', projected: 5, vorp: 1 }),
    row({ playerId: 'b', projected: null, vorp: 3 }),
    row({ playerId: 'c', projected: 9, vorp: 2 }),
  ]
  const ids = (sorted: VorpRow[]) => sorted.map((r) => r.playerId)

  it('sorts highest first, then reverses', () => {
    expect(ids(sortRows(rows, { key: 'vorp', direction: 'desc' }))).toEqual(['b', 'c', 'a'])
    expect(ids(sortRows(rows, { key: 'vorp', direction: 'asc' }))).toEqual(['a', 'c', 'b'])
  })

  it('puts unknown values last in either direction', () => {
    expect(ids(sortRows(rows, { key: 'projected', direction: 'desc' }))).toEqual(['c', 'a', 'b'])
    expect(ids(sortRows(rows, { key: 'projected', direction: 'asc' }))).toEqual(['a', 'c', 'b'])
  })

  it('does not change the input', () => {
    sortRows(rows, { key: 'projected', direction: 'desc' })
    expect(ids(rows)).toEqual(['a', 'b', 'c'])
  })
})

describe('topVorp', () => {
  it('picks the highest known VORP', () => {
    expect(topVorp([row({ playerId: 'a', vorp: null }), row({ playerId: 'b', vorp: -1 }), row({ playerId: 'c', vorp: 4 })])?.playerId).toBe('c')
  })

  it('is null when no row has a VORP', () => {
    expect(topVorp([row({ vorp: null })])).toBeNull()
  })
})
