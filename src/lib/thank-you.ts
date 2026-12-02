import { MAX_SUBJECT } from './volunteer-message-limits'

// The note a coordinator can send the volunteers after an event: a thank-you
// and, when the church has its sign-up link, an easy way to serve again. It
// only fills in the email form; the coordinator edits it before sending.

export function thankYouMessage({ eventTitle, volunteerUrl }: { eventTitle: string; volunteerUrl: string | null }) {
  const title = eventTitle.trim()
  const long = `Thank you for serving at ${title}`
  const subject = title && long.length <= MAX_SUBJECT ? long : 'Thank you for serving'
  const lines = [
    `Thank you for serving${title ? ` at ${title}` : ''}. Because you gave your time, everyone who came was welcomed and cared for, and we're so grateful for you.`,
  ]
  if (volunteerUrl) lines.push(`Want to serve again? Pick your next shift here, no account needed: ${volunteerUrl}`)
  return { subject, message: lines.join('\n\n') }
}
