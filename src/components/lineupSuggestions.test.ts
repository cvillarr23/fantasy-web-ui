import { expect, it } from 'vitest'
import { buildSuggestions, canApplyHint, canFillSlot } from './lineupSuggestions'
import { lineupPlayer } from './lineupFixtures'
import type { LineupRosterResponse } from '../api/types'

it('accepts a position in its own slot and in the slots that include it', () => {
  expect(canFillSlot('RB', 'RB')).toBe(true)
  expect(canFillSlot('TE', 'FLEX')).toBe(true)
  expect(canFillSlot('QB', 'OP')).toBe(true)
  expect(canFillSlot('DST', 'D/ST')).toBe(true)
})

it('rejects a position a slot does not take', () => {
  expect(canFillSlot('TE', 'RB')).toBe(false)
  expect(canFillSlot('QB', 'FLEX')).toBe(false)
  expect(canFillSlot('K', 'FLEX')).toBe(false)
})

const chainRoster = (): LineupRosterResponse => ({
  starters: [
    lineupPlayer('brown', 'Chase Brown', 'RB', 'RB', { suggested_swap: { bench_for: 'Brenton Strange', add_player_id: 'strange' } }),
    lineupPlayer('pollard', 'Tony Pollard', 'RB', 'FLEX'),
  ],
  bench: [lineupPlayer('strange', 'Brenton Strange', 'TE', 'BE')],
})

it('marks a hint as not applicable when the add cannot fill the dropped starter slot', () => {
  const roster = chainRoster()
  const [suggestion] = buildSuggestions(roster)
  expect(suggestion.applicable).toBe(false)
  expect(canApplyHint(roster.starters[0], roster.bench[0])).toBe(false)
})

it('marks a same-position hint as applicable', () => {
  const roster: LineupRosterResponse = {
    starters: [lineupPlayer('rb', 'Runner', 'RB', 'RB', { suggested_swap: { bench_for: 'Runner Two', add_player_id: 'rb2' } })],
    bench: [lineupPlayer('rb2', 'Runner Two', 'RB', 'BE')],
  }
  expect(buildSuggestions(roster)[0].applicable).toBe(true)
})
