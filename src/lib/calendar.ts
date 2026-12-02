// "Add to calendar" for volunteers: an .ics file (Apple Calendar, Outlook and
// most phone calendars open it) and a Google Calendar link. A shift that sits
// in the calendar people already check gets forgotten less often than one
// that only lives in an email.

export type CalendarShift = {
  /** Stays the same across downloads, so adding a shift twice updates it instead of duplicating it. */
  id: string
  title: string
  start: string
  end?: string | null
  location?: string | null
  description?: string | null
}

/** Shifts without an end time get this much room in the calendar. */
export const DEFAULT_SHIFT_MINUTES = 60

const UID_DOMAIN = 'canopy.ivulatechnologies.com'

function validDate(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Start and end of a shift; the end falls back to an hour after the start. */
export function shiftTimes(shift: Pick<CalendarShift, 'start' | 'end'>): { start: Date; end: Date } | null {
  const start = validDate(shift.start)
  if (!start) return null
  const end = validDate(shift.end)
  return { start, end: end && end > start ? end : new Date(start.getTime() + DEFAULT_SHIFT_MINUTES * 60_000) }
}

/** 2026-12-24T23:00:00.000Z → 20261224T230000Z */
function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Text values in an .ics file escape backslashes, semicolons, commas and line breaks. */
export function icsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Lines longer than 75 bytes continue on the next line after a space, without splitting a character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let current = ''
  let bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    const limit = parts.length === 0 ? 75 : 74
    if (bytes + size > limit) {
      parts.push(current)
      current = ''
      bytes = 0
    }
    current += char
    bytes += size
  }
  parts.push(current)
  return parts.join('\r\n ')
}

/** One calendar file holding every shift that has a start time. */
export function icsFile(shifts: CalendarShift[], now: Date = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ivula Technologies//Canopy//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const shift of shifts) {
    const times = shiftTimes(shift)
    if (!times) continue
    lines.push(
      'BEGIN:VEVENT',
      `UID:${shift.id}@${UID_DOMAIN}`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${utcStamp(times.start)}`,
      `DTEND:${utcStamp(times.end)}`,
      `SUMMARY:${icsText(shift.title)}`,
    )
    if (shift.location) lines.push(`LOCATION:${icsText(shift.location)}`)
    if (shift.description) lines.push(`DESCRIPTION:${icsText(shift.description)}`)
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(shift.title)}`, 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** A link that opens Google Calendar with the shift filled in; null when the shift has no start time. */
export function googleCalendarUrl(shift: CalendarShift): string | null {
  const times = shiftTimes(shift)
  if (!times) return null
  const params = new URLSearchParams({ action: 'TEMPLATE', text: shift.title, dates: `${utcStamp(times.start)}/${utcStamp(times.end)}` })
  if (shift.description) params.set('details', shift.description)
  if (shift.location) params.set('location', shift.location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** The calendar file for these sign-ups, by their cancel tokens. */
export function calendarPath(cancelTokens: string[]): string {
  const params = new URLSearchParams()
  for (const token of cancelTokens) params.append('t', token)
  return `/api/public/calendar?${params.toString()}`
}
