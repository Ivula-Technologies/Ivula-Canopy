import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getPermissionsFromProfile, PROFILE_WITH_ROLE } from '@/lib/permissions'
import { COVER_COOLDOWN_HOURS, requestCover } from '@/lib/open-spot'

// POST: a coordinator asks past volunteers to take this shift's open spots.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select(PROFILE_WITH_ROLE).eq('id', user.id).single()
  const { permissions, organizationId: orgId } = getPermissionsFromProfile(profile)
  if (!permissions.manage_events) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!orgId) return NextResponse.json({ error: 'No organization' }, { status: 403 })

  const admin = await createServiceClient()
  const { data: shift } = await admin.from('shifts').select('id').eq('id', id).eq('organization_id', orgId).maybeSingle()
  if (!shift) return NextResponse.json({ error: 'Shift not found' }, { status: 404 })

  const result = await requestCover(admin, { shiftId: id, replyTo: user.email ?? null })
  switch (result.status) {
    case 'sent':
      return NextResponse.json({ asked: result.asked, askedAt: new Date().toISOString() })
    case 'full':
      return NextResponse.json({ error: 'This shift is already full.' }, { status: 409 })
    case 'past':
      return NextResponse.json({ error: 'This shift has already started.' }, { status: 409 })
    case 'nobody':
      return NextResponse.json({ error: 'Nobody has volunteered with your church in the last year yet, so there is no one to ask. Share your sign-up link instead.' }, { status: 409 })
    case 'failed':
      return NextResponse.json({ error: 'We couldn\'t send the emails just now. Please try again in a few minutes.' }, { status: 502 })
    case 'cooldown':
      return NextResponse.json({ error: `Volunteers were already asked in the last ${COVER_COOLDOWN_HOURS} hours. Give them a little time to answer.` }, { status: 429 })
    default:
      return NextResponse.json({ error: 'Shift not found' }, { status: 404 })
  }
}
