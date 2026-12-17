import { notFound } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/server'
import { SignupClient } from './signup-client'
import { orgTimeZone } from '@/lib/timezone'
import { isVolunteerToken } from '@/lib/volunteer-link'

export default async function PublicSignupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const admin = await createServiceClient()

  const { data: event } = await admin
    .from('events')
    .select('id, title, description, location, starts_at, ends_at, organization_id, organizations(*)')
    .eq('checkin_token', token)
    .single()

  if (!event) notFound()

  const { data: shifts } = await admin
    .from('shifts')
    .select('id, title, description, starts_at, ends_at, capacity')
    .eq('event_id', event.id)
    .eq('organization_id', event.organization_id)
    .order('starts_at', { ascending: true, nullsFirst: true })
    .order('created_at')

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

  const org = event.organizations as unknown as { name: string; timezone?: string | null; volunteer_token?: string | null } | null
  const orgName = org?.name || ''
  const { organizations: _orgs, ...eventInfo } = event as typeof event & { organizations?: unknown }

  return (
    <SignupClient
      token={token}
      event={eventInfo}
      shifts={shiftsWithSpots}
      orgName={orgName}
      timeZone={orgTimeZone(org)}
      moreShiftsPath={isVolunteerToken(org?.volunteer_token) ? `/serve/${org.volunteer_token}` : null}
    />
  )
}
