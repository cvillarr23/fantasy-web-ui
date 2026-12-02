import { glossaryHref } from '../ui/glossaryHref'
import { tradeGlossary } from '../tradeScore/tradeGlossary'

/** One-sentence explanations for terms on the Standings & leaders page, shown through InfoTip.
 * The glossary page holds the full explanation. */
export const leagueGlossary = {
  points: {
    text: 'Points for is the fantasy points a team has scored this season; points against is what its opponents scored against it. A dash means no data yet.',
    href: glossaryHref('actual-points'),
  },
  strength: {
    text: tradeGlossary.strength,
    href: glossaryHref('strength'),
  },
  difficulty: {
    text: 'The average strength of the fantasy opponents a team faces in the coming weeks: hard, average or easy. Byes and opponents of unknown strength are left out.',
    href: glossaryHref('upcoming-matchup-difficulty'),
  },
  leaderPoints: {
    text: "Fantasy points in the week shown, or season totals when Season totals is on. Projected is ESPN's estimate for the week.",
    href: glossaryHref('actual-points'),
  },
} as const
