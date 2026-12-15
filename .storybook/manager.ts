import { addons } from 'storybook/manager-api'
import { storybookTheme } from './theme'

// The library chrome stays dark; the toolbar's color scheme switch changes only the stories.
addons.setConfig({ theme: storybookTheme })
