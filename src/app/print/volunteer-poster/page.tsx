import Link from 'next/link'
import { redirect } from 'next/navigation'
import QRCode from 'qrcode'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getUserAccess } from '@/lib/permissions'
import { orgTimeZone } from '@/lib/timezone'
import { siteUrl } from '@/lib/site-url'
import { seasonFor } from '@/lib/season'
import { churchShareMessage, posterServices } from '@/lib/event-poster'
import { loadVolunteerSchedule } from '@/lib/volunteer-schedule'
import { volunteerLinkFor } from '@/lib/volunteer-link'
import { PosterSheet } from '../event-poster/poster-sheet'

const posterTitle = (season: ReturnType<typeof seasonFor>) =>
  season === 'christmas' ? 'Serve with us this Christmas' : season === 'easter' ? 'Serve with us this Easter' : 'Serve with us'

export const metadata = { title: 'Print church-wide sign-up poster', robots: { index: false } }

// One poster for every upcoming service that still needs people, with a QR
// code to the church-wide sign-up link: a church with three Christmas Eve
// services prints one poster, not three. Also offers the matching group text.
export default async function VolunteerPosterPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const access = await getUserAccess(supabase, user.id)
  const orgId = access.organizationId
  if (!orgId) redirect('/onboarding')
  if (!access.permissions.manage_events) redirect('/events')

  const admin = await createServiceClient()
  const now = new Date()
  const [{ data: org }, schedule] = await Promise.all([
    admin.from('organizations').select('name, timezone, volunteer_token').eq('id', orgId).single(),
    loadVolunteerSchedule(admin, orgId, now),
  ])
  const url = volunteerLinkFor(org, siteUrl())

  if (!url || schedule.events.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-lg font-semibold text-gray-900">Add shifts first</h1>
        <p className="mt-2 text-sm text-gray-600">
          The poster lists the upcoming services that still need people, so at least one event needs volunteer shifts.
        </p>
        <Link href="/events" className="mt-6 inline-block text-sm font-medium text-canopy-700 hover:text-canopy-800">
          Back to Events
        </Link>
      </div>
    )
  }

  const timeZone = orgTimeZone(org)
  const services = posterServices(schedule.events, timeZone)
  const allOpen = posterServices(schedule.events, timeZone, Number.MAX_SAFE_INTEGER).shown
  const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0f2a22', light: '#ffffff' } })

  return (
    <PosterSheet
      backHref="/events"
      backLabel="Back to Events"
      orgName={org?.name || ''}
      heading="Volunteers needed"
      title={posterTitle(seasonFor(now))}
      when={null}
      location={null}
      shifts={services}
      moreNoun="service"
      qrSvg={qrSvg}
      signupUrl={url}
      message={churchShareMessage({ services: allOpen, url })}
    />
  )
}
