import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter } from 'react-router-dom'
import { TradeInboxPage } from './TradeInboxPage'
import {
  getIncomingThread,
  getIncomingTrades,
  publishIncoming,
  triageIncoming,
} from '../../api/tradeInbox'
import { retryIncomingDecision } from '../../api/tradeResponseRetry'
import { ApiError, getCurrentWeek, getScoreboard, getTeamNames, getTradeContext } from '../../api/client'
import { CONFIG_STORAGE_KEY } from '../../hooks/useDraftConfig'
import { config, offer, receipt } from './inboxFixtures'
import { DECISION_QUEUED } from './inboxState'
vi.mock('../../api/tradeInbox', () => ({
  getIncomingThread: vi.fn(),
  getIncomingTrades: vi.fn(),
  publishIncoming: vi.fn(),
  triageIncoming: vi.fn(),
}))
vi.mock('../../api/tradeResponseRetry', async original => ({
  ...(await original<typeof import('../../api/tradeResponseRetry')>()),
  retryIncomingDecision: vi.fn(),
}))
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  getTeamNames: vi.fn().mockResolvedValue({ '8': 'Rival' }),
  getCurrentWeek: vi.fn(),
  getScoreboard: vi.fn(),
  getTradeContext: vi.fn(),
}))
beforeEach(() => {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config))
  sessionStorage.clear()
  vi.mocked(getIncomingTrades).mockResolvedValue([offer])
  vi.mocked(getCurrentWeek).mockResolvedValue({ week: 5 })
  vi.mocked(getTeamNames).mockResolvedValue({ '8': 'Rival' })
  vi.mocked(getScoreboard).mockResolvedValue({ matchups: [] } as never)
  vi.mocked(getTradeContext).mockResolvedValue({ teams: {} } as never)
  vi.mocked(publishIncoming).mockResolvedValue(receipt)
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})
const start = () =>
  render(
    <MantineProvider>
      <MemoryRouter>
        <TradeInboxPage />
      </MemoryRouter>
    </MantineProvider>,
  )
