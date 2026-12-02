import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getUserAccess } from '@/lib/permissions'
import { isUuid, links } from '@/lib/links'
import { orgTimeZone } from '@/lib/timezone'
import { posterWhen } from '@/lib/event-poster'
import { rosterShifts } from '@/lib/event-roster'
import { RosterSheet } from './roster-sheet'

export const metadata = { title: 'Print serving roster', robots: { index: false } }

// The day's serving roster for the welcome desk: each shift, who is on it,
// their phone number and a box to tick when they arrive.
export default async function EventRosterPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const { event: eventId } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const access = await getUserAccess(supabase, user.id)
  const orgId = access.organizationId
  if (!orgId) redirect('/onboarding')
  if (!isUuid(eventId)) redirect('/events')
  if (!access.permissions.manage_events) redirect(links.event(eventId, 'shifts'))

  const admin = await createServiceClient()
  const [{ data: event }, { data: org }, { data: shifts }, { data: signups }] = await Promise.all([
    admin.from('events').select('id, title, starts_at, location').eq('id', eventId).eq('organization_id', orgId).maybeSingle(),
    admin.from('organizations').select('name, timezone').eq('id', orgId).single(),
    admin.from('shifts').select('id, title, starts_at, ends_at, capacity').eq('event_id', eventId).eq('organization_id', orgId),
    admin
      .from('shift_signups')
      .select('id, shift_id, first_name, last_name, phone, email')
      .eq('event_id', eventId)
      .eq('organization_id', orgId)
      .eq('status', 'confirmed'),
  ])
  if (!event) redirect('/events')

  const back = links.event(event.id, 'shifts')
  if (!shifts?.length) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-lg font-semibold text-gray-900">Add shifts first</h1>
        <p className="mt-2 text-sm text-gray-600">The roster lists each shift and who signed up for it, so this event needs at least one shift.</p>
        <Link href={back} className="mt-6 inline-block text-sm font-medium text-canopy-700 hover:text-canopy-800">
          Back to the event
        </Link>
      </div>
    )
  }

  const timeZone = orgTimeZone(org)
  return (
    <RosterSheet
      backHref={back}
      orgName={org?.name || ''}
      title={event.title}
      when={posterWhen(event.starts_at, timeZone)}
      location={event.location?.trim() || null}
      shifts={rosterShifts(shifts, signups || [], timeZone)}
    />
  )
}
