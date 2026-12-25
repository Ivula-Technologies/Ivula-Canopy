import { formatDayIn, formatTimeIn } from './timezone'

// A printable sign-up poster for one event: the shifts that still need people
// and a QR code to the event's sign-up page. Churches put it in the lobby or
// the bulletin, so people who never open an email can still pick a shift.

export const POSTER_MAX_SHIFTS = 10

export type PosterShiftInput = {
  id: string
  title: string
  starts_at?: string | null
  ends_at?: string | null
  capacity: number | null
}

export type PosterShift = {
  id: string
  title: string
  /** "4:30 PM to 5:30 PM", in the church's time zone; null when the shift has no time. */
  when: string | null
  open: number
}

export type PosterShiftList = {
  shown: PosterShift[]
  /** Shifts with open spots that didn't fit on the poster. */
  more: number
  /** The event has shifts and every one of them is full. */
  allFull: boolean
}

/** Shifts that still need people, earliest first, with how many spots are open. */
export function posterShifts(
  shifts: PosterShiftInput[],
  confirmedByShift: Record<string, number>,
  timeZone: string,
  max: number = POSTER_MAX_SHIFTS,
): PosterShiftList {
  const open = shifts
    .map((s) => ({ shift: s, open: Math.max(0, (s.capacity ?? 0) - (confirmedByShift[s.id] ?? 0)) }))
    .filter((s) => s.open > 0)
    .sort((a, b) => {
      const at = a.shift.starts_at ? Date.parse(a.shift.starts_at) : Infinity
      const bt = b.shift.starts_at ? Date.parse(b.shift.starts_at) : Infinity
      return at - bt || a.shift.title.localeCompare(b.shift.title)
    })
    .map(({ shift, open }) => ({
      id: shift.id,
      title: shift.title,
      when: shift.starts_at
        ? shift.ends_at
          ? `${formatTimeIn(shift.starts_at, timeZone)} to ${formatTimeIn(shift.ends_at, timeZone)}`
          : formatTimeIn(shift.starts_at, timeZone)
        : null,
      open,
    }))
  return {
    shown: open.slice(0, max),
    more: Math.max(0, open.length - max),
    allFull: shifts.length > 0 && open.length === 0,
  }
}

/** "Thursday, December 24 at 5:00 PM", in the church's time zone. */
export function posterWhen(iso: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(iso))
  return `${day} at ${formatTimeIn(iso, timeZone)}`
}

/** Confirmed sign-ups per shift, from rows of { shift_id }. */
export function countByShift(rows: { shift_id: string }[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const row of rows) counts[row.shift_id] = (counts[row.shift_id] ?? 0) + 1
  return counts
}

const MESSAGE_MAX_SHIFTS = 6

/**
 * A short message a coordinator pastes into a group text, a Facebook post or
 * the church app: what the event is, which roles still need people, and the
 * sign-up link.
 */
export function shareMessage(opts: {
  title: string
  /** "Thu, Dec 24, 5:00 PM", already in the church's time zone. */
  when: string
  open: { title: string; open: number }[]
  url: string
}): string {
  const names = opts.open.slice(0, MESSAGE_MAX_SHIFTS).map((s) => `${s.title} (${s.open})`)
  const rest = opts.open.length - names.length
  if (rest > 0) names.push(`${rest} more`)
  const list =
    names.length === 0 ? '' : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const need = list ? ` We still need ${list}.` : ''
  return `Can you help at ${opts.title} (${opts.when})?${need} Pick a shift here, no account needed: ${opts.url}`
}

// The church-wide poster and group text: every upcoming service that still
// needs people, on the one link that lists them all. A church with three
// Christmas Eve services prints one poster instead of three.

export type ServiceInput = { id: string; title: string; starts_at: string; open: number }

/** "Thu, Dec 24, 5:00 PM", in the church's time zone. */
export function serviceWhen(iso: string, timeZone: string): string {
  return `${formatDayIn(iso, timeZone)}, ${formatTimeIn(iso, timeZone)}`
}

/** Services with open spots, earliest first, in the poster's list shape. */
export function posterServices(services: ServiceInput[], timeZone: string, max: number = POSTER_MAX_SHIFTS): PosterShiftList {
  const open = services
    .filter((s) => s.open > 0)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((s) => ({ id: s.id, title: s.title, when: serviceWhen(s.starts_at, timeZone), open: s.open }))
  return {
    shown: open.slice(0, max),
    more: Math.max(0, open.length - max),
    allFull: services.length > 0 && open.length === 0,
  }
}

const MESSAGE_MAX_SERVICES = 4

/** The group text for the church-wide link: which services still need people, and the link. */
export function churchShareMessage(opts: { services: { title: string; when: string | null; open: number }[]; url: string }): string {
  const names = opts.services.slice(0, MESSAGE_MAX_SERVICES).map((s) =>
    `${s.title} (${s.when ? `${s.when}, ` : ''}${s.open} ${s.open === 1 ? 'spot' : 'spots'})`
  )
  const rest = opts.services.length - names.length
  if (rest > 0) names.push(`${rest} more`)
  if (names.length === 0) return `Want to serve with us? See the upcoming volunteer shifts and pick one, no account needed: ${opts.url}`
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `Can you help? We still need volunteers for ${list}. Pick a shift here, no account needed: ${opts.url}`
}
