import { escapeHtml } from './email'
import { formatForEmail, formatTimeIn } from './timezone'

// Three days before an event that still has open volunteer spots, the
// church's admins get one email listing what is still open, with a link to
// the event where they can ask past volunteers to cover, copy a group text or
// print a poster. It runs inside the daily shift-reminders job, so there is
// no extra cron line, and the 24-hour window means each event is covered by
// exactly one run.

export const HEADS_UP_DAYS = 3
const HOUR = 3_600_000

/** Events starting between 72 and 96 hours from now get their heads-up today. */
export function headsUpWindow(now: number): { from: string; to: string } {
  return {
    from: new Date(now + HEADS_UP_DAYS * 24 * HOUR).toISOString(),
    to: new Date(now + (HEADS_UP_DAYS + 1) * 24 * HOUR).toISOString(),
  }
}

/** A daily run that already finished this recently was a retry; it doesn't send the heads-up twice. */
export const HEADS_UP_RETRY_GAP_MS = 20 * HOUR

export type HeadsUpShift = { id: string; event_id: string; title: string; starts_at: string | null; capacity: number | null }
export type HeadsUpEvent = { id: string; title: string; starts_at: string }

export type HeadsUpItem = {
  event: HeadsUpEvent
  open: number
  shifts: { title: string; time: string | null; open: number }[]
}

/** Each event's shifts that still need people, with the event's total; events with nothing open are left out. */
export function openByEvent(
  events: HeadsUpEvent[],
  shifts: HeadsUpShift[],
  confirmedByShift: Record<string, number>,
  timeZone: string,
): HeadsUpItem[] {
  return events
    .slice()
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((event) => {
      const open = shifts
        .filter((s) => s.event_id === event.id)
        .map((s) => ({ shift: s, open: Math.max(0, (s.capacity ?? 0) - (confirmedByShift[s.id] ?? 0)) }))
        .filter((s) => s.open > 0)
        .sort((a, b) => (a.shift.starts_at ?? '').localeCompare(b.shift.starts_at ?? '') || a.shift.title.localeCompare(b.shift.title))
        .map(({ shift, open }) => ({ title: shift.title, time: shift.starts_at ? formatTimeIn(shift.starts_at, timeZone) : null, open }))
      return { event, open: open.reduce((sum, s) => sum + s.open, 0), shifts: open }
    })
    .filter((item) => item.open > 0)
}

const spots = (n: number) => `${n} ${n === 1 ? 'spot' : 'spots'}`

/** The admins' email for one church, or null when nothing is open. */
export function headsUpEmail(opts: { orgName: string; timeZone: string; appUrl: string; items: HeadsUpItem[] }): { subject: string; html: string } | null {
  const { items } = opts
  if (items.length === 0) return null
  const total = items.reduce((sum, i) => sum + i.open, 0)
  const subject = items.length === 1
    ? `${items[0].event.title} is in ${HEADS_UP_DAYS} days: ${spots(total)} still open`
    : `${items.length} events in ${HEADS_UP_DAYS} days still have ${spots(total)} open`

  const e = escapeHtml
  const blocks = items.map((item) => {
    const url = `${opts.appUrl}/events/${item.event.id}?tab=shifts`
    const rows = item.shifts
      .map((s) => `<li>${e(s.title)}${s.time ? ` (${e(s.time)})` : ''}: ${spots(s.open)} open</li>`)
      .join('')
    return `
      <p style="margin:20px 0 4px;"><strong>${e(item.event.title)}</strong>, ${e(formatForEmail(item.event.starts_at, opts.timeZone))}</p>
      <ul style="margin:0 0 8px; padding-left:20px;">${rows}</ul>
      <p style="margin:0;"><a href="${url}" style="color:#1b3d33; font-weight:bold;">Open the event</a></p>
    `
  }).join('')

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color:#374151; font-size:15px; line-height:1.6;">
      <p>Hi,</p>
      <p>${items.length === 1 ? 'This event is' : 'These events are'} ${HEADS_UP_DAYS} days away and still ${items.length === 1 ? 'needs' : 'need'} volunteers:</p>
      ${blocks}
      <p style="margin-top:20px;">On the event's page you can ask people who have served before to take the open spots with one tap, copy a ready-made group text, or print a poster with a QR code for the lobby.</p>
      <p style="color:#9ca3af; font-size:12px; margin-top:24px;">Canopy, for ${e(opts.orgName)}. Admins get this note ${HEADS_UP_DAYS} days before an event that still has open spots.</p>
    </div>
  `
  return { subject, html }
}
