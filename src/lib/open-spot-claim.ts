import type { createServiceClient } from '@/lib/supabase/server'
import { readToken } from './open-spot'
import { orgTimeZone } from './timezone'

// Shared by the "I can take it" page and its API: what the claim link points
// at, and whether the spot is still there.

type Admin = Awaited<ReturnType<typeof createServiceClient>>

export type ClaimView = {
  email: string
  shift: { id: string; title: string; description?: string | null; starts_at?: string | null; ends_at?: string | null; capacity: number }
  event: { id: string; title: string; location?: string | null }
  org: { id: string; name: string }
  timeZone: string
  spotsLeft: number
  alreadyOn: boolean
  started: boolean
  /** Name and phone from this person's most recent sign-up with the church. */
  person: { first_name: string; last_name: string; phone: string | null } | null
}

export async function loadClaim(admin: Admin, token: string, now = Date.now()): Promise<ClaimView | null> {
  const payload = readToken(token)
  if (!payload || payload.p !== 'claim') return null

  const { data: shift } = await admin
    .from('shifts')
    .select('id, title, description, starts_at, ends_at, capacity, event_id, organization_id, events(id, title, location, status, starts_at), organizations(id, name, timezone)')
    .eq('id', payload.s)
    .maybeSingle()
  if (!shift) return null
  const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
  const event = one(shift.events as unknown as { id: string; title: string; location?: string | null; status?: string | null; starts_at?: string | null } | null)
  const org = one(shift.organizations as unknown as { id: string; name: string; timezone?: string | null } | null)
  if (!event || !org || event.status === 'cancelled') return null

  const [{ data: confirmed }, { data: past }] = await Promise.all([
    admin.from('shift_signups').select('email').eq('shift_id', shift.id).eq('status', 'confirmed'),
    admin
      .from('shift_signups')
      .select('first_name, last_name, phone')
      .eq('organization_id', org.id)
      .ilike('email', payload.e.replace(/[\\%_]/g, '\\$&'))
      .order('signed_up_at', { ascending: false })
      .limit(1),
  ])
  const taken = (confirmed ?? []).map((r) => r.email.trim().toLowerCase())
  // A shift without its own time happens when its event does.
  const startsAt = shift.starts_at ?? event.starts_at ?? null

  return {
    email: payload.e,
    shift: { id: shift.id, title: shift.title, description: shift.description, starts_at: startsAt, ends_at: shift.ends_at, capacity: shift.capacity },
    event: { id: event.id, title: event.title, location: event.location },
    org: { id: org.id, name: org.name },
    timeZone: orgTimeZone(org),
    spotsLeft: shift.capacity - taken.length,
    alreadyOn: taken.includes(payload.e),
    started: !!startsAt && Date.parse(startsAt) <= now,
    person: past?.[0] ? { first_name: past[0].first_name, last_name: past[0].last_name, phone: past[0].phone ?? null } : null,
  }
}
