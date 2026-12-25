import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getUserAccess } from '@/lib/permissions'
import { enforceSubscription } from '@/lib/subscription-guard'
import { orgTimeZone } from '@/lib/timezone'
import { buildStarterSchedule, isStarterKey } from '@/lib/starter-schedules'

// POST { template: 'sunday' | 'christmas-eve' | 'good-friday' | 'easter-sunday' }: creates a ready-made event
// with its volunteer shifts. Pressing it twice opens the same event instead
// of making a copy.
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const blocked = await enforceSubscription(supabase, user.id)
  if (blocked) return blocked

  const access = await getUserAccess(supabase, user.id)
  if (!access.permissions.manage_events) return NextResponse.json({ error: 'You do not have permission to manage events' }, { status: 403 })
  const orgId = access.organizationId
  if (!orgId) return NextResponse.json({ error: 'No organization' }, { status: 403 })

  const body = (await req.json().catch(() => ({}))) as { template?: unknown }
  if (!isStarterKey(body.template)) return NextResponse.json({ error: 'Unknown schedule' }, { status: 400 })

  const admin = await createServiceClient()
  const { data: org } = await admin.from('organizations').select('timezone').eq('id', orgId).maybeSingle()
  const plan = buildStarterSchedule(body.template, new Date(), orgTimeZone(org))
  if (!plan) return NextResponse.json({ error: 'That service has already started.' }, { status: 409 })

  const { data: existing } = await admin
    .from('events')
    .select('id')
    .eq('organization_id', orgId)
    .eq('title', plan.event.title)
    .eq('starts_at', plan.event.starts_at)
    .limit(1)
    .maybeSingle()
  if (existing) return NextResponse.json({ event: { id: existing.id }, existed: true })

  const { data: event, error } = await admin
    .from('events')
    .insert({ ...plan.event, organization_id: orgId, created_by: user.id, status: 'upcoming' })
    .select('id')
    .single()
  if (error || !event) {
    console.error('POST /api/events/starter:', error?.message)
    return NextResponse.json({ error: 'Could not create the event. Please try again.' }, { status: 500 })
  }

  const { error: shiftError } = await admin
    .from('shifts')
    .insert(plan.shifts.map((s) => ({ ...s, event_id: event.id, organization_id: orgId })))
  if (shiftError) {
    console.error('POST /api/events/starter shifts:', shiftError.message)
    await admin.from('events').delete().eq('id', event.id).eq('organization_id', orgId)
    return NextResponse.json({ error: 'Could not create the shifts. Please try again.' }, { status: 500 })
  }

  return NextResponse.json({ event: { id: event.id } }, { status: 201 })
}