async function review(action = 'Accept') {
  await waitFor(() =>
    expect((screen.getByRole('button', { name: action }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: action }))
  await screen.findByRole('dialog')
  await waitFor(() => expect(screen.queryByText('Verifying current offer…')).toBeNull())
}
function confirm(action = 'accept', comment = '') {
  fireEvent.change(screen.getByLabelText('Your name'), {
    target: { value: ' Manager ' },
  })
  if (action !== 'counter')
    fireEvent.change(screen.getByLabelText('Your reply (optional)'), {
      target: { value: comment },
    })
  fireEvent.click(screen.getByLabelText('I reviewed these exact players and notes.'))
  fireEvent.click(
    screen.getByRole('button', {
      name: action === 'counter' ? 'Queue negotiation' : `Queue ${action}`,
    }),
  )
}
it('shows honest score gaps, exact note, refresh evidence and production configuration', async () => {
  start()
  await screen.findByText('Received Back')
  expect(screen.getByText('Responses are queued, not sent yet')).toBeTruthy()
  expect(screen.getByText(/ΔVORP, week 5/)).toBeTruthy()
  expect(screen.queryByText(/TRADE_RESPONSE_ENABLED/)).toBeNull()
  expect(screen.getByTestId('incoming-note').textContent).toBe(offer.comment)
  expect(publishIncoming).not.toHaveBeenCalled()
})
it('scrolls to and outlines the offer a notification linked to', async () => {
  const scrollIntoView = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoView
  render(
    <MantineProvider>
      <MemoryRouter initialEntries={[`/inbox?offer=${offer.espn_transaction_id}`]}>
        <TradeInboxPage />
      </MemoryRouter>
    </MantineProvider>,
  )
  await screen.findByText('Received Back')
  const card = screen.getByRole('article', { name: 'Offer from Rival' })
  expect(card?.getAttribute('aria-current')).toBe('true')
  expect(scrollIntoView).toHaveBeenCalledTimes(1)
})
it('leaves cards unmarked without a linked offer', async () => {
  start()
  await screen.findByText('Received Back')
  expect(document.querySelector('article[aria-current]')).toBeNull()
})
it('toggles hidden offers separately from history', async () => {
  start()
  await screen.findByText('Received Back')
  fireEvent.click(screen.getByLabelText('Show snoozed and dismissed'))
  await waitFor(() => expect(getIncomingTrades).toHaveBeenLastCalledWith(config, 'live', 'all'))
  fireEvent.click(screen.getByLabelText('Include past offers'))
  await waitFor(() => expect(getIncomingTrades).toHaveBeenLastCalledWith(config, 'all', 'all'))
})
it('requires exact confirmation, permits cancellation and guards repeat clicks', async () => {
  let resolve!: (r: typeof receipt) => void
  vi.mocked(publishIncoming).mockReturnValue(
    new Promise((r) => {
      resolve = r
    }),
  )
  start()
  await review()
  expect(screen.getByRole('dialog').textContent).toContain(offer.comment)
  expect(screen.getByRole('dialog').textContent).toContain('Sent Back (ESPN 111)')
  expect(screen.getByRole('dialog').textContent).toContain('Received Back (ESPN 222)')
  expect(screen.getByRole('dialog').textContent).toContain(
    'League 123 · Season 2026 · Your team 7 · Proposer Rival (team 8)',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(publishIncoming).not.toHaveBeenCalled()
  await review()
  confirm('accept', ' Yes ')
  fireEvent.click(screen.getByRole('button', { name: 'Queue accept' }))
  await waitFor(() => expect(publishIncoming).toHaveBeenCalledOnce())
  expect(publishIncoming).toHaveBeenCalledWith('123', {
    action: 'accept',
    approved_by: 'Manager',
    review_token: offer.review_token,
    comment: 'Yes',
  })
  resolve(receipt)
  await screen.findByText(/Queued, not sent to ESPN yet/)
  expect((screen.getByRole('button', { name: 'Decline' }) as HTMLButtonElement).disabled).toBe(true)
})
it('retains network uncertainty across remount without retrying', async () => {
  vi.mocked(publishIncoming).mockRejectedValue(new Error('Connection lost'))
  const view = start()
  await review('Decline')
  confirm('decline')
  await screen.findByText(/Outcome unknown.*Connection lost/)
  view.unmount()
  start()
  await screen.findByText(/Outcome unknown.*Connection lost/)
  expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(true)
  expect(publishIncoming).toHaveBeenCalledOnce()
})
it('blocks a changed original note during final verification', async () => {
  start()
  await review()
  vi.mocked(getIncomingTrades).mockResolvedValue([{ ...offer, comment: 'Changed' }])
  confirm()
  await screen.findByText(/changed this offer after you reviewed it/)
  expect(publishIncoming).not.toHaveBeenCalled()
})
it('unmounting during final verification prevents publication', async () => {
  const view = start()
  await review()
  let resolve!: (rows: (typeof offer)[]) => void
  vi.mocked(getIncomingTrades).mockReturnValue(
    new Promise((r) => {
      resolve = r
    }),
  )
  confirm()
  view.unmount()
  resolve([offer])
  await new Promise((r) => setTimeout(r, 0))
  expect(publishIncoming).not.toHaveBeenCalled()
})
it('queues counter negotiation only with a separately confirmed audit label', async () => {
  vi.mocked(publishIncoming).mockResolvedValue({
    ...receipt,
    kind: 'counter',
    action: null,
    decision_key: null,
  })
  start()
  await review('Counter')
  confirm('counter')
  await waitFor(() =>
    expect(publishIncoming).toHaveBeenCalledWith('123', {
      approved_by: 'Manager',
    review_token: offer.review_token,
      week: 5,
    }),
  )
  await screen.findByText(/Negotiation queued. No counter is sent to ESPN/)
})
it('triage validates a future snooze and only posts after explicit save', async () => {
  vi.mocked(triageIncoming).mockResolvedValue({
    ...offer,
    triage: { state: 'seen', by: 'Manager' },
  })
  start()
  await screen.findByText('Received Back')
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Snooze or dismiss…' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Snooze or dismiss…' }))
  fireEvent.change(await screen.findByLabelText('Your name'), {
    target: { value: 'Manager' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Mark seen' }))
  await waitFor(() =>
    expect(triageIncoming).toHaveBeenCalledWith('123', {
      state: 'seen',
      by: 'Manager',
    }),
  )
  expect(publishIncoming).not.toHaveBeenCalled()
})
it('failed refresh retains rows and blocks response actions', async () => {
  start()
  await screen.findByText('Received Back')
  vi.mocked(getIncomingTrades).mockRejectedValue(new Error('Read failed'))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  await screen.findByText(/Could not refresh/)
  expect(screen.getByText('Received Back')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(true)
})
it.each([404, 409, 422, 503, 500])(
  'handles HTTP %s without claiming an ESPN response',
  async (status) => {
    const { ApiError } = await import('../../api/client')
    vi.mocked(publishIncoming).mockRejectedValue(new ApiError(status, 'Core reason'))
    start()
    await review()
    confirm()
    await screen.findByText(status === 404 ? /Offer not found/ : /Core reason/)
    expect(publishIncoming).toHaveBeenCalledOnce()
    expect(screen.queryByText('Responded — accepted in ESPN.')).toBeNull()
    expect(screen.queryByText('Accept queued')).toBeNull()
    expect(screen.queryByText('Another response is already queued for this offer.')).toBeNull()
    if (status === 404) {
      expect(screen.getByText('Accept not sent')).toBeTruthy()
      expect(screen.getByText('Response not sent')).toBeTruthy()
      expect(screen.getByText(/Your earlier response was not sent/)).toBeTruthy()
    }
    if (status === 503) expect(screen.getByText('Accept outcome unknown')).toBeTruthy()
  },
)
it('shows past offers by their outcome, never as in progress', async () => {
  vi.mocked(getIncomingTrades).mockResolvedValue([
    { ...offer, status: 'accepted', decision: { outcome: 'accepted' }, response: { id: 4, status: 'responded', action: 'accept', decision_key: null } },
    { ...offer, id: 2, espn_transaction_id: '124', status: 'closed_unknown' },
  ])
  start()
  await screen.findByText('Responded — accepted in ESPN.')
  expect(screen.getByText('Closed with unknown outcome — manual verification required.')).toBeTruthy()
  expect(screen.queryByText(/in progress/)).toBeNull()
  expect(screen.queryByText('Response queued')).toBeNull()
  expect(screen.queryByText(/queued$/)).toBeNull()
  expect(screen.getByText('0 awaiting your response')).toBeTruthy()
})
it('keeps the filters on screen when a filtered read fails', async () => {
  start()
  await screen.findByText('Received Back')
  vi.mocked(getIncomingTrades).mockRejectedValue(new Error('History read failed'))
  fireEvent.click(screen.getByLabelText('Include past offers'))
  await screen.findByText('Could not load your offers')
  fireEvent.click(screen.getByLabelText('Include past offers'))
  expect((screen.getByLabelText('Include past offers') as HTMLInputElement).checked).toBe(false)
})
it('shows position, NFL team and return week matched by ESPN id only', async () => {
  const player = (espn_id: string, player_id: string, extra = {}) => ({
    espn_id, player_id, name: null, position: 'RB', nfl_team: 'DEN', slot: null, eligible_slots: [],
    injury_status: 'ACTIVE', injury: null, metrics: {}, ...extra,
  })
  vi.mocked(getTradeContext).mockResolvedValue({ teams: {
    '8': { roster: [player('222', 's222', { injury_status: 'OUT', injury: { status: 'OUT', fantasy_status: 'OUT', injury_type: null, return_date: null, expected_return_week: 9, reported_at: null } })] },
    // A core id equal to the sent player's ESPN id must not match him.
    '3': { roster: [player('999', '111', { position: 'K', nfl_team: 'DAL', injury_status: 'SUSPENSION' })] },
  } } as never)
  start()
  await screen.findByText('O · back wk 9')
  expect(screen.getByText('RB · DEN')).toBeTruthy()
  expect(screen.queryByText('K · DAL')).toBeNull()
  expect(screen.queryByText(/SUSP/)).toBeNull()
})
it('keeps a vanished offer on its card rather than the changed-offer alert', async () => {
  start()
  await review()
  vi.mocked(getIncomingTrades).mockResolvedValue([])
  confirm()
  await screen.findByText(/cannot be uniquely verified/)
  expect(screen.queryByText(/changed this offer after you reviewed it/)).toBeNull()
  expect(publishIncoming).not.toHaveBeenCalled()
})
it('a storage failure before POST prevents publication', async () => {
  start()
  await review()
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage unavailable')
  })
  try {
    confirm()
    await screen.findByText('Storage unavailable')
    expect(publishIncoming).not.toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})
it('a storage failure after POST retains the durable unknown marker', async () => {
  start()
  await review()
  const original = Storage.prototype.setItem
  let count = 0
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value,
  ) {
    if (++count > 1) throw new Error('Storage unavailable')
    original.call(this, key, value)
  })
  try {
    confirm()
    await waitFor(() => expect(publishIncoming).toHaveBeenCalledOnce())
    await screen.findByText(/Outcome unknown — checking publication/)
    expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
  } finally {
    spy.mockRestore()
  }
})
it('confirmed outcomes remain discoverable after the offer leaves the live list', async () => {
  start()
  await review()
  confirm()
  await screen.findByText(/Queued, not sent to ESPN yet/)
  vi.mocked(getIncomingTrades).mockImplementation(async (_config, status) =>
    status === 'all' ? [{ ...offer, status: 'accepted', decision: { outcome: 'accepted' } }] : [],
  )
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  await screen.findByText('Responded — accepted in ESPN.')
  expect(publishIncoming).toHaveBeenCalledOnce()
})
it('snooze refuses past dates then sends an aware future timestamp', async () => {
  vi.mocked(triageIncoming).mockResolvedValue({
    ...offer,
    triage: { state: 'snoozed' },
  })
  start()
  await screen.findByText('Received Back')
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Snooze or dismiss…' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Snooze or dismiss…' }))
  fireEvent.change(await screen.findByLabelText('Your name'), {
    target: { value: 'Manager' },
  })
  fireEvent.change(screen.getByLabelText('Snooze until'), {
    target: { value: '2000-01-01T12:00' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Snooze' }))
  await screen.findByText('Choose a future snooze time.')
  expect(triageIncoming).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Snooze until'), {
    target: { value: '2099-01-01T12:00' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Snooze' }))
  await waitFor(() =>
    expect(triageIncoming).toHaveBeenCalledWith('123', {
      state: 'snoozed',
      by: 'Manager',
      snooze_until: new Date('2099-01-01T12:00').toISOString(),
    }),
  )
})
it('decline remains usable when the current week cannot be read', async () => {
  vi.mocked(getCurrentWeek).mockRejectedValue(new Error('Week unavailable'))
  vi.mocked(publishIncoming).mockResolvedValue({ ...receipt, action: 'decline' })
  start()
  await review('Decline')
  confirm('decline')
  await waitFor(() =>
    expect(publishIncoming).toHaveBeenCalledWith('123', {
      action: 'decline',
      approved_by: 'Manager',
    review_token: offer.review_token,
    }),
  )
})
it.each(['null', '{}', 'corrupted'])(
  'malformed stored safety state %s fails closed',
  async (raw) => {
    sessionStorage.setItem('fantasy-web-ui.inbox-action.123:7:2026:live:123', raw)
    start()
    await screen.findByText('Received Back')
    await screen.findByText(/Stored outcome is unknown/)
    expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
  },
)

it('offers Retry only on a row whose worker response ESPN rejected or left unknown', async () => {
  const response = {
    id: 41,
    status: 'rejected' as const,
    action: 'decline',
    decision_key: 'a'.repeat(64),
  }
  vi.mocked(getIncomingTrades).mockResolvedValue([
    { ...offer, response },
    {
      ...offer,
      id: 2,
      espn_transaction_id: '124',
      response: { ...response, id: 42, status: 'responding' },
    },
  ])
  start()
  expect(await screen.findByRole('button', { name: 'Retry decline' })).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /^Retry / })).toHaveLength(1)
})
it('reconciles network uncertainty to a matching recorded queue publication without replay', async () => {
  vi.mocked(publishIncoming).mockImplementation(async () => {
    const marker = JSON.parse(
      sessionStorage.getItem('fantasy-web-ui.inbox-action.123:7:2026:live:123')!,
    )
    vi.mocked(getIncomingTrades).mockResolvedValue([
      {
        ...offer,
        publications: [
          {
            kind: 'decision',
            status: 'queued',
            tracking_id: 'track',
            approved_by: 'Manager',
            approved_at: new Date().toISOString(),
            fingerprint: offer.fingerprint!,
            action: 'accept',
            decision_key: marker.decisionKey,
          },
        ],
      },
    ])
    throw new Error('Connection lost')
  })
  start()
  await review()
  confirm()
  await screen.findByText(DECISION_QUEUED)
  expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(true)
  expect(publishIncoming).toHaveBeenCalledOnce()
})
it('only a new matching failed-before-publication claim permits another explicit confirmation', async () => {
  const { ApiError } = await import('../../api/client')
  vi.mocked(publishIncoming).mockImplementationOnce(async () => {
    const marker = JSON.parse(
      sessionStorage.getItem('fantasy-web-ui.inbox-action.123:7:2026:live:123')!,
    )
    vi.mocked(getIncomingTrades).mockResolvedValue([
      {
        ...offer,
        publications: [
          {
            kind: 'decision',
            status: 'failed_before_publish',
            tracking_id: 'new-failed',
            approved_by: 'Manager',
            approved_at: new Date().toISOString(),
            fingerprint: offer.fingerprint!,
            action: 'accept',
            decision_key: marker.decisionKey,
          },
        ],
      },
    ])
    throw new ApiError(503, 'Publication failed')
  })
  start()
  await review()
  confirm()
  await screen.findByText('Failed before publication — review the same request again to retry.')
  await review()
  confirm()
  await waitFor(() => expect(publishIncoming).toHaveBeenCalledTimes(2))
})
it('blocks a retry when the inbox refresh fails', async () => {
  vi.mocked(getIncomingTrades).mockResolvedValue([
    {
      ...offer,
      decision: { outcome: 'rejected', comment: 'Previous response' },
      response: { id: 41, status: 'rejected', action: 'accept', decision_key: 'b'.repeat(64) },
    },
  ])
  start()
  await screen.findByRole('button', { name: 'Retry accept' })
  vi.mocked(getIncomingTrades).mockRejectedValue(new Error('Read failed'))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  await screen.findByText(/Could not refresh/)
  expect((screen.getByRole('button', { name: 'Retry accept' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
})
it('accept retry requires a current non-stale score too', async () => {
  vi.mocked(getIncomingTrades).mockResolvedValue([
    {
      ...offer,
      score: { ...offer.score!, stale: true },
      decision: { outcome: 'rejected' },
      response: { id: 41, status: 'rejected', action: 'accept', decision_key: 'b'.repeat(64) },
    },
  ])
  start()
  await screen.findByRole('button', { name: 'Retry accept' })
  expect((screen.getByRole('button', { name: 'Retry accept' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
})

const changedOffer = {
  ...offer,
  review_token: 'd'.repeat(64),
  send_espn_ids: ['333'],
  send_players: [{ espn_id: '333', name: 'New Send' }],
  other_items: [{ draft_pick: 2 }],
  comment: 'Updated proposer note',
}
it.each(['Accept', 'Decline', 'Counter'])('blocks %s when only the review token changes before POST', async action => {
  start()
  await review(action)
  vi.mocked(getIncomingTrades).mockResolvedValue([{ ...offer, review_token: changedOffer.review_token }])
  confirm(action.toLowerCase())
  await screen.findByText(/changed this offer after you reviewed it/)
  expect(publishIncoming).not.toHaveBeenCalled()
})
it.each(['Accept', 'Decline', 'Counter'])('refreshes a %s token conflict and requires a new review without replay', async action => {
  vi.mocked(publishIncoming).mockImplementationOnce(async () => {
    vi.mocked(getIncomingTrades).mockResolvedValue([changedOffer])
    throw new ApiError(409, 'The offer changed since it was reviewed; reload it and review again.')
  })
  start()
  await review(action)
  confirm(action.toLowerCase())
  await screen.findByText(/changed this offer after you reviewed it/)
  await screen.findByText('New Send')
  expect(screen.getByTestId('previous-note').textContent).toBe(offer.comment)
  expect(screen.getByTestId('incoming-note').textContent).toBe(changedOffer.comment)
  expect(screen.getAllByText(/draft pick 2/).length).toBeGreaterThan(0)
  expect(publishIncoming).toHaveBeenCalledOnce()
  expect(vi.mocked(publishIncoming).mock.calls[0][1].review_token).toBe(offer.review_token)
  expect(sessionStorage.getItem('fantasy-web-ui.inbox-action.123:7:2026:live:123')).toBeNull()
  await review('Decline')
  expect((screen.getByRole('button', { name: 'Queue decline' }) as HTMLButtonElement).disabled).toBe(true)
  confirm('decline')
  await waitFor(() => expect(publishIncoming).toHaveBeenCalledTimes(2))
  expect(vi.mocked(publishIncoming).mock.calls[1][1].review_token).toBe(changedOffer.review_token)
})
it('permits advisory and name updates while sending the reviewed token', async () => {
  start()
  await review()
  vi.mocked(getIncomingTrades).mockResolvedValue([{
    ...offer,
    send_players: [{ espn_id: '111', name: 'Resolved name' }],
    score: { ...offer.score!, scored_at: '2026-10-08T12:00:00Z' },
    last_seen_at: '2026-10-08T12:00:00Z',
    triage: { state: 'seen' },
  }])
  confirm()
  await waitFor(() => expect(publishIncoming).toHaveBeenCalledOnce())
  expect(vi.mocked(publishIncoming).mock.calls[0][1].review_token).toBe(offer.review_token)
})
it.each(['', 'bad', undefined])('disables publications for an unavailable review token %s', async token => {
  vi.mocked(getIncomingTrades).mockResolvedValue([{ ...offer, review_token: token as string }])
  start()
  await screen.findByText('Received Back')
  for (const name of ['Accept', 'Decline', 'Counter'])
    expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true)
  expect(publishIncoming).not.toHaveBeenCalled()
})
it('refreshes a Retry token conflict without replay and sends the new reviewed version only after confirmation', async () => {
  const response = { id: 41, status: 'rejected' as const, action: 'decline', decision_key: 'a'.repeat(64) }
  const row = { ...offer, response }
  vi.mocked(getIncomingTrades).mockResolvedValue([row])
  vi.mocked(retryIncomingDecision).mockImplementationOnce(async () => {
    vi.mocked(getIncomingTrades).mockResolvedValue([{ ...changedOffer, response }])
    throw new ApiError(409, 'The offer changed since it was reviewed')
  })
  start()
  async function retryReview() {
    await waitFor(() => expect((screen.getByRole('button', { name: 'Retry decline' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Retry decline' }))
    await screen.findByLabelText('Your name')
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Manager' } })
    fireEvent.click(screen.getByLabelText('I reviewed these exact players and notes.'))
    fireEvent.click(screen.getByRole('button', { name: 'Retry decline and queue' }))
  }
  await retryReview()
  await screen.findByText(/changed this offer after you reviewed it/)
  await screen.findByText('New Send')
  expect(retryIncomingDecision).toHaveBeenCalledOnce()
  expect(retryIncomingDecision).toHaveBeenCalledWith('123', response, 'Manager', false, offer.review_token)
  vi.mocked(retryIncomingDecision).mockResolvedValue({ ...receipt, action: 'decline', decision_key: response.decision_key, kind: 'decision', retry_of: 41 })
  await retryReview()
  await waitFor(() => expect(retryIncomingDecision).toHaveBeenCalledTimes(2))
  expect(retryIncomingDecision).toHaveBeenLastCalledWith('123', response, 'Manager', false, changedOffer.review_token)
})

it('does not retry when the final re-read returns a different review token', async () => {
  const response = { id: 41, status: 'rejected' as const, action: 'decline', decision_key: 'a'.repeat(64) }
  vi.mocked(getIncomingTrades).mockResolvedValue([{ ...offer, response }])
  start()
  await waitFor(() => expect((screen.getByRole('button', { name: 'Retry decline' }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Retry decline' }))
  await screen.findByLabelText('Your name')
  vi.mocked(getIncomingTrades).mockResolvedValue([{ ...changedOffer, response }])
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Manager' } })
  fireEvent.click(screen.getByLabelText('I reviewed these exact players and notes.'))
  fireEvent.click(screen.getByRole('button', { name: 'Retry decline and queue' }))
  await screen.findByText(/changed this offer after you reviewed it/)
  expect(retryIncomingDecision).not.toHaveBeenCalled()
})
const reply = { ...offer, related_transaction_id: 'ours-1', thread_root_id: '100' }
function threadOf(ourCounters: number) {
  const turns = []
  for (let i = 1; i <= ourCounters; i += 1) {
    turns.push({
      side: 'theirs' as const,
      espn_transaction_id: i === 1 ? '100' : `reply-${i - 1}`,
      status: 'countered',
      proposing_team_id: '8',
      counters: null,
      comment: null,
      send_players: [{ espn_id: '111', name: 'Sent Back' }],
      receive_players: [{ espn_id: '333', name: 'Earlier Ask' }],
      proposed_date: `2026-10-0${i}T12:00:00Z`,
      expiration_date: null,
      exit_reason: null,
    })
    turns.push({
      side: 'ours' as const,
      espn_transaction_id: `ours-${i}`,
      status: 'countered',
      proposing_team_id: null,
      counters: i === 1 ? '100' : `reply-${i - 1}`,
      comment: null,
      send_players: [{ espn_id: '444', name: 'Our Offer' }],
      receive_players: [{ espn_id: '333', name: 'Earlier Ask' }],
      proposed_date: `2026-10-0${i}T14:00:00Z`,
      expiration_date: null,
      exit_reason: null,
    })
  }
  turns.push({
    side: 'theirs' as const,
    espn_transaction_id: '123',
    status: 'open',
    proposing_team_id: '8',
    counters: null,
    comment: null,
    send_players: offer.send_players,
    receive_players: offer.receive_players,
    proposed_date: '2026-10-07T12:00:00Z',
    expiration_date: offer.expiration_date,
    exit_reason: null,
  })
  return {
    thread_root_id: '100',
    state: 'awaiting_us' as const,
    our_counters: ourCounters,
    counter_limit: 3,
    turns,
  }
}
it('does not read a thread for an offer that starts no negotiation', async () => {
  start()
  await screen.findByRole('article', { name: 'Offer from Rival' })
  expect(getIncomingThread).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('Negotiation history')).toBeNull()
})
it('shows a reply’s negotiation history with every turn in order', async () => {
  vi.mocked(getIncomingTrades).mockResolvedValue([reply])
  vi.mocked(getIncomingThread).mockResolvedValue(threadOf(1))
  start()
  await screen.findByText('Your move')
  expect(getIncomingThread).toHaveBeenCalledWith(config, '123')
  expect(screen.getByText('1 of 3 counters used')).toBeTruthy()
  const turns = screen.getAllByRole('listitem').map((li) => li.textContent ?? '')
  const history = turns.filter((t) => / offered| countered/.test(t))
  expect(history[0]).toMatch(/^Rival offered: you receive Earlier Ask; you send Sent Back · countered/)
  expect(history[1]).toMatch(/^You countered: you receive Earlier Ask; you send Our Offer · countered/)
  expect(history[2]).toMatch(/^Rival offered \(this offer\): you receive Received Back/)
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Counter' }) as HTMLButtonElement).disabled).toBe(false),
  )
})
it('disables Counter once the negotiation reached its counter limit', async () => {
  vi.mocked(getIncomingTrades).mockResolvedValue([reply])
  vi.mocked(getIncomingThread).mockResolvedValue(threadOf(3))
  start()
  await screen.findByText('3 of 3 counters used')
  expect((screen.getByRole('button', { name: 'Counter' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getAllByText(/already has 3 counters from you/).length).toBeGreaterThan(0)
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Decline' }) as HTMLButtonElement).disabled).toBe(false),
  )
})
it('keeps the offer actionable when its history cannot be read', async () => {
  vi.mocked(getIncomingTrades).mockResolvedValue([reply])
  vi.mocked(getIncomingThread).mockRejectedValue(new Error('core down'))
  start()
  await screen.findByText('Negotiation history unavailable: core down')
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Counter' }) as HTMLButtonElement).disabled).toBe(false),
  )
})
