import { glossaryHref } from '../ui/glossaryHref'

/** One-sentence explanations for terms on the Analytics page, shown through InfoTip. The
 * glossary page holds the full explanation. */
export const analyticsGlossary = {
  vorp: {
    text: 'Value over replacement player: how much better a player is than the best free pickup at his position, for the week shown. A value comparison, not fantasy points.',
    href: glossaryHref('vorp'),
  },
  seasonVorp: {
    text: "The sum of a player's weekly VORP over the weeks he was valued this season. A value comparison, not fantasy points.",
    href: glossaryHref('vorp'),
  },
  projected: {
    text: 'The consensus projection (ESPN and Sleeper combined) for the week. These are fantasy points, unlike VORP. A dash means no projection yet.',
    href: glossaryHref('projected-points'),
  },
  actual: {
    text: 'Fantasy points scored in the week. A dash means the week has not been played yet, never zero.',
    href: glossaryHref('actual-points'),
  },
  backtest: {
    text: 'A backtest replays a past season week by week and compares our lineup, waiver and draft choices with simple baselines.',
    href: glossaryHref('backtest-results'),
  },
} as const
