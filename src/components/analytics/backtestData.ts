import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { getBacktestResultDetail, getBacktestResults } from '../../api/client'
import type { BacktestResultDetail, BacktestResultSummary } from '../../api/types'

export const backtestRunsQuery = queryOptions({
  queryKey: ['backtest-runs'],
  queryFn: getBacktestResults,
})

export function backtestDetailQuery(season: number | null) {
  return queryOptions({
    queryKey: ['backtest-detail', season],
    queryFn: () => getBacktestResultDetail(season as number),
    enabled: season != null,
    placeholderData: keepPreviousData,
  })
}

const ratio = (part: number, whole: number) => (Number.isFinite(part) && Number.isFinite(whole) && whole > 0 ? (100 * part) / whole : null)

/** Our lineup's season points as a percentage of the hindsight-optimal lineup's. */
export function percentOfOptimal(run: Pick<BacktestResultSummary, 'our_lineup_points' | 'optimal_lineup_points'>): number | null {
  return ratio(run.our_lineup_points, run.optimal_lineup_points)
}

export interface LineupWeek {
  week: string
  ours: number
  optimal: number
  naive: number
  oursPct: number | null
  naivePct: number | null
  /** Points the hindsight-optimal lineup would have added. */
  oursBench: number
  naiveBench: number
}

export interface WaiverWeek {
  week: string
  ours: number
  noMoves: number
  /** Running total of ours minus no moves. */
  advantage: number
}

export function lineupWeeks(detail: BacktestResultDetail): LineupWeek[] {
  return detail.summary_json.weeks.map((w) => ({
    week: `Week ${w.week}`,
    ours: w.our_lineup_points,
    optimal: w.optimal_lineup_points,
    naive: w.naive_baseline_points,
    oursPct: ratio(w.our_lineup_points, w.optimal_lineup_points),
    naivePct: ratio(w.naive_baseline_points, w.optimal_lineup_points),
    oursBench: Math.max(0, w.optimal_lineup_points - w.our_lineup_points),
    naiveBench: Math.max(0, w.optimal_lineup_points - w.naive_baseline_points),
  }))
}

export function waiverWeeks(detail: BacktestResultDetail): WaiverWeek[] {
  let running = 0
  return detail.summary_json.weeks.map((w) => {
    running += w.our_waiver_points - w.no_moves_points
    return { week: `Week ${w.week}`, ours: w.our_waiver_points, noMoves: w.no_moves_points, advantage: running }
  })
}

export interface BacktestSummary {
  /** Percent of the hindsight-optimal lineup's points. */
  lineupPct: number | null
  /** Lineup points per week over the naive baseline. */
  lineupVsNaivePerWeek: number | null
  /** Waiver points per week over keeping the drafted roster. */
  waiverPerWeek: number | null
  /** Season points of our draft over a pure-ADP draft. */
  draftVsAdp: number
}

export function backtestSummary(detail: BacktestResultDetail): BacktestSummary {
  const weeks = detail.summary_json.weeks.length
  return {
    lineupPct: percentOfOptimal(detail),
    lineupVsNaivePerWeek: weeks > 0 ? (detail.our_lineup_points - detail.naive_baseline_points) / weeks : null,
    waiverPerWeek: weeks > 0 ? (detail.our_waiver_points - detail.no_moves_points) / weeks : null,
    draftVsAdp: detail.our_draft_points - detail.pure_adp_draft_points,
  }
}
