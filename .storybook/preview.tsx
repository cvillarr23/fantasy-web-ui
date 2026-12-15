import type { Preview } from '@storybook/react-vite'
import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { configure } from 'storybook/test'
import { storybookTheme } from './theme'
import '@mantine/core/styles.css'
import '@mantine/charts/styles.css'
import '@mantine/nprogress/styles.css'
import '../src/index.css'
import '../src/App.css'
import './preview.css'
import { queryClient } from '../src/api/queryClient'
import { cssVariablesResolver, theme, type ColorScheme } from '../src/theme'
import { restoreFetch } from './mockFetch'

// The 1s default for findBy*/waitFor is too tight when several browsers share a loaded host;
// the per-test timeout in vitest.config.ts is what bounds a story that is actually stuck.
configure({ asyncUtilTimeout: 5000 })

const appDefaults = queryClient.getDefaultOptions()

const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: { expanded: true },
    // MantineProvider paints the canvas body in the selected scheme's ground.
    backgrounds: { disable: true },
    docs: { theme: storybookTheme },
    options: { storySort: { order: ['Introduction', 'Patterns', 'UI', 'Player', 'Inputs', 'Status', 'Trade score', 'Inbox', 'Chat'] } },
  },
  globalTypes: {
    colorScheme: {
      description: 'Color scheme for the stories',
      toolbar: {
        title: 'Color scheme',
        icon: 'mirror',
        items: [
          { value: 'dark', title: 'Dark', icon: 'moon' },
          { value: 'light', title: 'Light', icon: 'sun' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { colorScheme: 'dark' },
  // Every story starts from an empty cache and the real fetch; stories that need data
  // seed the cache or call mockFetch in their own beforeEach.
  beforeEach: () => {
    queryClient.clear()
    queryClient.setDefaultOptions({ ...appDefaults, queries: { ...appDefaults.queries, retry: false } })
    return () => {
      restoreFetch()
      queryClient.clear()
      sessionStorage.clear()
      localStorage.clear()
    }
  },
  decorators: [
    (Story, { parameters, globals }) => (
      <MantineProvider forceColorScheme={globals.colorScheme as ColorScheme} theme={theme} cssVariablesResolver={cssVariablesResolver}>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[(parameters.route as string | undefined) ?? '/']}>
            <Story />
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>
    ),
  ],
}

export default preview
