import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { afterEach, expect, it, vi } from 'vitest'
import type { PlayerSearchResult } from '../api/types'
import { PlayerPicker } from './PlayerPicker'

afterEach(cleanup)

const found: PlayerSearchResult = {
  player_id: '1',
  espn_id: '1',
  name: 'Player One',
  position: 'RB',
  team: 'KC',
  injury_status: null,
  vorp_score: null,
  projected_points: null,
}

it('does not show no matches while a search is pending', () => {
  render(
    <MantineProvider>
      <PlayerPicker
        query="sa"
        onQueryChange={vi.fn()}
        results={[]}
        isSearching
        selected={null}
        onSelect={vi.fn()}
        onClear={vi.fn()}
      />
    </MantineProvider>,
  )
  fireEvent.focus(screen.getByPlaceholderText('Search player by name…'))

  expect(screen.queryByText('No matches.')).toBeNull()
})

it('clears the query when a result is selected', () => {
  const onSelect = vi.fn()
  const onQueryChange = vi.fn()
  render(
    <MantineProvider>
      <PlayerPicker
        query="sam"
        onQueryChange={onQueryChange}
        results={[found]}
        isSearching={false}
        selected={null}
        onSelect={onSelect}
        onClear={vi.fn()}
      />
    </MantineProvider>,
  )
  fireEvent.focus(screen.getByPlaceholderText('Search player by name…'))
  fireEvent.mouseDown(screen.getByText('Player One'))

  expect(onSelect).toHaveBeenCalledWith(found)
  expect(onQueryChange).toHaveBeenCalledWith('')
})
