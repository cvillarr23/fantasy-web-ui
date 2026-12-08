import { glossaryHref } from '../ui/glossaryHref'

/** One-sentence explanations for terms on the Submissions & sessions pages, shown through
 * InfoTip. The glossary page holds the full explanation. */
export const activityGlossary = {
  status: {
    text: 'Queued: waiting for the worker. Sending to ESPN: being sent or checked. Done: confirmed on your ESPN roster. Refused: turned down, nothing changed. Check ESPN: sent but not confirmed, so look at ESPN before retrying.',
    href: glossaryHref('submission-status'),
  },
  attempts: {
    text: 'How many times the worker tried to send this to ESPN. It retries short failures on its own.',
    href: glossaryHref('submission-status'),
  },
  evidence: {
    text: 'What the app saw on your ESPN roster the last time it checked. A submission is Done only when this matches what was sent.',
    href: glossaryHref('verification-evidence'),
  },
  historical: {
    text: 'Runs imported from the old run log. They recorded whether the bot ran, not whether ESPN changed, so they have no evidence.',
    href: glossaryHref('submission-status'),
  },
} as const
