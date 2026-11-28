import { expect, it } from 'vitest'
import { buildSuggestions, canFillSlot, describeSwap, movesStillValid, planHint, swapSignature, type StagedSwap } from './lineupSuggestions'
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
  expect(planHint(roster.starters[0], roster.bench[0], roster.starters)).toBeNull()
})

it('marks a same-position hint as applicable', () => {
  const roster: LineupRosterResponse = {
    starters: [lineupPlayer('rb', 'Runner', 'RB', 'RB', { suggested_swap: { bench_for: 'Runner Two', add_player_id: 'rb2' } })],
    bench: [lineupPlayer('rb2', 'Runner Two', 'RB', 'BE')],
  }
  expect(buildSuggestions(roster)[0].applicable).toBe(true)
})

const chainHint = { bench_for: 'Brenton Strange', add_player_id: 'strange', slot: 'FLEX',
  moves: [{ player_id: 'pollard', name: 'Tony Pollard', from_slot: 'FLEX', to_slot: 'RB' }] }

it('plans a chain: the add into the hint slot and each displaced starter into its to_slot', () => {
  const roster = chainRoster()
  roster.starters[0].suggested_swap = chainHint
  const plan = planHint(roster.starters[0], roster.bench[0], roster.starters)
  expect(plan?.slot).toBe('FLEX')
  expect(plan?.moves.map((m) => [m.player.player_id, m.slot])).toEqual([['pollard', 'RB']])
  expect(buildSuggestions(roster)[0].applicable).toBe(true)
})

it('has no plan when a displaced starter is not on the roster, matching by ESPN player_id only', () => {
  const roster = chainRoster()
  roster.starters[0].suggested_swap = chainHint
  // A starter whose core id equals the mover's id must not be mistaken for it.
  roster.starters[1] = lineupPlayer('other', 'Other Runner', 'RB', 'FLEX', { core_player_id: 'pollard' })
  expect(planHint(roster.starters[0], roster.bench[0], roster.starters)).toBeNull()
})

it('plans a plain hint into the dropped starter slot when moves is empty', () => {
  const roster: LineupRosterResponse = {
    starters: [lineupPlayer('rb', 'Runner', 'RB', 'RB', { suggested_swap: { bench_for: 'Runner Two', add_player_id: 'rb2', slot: 'RB', moves: [] } })],
    bench: [lineupPlayer('rb2', 'Runner Two', 'RB', 'BE')],
  }
  expect(planHint(roster.starters[0], roster.bench[0], roster.starters)).toEqual({ slot: 'RB', moves: [] })
})

const staged = (moveSlot: string): StagedSwap => {
  const [brown, pollard, strange] = [
    lineupPlayer('brown', 'Chase Brown', 'RB', 'RB'), lineupPlayer('pollard', 'Tony Pollard', 'RB', 'FLEX'),
    lineupPlayer('strange', 'Brenton Strange', 'TE', 'BE'),
  ]
  return { dropPlayer: brown, addPlayer: strange, slot: 'FLEX', moves: [{ player: pollard, slot: moveSlot, fromSlot: 'FLEX' }] }
}

it('changes the submission signature when only the moves change, and keeps it for a retry', () => {
  expect(swapSignature('d', [staged('RB')])).toBe(swapSignature('d', [staged('RB')]))
  expect(swapSignature('d', [staged('RB')])).not.toBe(swapSignature('d', [staged('FLEX')]))
  expect(swapSignature('d', [staged('RB')])).not.toBe(swapSignature('d', [{ ...staged('RB'), moves: [] }]))
})

it('describes a chain part by part and a plain swap as before', () => {
  expect(describeSwap(staged('RB'))).toBe('Bench Chase Brown · Start Brenton Strange in FLEX · Move Tony Pollard FLEX → RB')
  expect(describeSwap({ ...staged('RB'), moves: [] })).toBe('Chase Brown → bench, Brenton Strange → FLEX')
})

it('rejects a saved chain whose mover is the drop or add player or cannot fill its slot', () => {
  const s = staged('RB')
  expect(movesStillValid(s.dropPlayer, s.addPlayer, s.moves)).toBe(true)
  expect(movesStillValid(s.dropPlayer, s.addPlayer, [{ ...s.moves[0], slot: 'QB' }])).toBe(false)
  expect(movesStillValid(s.dropPlayer, s.addPlayer, [{ ...s.moves[0], player: s.dropPlayer }])).toBe(false)
  expect(movesStillValid(s.dropPlayer, s.addPlayer, [{ ...s.moves[0], player: s.addPlayer, slot: 'FLEX' }])).toBe(false)
})
