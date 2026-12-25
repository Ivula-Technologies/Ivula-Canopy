import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { clientIp } from '@/lib/rate-limit'
import { durableRateLimit } from '@/lib/durable-rate-limit'
import { icsFile, type CalendarShift } from '@/lib/calendar'
import { isUuid } from '@/lib/links'
import { calendarShiftFor } from '@/lib/shift-signup'
import { siteUrl } from '@/lib/site-url'
import { MAX_SHIFTS_PER_SIGNUP } from '@/lib/volunteer-link'

type Row = {
  cancel_token: string
  shifts: { title: string; starts_at: string | null; ends_at: string | null } | null
  events: { title: string; location: string | null; starts_at: string | null; ends_at: string | null } | null
  organizations: { name: string } | null
}

const one = <T,>(value: T | T[] | null): T | null => (Array.isArray(value) ? value[0] ?? null : value)

// GET — public: a calendar file for one or more confirmed sign-ups, by their
// cancel tokens (?t=…&t=…). The volunteer gets these links in the
// confirmation email and on the "You're signed up" screen.
export async function GET(req: NextRequest) {
  const limited = await durableRateLimit(`calendar:${clientIp(req)}`, 120, 10 * 60_000)
  if (limited) return limited

  const tokens = [...new Set(req.nextUrl.searchParams.getAll('t'))].filter(isUuid).slice(0, MAX_SHIFTS_PER_SIGNUP)
  const notFound = () =>
    new NextResponse('This sign-up was cancelled or could not be found.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    })
  if (tokens.length === 0) return notFound()

  const admin = await createServiceClient()
  const { data } = await admin
    .from('shift_signups')
    .select('cancel_token, shifts(title, starts_at, ends_at), events(title, location, starts_at, ends_at), organizations(name)')
    .in('cancel_token', tokens)
    .eq('status', 'confirmed')

  const appUrl = siteUrl(req)
  const entries = ((data || []) as unknown as Row[])
    .map((row) => {
      const shift = one(row.shifts)
      const event = one(row.events)
      if (!shift || !event) return null
      return calendarShiftFor(
        {
          shiftTitle: shift.title,
          eventTitle: event.title,
          startsAt: shift.starts_at || event.starts_at,
          endsAt: shift.starts_at ? shift.ends_at : event.ends_at,
          location: event.location,
          cancelToken: row.cancel_token,
        },
        one(row.organizations)?.name || 'your church',
        appUrl,
      )
    })
    .filter((entry): entry is CalendarShift => entry !== null)
  if (entries.length === 0) return notFound()

  return new NextResponse(icsFile(entries), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${entries.length === 1 ? 'volunteer-shift' : 'volunteer-shifts'}.ics"`,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  })
}
