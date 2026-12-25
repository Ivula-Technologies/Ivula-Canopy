import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { sendWelcomeEmail } from '@/lib/email'
import { slugify } from '@/lib/utils'
import { isValidTimeZone } from '@/lib/timezone'
import { reportError } from '@/lib/monitoring'

export async function POST(req: NextRequest) {
  try {
    const { name, adminId, adminEmail, adminName, timezone } = await req.json()

    if (!name || !adminId || !adminEmail) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const supabase = await createServiceClient()

    // This route runs right after sign-up, often before the email is
    // confirmed, so there is no session to check. Instead make sure the
    // account is real, the email matches it, and it doesn't already belong
    // to an organization, so nobody can pull another user into a new org.
    const { data: authUser, error: authUserError } = await supabase.auth.admin.getUserById(adminId)
    if (authUserError || !authUser?.user || authUser.user.email?.toLowerCase() !== String(adminEmail).toLowerCase()) {
      return NextResponse.json({ error: 'Account not found' }, { status: 400 })
    }
    const { data: currentProfile } = await supabase
      .from('profiles').select('organization_id').eq('id', adminId).maybeSingle()
    if (currentProfile?.organization_id) {
      return NextResponse.json({ error: 'This account already belongs to an organization' }, { status: 409 })
    }

    // Ensure unique slug
    let slug = slugify(name)
    const { data: existing } = await supabase
      .from('organizations')
      .select('id')
      .eq('slug', slug)
      .single()
    if (existing) slug = `${slug}-${Date.now()}`

    // Create organization — Stripe customer is created lazily at checkout
    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .insert({
        name,
        slug,
        subscription_status: 'trialing',
        trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select()
      .single()

    if (orgError) throw orgError

    // Saved separately so sign-up still works on a database that hasn't run
    // migration 011 yet; the app falls back to Eastern Time until then.
    if (isValidTimeZone(timezone)) {
      const { error: tzError } = await supabase.from('organizations').update({ timezone }).eq('id', org.id)
      if (tzError) console.warn('Could not save organization time zone (run migration 011):', tzError.message)
    }

    // Seed the org's default roles and capture the Administrator role for the creator
    const { data: seededRoles, error: rolesError } = await supabase
      .from('roles')
      .insert([
        { organization_id: org.id, name: 'Administrator', description: 'Full access to everything', is_system: true,
          manage_members: true, delete_members: true, manage_teams: true, manage_events: true,
          manage_announcements: true, manage_billing: true, manage_staff: true },
        { organization_id: org.id, name: 'Leader', description: 'Manage members, teams, events and announcements',
          manage_members: true, delete_members: false, manage_teams: true, manage_events: true,
          manage_announcements: true, manage_billing: false, manage_staff: false },
        { organization_id: org.id, name: 'Member', description: 'View-only access' },
      ])
      .select('id, name')
    // Don't fail signup if seeding breaks (e.g. roles table missing) — the
    // admin still gets full access via the legacy-role fallback. But log it
    // loudly so a broken roles table never silently locks admins out again.
    if (rolesError) await reportError('POST /api/organizations roles', rolesError.message, { org: org.id })
    const adminRoleId = seededRoles?.find((r) => r.name === 'Administrator')?.id || null

    // Wait for the auth trigger to create the profile row (it runs async after signUp)
    let profile = null
    for (let i = 0; i < 10; i++) {
      const { data } = await supabase.from('profiles').select('id').eq('id', adminId).single()
      if (data) { profile = data; break }
      await new Promise(r => setTimeout(r, 300))
    }

    if (!profile) {
      // Trigger didn't fire — create the profile manually
      await supabase.from('profiles').upsert({
        id: adminId,
        email: adminEmail,
        full_name: adminName || '',
        role: 'org_admin',
      })
    }

    // Link the admin's login to the org first: the database only lets a
    // member record point at a login of the same organization (017).
    const profileUpdate = await supabase
      .from('profiles')
      .update({
        organization_id: org.id,
        full_name: adminName,
        role: 'org_admin',
        role_id: adminRoleId,
      })
      .eq('id', adminId)
    const memberInsert = await supabase.from('members').insert({
      organization_id: org.id,
      profile_id: profileUpdate.error ? null : adminId,
      first_name: adminName?.split(' ')[0] || 'Admin',
      last_name: adminName?.split(' ').slice(1).join(' ') || '',
      email: adminEmail,
      status: 'active',
    })

    if (profileUpdate.error) await reportError('POST /api/organizations profile', profileUpdate.error.message, { org: org.id })
    if (memberInsert.error) await reportError('POST /api/organizations member', memberInsert.error.message, { org: org.id })

    // Send welcome email (non-blocking — never slows down signup)
    sendWelcomeEmail(adminEmail, name, adminName || 'Admin').catch(() => {})

    return NextResponse.json({ org }, { status: 201 })
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : JSON.stringify(error)
    await reportError('POST /api/organizations', error)
    return NextResponse.json({ error: msg || 'Failed to create organization' }, { status: 500 })
  }
}
