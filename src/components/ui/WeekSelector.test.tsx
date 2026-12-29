import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { afterEach, expect, it, vi } from 'vitest'
import { WeekSelector } from './WeekSelector'

afterEach(cleanup)

it('calls onReset from the current-week button without needing a router', () => {
  const onReset = vi.fn()
  render(
    <MantineProvider>
      <WeekSelector week={6} onChange={vi.fn()} isOverride onReset={onReset} />
    </MantineProvider>,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Current week' }))
  expect(onReset).toHaveBeenCalledOnce()
})

it('hides the current-week button when there is no override', () => {
  render(
    <MantineProvider>
      <WeekSelector week={6} onChange={vi.fn()} isOverride={false} onReset={vi.fn()} />
    </MantineProvider>,
  )

  expect(screen.queryByRole('button', { name: 'Current week' })).toBeNull()
})
