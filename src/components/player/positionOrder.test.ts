import { expect, test } from 'vitest'
import { sortByPosition, sortBySlot } from './positionOrder'

test('starters follow QB, RB, WR, TE, FLEX, D/ST, K and keep ESPN order within a slot', () => {
  const lines = ['K', 'FLEX', 'WR', 'QB', 'D/ST', 'RB', 'TE', 'RB'].map((slot, i) => ({ slot, id: i }))
  expect(sortBySlot(lines).map((l) => `${l.slot}${l.id}`)).toEqual(['QB3', 'RB5', 'RB7', 'WR2', 'TE6', 'FLEX1', 'D/ST4', 'K0'])
})

test('unknown slots sort last without reordering each other', () => {
  expect(sortBySlot([{ slot: 'X' }, { slot: 'QB' }, { slot: 'Y' }]).map((l) => l.slot)).toEqual(['QB', 'X', 'Y'])
})

test('bench goes by position, then highest projection, with unknown projections last', () => {
  const bench = [
    { name: 'te', position: 'TE', projected_points: 6 },
    { name: 'rb-low', position: 'RB', projected_points: 8 },
    { name: 'qb', position: 'QB', projected_points: 0 },
    { name: 'rb-unknown', position: 'RB', projected_points: null },
    { name: 'rb-high', position: 'RB', projected_points: 12 },
  ]
  expect(sortByPosition(bench).map((l) => l.name)).toEqual(['qb', 'rb-high', 'rb-low', 'rb-unknown', 'te'])
})
