// The church season a sign-up page or pricing note should speak to. Christmas
// Eve and Easter Sunday are the two biggest volunteer days of the year, so the
// weeks before each get their own line.

export type Season = 'christmas' | 'easter' | null

/** Easter Sunday (Western) for a year, as [month (1-12), day]. */
export function easterSunday(year: number): [number, number] {
  // Anonymous Gregorian algorithm.
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return [month, day]
}

/**
 * Easter planning starts well before the season line does: churches build
 * their Good Friday and Easter Sunday schedules from January, so the Easter
 * starters and the Easter page count down over the last twelve weeks.
 */
export const EASTER_PLANNING_DAYS = 84

/** Whole days from a calendar date to that year's Easter Sunday (negative once it has passed). */
export function daysUntilEaster(date: Date): number {
  const y = date.getFullYear()
  const [em, ed] = easterSunday(y)
  return Math.round((Date.UTC(y, em - 1, ed) - Date.UTC(y, date.getMonth(), date.getDate())) / 86_400_000)
}

/** The next Easter Sunday on or after a calendar date, as a UTC midnight Date. */
export function nextEasterSunday(date: Date): Date {
  const y = daysUntilEaster(date) >= 0 ? date.getFullYear() : date.getFullYear() + 1
  const [em, ed] = easterSunday(y)
  return new Date(Date.UTC(y, em - 1, ed))
}

/** Nov 1 to Dec 24 is Christmas; the six weeks up to Easter Sunday are Easter. */
export function seasonFor(date: Date): Season {
  const y = date.getFullYear()
  const md = (date.getMonth() + 1) * 100 + date.getDate()
  if (md >= 1101 && md <= 1224) return 'christmas'
  const [em, ed] = easterSunday(y)
  const easter = new Date(y, em - 1, ed)
  const start = new Date(easter.getTime() - 42 * 86_400_000)
  const day = new Date(y, date.getMonth(), date.getDate())
  if (day >= start && day <= easter) return 'easter'
  return null
}
