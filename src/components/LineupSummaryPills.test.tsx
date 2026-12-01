import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { LineupSummaryPills } from './LineupSummaryPills'

afterEach(cleanup)

const view = (props: Partial<Parameters<typeof LineupSummaryPills>[0]> = {}) => render(
  <MantineProvider>
    <LineupSummaryPills zeroStarters={1} suggestedMoves={2} injuredStarters={1} shortfalls={[{ position: 'TE', short: 1 }]} {...props} />
  </MantineProvider>,
)

it('counts what needs attention and links each pill to its section', () => {
  view()
  expect(screen.getByRole('link', { name: '1 starter projected 0.0' }).getAttribute('href')).toBe('#set-lineup')
  expect(screen.getByRole('link', { name: '2 suggested moves' }).getAttribute('href')).toBe('#set-lineup')
  expect(screen.getByRole('link', { name: '1 injured starter' }).getAttribute('href')).toBe('#set-lineup')
  expect(screen.getByRole('link', { name: 'Short at TE' }).getAttribute('href')).toBe('#deficits')
})

it('does not repeat what the page shows elsewhere', () => {
  view()
  expect(screen.queryByText(/bye crunch/i)).toBeNull()
  expect(screen.queryByText(/win chance|margin/i)).toBeNull()
})

it('hides a count of zero, and says so when every count is zero', () => {
  view({ zeroStarters: 0, injuredStarters: 0 })
  expect(screen.queryByText(/projected 0\.0/)).toBeNull()
  expect(screen.queryByText(/injured/)).toBeNull()
  cleanup()
  view({ zeroStarters: 0, suggestedMoves: 0, injuredStarters: 0, shortfalls: [] })
  expect(screen.getByText('No lineup issues').closest('a')).toBeNull()
  expect(screen.getByText('All positions covered').closest('a')).toBeNull()
})

it('says so while counts load, and when they could not be read', () => {
  view({ zeroStarters: undefined, suggestedMoves: undefined, injuredStarters: undefined, shortfalls: undefined })
  expect(screen.getByText('… lineup checks')).toBeTruthy()
  expect(screen.getByText('… roster positions')).toBeTruthy()
  cleanup()
  view({ zeroStarters: null, suggestedMoves: null, injuredStarters: null, shortfalls: null })
  expect(screen.getByText('Lineup checks unavailable')).toBeTruthy()
  expect(screen.getByText('Roster positions unavailable')).toBeTruthy()
})

it('tells the page what a pill points at instead of following the link', () => {
  const onJump = vi.fn()
  view({ onJump })
  fireEvent.click(screen.getByRole('link', { name: '1 starter projected 0.0' }))
  fireEvent.click(screen.getByRole('link', { name: 'Short at TE' }))
  expect(onJump.mock.calls).toEqual([['zero'], ['deficits']])
})

it('explains a shortfall with a glossary link', () => {
  view()
  expect(screen.getByRole('button', { name: 'What is a position shortfall?' })).toBeTruthy()
})
