import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../../.storybook/mockFetch'
import { queryClient } from '../../api/queryClient'
import { DraftConfigContext } from '../../hooks/useDraftConfig'
import { leagueTeamNames } from '../league/fixtures'
import { matchupConfig } from '../matchup/fixtures'
import { scoreboardFixture } from '../scoreboard/fixtures'
import { TradeInboxPage } from './TradeInboxPage'
import { INBOX_WEEK, inboxOffers, inboxThread, inboxTradeContext } from './inboxPageFixtures'
import { attemptKey, DECISION_QUEUED, inboxScope, reviewSignature, type InboxAttempt } from './inboxState'

// The list the page shows reads live, visible offers; reviews re-read every offer.
const LIST = /^\/v1\/trade\/incoming\?(?=.*status=live)/
const REVIEW = /^\/v1\/trade\/incoming\?(?=.*status=all)/

/** Every read the page makes; a story overrides the ones it changes. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  // One copy for both reads: the fixture stamps times from the clock, and a review that sees a
  // different expiration than the list reports the offer as changed and closes its dialog.
  const offers = inboxOffers()
  return [
    ...overrides,
    { path: LIST, body: { offers, limit: 100, offset: 0 } },
    { path: REVIEW, body: { offers, limit: 100, offset: 0 } },
    { path: /^\/v1\/trade\/incoming\/[^/]+\/thread/, body: inboxThread() },
    { path: /^\/v1\/trade\/context\?/, body: inboxTradeContext() },
    { path: /^\/v1\/matchup\/scoreboard\?/, body: scoreboardFixture() },
    { path: /\/v1\/league\/teams/, body: leagueTeamNames },
    { path: /\/v1\/league\/current-week/, body: { week: INBOX_WEEK } },
  ]
}

const offerCard = (canvas: ReturnType<typeof within>, team: string) =>
  within(canvas.getByRole('article', { name: `Offer from ${team}` }))

const meta = {
  title: 'Pages/Inbox', component: TradeInboxPage,
  parameters: { route: '/inbox', layout: 'fullscreen' },
  decorators: [Story => <DraftConfigContext.Provider value={{ config: matchupConfig, loading: false, saveConfig: fn(), setConfig: fn() }}><Story /></DraftConfigContext.Provider>],
  beforeEach: () => {
    mockFetch(routes())
    return () => sessionStorage.clear()
  },
} satisfies Meta<typeof TradeInboxPage>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: '2 new' })).toHaveAttribute('href', '#offers')
    await expect(canvas.getByRole('link', { name: '3 awaiting your response' })).toBeVisible()
    await expect(canvas.getByText('Responses are queued, not sent yet')).toBeVisible()
    await expect(canvas.queryByText(/TRADE_RESPONSE_ENABLED/)).toBeNull()
    const card = offerCard(canvas, 'Red Zone Raiders')
    await expect(card.getByText('Need a WR1 for the playoff push. Happy to talk if you want a different RB.')).toBeVisible()
    await expect(await card.findByText('O · back wk 9')).toBeVisible()
    await expect(card.getAllByText('+1.84')[0]).toBeVisible()
    await waitFor(() => expect(card.getByRole('button', { name: 'Accept' })).toBeEnabled())
    await userEvent.click(card.getByRole('button', { name: 'What is trade score?' }))
    await expect(await within(document.body).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#trade-score'))
    const stale = offerCard(canvas, 'Blitz Brigade')
    await expect(stale.getByText('Score out of date')).toBeVisible()
    await expect(stale.getByRole('button', { name: 'Accept' })).toBeDisabled()
    const reply = offerCard(canvas, 'Hail Mary Heroes')
    await expect(await reply.findByText('1 of 2 counters used')).toBeVisible()
  },
}

export const Loading: Story = {
  beforeEach: () => mockFetch(routes([{ path: LIST, delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading incoming offers' })).toBeVisible()
    await expect(canvas.getByText('… offers')).toBeVisible()
  },
}

export const Error: Story = {
  beforeEach: () => mockFetch(routes([{ path: LIST, status: 504, body: { detail: 'Core did not respond' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not load your offers')).toBeVisible()
    await expect(canvas.getByText('Offer count unavailable')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(canvas.queryByText('Responses are queued, not sent yet')).toBeNull()
  },
}

export const Empty: Story = {
  beforeEach: () => mockFetch(routes([{ path: LIST, body: { offers: [], limit: 100, offset: 0 } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('No offers right now')).toBeVisible()
    await expect(canvas.getByText('No offers')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Find a trade to propose ›' })).toHaveAttribute('href', '/trades')
  },
}

/** The refresh fails: the last offers stay on screen, dimmed, with every response paused. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(['trade-inbox', inboxScope(matchupConfig), false, false], inboxOffers(), { updatedAt: Date.now() - 10 * 60_000 })
    mockFetch(routes([{ path: LIST, status: 502, body: { detail: 'Could not reach core' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not refresh')).toBeVisible()
    const card = offerCard(canvas, 'Red Zone Raiders')
    await expect(card.getByRole('button', { name: 'Accept' })).toBeDisabled()
    await expect(card.getByRole('button', { name: 'Decline' })).toBeDisabled()
    await expect(card.getByText('Responses are paused until the inbox refreshes.')).toBeVisible()
  },
}

/** The offer changed in ESPN between the card loading and the review: nothing is queued. */
export const ChangedSinceReview: Story = {
  beforeEach: () => {
    const changed = inboxOffers()
    changed[0] = { ...changed[0], comment: 'Changed my mind: one RB only.', review_token: 'f'.repeat(64) }
    mockFetch(routes([{ path: REVIEW, body: { offers: changed, limit: 100, offset: 0 } }]))
  },
  play: async ({ canvas }) => {
    await canvas.findByRole('article', { name: 'Offer from Red Zone Raiders' })
    const card = offerCard(canvas, 'Red Zone Raiders')
    await waitFor(() => expect(card.getByRole('button', { name: 'Accept' })).toBeEnabled())
    await userEvent.click(card.getByRole('button', { name: 'Accept' }))
    await expect(await canvas.findByText('Red Zone Raiders changed this offer after you reviewed it')).toBeVisible()
    await expect(canvas.getByText(/Nothing was queued/)).toBeVisible()
  },
}

