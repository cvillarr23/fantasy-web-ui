/** The docs site's glossary page; each term links to its own heading there. */
export const GLOSSARY_URL = 'https://fantasy-docs.roo-net.cc/ui/user-guide/glossary'

export function glossaryHref(anchor: string): string {
  return `${GLOSSARY_URL}#${anchor}`
}
