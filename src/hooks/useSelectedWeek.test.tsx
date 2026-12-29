import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { expect, it } from 'vitest'
import { useSelectedWeek } from './useSelectedWeek'

function Harness() {
  const [week, setWeek, override] = useSelectedWeek()
  const location = useLocation()
  return { week, setWeek, ...override, search: location.search }
}

function renderAt(url: string) {
  return renderHook(() => Harness(), {
    wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>,
  })
}

it('reports a URL week as an override and resets only that parameter', () => {
  const { result } = renderAt('/gameday?team=2&week=6&view=roster')

  expect(result.current.week).toBe(6)
  expect(result.current.isOverride).toBe(true)

  act(() => result.current.reset())
  expect(result.current.search).toBe('?team=2&view=roster')
  expect(result.current.isOverride).toBe(false)
})

it('treats a malformed week parameter as an override so it can be cleared', () => {
  const { result } = renderAt('/gameday?week=nope')

  expect(result.current.isOverride).toBe(true)
  act(() => result.current.reset())
  expect(result.current.search).toBe('')
  expect(result.current.isOverride).toBe(false)
})
