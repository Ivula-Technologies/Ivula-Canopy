import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getUserAccess } from '@/lib/permissions'
import { enforceSubscription } from '@/lib/subscription-guard'
import { orgTimeZone } from '@/lib/timezone'
import { moveByMs, parseCopyRequest } from '@/lib/repeat'

// POST { starts_at, title? } — adds another service time: a copy of the event
// at a new start, with its volunteer shifts kept the same number of minutes
// from the service. Sign-ups aren't copied. If that service already exists,
// it is opened instead of copied again.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const blocked = await enforceSubscription(supabase, user.id)
  if (blocked) return blocked

  const access = await getUserAccess(supabase, user.id)
  if (!access.permissions.manage_events) return NextResponse.json({ error: 'You do not have permission to manage events' }, { status: 403 })
  const orgId = access.organizationId
  if (!orgId) return NextResponse.json({ error: 'No organization' }, { status: 403 })

  const admin = await createServiceClient()
  const [{ data: event }, { data: org }] = await Promise.all([
    admin.from('events').select('*').eq('id', id).eq('organization_id', orgId).maybeSingle(),
    admin.from('organizations').select('timezone').eq('id', orgId).maybeSingle(),
  ])
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })

  const request = parseCopyRequest(await req.json().catch(() => ({})), orgTimeZone(org))
  if ('error' in request) return NextResponse.json({ error: request.error }, { status: 400 })
  const title = request.title || event.title
  const delta = Date.parse(request.startsAt) - Date.parse(event.starts_at)
  if (Number.isNaN(delta)) return NextResponse.json({ error: 'This event has no start time to copy from.' }, { status: 400 })

  const { data: existing } = await admin
    .from('events')
    .select('id')
    .eq('organization_id', orgId)
    .eq('title', title)
    .eq('starts_at', request.startsAt)
    .limit(1)
    .maybeSingle()
  if (existing) return NextResponse.json({ event: { id: existing.id, starts_at: request.startsAt }, shifts: 0, existed: true })

  const { data: copy, error } = await admin
    .from('events')
    .insert({
      organization_id: orgId,
      team_id: event.team_id,
      title,
      description: event.description,
      event_type: event.event_type,
      location: event.location,
      budget: event.budget ?? null,
      checkin_enabled: event.checkin_enabled,
      starts_at: request.startsAt,
      ends_at: moveByMs(event.ends_at, delta),
      status: 'upcoming',
      created_by: user.id,
    })
    .select('id, starts_at')
    .single()
  if (error || !copy) {
    console.error('POST /api/events/[id]/copy:', error?.message)
    return NextResponse.json({ error: 'Could not add the new service. Please try again.' }, { status: 500 })
  }

  const { data: shifts } = await admin
    .from('shifts')
    .select('title, description, starts_at, ends_at, capacity')
    .eq('event_id', event.id)
    .eq('organization_id', orgId)
  if (shifts?.length) {
    const { error: shiftError } = await admin.from('shifts').insert(shifts.map((s) => ({
      event_id: copy.id,
      organization_id: orgId,
      title: s.title,
      description: s.description,
      capacity: s.capacity,
      starts_at: moveByMs(s.starts_at, delta),
      ends_at: moveByMs(s.ends_at, delta),
    })))
    if (shiftError) {
      // Don't leave a service without the shifts it was copied for.
      console.error('POST /api/events/[id]/copy shifts:', shiftError.message)
      await admin.from('events').delete().eq('id', copy.id).eq('organization_id', orgId)
      return NextResponse.json({ error: 'Could not copy the volunteer shifts. Nothing was added.' }, { status: 500 })
    }
  }

  return NextResponse.json({ event: copy, shifts: shifts?.length || 0 }, { status: 201 })
}
