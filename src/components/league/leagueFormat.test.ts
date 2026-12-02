import { describe, expect, it } from 'vitest'
import type { LeagueRow } from '../../api/dashboard'
import type { LeagueTradeContext } from '../../api/types'
import { difficultyWord, formatRecord, gamedayHref, horizonLabel, ordinal, strongestTeam, teamIdsByName } from './leagueFormat'

const row = (id: string): LeagueRow => ({ rank: 1, id, name: `Team ${id}`, points: 1 })
const context = (z: Record<string, number | null>) => ({
  teams: Object.fromEntries(Object.entries(z).map(([id, z_score]) => [id, { strength: { z_score } }])),
}) as unknown as LeagueTradeContext

describe('leagueFormat', () => {
  it('links our team to our own matchup and others read-only', () => {
    expect(gamedayHref(7, '8', '8')).toBe('/gameday?week=7')
    expect(gamedayHref(7, '3', '8')).toBe('/gameday?week=7&team=3')
  })
  it('shows ties only when there are some', () => {
    expect(formatRecord({ wins: 5, losses: 2, ties: 0 })).toBe('5-2')
    expect(formatRecord({ wins: 3, losses: 3, ties: 1 })).toBe('3-3-1')
  })
  it.each([[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [11, '11th'], [12, '12th'], [21, '21st']])('ordinal %i', (n, text) => {
    expect(ordinal(n)).toBe(text)
  })
  it('picks the strongest known team', () => {
    expect(strongestTeam([row('1'), row('2'), row('3')], context({ 1: 0.2, 2: 1.1, 3: null }))?.row.id).toBe('2')
    expect(strongestTeam([row('1')], context({ 1: null }))).toBeNull()
    expect(strongestTeam([row('1')], undefined)).toBeNull()
  })
  it('words difficulty on the rounded value', () => {
    expect(difficultyWord(0.496)).toBe('hard')
    expect(difficultyWord(0.494)).toBe('average')
    expect(difficultyWord(-0.62)).toBe('easy')
  })
  it('labels the horizon', () => {
    expect(horizonLabel({ start_week: 7, end_week: 10 })).toBe('Weeks 7–10')
    expect(horizonLabel({ start_week: 14, end_week: 14 })).toBe('Week 14')
    expect(horizonLabel({ start_week: 15, end_week: 14 })).toBeNull()
  })
  it('maps team names back to ids', () => {
    expect(teamIdsByName({ 3: 'Raiders' }).get('Raiders')).toBe('3')
  })
})
