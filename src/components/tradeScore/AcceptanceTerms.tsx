import { List, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import type { TradeScoreAcceptance } from '../../api/types'
import { MissingNumber } from '../ui/MissingNumber'
import { hasNoOfferHistory, hasOfferHistoryUnavailable, percentText, signedScore } from './tradeScoreFormat'

/** The terms behind an acceptance estimate. Each is an adjustment to the log-odds of acceptance
 * (positive pushes toward yes), so it is signed and not a percent. */
export function AcceptanceTerms({ acceptance }: { acceptance: TradeScoreAcceptance }) {
  const { terms, inputs } = acceptance
  const term = (value: number | null, digits = 2): ReactNode => (value == null ? <MissingNumber /> : signedScore(value, digits))
  const { history } = inputs
  const rate = history.league_rate == null ? <MissingNumber /> : percentText(history.league_rate)
  return (
    <div aria-label="Acceptance terms">
      {hasNoOfferHistory(acceptance.unavailable_inputs)
        ? <Text size="sm">No offer history yet: this estimate leans on the league-wide acceptance rate ({rate}).</Text>
        : hasOfferHistoryUnavailable(acceptance.unavailable_inputs)
          ? <Text size="sm">Offer history unavailable: this estimate leans on the league-wide acceptance rate ({rate}).</Text>
          : <Text size="sm">Their history with us: {history.accepted} accepted, {history.declined} declined, {history.expired} expired of {history.offers} offers.</Text>}
      <List size="sm">
        <List.Item>History: {term(terms.base_logit)}</List.Item>
        <List.Item>Activity: {term(terms.activity)}</List.Item>
        <List.Item>Fairness: {term(terms.fairness)}</List.Item>
        <List.Item>Market: {term(terms.market)}</List.Item>
      </List>
    </div>
  )
}
