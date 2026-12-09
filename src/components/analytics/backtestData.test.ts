import { describe, expect, it } from 'vitest'
import { backtestSummary, lineupWeeks, percentOfOptimal, waiverWeeks } from './backtestData'
import { backtestDetailFixture } from './fixtures'

const detail = (weeks: { ours: number; optimal: number; naive: number; waiver: number; noMoves: number }[]) => ({
  ...backtestDetailFixture(),
  our_lineup_points: weeks.reduce((a, w) => a + w.ours, 0),
  optimal_lineup_points: weeks.reduce((a, w) => a + w.optimal, 0),
  naive_baseline_points: weeks.reduce((a, w) => a + w.naive, 0),
  our_waiver_points: weeks.reduce((a, w) => a + w.waiver, 0),
  no_moves_points: weeks.reduce((a, w) => a + w.noMoves, 0),
  our_draft_points: 1000,
  pure_adp_draft_points: 940,
  summary_json: {
    weeks: weeks.map((w, i) => ({
      week: i + 1, our_lineup_points: w.ours, optimal_lineup_points: w.optimal, naive_baseline_points: w.naive,
      our_waiver_points: w.waiver, no_moves_points: w.noMoves,
    })),
  },
})

describe('percentOfOptimal', () => {
  it('is our points as a share of the optimal lineup', () => {
    expect(percentOfOptimal({ our_lineup_points: 90, optimal_lineup_points: 120 })).toBe(75)
  })

  it('is unknown without an optimal total', () => {
    expect(percentOfOptimal({ our_lineup_points: 90, optimal_lineup_points: 0 })).toBeNull()
  })
})

describe('weekly series', () => {
  const d = detail([
    { ours: 90, optimal: 100, naive: 80, waiver: 110, noMoves: 100 },
    { ours: 120, optimal: 120, naive: 96, waiver: 100, noMoves: 104 },
  ])

  it('derives percent of optimal and points left on the bench', () => {
    expect(lineupWeeks(d)[0]).toMatchObject({ week: 'Week 1', oursPct: 90, naivePct: 80, oursBench: 10, naiveBench: 20 })
    expect(lineupWeeks(d)[1]).toMatchObject({ oursPct: 100, oursBench: 0 })
  })

  it('keeps a running total of the waiver advantage', () => {
    expect(waiverWeeks(d).map((w) => w.advantage)).toEqual([10, 6])
  })

  it('summarises per week and for the draft', () => {
    expect(backtestSummary(d)).toEqual({ lineupPct: 210 / 220 * 100, lineupVsNaivePerWeek: 17, waiverPerWeek: 3, draftVsAdp: 60 })
  })
})
