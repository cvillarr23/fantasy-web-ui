import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { ApiError, getCurrentWeek } from '../../api/client'
import { getIncomingTrades, publishIncoming } from '../../api/tradeInbox'
import { validApprover } from '../../api/tradeApproval'
import type { DraftConfig, TradeContextPlayer } from '../../api/types'
import type { InboxAction, IncomingTrade } from '../../api/tradeInboxTypes'
import {
  reviewConflict,
  actionReason,
  attemptKey,
  attemptKind,
  DECISION_QUEUED,
  decisionKey,
  readAttempt,
  recordAttempt,
  retryProven,
  reviewSignature,
  saveAttempt,
  useAttempt,
} from './inboxState'
import type { InboxAttempt } from './inboxState'
import { counterLimitReason, useIncomingThread } from './incomingThread'
import { OfferSides } from './OfferSides'
import { otherItemsText } from './inboxSummary'
// The page explains a changed offer in its own alert, so the card does not repeat it.
class OfferChangedError extends Error {
  constructor() {
    super('Offer changed or cannot be uniquely verified. Refresh and review again.')
  }
}

export function IncomingTradeActions({
  row,
  config,
  week,
  disabled,
  refresh,
  onOfferChanged,
  teamName,
  players,
  paused = false,
  extra,
}: {
  row: IncomingTrade
  /** The proposing team, for the review dialog. */
  teamName: string
  players?: ReadonlyMap<string, TradeContextPlayer>
  /** The inbox could not refresh: every response waits until it does. */
  paused?: boolean
  /** Secondary controls at the end of the row, such as Retry and Snooze or dismiss. */
  extra?: ReactNode
  config: DraftConfig
  week?: number
  disabled: boolean
  onOfferChanged: (row: IncomingTrade) => void
  refresh: () => void
}) {
  const thread = useIncomingThread(config, row)
  const reasonFor = (a: InboxAction) =>
    actionReason(row, config, week, a) ?? (a === 'counter' ? counterLimitReason(thread.data) : null)
  const key = attemptKey(config, row.espn_transaction_id)
  const attempt = useAttempt(key)
  const [action, setAction] = useState<InboxAction | null>(null)
  const [busy, setBusy] = useState(false)
  const [verified, setVerified] = useState(false)
  const [checked, setChecked] = useState(false)
  const [label, setLabel] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  // Verification may refresh evidence, but approval stays bound to the displayed offer.
  const [reviewed, setReviewed] = useState(row)
  const lock = useRef(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const retry = Boolean(attempt && retryProven(attempt, row))
  const blocked = disabled || Boolean(attempt && !retry)

  async function verify(selected: InboxAction, snapshot = reviewed) {
    const [rows, period] = await Promise.all([
      getIncomingTrades(config, 'all', 'all'),
      selected === 'decline' ? Promise.resolve({ week }) : getCurrentWeek(config.season),
    ])
    const copies = rows.filter((r) => r.espn_transaction_id === row.espn_transaction_id)
    // A vanished or duplicated offer is this card's problem; only a changed one gets the page
    // alert that compares it with what was reviewed.
    if (copies.length !== 1) {
      setAction(null)
      refresh()
      throw new Error('Offer cannot be uniquely verified: it is missing or listed twice. Refresh and review again.')
    }
    if (reviewSignature(copies[0]) !== reviewSignature(snapshot)) {
      onOfferChanged(snapshot)
      setAction(null)
      throw new OfferChangedError()
    }
    if (selected !== 'decline' && period.week !== week)
      throw new Error('Current week changed. Refresh and review again.')
    const reason = actionReason(copies[0], config, period.week, selected)
    if (reason) throw new Error(reason)
    return copies[0]
  }
  async function review(selected: InboxAction) {
    if (lock.current || blocked || reasonFor(selected)) return
    lock.current = true
    setReviewed(row)
    setAction(selected)
    setBusy(true)
    setVerified(false)
    setChecked(false)
    setLabel('')
    setComment('')
    setError('')
    try {
      await verify(selected, row)
      if (active.current) setVerified(true)
    } catch (err) {
      if (active.current && !(err instanceof OfferChangedError))
        setError(err instanceof Error ? err.message : 'Verification failed.')
    } finally {
      lock.current = false
      if (active.current) setBusy(false)
    }
  }
  async function confirm() {
    if (
      !action ||
      lock.current ||
      blocked ||
      !verified ||
      !checked ||
      !validApprover(label) ||
      comment.length > 2000
    )
      return
    lock.current = true
    setBusy(true)
    setError('')
    let sent = false
    let marker: InboxAttempt | undefined
    try {
      const current = await verify(action)
      if (!active.current) return
      const normalized = comment.trim() || null
      const digest =
        action === 'counter' ? undefined : await decisionKey(current, action, normalized)
      if (!active.current) return
      const existing = readAttempt(key)
      if (existing) {
        const prior = JSON.parse(existing) as InboxAttempt
        if (!retryProven(prior, current) || prior.action !== action || prior.comment !== normalized)
          throw new Error(
            'An earlier request requires reconciliation. Only the same proven failed request can be reviewed again.',
          )
      }
      marker = {
        signature: reviewSignature(current),
        action,
        comment: normalized,
        approvedBy: label.trim(),
        startedAt: new Date().toISOString(),
        priorTrackingIds: current.publications.map((p) => p.tracking_id),
        decisionKey: digest,
        message: 'Outcome unknown — checking publication status. Do not repeat.',
      }
      // Store before sending so reloads and navigation cannot expose a second action.
      saveAttempt(key, marker)
      sent = true
      const response = await publishIncoming(
        current.espn_transaction_id,
        action === 'counter'
          ? {
              approved_by: label.trim(),
              week: week!,
              review_token: reviewed.review_token,
            }
          : {
              action,
              review_token: reviewed.review_token,
              approved_by: label.trim(),
              ...(normalized ? { comment: normalized } : {}),
            },
      )
      recordAttempt(key, {
        ...marker,
        response,
        message:
          action === 'counter'
            ? 'Negotiation queued. No counter is sent to ESPN; you approve it later with your outgoing proposals.'
            : DECISION_QUEUED,
      })
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'No verified response received.'
      const status = err instanceof ApiError ? err.status : 0
      const message =
        status === 404
          ? 'Offer not found. Refresh before reviewing again.'
          : status === 409
            ? `Request conflicted — reconciliation required. ${reason}`
            : status === 422
              ? `Request rejected — correct input and review again. ${reason}`
              : `Outcome unknown — manual verification required. ${reason}`
      if (sent && marker)
        recordAttempt(
          key,
          status === 422 || reviewConflict(err)
            ? null
            : { ...marker, message, outcome: status === 404 ? 'failed' : 'uncertain' },
        )
      if (reviewConflict(err)) onOfferChanged(reviewed)
      if (active.current && !reviewConflict(err) && !(err instanceof OfferChangedError))
        setError(sent ? message : reason)
    } finally {
      lock.current = false
      if (active.current) {
        setBusy(false)
        if (sent) {
          setAction(null)
          setChecked(false)
          setVerified(false)
        }
      }
      refresh()
    }
  }
  const blockedBy = {
    queued: 'Another response is already queued for this offer.',
    failed: 'Your earlier response was not sent. Check it in Activity before responding again.',
    uncertain: 'Your earlier response has an unknown outcome. Check it in Activity before responding again.',
  }
  const reasonList = (['accept', 'decline', 'counter'] as const).flatMap((a) => {
    const reason = reasonFor(a)
    return reason ? [[a, reason] as const] : []
  })
  // One shared reason (an earlier response still in flight) reads once, not once per button.
  const reasons = paused
    ? ['Responses are paused until the inbox refreshes.']
    : attempt && !retry
      ? [blockedBy[attemptKind(attempt, row) as 'queued' | 'failed' | 'uncertain']]
      : reasonList.length === 3 && new Set(reasonList.map(([, r]) => r)).size === 1
        ? [
            row.publications.some((p) => p.status === 'pending')
              ? blockedBy.uncertain
              : row.publications.some((p) => p.status === 'queued')
                ? blockedBy.queued
                : reasonList[0][1],
          ]
        : reasonList.map(([a, reason]) => `${a[0].toUpperCase() + a.slice(1)} unavailable: ${reason}`)
  return (
    <Stack gap="xs">
      <Group gap="xs" className="inbox-actions">
        {(['accept', 'decline', 'counter'] as const).map((a) => (
          <Button
            key={a}
            color={a === 'decline' ? 'red' : undefined}
            variant="light"
            disabled={
              blocked ||
              busy ||
              Boolean(reasonFor(a)) ||
              (retry && attempt?.action !== a)
            }
            onClick={() => {
              void review(a)
            }}
          >
            {a[0].toUpperCase() + a.slice(1)}
          </Button>
        ))}
        <span className="inbox-actions-spacer" />
        {extra}
      </Group>
      {reasons.length > 0 && (
        <div className="inbox-reasons">
          {reasons.map((reason) => (
            <Text key={reason} size="xs" c="dimmed">
              {reason}
            </Text>
          ))}
        </div>
      )}
      {error && !action && !attempt && <Alert color="yellow">{error}</Alert>}
      <Modal
        opened={action !== null}
        onClose={() => {
          if (!busy) setAction(null)
        }}
        title={`Review ${action ?? 'response'}`}
        closeOnClickOutside={!busy}
        closeOnEscape={!busy}
        withCloseButton={!busy}
      >
        <Stack>
          <Text size="sm" c="dimmed">
            League {config.league_id} · Season {config.season} · Your team {config.team_id} ·
            Proposer {teamName} (team {reviewed.proposing_team_id}) · ESPN offer{' '}
            {reviewed.espn_transaction_id}
          </Text>
          <div className="inbox-sides inbox-sides-dialog">
            <OfferSides receive={reviewed.receive_players} send={reviewed.send_players} players={players} showIds />
          </div>
          <div>
            <div className="inbox-note-label">Note from {teamName}</div>
            <div className="inbox-note">
              {reviewed.comment ?? <Text span c="dimmed">No note.</Text>}
            </div>
          </div>
          {reviewed.other_items.length > 0 && (
            <Text size="sm">Other items, not scored: {otherItemsText(reviewed.other_items)}</Text>
          )}
          <Alert color="yellow">
            {action === 'counter'
              ? 'This queues a negotiation. You approve the counter later with your outgoing proposals; nothing is sent to ESPN from here.'
              : `This queues your ${action} for this exact offer. Once responses are turned on, it will ${action} the trade in ESPN.`}
          </Alert>
          {action === 'counter' ? (
            <Text>Negotiation week: {week}</Text>
          ) : (
            <Textarea
              label="Your reply (optional)"
              description="Sent with your response. Separate from their note."
              value={comment}
              disabled={busy}
              onChange={(e) => {
                setComment(e.currentTarget.value)
                setChecked(false)
              }}
              error={comment.length > 2000 ? 'Maximum 2000 characters.' : undefined}
            />
          )}
          <TextInput
            label="Your name"
            description="Saved with the request for the audit log."
            value={label}
            disabled={busy}
            onChange={(e) => setLabel(e.currentTarget.value)}
          />
          <Checkbox
            label="I reviewed these exact players and notes."
            checked={checked}
            disabled={busy}
            onChange={(e) => setChecked(e.currentTarget.checked)}
          />
          {busy && !verified && <Text>Verifying current offer…</Text>}
          {action && error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" disabled={busy} onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                busy || !verified || !checked || !validApprover(label) || comment.length > 2000
              }
              onClick={() => {
                void confirm()
              }}
            >
              {action === 'counter' ? 'Queue negotiation' : `Queue ${action}`}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  )
}
