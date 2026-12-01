import { glossaryHref } from './ui/glossaryHref'

/** Explanations for terms on the Gameday page's lineup, shown through InfoTip. */
export const lineupGlossary = {
  shortfall: {
    text: "A position where you can't fill every required starting slot with the players you roster. A thin bench alone doesn't count.",
    href: glossaryHref('position-shortfall'),
  },
  vorp: 'Value over a replacement-level player at the same position, averaged per week. It is a value comparison, not fantasy points.',
  trend: 'Recent news and rumor sentiment about this player. Trending up or down comes from reports, not from a projection. Hover the badge for its confidence and suggested action.',
  rosterDeficits: "Players rostered over the starters your league requires at that position. \"Short\" means you can't fill every required starting slot, so a thin bench alone doesn't count.",
  byeCrunch: 'A week where NFL byes leave you unable to fill a starting slot, or force a replacement-level starter.',
} as const
