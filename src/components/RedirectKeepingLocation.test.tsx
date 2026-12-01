import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { RedirectKeepingLocation } from './RedirectKeepingLocation'

afterEach(cleanup)

function Where() {
  const { pathname, search, hash } = useLocation()
  return <output>{pathname + search + hash}</output>
}

it.each([
  ['/lineup?week=5#deficits', '/gameday?week=5#deficits'],
  ['/matchup?week=7', '/gameday?week=7'],
  ['/matchup', '/gameday'],
  ['/matchup/game/evt-1?week=7', '/gameday/game/evt-1?week=7'],
])('sends %s to %s', (from, to) => {
  render(
    <MemoryRouter initialEntries={[from]}>
      <Routes>
        <Route path="/lineup" element={<RedirectKeepingLocation to="/gameday" />} />
        <Route path="/matchup" element={<RedirectKeepingLocation to="/gameday" />} />
        <Route path="/matchup/game/:eventId" element={<RedirectKeepingLocation to="/gameday/game/:eventId" />} />
        <Route path="/gameday" element={<Where />} />
        <Route path="/gameday/game/:eventId" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByRole('status').textContent).toBe(to)
})
