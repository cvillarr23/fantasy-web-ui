/** The docs site's glossary page; each term links to its own heading there. */
export const GLOSSARY_URL = 'https://fantasy-docs.roo-net.cc/ui/user-guide/glossary'

export function glossaryHref(anchor: string): string {
  return `${GLOSSARY_URL}#${anchor}`
}

/** One-sentence explanations for terms on the Waivers page, shown through InfoTip. The
 * glossary page holds the full explanation. */
export const waiverGlossary = {
  vorp: {
    text: 'Value over a replacement-level player at the same position, per week. It is a value comparison, not fantasy points.',
    href: glossaryHref('vorp'),
  },
  lineupGain: {
    text: 'How much your best starting lineup gains (in VORP) over the valued weeks. A player counts only in weeks he would start.',
    href: glossaryHref('starting-lineup-gain'),
  },
  byeCrunch: {
    text: 'A week where NFL byes leave a starting slot empty or force a replacement-level starter.',
    href: glossaryHref('bye-crunch'),
  },
} as const
