import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { clientIp } from '@/lib/rate-limit'
import { durableRateLimit } from '@/lib/durable-rate-limit'
import { loadClaim } from '@/lib/open-spot-claim'
import { notifyCovered } from '@/lib/open-spot'
import { sendSignupConfirmation, signUpForShift } from '@/lib/shift-signup'
import { reportError } from '@/lib/monitoring'

// POST: the volunteer tapped "I'll take it" on an open-spot email. Booking
// happens on the button press, never on opening the link, because some mail
// apps open links on their own to scan them.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await durableRateLimit(`cover:${clientIp(req)}`, 60, 10 * 60_000)
  if (limited) return limited
  const { token } = await params
  const admin = await createServiceClient()

  const claim = await loadClaim(admin, token)
  if (!claim) return NextResponse.json({ error: 'This link is no longer valid.' }, { status: 404 })
  if (claim.started) return NextResponse.json({ error: 'This shift has already started.' }, { status: 409 })
  if (claim.alreadyOn) return NextResponse.json({ ok: true, already: true })
  if (claim.spotsLeft <= 0) return NextResponse.json({ error: 'Someone has already taken this spot. Thank you for offering!' }, { status: 409 })

  // Names come from this person's last sign-up; the form only asks if there isn't one.
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const first = claim.person?.first_name || text(body.first_name, 80)
  const last = claim.person?.last_name || text(body.last_name, 80)
  if (!first || !last) return NextResponse.json({ error: 'Please add your first and last name.' }, { status: 400 })

  const result = await signUpForShift(admin, {
    orgId: claim.org.id,
    eventId: claim.event.id,
    shift: { id: claim.shift.id, capacity: claim.shift.capacity },
    volunteer: { first_name: first, last_name: last, email: claim.email, phone: claim.person?.phone ?? null, notes: null },
  })
  if (!result.ok) {
    const error = result.status === 409 && result.error.includes('full')
      ? 'Someone has already taken this spot. Thank you for offering!'
      : result.error
    return NextResponse.json({ error }, { status: result.status })
  }

  await Promise.allSettled([
    sendSignupConfirmation({
      to: claim.email,
      firstName: first,
      orgName: claim.org.name,
      timeZone: claim.timeZone,
      shifts: [{ shiftTitle: claim.shift.title, eventTitle: claim.event.title, startsAt: claim.shift.starts_at, endsAt: claim.shift.ends_at, location: claim.event.location, cancelToken: result.signup.cancel_token }],
    }),
    notifyCovered(admin, claim.shift.id, `${first} ${last}`),
  ]).then((results) => {
    for (const r of results) if (r.status === 'rejected') reportError('cover: emails', r.reason, { shift: claim.shift.id })
  })

  return NextResponse.json({ ok: true })
}
