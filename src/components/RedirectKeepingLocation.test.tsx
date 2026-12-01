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
])('sends %s to %s', (from, to) => {
  render(
    <MemoryRouter initialEntries={[from]}>
      <Routes>
        <Route path="/lineup" element={<RedirectKeepingLocation to="/gameday" />} />
        <Route path="/matchup" element={<RedirectKeepingLocation to="/gameday" />} />
        <Route path="/gameday" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByRole('status').textContent).toBe(to)
})
