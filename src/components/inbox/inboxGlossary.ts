import { glossaryHref } from '../ui/glossaryHref'
import { tradeGlossary } from '../tradeScore/tradeGlossary'

/** One-sentence explanations for terms on the Inbox page, shown through InfoTip. The glossary
 * page holds the full explanation. */
export const inboxGlossary = {
  tradeScore: {
    text: "How much this trade changes your team's value over the scored weeks. Positive is good for you.",
    href: glossaryHref('trade-score'),
  },
  lastChecked: {
    text: 'Each offer shows when we last saw it in ESPN. Refresh reloads what we have stored; it does not ask ESPN for new offers.',
    href: glossaryHref('last-checked'),
  },
  vorp: {
    text: tradeGlossary.vorp,
    href: glossaryHref('vorp'),
  },
} as const
