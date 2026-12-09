import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queryClient } from '../../api/queryClient'
import { useCurrentWeek } from '../../hooks/useCurrentWeek'
import { useSelectedWeek, validWeek } from '../../hooks/useSelectedWeek'
import {
  DEFAULT_SORT, sortRows, topVorp, truncated, vorpSeasonQuery, vorpWeekQuery, weekRows,
  type VorpRow, type VorpSort,
} from './vorpData'

export const VORP_PAGE_SIZE = 50

/** The VORP browser's selection, data and paging. The page reads it for its summary pills and
 * hands it to the panel, so both show the same selection. */
export function useVorpBrowser(season: number) {
  const [selectedWeek, setSelectedWeek] = useSelectedWeek()
  const currentWeek = useCurrentWeek()
  const [allWeeks, setAllWeeksState] = useState(false)
  const [position, setPositionState] = useState<string | undefined>(undefined)
  const [sort, setSortState] = useState<VorpSort>(DEFAULT_SORT)
  const [offset, setOffset] = useState(0)
  const week = validWeek(selectedWeek)

  const weekQuery = useQuery({ ...vorpWeekQuery(season, week ?? 0, position), enabled: !allWeeks && week != null }, queryClient)
  const seasonQuery = useQuery({ ...vorpSeasonQuery(season, position), enabled: allWeeks }, queryClient)
  const query = allWeeks ? seasonQuery : weekQuery

  const rows = useMemo<VorpRow[] | null>(() => {
    if (allWeeks) return seasonQuery.data?.rows ?? null
    if (!weekQuery.data || week == null) return null
    return weekRows(weekQuery.data, week, currentWeek)
  }, [allWeeks, seasonQuery.data, weekQuery.data, week, currentWeek])
  // Season rows have no Projected or Actual, so a week sort falls back to VORP there.
  const effectiveSort = useMemo<VorpSort>(() => {
    if (allWeeks) return sort.key === 'projected' || sort.key === 'actual' ? DEFAULT_SORT : sort
    return sort.key === 'weeks' ? DEFAULT_SORT : sort
  }, [allWeeks, sort])
  const sorted = useMemo(() => (rows ? sortRows(rows, effectiveSort) : null), [rows, effectiveSort])
  const top = useMemo(() => (rows ? topVorp(rows) : null), [rows])
  // Weeks whose rows are cut off at the endpoint's cap, or (All weeks) left out after failing.
  const truncatedWeeks = allWeeks ? seasonQuery.data?.truncatedWeeks ?? [] : weekQuery.data && week != null && truncated(weekQuery.data) ? [week] : []
  const failedWeeks = allWeeks ? seasonQuery.data?.failedWeeks ?? [] : []

  // Every filter or sort change starts again at the first page.
  const restart = <T,>(set: (value: T) => void) => (value: T) => { set(value); setOffset(0) }
  return {
    week,
    allWeeks,
    position,
    sort: effectiveSort,
    offset,
    rows: sorted,
    pageRows: sorted?.slice(offset, offset + VORP_PAGE_SIZE) ?? null,
    top,
    truncatedWeeks,
    failedWeeks,
    /** First load of this selection, with nothing to show yet. */
    pending: query.isPending && (allWeeks || week != null),
    error: query.error ? String(query.error) : null,
    /** The rows on screen belong to the previous selection while the next one loads. */
    updating: query.isPlaceholderData,
    refetch: () => void query.refetch(),
    setWeek: restart((value: number | 'all') => {
      setAllWeeksState(value === 'all')
      if (value !== 'all') setSelectedWeek(value)
    }),
    setPosition: restart(setPositionState),
    /** A header click: a new column sorts highest first, the active column flips direction. */
    toggleSort: restart((key: VorpSort['key']) => setSortState((previous) =>
      previous.key === key && effectiveSort.key === key
        ? { key, direction: previous.direction === 'desc' ? 'asc' : 'desc' }
        : { key, direction: 'desc' })),
    setSort: restart(setSortState),
    setOffset,
  }
}

export type VorpBrowser = ReturnType<typeof useVorpBrowser>
