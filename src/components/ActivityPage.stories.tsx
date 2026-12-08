import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { Route, Routes } from 'react-router-dom'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import { queryClient } from '../api/queryClient'
import { ActionDetailPage, ActivityPage, SessionDetailPage } from './ActivityPage'
import {
  activityAction,
  activityBots,
  activityPage,
  activitySessions,
  ago,
  attentionPage,
  unconfirmedDetail,
} from './activity/activityFixtures'

const LIST = /^\/v1\/activity\/actions\?offset=\d+&attention=false/
const ATTENTION = /^\/v1\/activity\/actions\?offset=\d+&attention=true/

/** Every read the page makes; a story overrides the ones it changes. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  return [
    ...overrides,
    { path: LIST, body: { items: activityPage() } },
    { path: ATTENTION, body: { items: attentionPage() } },
    { path: '/v1/activity/bots', body: activityBots() },
    { path: /^\/v1\/activity\/sessions\?/, body: activitySessions() },
    { path: /^\/v1\/activity\/actions\/[^/]+\/check$/, method: 'POST', body: activityAction({ id: 'trk_refused', execution: 'skipped', outcome: 'rejected' }) },
    { path: /^\/v1\/activity\/read\//, method: 'POST', body: { status: 'read' } },
  ]
}

// Detail pages read one submission by id.
function detailRoutes(overrides: MockRoute[] = []): MockRoute[] {
  const byId = Object.fromEntries(activityPage().map((a) => [a.id, a]))
  return [
    ...overrides,
    ...Object.entries(byId).map(([id, action]) => ({ path: `/v1/activity/actions/${encodeURIComponent(id)}`, body: action })),
    ...routes(),
  ]
}

const meta = {
  title: 'Pages/Submissions & sessions',
  component: ActivityPage,
  parameters: { route: '/activity', layout: 'fullscreen' },
  beforeEach: () => mockFetch(detailRoutes()),
} satisfies Meta<typeof ActivityPage>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Submissions & sessions' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: '3 need attention' })).toHaveAttribute('href', '#attention')
    await expect(canvas.getByText('3 unread')).toBeVisible()
    const attention = within(canvas.getByRole('region', { name: 'Needs attention' }))
    const refused = within(attention.getByRole('article', { name: 'Claim Rico Danvers' }))
    await expect(refused.getByText('Refused')).toBeVisible()
    await expect(refused.getByText("ESPN refused the claim: roster is full after Tuesday's lineup move.")).toBeVisible()
    await expect(refused.getByRole('link', { name: 'Details and evidence' })).toHaveAttribute('href', '/activity/actions/trk_refused')
    const unconfirmed = within(attention.getByRole('article', { name: 'Lineup · 3 moves' }))
    await expect(unconfirmed.getByText('Check ESPN')).toBeVisible()
    await expect(unconfirmed.getByRole('link', { name: 'Open ESPN ↗' })).toBeVisible()
    // Core's manual-check flag wins over a permanent failure: ESPN may have applied it.
    const response = within(attention.getByRole('article', { name: 'Trade responses' }))
    await expect(response.getByText('Check ESPN')).toBeVisible()
    await expect(response.getByText('ESPN timed out after the accept was sent.')).toBeVisible()
    // One status per row in the shared words, never the raw execution and outcome.
    const list = within(canvas.getByRole('region', { name: 'All submissions' }))
    await expect(list.getByRole('link', { name: 'Claim Joel Imari, Held for IR move, unread' })).toHaveAttribute('href', '/activity/actions/trk_held')
    await expect(list.getByRole('link', { name: 'Trade offer, Sending to ESPN' })).toBeVisible()
    await expect(list.getByRole('link', { name: 'Trade inbox, Finished' })).toBeVisible()
    await expect(list.getByText('Marcus Hale to FLEX, Jordan Avery at WR for Dev Okafor, Theo Brandt to IR')).toBeVisible()
    await expect(canvas.queryByText(/unknown/i)).toBeNull()
    await expect(canvas.queryByText('Historical run · trade_builder')).toBeNull()
    await expect(canvas.getByText('Historical runs')).toBeVisible()
    await expect(canvas.getByText('5 reporting · 2 working now')).toBeVisible()
    await userEvent.click(canvas.getByText('Background bots'))
    await expect((await canvas.findAllByText(/^1 working now · /))[0]).toBeVisible()
  },
}

/** Bot and status pills narrow the list; nothing matching says so with a way back. */
export const Filtered: Story = {
  play: async ({ canvas }) => {
    const bot = within(await canvas.findByRole('group', { name: 'Bot' }))
    await userEvent.click(await bot.findByRole('button', { name: /^Lineup/ }))
    const list = within(canvas.getByRole('region', { name: 'All submissions' }))
    await waitFor(() => expect(list.queryByRole('link', { name: /Claim Joel Imari/ })).toBeNull())
    await expect(list.getByRole('link', { name: 'Dev Okafor to IR, Done' })).toBeVisible()
    await userEvent.click(within(canvas.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Refused' }))
    await expect(await canvas.findByText('No submissions on this page match these filters.')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Clear filters' }))
    await expect(await list.findByRole('link', { name: /Claim Joel Imari/ })).toBeVisible()
  },
}

/** The older ?tab=attention link opens the attention list; held claims and imported runs stay out. */
export const NeedsAttention: Story = {
  parameters: { route: '/activity?tab=attention' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 2, name: 'Needs attention' })).toBeVisible()
    await expect(within(canvas.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Needs attention' })).toHaveAttribute('aria-pressed', 'true')
    await expect(await canvas.findByRole('link', { name: 'Claim Rico Danvers, Refused, unread' })).toBeVisible()
    await expect(canvas.queryByRole('link', { name: /Claim Joel Imari/ })).toBeNull()
    await expect(canvas.queryByText('Historical runs')).toBeNull()
  },
}

export const Loading: Story = {
  beforeEach: () => mockFetch(routes([{ path: LIST, delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading submissions' })).toBeVisible()
    await expect(canvas.getByText('… submissions')).toBeVisible()
  },
}

export const Error: Story = {
  beforeEach: () => mockFetch(routes([{ path: LIST, status: 504, body: { detail: 'Core did not respond' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not load submissions')).toBeVisible()
    await expect(canvas.getByText('Counts unavailable')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}

export const Empty: Story = {
  beforeEach: () => mockFetch(routes([{ path: LIST, body: { items: [] } }, { path: ATTENTION, body: { items: [] } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Nothing submitted yet', { selector: 'p' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Go to Gameday ›' })).toHaveAttribute('href', '/gameday')
  },
}

/** The refresh fails: the last list stays on screen, dimmed, with when it was read. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(['activity', 'submissions', 0], { items: activityPage() }, { updatedAt: Date.now() - 10 * 60_000 })
    mockFetch(detailRoutes([{ path: LIST, status: 502, body: { detail: 'Could not reach core' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not refresh', {}, { timeout: 5000 })).toBeVisible()
    await expect(canvas.getByText(/Showing submissions from/)).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Claim Joel Imari, Held for IR move, unread' })).toBeVisible()
  },
}

export const Sessions: Story = {
  parameters: { route: '/activity?tab=sessions' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: /Week 14 lineup suggestions/ })).toHaveAttribute('href', '/activity/sessions/ses_2')
    await expect(canvas.getByText('Running')).toBeVisible()
  },
}

export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('region', { name: 'Needs attention' })
    await expect(canvas.getByRole('link', { name: 'Claim Joel Imari, Held for IR move, unread' })).toBeVisible()
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

const onDetail = (path: string) => ({
  route: path,
  layout: 'fullscreen',
})
const detailDecorator: Decorator = (Story) => (
  <Routes>
    <Route path="activity/actions/:id" element={<Story />} />
    <Route path="activity/sessions/:id" element={<SessionDetailPage />} />
  </Routes>
)

/** A sent lineup change ESPN never confirmed: the reason, the actions and the evidence. */
export const DetailUnconfirmed: Story = {
  render: () => <ActionDetailPage />,
  decorators: [detailDecorator],
  parameters: onDetail('/activity/actions/trk_lineup'),
  beforeEach: () => mockFetch(routes([{ path: '/v1/activity/actions/trk_lineup', body: unconfirmedDetail() }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 2, name: 'Lineup · 3 moves' })).toBeVisible()
    await expect(canvas.getByText('Check ESPN')).toBeVisible()
    await expect(canvas.getByRole('alert', { name: "ESPN hasn't confirmed this" })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Check status' })).toBeEnabled()
    await expect(canvas.getByRole('button', { name: 'Mark read' })).toBeEnabled()
    // The reason in words, and the raw evidence it came from.
    await expect(canvas.getAllByText(/Roster did not match after submit/)).toHaveLength(2)
    await expect(canvas.getByRole('link', { name: 'Trace what triggered this ›' })).toHaveAttribute('href', '/activity/trace/activity_action/trk_lineup')
    await expect(canvas.getByRole('link', { name: 'LLM session: Week 14 lineup suggestions' })).toHaveAttribute('href', '/activity/sessions/ses_2')
    await userEvent.click(canvas.getByRole('button', { name: 'What is Verification evidence?' }))
    await expect(await within(document.body).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#verification-evidence'))
  },
}

/** A claim waiting for its IR move: it says it was never sent and links the move. */
export const DetailHeld: Story = {
  render: () => <ActionDetailPage />,
  decorators: [detailDecorator],
  parameters: onDetail('/activity/actions/trk_held'),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 2, name: 'Claim Joel Imari' })).toBeVisible()
    await expect(canvas.getAllByText('Held for IR move')[0]).toBeVisible()
    await expect(canvas.getAllByRole('link', { name: 'View IR move' })[0]).toHaveAttribute('href', '/activity/actions/trk_ir')
    await expect(canvas.getByText('No evidence yet.')).toBeVisible()
  },
}

export const DetailLoading: Story = {
  render: () => <ActionDetailPage />,
  decorators: [detailDecorator],
  parameters: onDetail('/activity/actions/trk_lineup'),
  beforeEach: () => mockFetch(routes([{ path: '/v1/activity/actions/trk_lineup', delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading submission' })).toBeVisible()
  },
}

export const DetailError: Story = {
  render: () => <ActionDetailPage />,
  decorators: [detailDecorator],
  parameters: onDetail('/activity/actions/trk_lineup'),
  beforeEach: () => mockFetch(routes([{ path: '/v1/activity/actions/trk_lineup', status: 504, body: { detail: 'Core did not respond' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not load this submission')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: '← All submissions' })).toHaveAttribute('href', '/activity')
  },
}

export const DetailPhone: Story = {
  render: () => <ActionDetailPage />,
  decorators: [detailDecorator],
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { ...onDetail('/activity/actions/trk_lineup'), viewport: { defaultViewport: 'mobile1' } },
  beforeEach: () => mockFetch(routes([{ path: '/v1/activity/actions/trk_lineup', body: unconfirmedDetail() }])),
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('heading', { level: 2, name: 'Lineup · 3 moves' })
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

export const SessionDetail: Story = {
  render: () => <SessionDetailPage />,
  decorators: [(Story) => <Routes><Route path="activity/sessions/:id" element={<Story />} /></Routes>],
  parameters: onDetail('/activity/sessions/ses_2'),
  beforeEach: () => mockFetch(routes([{
    path: '/v1/activity/sessions/ses_2',
    body: { id: 'ses_2', title: 'Week 14 lineup suggestions', status: 'finished', action_id: 'trk_lineup', updated_at: ago(2),
      content: [{ role: 'user', content: 'Who should start at FLEX?' }, { role: 'assistant', content: 'Marcus Hale.' }] },
  }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 2, name: 'Week 14 lineup suggestions' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'View resulting submission' })).toHaveAttribute('href', '/activity/actions/trk_lineup')
  },
}
