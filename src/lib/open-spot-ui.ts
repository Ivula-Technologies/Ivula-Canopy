// What the event page shows about asking for cover on one shift. Kept free of
// server code so the browser bundle can use it.

const HOUR = 3_600_000

function ago(ms: number) {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60_000))} min ago`
  if (ms < 24 * HOUR) return `${Math.round(ms / HOUR)} h ago`
  const days = Math.round(ms / (24 * HOUR))
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

export function coverStatus(
  shift: { starts_at?: string | null; cover_requested_at?: string | null },
  spotsLeft: number,
  now = Date.now()
): { canAsk: boolean; note: string | null } {
  const start = shift.starts_at ? Date.parse(shift.starts_at) : NaN
  const upcoming = Number.isFinite(start) && start > now
  const asked = shift.cover_requested_at ? Date.parse(shift.cover_requested_at) : NaN
  const note = Number.isFinite(asked) && upcoming ? `Volunteers were asked to cover ${ago(now - asked)}.` : null
  return { canAsk: upcoming && spotsLeft > 0, note }
}
