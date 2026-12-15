import type { Meta, StoryObj } from '@storybook/react-vite'
import { Anchor, Button, Menu, Select, Stack, TextInput } from '@mantine/core'
import { expect, userEvent, within } from 'storybook/test'
import { palettes, type Palette } from '../theme'

const meta = { title: 'UI/Theme', parameters: { layout: 'padded' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

/** The computed-style form of a palette hex, such as `rgb(56, 47, 38)`. */
function rgb(hex: string) {
  return `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
}

function selectDropdown(p: Palette): Story {
  return {
    render: () => <Stack maw={360}>
      <p className="muted">Supporting text stays readable on the earth ground.</p>
      <Select label="Position" defaultValue="RB" data={['All positions', 'QB', 'RB', 'WR', 'TE']} />
    </Stack>,
    play: async ({ canvas, canvasElement }) => {
      await userEvent.click(canvas.getByRole('combobox', { name: 'Position' }))
      const option = await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'QB' })
      const dropdown = option.closest('.mantine-Select-dropdown')!
      expect(getComputedStyle(dropdown).backgroundColor).toBe(rgb(p.overlay))
      expect(getComputedStyle(dropdown).borderTopColor).toBe(rgb(p.overlayBorder))
      const muted = getComputedStyle(canvas.getByText('Supporting text stays readable on the earth ground.'))
      expect(muted.opacity).toBe('1')
      expect(muted.color).toBe(rgb(p.muted))
      await userEvent.keyboard('{ArrowDown}')
      const highlighted = dropdown.querySelector('[data-combobox-selected]')!
      expect(highlighted).not.toBeNull()
      // The highlighted option sits on the shared clay fill, so its ink is the same in both schemes.
      expect(getComputedStyle(highlighted).color).toBe(rgb(palettes.dark.onAccent))
    },
  }
}

function menuDropdown(p: Palette): Story {
  return {
    render: () => <Menu><Menu.Target><Button>Actions</Button></Menu.Target><Menu.Dropdown>
      <Menu.Item>View roster</Menu.Item>
      <Menu.Item><Anchor component="span">Review lineup</Anchor></Menu.Item>
    </Menu.Dropdown></Menu>,
    play: async ({ canvas, canvasElement }) => {
      await userEvent.click(canvas.getByRole('button', { name: 'Actions' }))
      const menu = await within(canvasElement.ownerDocument.body).findByRole('menu')
      expect(getComputedStyle(menu).backgroundColor).toBe(rgb(p.overlay))
      expect(getComputedStyle(menu).borderTopColor).toBe(rgb(p.overlayBorder))
      const link = within(menu).getByText('Review lineup')
      expect(getComputedStyle(link).color).toBe(rgb(p.accentInk))
      const item = link.closest<HTMLElement>('[role="menuitem"]')!
      item.focus()
      expect(item).toHaveFocus()
      expect(getComputedStyle(item).backgroundColor).toBe(rgb(p.raised))
    },
  }
}

function inputStates(p: Palette): Story {
  return {
    render: () => <Stack maw={360}>
      <TextInput label="Default field" placeholder="Search players" />
      <TextInput label="Filled field" placeholder="Search players" variant="filled" />
      <TextInput label="Disabled field" placeholder="Unavailable" disabled />
      <TextInput label="Unstyled field" placeholder="Search players" variant="unstyled" />
      <Select label="Choose position" placeholder="Choose a position" data={['QB', 'RB']} />
    </Stack>,
    play: async ({ canvas }) => {
      for (const label of ['Default field', 'Filled field']) {
        const input = canvas.getByRole('textbox', { name: label })
        expect(getComputedStyle(input).backgroundColor).toBe(rgb(p.surface))
        expect(getComputedStyle(input, '::placeholder').color).toBe(rgb(p.muted))
      }
      expect(getComputedStyle(canvas.getByRole('textbox', { name: 'Disabled field' })).backgroundColor).toBe(rgb(p.disabled))
      expect(getComputedStyle(canvas.getByRole('textbox', { name: 'Unstyled field' })).backgroundColor).toBe('rgba(0, 0, 0, 0)')
      const select = canvas.getByRole('combobox', { name: 'Choose position' })
      expect(getComputedStyle(select).backgroundColor).toBe(rgb(p.surface))
      const chevron = select.closest('.mantine-Input-wrapper')!.querySelector('[data-combobox-chevron]')!
      expect(getComputedStyle(chevron).color).toBe(rgb(p.muted))
    },
  }
}

const light = { globals: { colorScheme: 'light' } }

export const SelectDropdown = selectDropdown(palettes.dark)
export const SelectDropdownLight: Story = { ...selectDropdown(palettes.light), ...light }
export const MenuDropdown = menuDropdown(palettes.dark)
export const MenuDropdownLight: Story = { ...menuDropdown(palettes.light), ...light }
export const InputStates = inputStates(palettes.dark)
export const InputStatesLight: Story = { ...inputStates(palettes.light), ...light }
