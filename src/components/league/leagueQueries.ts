import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { getLeagueRows } from '../../api/dashboard'
import type { DraftConfig } from '../../api/types'

const enabled = (config: DraftConfig, week: number) => Boolean(config.league_id) && Number.isInteger(week) && week > 0

/** Official ESPN standings, season to date. Polled so records update as games finish. */
export function standingsQuery(config: DraftConfig, week: number) {
  return queryOptions({
    queryKey: ['league', config.league_id, config.season, 'standings', week],
    queryFn: () => getLeagueRows('standings', config.season, week, 0, '', '', '', false),
    enabled: enabled(config, week),
    refetchInterval: 60_000,
  })
}

export interface LeaderFilters {
  offset: number
  q: string
  position: string
  owner: string
  totals: boolean
}

/** One page of player leaders. Paging and filtering keep the current rows up (dimmed). */
export function leadersQuery(config: DraftConfig, week: number, filters: LeaderFilters) {
  const { offset, q, position, owner, totals } = filters
  return queryOptions({
    queryKey: ['league', config.league_id, config.season, 'player-leaders', week, offset, q, position, owner, totals],
    queryFn: () => getLeagueRows('player-leaders', config.season, week, offset, q, position, owner, totals),
    enabled: enabled(config, week),
    placeholderData: keepPreviousData,
  })
}
