import { glossaryHref } from '../ui/glossaryHref'

/** One-sentence explanations for terms on the Scoreboard page, shown through InfoTip. The
 * glossary page holds the full explanation. */
export const scoreboardGlossary = {
  points: {
    text: "Actual is the fantasy points a team has scored so far; a dash means nothing yet, usually because its games have not started. Projected is ESPN's estimate for the whole week.",
    href: glossaryHref('actual-points'),
  },
  winChance: {
    text: "ESPN's live win probability while games are under way. Before kickoff, or when ESPN sends none, it is our own estimate from the projected totals.",
    href: glossaryHref('win-chance'),
  },
} as const
