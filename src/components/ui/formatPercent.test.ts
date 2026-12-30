import { expect, it } from 'vitest'
import { formatPercent } from './formatNumber'

it.each([
  [62.4, '62%'],
  [62.5, '63%'],
  [0, '0%'],
  [-0, '0%'],
  [0.4, '0%'],
  [-0.4, '0%'],
  [-4.4, '−4%'],
  [100, '100%'],
  [null, '—'],
  [undefined, '—'],
  [Number.NaN, '—'],
  [Number.POSITIVE_INFINITY, '—'],
])('formats a percentage %s as %s', (value, expected) => {
  expect(formatPercent(value)).toBe(expected)
})
