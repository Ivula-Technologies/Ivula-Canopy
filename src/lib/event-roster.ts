import { formatTimeIn } from './timezone'

// A printed serving roster for the day: each shift with who signed up and
// their phone number, a box to tick when they arrive, and blank lines for
// people who step in on the night. It lives on the welcome desk clipboard.

/** Blank lines under a shift that still has open spots, so walk-ins can be written in. */
export const ROSTER_MAX_BLANKS = 4

export type RosterShiftInput = {
  id: string
  title: string
  starts_at?: string | null
  ends_at?: string | null
  capacity: number | null
}

export type RosterSignupInput = {
  id: string
  shift_id: string
  first_name: string
  last_name: string
  phone?: string | null
  email?: string | null
}

export type RosterPerson = { id: string; name: string; phone: string | null; email: string | null }

export type RosterShift = {
  id: string
  title: string
  /** "4:30 PM to 5:30 PM" on the church clock; null when the shift has no time. */
  when: string | null
  capacity: number
  people: RosterPerson[]
  open: number
  blanks: number
}

/** Shifts in time order, each with its volunteers in name order. */
export function rosterShifts(shifts: RosterShiftInput[], signups: RosterSignupInput[], timeZone: string): RosterShift[] {
  const byShift = new Map<string, RosterSignupInput[]>()
  for (const s of signups) byShift.set(s.shift_id, [...(byShift.get(s.shift_id) || []), s])

  return shifts
    .slice()
    .sort((a, b) => {
      const at = a.starts_at ? Date.parse(a.starts_at) : -Infinity
      const bt = b.starts_at ? Date.parse(b.starts_at) : -Infinity
      return at - bt || a.title.localeCompare(b.title)
    })
    .map((shift) => {
      const people = (byShift.get(shift.id) || [])
        .map((p) => ({
          id: p.id,
          name: `${p.first_name} ${p.last_name}`.trim(),
          phone: p.phone?.trim() || null,
          email: p.email?.trim() || null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
      const capacity = shift.capacity ?? 0
      const open = Math.max(0, capacity - people.length)
      return {
        id: shift.id,
        title: shift.title,
        when: shift.starts_at
          ? shift.ends_at
            ? `${formatTimeIn(shift.starts_at, timeZone)} to ${formatTimeIn(shift.ends_at, timeZone)}`
            : formatTimeIn(shift.starts_at, timeZone)
          : null,
        capacity,
        people,
        open,
        blanks: Math.min(open, ROSTER_MAX_BLANKS),
      }
    })
}
