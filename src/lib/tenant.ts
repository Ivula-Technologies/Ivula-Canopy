import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isUuid } from './links'

// Every church's records stay inside its own organization. Forms send ids of
// other records (a task's team, a donation's donor); these must belong to the
// signer's organization too, or pages read with the server key would show
// another church's names. SQL 017 refuses such rows in the database as well;
// checking here first gives a clear "not found" instead of a database error.

const LABELS = {
  members: 'Person',
  teams: 'Team',
  donors: 'Donor',
  events: 'Event',
} as const

export type OrgTable = keyof typeof LABELS

/** Body field → the table its id points into. */
export type OrgLinks = Record<string, OrgTable>

/**
 * Checks every linked id present in `body` belongs to `orgId`. Returns the
 * 404 to send when one doesn't, or null when they all do. Fields that are
 * missing or null (unlinking) are fine.
 */
export async function otherOrgRecord(
  admin: SupabaseClient,
  orgId: string,
  body: Record<string, unknown>,
  links: OrgLinks
): Promise<NextResponse | null> {
  for (const [field, table] of Object.entries(links)) {
    const id = body[field]
    if (id === undefined || id === null) continue
    const notFound = NextResponse.json({ error: `${LABELS[table]} not found` }, { status: 404 })
    if (!isUuid(id)) return notFound
    const { data } = await admin.from(table).select('id').eq('id', id).eq('organization_id', orgId).maybeSingle()
    if (!data) return notFound
  }
  return null
}
