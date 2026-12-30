import { expect, it } from 'vitest'
import { formatNumber } from './formatNumber'

it.each([
  [12.345, {}, '12.3'],
  [1.18, { digits: 2 }, '1.18'],
  [0.52, { digits: 2, signed: true }, '+0.52'],
  [1.08, { digits: 2 }, '1.08'],
  [3.5, { signed: true }, '+3.5'],
  [-4.4, { signed: true }, '−4.4'],
  [-4.4, {}, '−4.4'],
  [0, { signed: true }, '0.0'],
  [-0, { signed: true }, '0.0'],
  [0.04, { signed: true }, '0.0'],
  [-0.04, { signed: true }, '0.0'],
  [0.06, { signed: true }, '+0.1'],
  [-0.06, { signed: true }, '−0.1'],
  [null, {}, '—'],
  [undefined, {}, '—'],
  [Number.NaN, {}, '—'],
  [Number.POSITIVE_INFINITY, {}, '—'],
  [Number.NEGATIVE_INFINITY, {}, '—'],
  [null, { unknown: 'Unknown' }, 'Unknown'],
] as const)('formats %s with %o as %s', (value, options, expected) => {
  expect(formatNumber(value, options)).toBe(expected)
})
