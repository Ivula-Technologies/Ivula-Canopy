import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getUserAccess } from '@/lib/permissions'
import { enforceSubscription } from '@/lib/subscription-guard'
import { planForPriceId } from '@/lib/plans'
import { cleanTeams, planTeams } from '@/lib/member-import'

const MAX_ROWS = 2000
const STATUSES = ['active', 'inactive', 'pending']

type Row = {
  first_name?: unknown; last_name?: unknown; email?: unknown; phone?: unknown
  address?: unknown; status?: unknown; notes?: unknown; teams?: unknown
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

// POST { members: [...] } — bulk-adds people from a spreadsheet. People whose
// email is already in Canopy (or repeated in the file) are skipped, so
// importing the same file twice doesn't create duplicates. A team or ministry
// column puts everyone on those teams, creating any team that doesn't exist
// yet; people already in Canopy still join the teams the file names.
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const blocked = await enforceSubscription(supabase, user.id)
  if (blocked) return blocked

  const access = await getUserAccess(supabase, user.id)
  if (!access.permissions.manage_members) return NextResponse.json({ error: 'You do not have permission to add members' }, { status: 403 })
  const orgId = access.organizationId
  if (!orgId) return NextResponse.json({ error: 'No organization' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const rows: Row[] = Array.isArray(body?.members) ? body.members : []
  if (rows.length === 0) return NextResponse.json({ error: 'No people to import' }, { status: 400 })
  if (rows.length > MAX_ROWS) {
    return NextResponse.json({ error: `Please import at most ${MAX_ROWS} people at a time.` }, { status: 400 })
  }

  const admin = await createServiceClient()
  const [{ count: existingCount }, { data: org }] = await Promise.all([
    admin.from('members').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
    admin.from('organizations').select('subscription_status, stripe_price_id').eq('id', orgId).single(),
  ])

  // Emails from the file that are already in Canopy, looked up in batches
  // (a church can have more people than one query returns).
  const fileEmails = [...new Set(rows.map((r) => text(r.email, 200)?.toLowerCase()).filter((e): e is string => !!e))]
  const seen = new Set<string>()
  const existingIds = new Map<string, string>()
  for (let i = 0; i < fileEmails.length; i += 200) {
    const { data } = await admin.from('members').select('id, email').eq('organization_id', orgId).in('email', fileEmails.slice(i, i + 200))
    for (const m of data || []) {
      if (!m.email) continue
      seen.add(m.email.toLowerCase())
      existingIds.set(m.email.toLowerCase(), m.id)
    }
  }
  let skipped = 0
  const toInsert: {
    organization_id: string; first_name: string; last_name: string; email: string | null
    phone: string | null; address: string | null; status: string; notes: string | null
  }[] = []
  const insertTeams: string[][] = []
  const existingTeams: { memberId: string; teams: string[] }[] = []
  const newIndex = new Map<string, number>()
  for (const r of rows) {
    const first = text(r.first_name, 100)
    if (!first) { skipped++; continue }
    const email = text(r.email, 200)?.toLowerCase() || null
    const teams = cleanTeams(r.teams)
    if (email && seen.has(email)) {
      skipped++
      const id = existingIds.get(email)
      const again = newIndex.get(email)
      // The same person twice in the file joins the teams from both rows.
      if (again !== undefined) insertTeams[again] = cleanTeams([...insertTeams[again], ...teams])
      else if (id && teams.length) existingTeams.push({ memberId: id, teams })
      continue
    }
    if (email) {
      seen.add(email)
      newIndex.set(email, toInsert.length)
    }
    insertTeams.push(teams)
    toInsert.push({
      organization_id: orgId,
      first_name: first,
      last_name: text(r.last_name, 100) || '',
      email,
      phone: text(r.phone, 40),
      address: text(r.address, 300),
      status: typeof r.status === 'string' && STATUSES.includes(r.status) ? r.status : 'active',
      notes: text(r.notes, 2000),
    })
  }

  // Same rule as adding one person: paid plans have a people limit, trials don't.
  const plan = org && org.subscription_status !== 'trialing' ? planForPriceId(org.stripe_price_id) : undefined
  if (plan?.peopleLimit != null) {
    const room = plan.peopleLimit - (existingCount || 0)
    if (toInsert.length > room) {
      return NextResponse.json(
        {
          error: `Your ${plan.name} plan includes up to ${plan.peopleLimit} people and you have room for ${Math.max(room, 0)} more. Upgrade your plan in Settings to import everyone.`,
          code: 'plan_limit_reached',
        },
        { status: 402 }
      )
    }
  }

  const people = [...existingTeams]
  if (toInsert.length > 0) {
    const { data: inserted, error } = await admin.from('members').insert(toInsert).select('id, first_name, email')
    if (error) {
      console.error('POST /api/members/import:', error.message)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    // Rows come back in the order they were sent; check before trusting it.
    ;(inserted || []).forEach((m, i) => {
      const sent = toInsert[i]
      if (sent && sent.first_name === m.first_name && sent.email === m.email && insertTeams[i]?.length) {
        people.push({ memberId: m.id, teams: insertTeams[i] })
      }
    })
  }

  const teams = await addToTeams(admin, orgId, people, access.permissions.manage_teams)
  return NextResponse.json({ imported: toInsert.length, skipped, ...teams }, { status: 201 })
}

type Admin = Awaited<ReturnType<typeof createServiceClient>>

/** Creates the teams the file names that don't exist yet and adds each person to theirs. */
async function addToTeams(admin: Admin, orgId: string, people: { memberId: string; teams: string[] }[], canManageTeams: boolean) {
  if (people.length === 0) return { teams_created: 0, team_links: 0 }
  // Someone who can add people but not manage teams still gets the import;
  // the dialog tells them the team column was left out.
  if (!canManageTeams) return { teams_created: 0, team_links: 0, teams_skipped: true }

  const { data: existing } = await admin.from('teams').select('id, name').eq('organization_id', orgId)
  const plan = planTeams(people, existing || [])
  const idByKey = new Map((existing || []).map((t) => [t.name.trim().toLowerCase(), t.id]))
  if (plan.create.length) {
    const { data: created, error } = await admin
      .from('teams')
      .insert(plan.create.map((name) => ({ organization_id: orgId, name, team_type: 'volunteer_group' })))
      .select('id, name')
    if (error) {
      console.error('POST /api/members/import teams:', error.message)
      return { teams_created: 0, team_links: 0, teams_error: true }
    }
    for (const t of created || []) idByKey.set(t.name.trim().toLowerCase(), t.id)
  }

  const links = plan.links
    .map((l) => ({ team_id: idByKey.get(l.teamKey), member_id: l.memberId }))
    .filter((l): l is { team_id: string; member_id: string } => !!l.team_id)
  for (let i = 0; i < links.length; i += 500) {
    const { error } = await admin
      .from('team_memberships')
      .upsert(links.slice(i, i + 500), { onConflict: 'team_id,member_id', ignoreDuplicates: true })
    if (error) {
      console.error('POST /api/members/import team links:', error.message)
      return { teams_created: plan.create.length, team_links: i, teams_error: true }
    }
  }
  return { teams_created: plan.create.length, team_links: links.length }
}
