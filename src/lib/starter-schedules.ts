import { fromZonedInput, toZonedInput } from './timezone'
import { seasonFor } from './season'

// Ready-made schedules: one click turns an empty account into a real event
// with the shifts most churches need, so a new church can share its sign-up
// link in its first five minutes instead of building everything by hand.

export type StarterKey = 'sunday' | 'christmas-eve'

type ShiftSpec = {
  title: string
  description: string
  capacity: number
  /** Minutes from the start of the service; negative means before it. */
  from: number
  minutes: number
}

type Starter = {
  title: string
  description: string
  eventType: string
  /** Wall-clock start in the church's time zone, "HH:mm". */
  startTime: string
  minutes: number
  shifts: ShiftSpec[]
}

export const STARTERS: Record<StarterKey, Starter> = {
  sunday: {
    title: 'Sunday Worship',
    // Volunteers read this on the sign-up page, so it speaks to them.
    description: 'Thank you for serving on Sunday! Please arrive a few minutes before your shift starts.',
    eventType: 'service',
    startTime: '10:00',
    minutes: 90,
    shifts: [
      { title: 'Greeters', description: 'Welcome people at the doors and hand out bulletins.', capacity: 4, from: -30, minutes: 60 },
      { title: 'Ushers', description: 'Help people find seats and take up the offering.', capacity: 4, from: -15, minutes: 105 },
      { title: 'Nursery', description: 'Care for babies and toddlers during the service.', capacity: 2, from: -15, minutes: 105 },
      { title: 'Kids check-in', description: 'Check children in and hand parents their pickup tags.', capacity: 2, from: -30, minutes: 45 },
      { title: 'Parking', description: 'Direct cars and help guests find a space.', capacity: 3, from: -30, minutes: 45 },
      { title: 'Coffee and hospitality', description: 'Set out coffee and welcome people after the service.', capacity: 2, from: 75, minutes: 45 },
    ],
  },
  'christmas-eve': {
    title: 'Christmas Eve Candlelight Service',
    description: 'Thank you for helping us welcome everyone on Christmas Eve! Please arrive a few minutes before your shift starts.',
    eventType: 'service',
    startTime: '17:00',
    minutes: 75,
    shifts: [
      { title: 'Greeters', description: 'Welcome families at the doors and hand out bulletins.', capacity: 6, from: -30, minutes: 60 },
      { title: 'Ushers', description: 'Seat guests in a full room and take up the offering.', capacity: 6, from: -20, minutes: 95 },
      { title: 'Parking', description: 'Direct cars and help first-time guests find a space.', capacity: 4, from: -45, minutes: 60 },
      { title: 'Nursery', description: 'Care for babies and toddlers during the service.', capacity: 3, from: -15, minutes: 90 },
      { title: 'Candle team', description: 'Hand out candles and help light them for Silent Night.', capacity: 4, from: -30, minutes: 105 },
      { title: 'Hospitality', description: 'Serve cocoa and cookies and welcome guests after the service.', capacity: 3, from: 75, minutes: 45 },
    ],
  },
}

export function isStarterKey(value: unknown): value is StarterKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(STARTERS, value)
}

export type StarterSchedule = {
  key: StarterKey
  event: { title: string; description: string; event_type: string; starts_at: string; ends_at: string }
  shifts: { title: string; description: string; capacity: number; starts_at: string; ends_at: string }[]
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The church's calendar date today, as [year, month, day]. */
function todayIn(now: Date, timeZone: string): [number, number, number] {
  const [y, m, d] = toZonedInput(now.toISOString(), timeZone).slice(0, 10).split('-').map(Number)
  return [y, m, d]
}

/** The date a starter is for: the coming Sunday (never today), or this year's Christmas Eve. */
function dateFor(key: StarterKey, now: Date, timeZone: string): string {
  const [y, m, d] = todayIn(now, timeZone)
  if (key === 'christmas-eve') return `${y}-12-24`
  const today = new Date(Date.UTC(y, m - 1, d))
  const ahead = 7 - today.getUTCDay() || 7
  const sunday = new Date(Date.UTC(y, m - 1, d + ahead))
  return `${sunday.getUTCFullYear()}-${pad(sunday.getUTCMonth() + 1)}-${pad(sunday.getUTCDate())}`
}

/**
 * The event and shifts a starter creates, with times in the church's own
 * time zone. Null when the service would already have started.
 */
export function buildStarterSchedule(key: StarterKey, now: Date, timeZone: string): StarterSchedule | null {
  const starter = STARTERS[key]
  const startsAt = fromZonedInput(`${dateFor(key, now, timeZone)}T${starter.startTime}`, timeZone)
  if (!startsAt) return null
  const start = Date.parse(startsAt)
  if (start <= now.getTime()) return null
  const at = (minutes: number) => new Date(start + minutes * 60_000).toISOString()
  return {
    key,
    event: {
      title: starter.title,
      description: starter.description,
      event_type: starter.eventType,
      starts_at: startsAt,
      ends_at: at(starter.minutes),
    },
    shifts: starter.shifts.map((s) => ({
      title: s.title,
      description: s.description,
      capacity: s.capacity,
      starts_at: at(s.from),
      ends_at: at(s.from + s.minutes),
    })),
  }
}

/** Which starters make sense today: Sunday always, Christmas Eve from November until it starts. */
export function availableStarters(now: Date, timeZone: string): StarterSchedule[] {
  const keys: StarterKey[] = ['sunday']
  const [y, m, d] = todayIn(now, timeZone)
  if (seasonFor(new Date(y, m - 1, d)) === 'christmas') keys.push('christmas-eve')
  return keys.map((key) => buildStarterSchedule(key, now, timeZone)).filter((s): s is StarterSchedule => s !== null)
}
