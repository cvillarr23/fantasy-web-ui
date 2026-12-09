import { glossaryHref } from '../ui/glossaryHref'

/** One-sentence explanations for terms on the Move review page, shown through InfoTip. The
 * glossary page holds the full explanation. */
export const moveGlossary = {
  lineupImpact: {
    text: 'How many projected fantasy points your best starting lineup gains or loses with this move, summed over the weeks shown. Weeks with incomplete data are left out.',
    href: glossaryHref('lineup-impact'),
  },
  projectedPoints: {
    text: "ESPN's projected fantasy points for the best eligible starting lineup on each roster. A dash means that week is missing data.",
    href: glossaryHref('projected-points'),
  },
  margin: {
    text: "Your lineup's projected total minus your opponent's for that week, before and after the move. Right of the line is a projected win.",
    href: glossaryHref('margin-vs-opponent'),
  },
  vorp: {
    text: 'Value over a replacement-level player at the same position, per week. It is a value comparison, not fantasy points.',
    href: glossaryHref('vorp'),
  },
} as const
