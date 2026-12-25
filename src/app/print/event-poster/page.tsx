import Link from 'next/link'
import { redirect } from 'next/navigation'
import QRCode from 'qrcode'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getUserAccess } from '@/lib/permissions'
import { isUuid, links } from '@/lib/links'
import { orgTimeZone } from '@/lib/timezone'
import { siteUrl } from '@/lib/site-url'
import { countByShift, posterShifts, posterWhen } from '@/lib/event-poster'
import { PosterSheet } from './poster-sheet'

export const metadata = { title: 'Print sign-up poster', robots: { index: false } }

// A one-page poster for the lobby or the bulletin: the shifts that still need
// people and a QR code to the event's sign-up page.
export default async function EventPosterPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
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
  const [{ data: event }, { data: org }, { data: shifts }] = await Promise.all([
    admin.from('events').select('id, title, starts_at, location, checkin_token').eq('id', eventId).eq('organization_id', orgId).maybeSingle(),
    admin.from('organizations').select('name, timezone').eq('id', orgId).single(),
    admin.from('shifts').select('id, title, starts_at, ends_at, capacity').eq('event_id', eventId).eq('organization_id', orgId),
  ])
  if (!event) redirect('/events')

  const shiftIds = (shifts || []).map((s) => s.id)
  const { data: signups } = shiftIds.length
    ? await admin.from('shift_signups').select('shift_id').eq('organization_id', orgId).eq('status', 'confirmed').in('shift_id', shiftIds)
    : { data: [] as { shift_id: string }[] }

  const back = links.event(event.id, 'shifts')
  if (!event.checkin_token || shiftIds.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-lg font-semibold text-gray-900">Add shifts first</h1>
        <p className="mt-2 text-sm text-gray-600">The poster lists the shifts that still need people, so this event needs at least one shift.</p>
        <Link href={back} className="mt-6 inline-block text-sm font-medium text-canopy-700 hover:text-canopy-800">
          Back to the event
        </Link>
      </div>
    )
  }

  const timeZone = orgTimeZone(org)
  const signupUrl = `${siteUrl()}/signup/${event.checkin_token}`
  const qrSvg = await QRCode.toString(signupUrl, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0f2a22', light: '#ffffff' } })

  return (
    <PosterSheet
      backHref={back}
      orgName={org?.name || ''}
      title={event.title}
      when={posterWhen(event.starts_at, timeZone)}
      location={event.location?.trim() || null}
      shifts={posterShifts(shifts || [], countByShift(signups || []), timeZone)}
      qrSvg={qrSvg}
      signupUrl={signupUrl}
    />
  )
}
