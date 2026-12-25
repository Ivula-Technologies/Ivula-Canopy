import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getPermissionsFromProfile, PROFILE_WITH_ROLE } from '@/lib/permissions'
import { nullifyEmptyStrings, pickAllowedFields } from '@/lib/utils'
import { otherOrgRecord } from '@/lib/tenant'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase
    .from('profiles')
    .select(PROFILE_WITH_ROLE)
    .eq('id', user.id).single()
  const { permissions, organizationId: orgId } = getPermissionsFromProfile(profile)
  if (!permissions.manage_members && !permissions.manage_events) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  if (!orgId) return NextResponse.json({ error: 'No organization' }, { status: 403 })

  const admin = await createServiceClient()
  const body = pickAllowedFields(nullifyEmptyStrings(await req.json()), ['team_id', 'assigned_to_member_id', 'title', 'description', 'status', 'priority', 'due_date', 'completed_at'])
  const foreign = await otherOrgRecord(admin, orgId, body, { team_id: 'teams', assigned_to_member_id: 'members' })
  if (foreign) return foreign

  // Auto-set completed_at when status flips to done
  if (body.status === 'done' && !body.completed_at) body.completed_at = new Date().toISOString()
  if (body.status && body.status !== 'done') body.completed_at = null

  const { data: task, error } = await admin
    .from('tasks')
    .update(body)
    .eq('id', id)
    .eq('organization_id', orgId)
    .select('*, team:teams(name), assigned_to:members(first_name, last_name)')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ task })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase
    .from('profiles')
    .select(PROFILE_WITH_ROLE)
    .eq('id', user.id).single()
  const { permissions, organizationId: orgId } = getPermissionsFromProfile(profile)
  if (!permissions.manage_members && !permissions.manage_events) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  if (!orgId) return NextResponse.json({ error: 'No organization' }, { status: 403 })

  const admin = await createServiceClient()
  const { error } = await admin.from('tasks').delete().eq('id', id).eq('organization_id', orgId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
