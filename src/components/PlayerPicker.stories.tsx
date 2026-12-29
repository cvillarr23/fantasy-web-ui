import type { ComponentProps } from 'react'
import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { searchResults } from '../stories/fixtures'
import { PlayerPicker } from './PlayerPicker'

function ControlledPicker(props: ComponentProps<typeof PlayerPicker>) {
  const [query, setQuery] = useState(props.query)
  return <PlayerPicker {...props} query={query} onQueryChange={setQuery} />
}

/** Renders search results supplied by its caller; debouncing and fetching live in `usePlayerSearch`. */
const meta = {
  title: 'Inputs/PlayerPicker',
  component: PlayerPicker,
  args: {
    query: '',
    onQueryChange: fn(),
    results: [],
    isSearching: false,
    selected: null,
    onSelect: fn(),
    onClear: fn(),
  },
  render: (args) => <ControlledPicker {...args} />,
} satisfies Meta<typeof PlayerPicker>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}

export const Results: Story = {
  args: { results: searchResults },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByPlaceholderText('Search player by name…'), 'sam')
    await expect(await canvas.findByText('Sample Runner')).toBeVisible()
  },
}

export const NoMatches: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByPlaceholderText('Search player by name…'), 'zz')
    await expect(await canvas.findByText('No matches.')).toBeVisible()
  },
}

export const Searching: Story = {
  args: { query: 'sa', isSearching: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByPlaceholderText('Search player by name…'))
    await expect(canvas.queryByText('No matches.')).toBeNull()
  },
}

/** Unknown VORP and projection are left out rather than shown as zero. */
export const Selected: Story = { args: { selected: searchResults[2] } }

export const SelectedWithStats: Story = { args: { selected: searchResults[1] } }
