import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { orgTimeZone } from '@/lib/timezone'
import { clientIp } from '@/lib/rate-limit'
import { durableRateLimit } from '@/lib/durable-rate-limit'
import { siteUrl } from '@/lib/site-url'
import { calendarLinks, cleanVolunteer, sendSignupConfirmation, signUpForShift, type ConfirmedShift } from '@/lib/shift-signup'

// GET — public: fetch event + shifts for the signup page (no auth)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const admin = await createServiceClient()

  const { data: event } = await admin
    .from('events')
    .select('id, title, description, location, starts_at, ends_at, organization_id, organizations(name)')
    .eq('checkin_token', token)
    .single()

  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })

  const { data: shifts } = await admin
    .from('shifts')
    .select('id, title, description, starts_at, ends_at, capacity')
    .eq('event_id', event.id)
    .eq('organization_id', event.organization_id)
    .order('starts_at', { ascending: true, nullsFirst: true })
    .order('created_at')

  // Count confirmed signups per shift so the page can show spots remaining
  const { data: counts } = await admin
    .from('shift_signups')
    .select('shift_id')
    .eq('event_id', event.id)
    .eq('organization_id', event.organization_id)
    .eq('status', 'confirmed')

  const countMap: Record<string, number> = {}
  counts?.forEach(({ shift_id }) => {
    countMap[shift_id] = (countMap[shift_id] || 0) + 1
  })

  const shiftsWithSpots = (shifts || []).map((s) => ({
    ...s,
    signup_count: countMap[s.id] || 0,
    spots_left: s.capacity - (countMap[s.id] || 0),
  }))

  return NextResponse.json({ event, shifts: shiftsWithSpots })
}

// POST — public: volunteer signs up for a shift (no auth)
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  // High enough for a whole congregation signing up on church Wi-Fi after an
  // announcement; low enough to stop a script filling every shift.
  const { token } = await params
  // Per internet address (a church on one Wi-Fi shares one), plus a ceiling
  // per link so a script using many addresses, or faking them, still can't
  // fill every shift.
  const limited = (await durableRateLimit(`signup:${clientIp(req)}`, 100, 10 * 60_000))
    ?? (await durableRateLimit(`signup-link:${token.slice(0, 64)}`, 500, 10 * 60_000))
  if (limited) return limited
  const admin = await createServiceClient()

  const { data: event } = await admin
    .from('events')
    .select('id, title, location, starts_at, ends_at, organization_id, organizations(*)')
    .eq('checkin_token', token)
    .single()

  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })

  const body = await req.json().catch(() => ({}))
  const volunteer = cleanVolunteer(body)
  if ('error' in volunteer || !body.shift_id) {
    return NextResponse.json({ error: 'error' in volunteer ? volunteer.error : 'Missing required fields' }, { status: 400 })
  }

  // Check the shift belongs to this event
  const { data: shift } = await admin
    .from('shifts')
    .select('id, title, capacity, starts_at, ends_at')
    .eq('id', body.shift_id)
    .eq('event_id', event.id)
    .eq('organization_id', event.organization_id)
    .maybeSingle()

  if (!shift) return NextResponse.json({ error: 'Shift not found' }, { status: 404 })

  const result = await signUpForShift(admin, { orgId: event.organization_id, eventId: event.id, shift, volunteer })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })

  // Send confirmation email (non-blocking)
  // A shift without its own time happens when the event does.
  const org = event.organizations as unknown as { name: string; timezone?: string | null } | null
  const orgName = org?.name || 'The organization'
  const confirmed: ConfirmedShift = {
    shiftTitle: shift.title,
    eventTitle: event.title,
    startsAt: shift.starts_at || event.starts_at,
    endsAt: shift.starts_at ? shift.ends_at : event.ends_at,
    location: event.location,
    cancelToken: result.signup.cancel_token,
  }
  sendSignupConfirmation({
    to: volunteer.email,
    firstName: volunteer.first_name,
    orgName,
    timeZone: orgTimeZone(org),
    shifts: [confirmed],
  }).catch(console.error)

  return NextResponse.json(
    { signup: result.signup, calendar: calendarLinks([{ ...confirmed, shiftId: shift.id }], orgName, siteUrl(req)) },
    { status: 201 },
  )
}