/** An accept is queued and the worker has not answered yet. */
export const ResponseInProgress: Story = {
  beforeEach: () => {
    const offers = inboxOffers()
    const [first] = offers
    const approvedAt = new Date(Date.now() - 20 * 60_000).toISOString()
    offers[0] = {
      ...first,
      publications: [{ kind: 'decision', status: 'queued', tracking_id: 'trk_8f21c', approved_by: 'Manager', approved_at: approvedAt,
        fingerprint: first.fingerprint!, decision_key: 'b'.repeat(64), action: 'accept' }],
    }
    const attempt: InboxAttempt = {
      signature: reviewSignature(first), action: 'accept', comment: null, approvedBy: 'Manager', startedAt: approvedAt,
      priorTrackingIds: [], decisionKey: 'b'.repeat(64), message: DECISION_QUEUED,
      response: { espn_transaction_id: first.espn_transaction_id, status: 'queued', kind: 'decision', tracking_id: 'trk_8f21c',
        approved_by: 'Manager', approved_at: approvedAt, duplicate: false, decision_key: 'b'.repeat(64), action: 'accept' },
    }
    sessionStorage.setItem(attemptKey(matchupConfig, first.espn_transaction_id), JSON.stringify(attempt))
    mockFetch(routes([{ path: LIST, body: { offers, limit: 100, offset: 0 } }, { path: REVIEW, body: { offers, limit: 100, offset: 0 } }]))
    return () => sessionStorage.clear()
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: '1 response in progress' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: '2 awaiting your response' })).toBeVisible()
    const card = offerCard(canvas, 'Red Zone Raiders')
    await expect(card.getByText('Accept queued')).toBeVisible()
    await expect(card.getByText('Response queued')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Accept' })).toBeDisabled()
    await expect(card.getByRole('link', { name: 'Check in Activity ›' })).toHaveAttribute('href', '/activity?tab=attention')
  },
}

/** Counter queues a negotiation only; the dialog never presents it as an ESPN counter. */
export const CounterReview: Story = {
  play: async ({ canvas }) => {
    await canvas.findByRole('article', { name: 'Offer from Red Zone Raiders' })
    const card = offerCard(canvas, 'Red Zone Raiders')
    await waitFor(() => expect(card.getByRole('button', { name: 'Counter' })).toBeEnabled())
    await userEvent.click(card.getByRole('button', { name: 'Counter' }))
    // Select by name: a dialog from a previous review can still be fading out in the same document.
    const dialog = within(await within(document.body).findByRole('dialog', { name: 'Review counter' }))
    // The dialog fades in, so its text exists before it is visible; retry the visibility checks.
    await waitFor(() => expect(dialog.getByText(/nothing is sent to ESPN from here/)).toBeVisible())
    await waitFor(() => expect(dialog.getByText(/Jordan Avery/)).toBeVisible())
    await expect(dialog.getByRole('button', { name: 'Queue negotiation' })).toBeDisabled()
  },
}

export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('article', { name: 'Offer from Red Zone Raiders' })
    const card = offerCard(canvas, 'Red Zone Raiders')
    await expect(card.getByRole('button', { name: 'Snooze or dismiss…' })).toBeVisible()
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}
