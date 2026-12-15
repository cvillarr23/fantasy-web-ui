import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { ColorSchemeControl } from './ColorSchemeControl'

afterEach(() => { cleanup(); localStorage.clear() })

function renderControl() {
  return render(<MantineProvider defaultColorScheme="auto"><ColorSchemeControl /></MantineProvider>)
}

it('follows the system until a scheme is picked, then saves the choice', () => {
  renderControl()
  expect(screen.getByRole('radio', { name: 'Auto' })).toHaveProperty('checked', true)

  fireEvent.click(screen.getByRole('radio', { name: 'Light' }))

  expect(document.documentElement.getAttribute('data-mantine-color-scheme')).toBe('light')
  expect(localStorage.getItem('mantine-color-scheme-value')).toBe('light')
})

it('restores a saved scheme', () => {
  localStorage.setItem('mantine-color-scheme-value', 'dark')
  renderControl()
  expect(screen.getByRole('radio', { name: 'Dark' })).toHaveProperty('checked', true)
  expect(document.documentElement.getAttribute('data-mantine-color-scheme')).toBe('dark')
})
