import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserAccess } from './permissions'
import { NO_PERMISSIONS, PERMISSION_KEYS } from './permissions'

// Two churches share one database. These tests sign in as Hope's
// administrator and try to reach Grace's records through the forms: each
// attempt must be refused before anything is written.

const HOPE = 'aaaaaaaa-0000-4000-8000-000000000001'
const GRACE = 'bbbbbbbb-0000-4000-8000-000000000002'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

type Row = Record<string, unknown>
const state = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  writes: [] as { table: string; op: string; values?: unknown }[],
  access: null as unknown as UserAccess,
  rpc: {} as Record<string, { data: unknown; error: unknown }>,
}))

function seed() {
  state.tables = {
    members: [
      { id: id(1), organization_id: HOPE, first_name: 'Ann' },
      { id: id(2), organization_id: GRACE, first_name: 'Ben' },
    ],
    teams: [
      { id: id(3), organization_id: HOPE, name: 'Greeters' },
      { id: id(4), organization_id: GRACE, name: 'Parking' },
    ],
    donors: [{ id: id(5), organization_id: GRACE, first_name: 'Dee' }],
    events: [{ id: id(6), organization_id: GRACE, title: 'Grace Sunday' }],
    roles: [
      { id: id(7), organization_id: HOPE, name: 'Helper', is_system: false },
      { id: id(8), organization_id: GRACE, name: 'Administrator', is_system: true },
      { id: id(9), organization_id: GRACE, name: 'Helper', is_system: false },
    ],
    tasks: [], donations: [], expenses: [], announcements: [], organizations: [],
  }
  state.writes = []
}

// A small in-memory stand-in for the Supabase query builder: eq/in filters,
// single/maybeSingle, and writes recorded rather than applied.
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  let values: unknown
  const rows = () => (state.tables[table] || []).filter((r) => filters.every((f) => f(r)))
  const run = () => {
    if (op !== 'select') state.writes.push({ table, op, values })
    if (op === 'insert') return [{ id: 'new', ...(values as Row) }]
    if (op === 'update') return rows().map((r) => ({ ...r, ...(values as Row) }))
    return rows()
  }
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit', 'is', 'not', 'gte', 'lt']) b[m] = () => b
  b.eq = (col: string, v: unknown) => { filters.push((r) => r[col] === v); return b }
  b.in = (col: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[col])); return b }
  b.insert = (v: unknown) => { op = 'insert'; values = v; return b }
  b.update = (v: unknown) => { op = 'update'; values = v; return b }
  b.delete = () => { op = 'delete'; return b }
  b.maybeSingle = async () => ({ data: run()[0] ?? null, error: null })
  b.single = async () => {
    const r = run()[0]
    return r ? { data: r, error: null } : { data: null, error: { message: 'no rows' } }
  }
  b.then = (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null })
  return b
}

const client = () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'admin@hope.org' } } }) },
  from: (t: string) => {
    // The signed-in profile, as the routes that read it directly expect.
    if (t === 'profiles') {
      const p = { role: 'org_admin', organization_id: HOPE, assigned_role: { name: 'Administrator', ...state.access.permissions } }
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq']) b[m] = () => b
      b.single = async () => ({ data: p, error: null })
      return b
    }
    return from(t)
  },
  rpc: async (name: string) => state.rpc[name] ?? { data: [], error: null },
})

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client(), createServiceClient: async () => client() }))
vi.mock('@/lib/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./permissions')>()),
  getUserAccess: async () => state.access,
}))
vi.mock('@/lib/subscription-guard', () => ({ enforceSubscription: async () => null }))
vi.mock('@/lib/job-runs', () => ({ readJobStatuses: async () => ({}) }))

const all = PERMISSION_KEYS.reduce((acc, k) => ({ ...acc, [k]: true }), { ...NO_PERMISSIONS })
const hopeAdmin: UserAccess = { permissions: all, roleName: 'Administrator', isSuperAdmin: false, organizationId: HOPE }

const req = (method: string, body?: unknown) =>
  new Request('https://canopy.test/api', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } }) as never
const ctx = (value: string) => ({ params: Promise.resolve({ id: value }) })
const written = (table: string) => state.writes.filter((w) => w.table === table)

beforeEach(() => {
  seed()
  state.access = hopeAdmin
  state.rpc = {}
})

describe('otherOrgRecord', () => {
  it('passes ids from the same church, missing fields and unlinking', async () => {
    const { otherOrgRecord } = await import('./tenant')
    const admin = client() as never
    expect(await otherOrgRecord(admin, HOPE, { team_id: id(3), assigned_to_member_id: id(1) }, { team_id: 'teams', assigned_to_member_id: 'members' })).toBeNull()
    expect(await otherOrgRecord(admin, HOPE, { title: 'x' }, { team_id: 'teams' })).toBeNull()
    expect(await otherOrgRecord(admin, HOPE, { team_id: null }, { team_id: 'teams' })).toBeNull()
  })

  it('refuses another church\'s id and anything that isn\'t an id', async () => {
    const { otherOrgRecord } = await import('./tenant')
    const admin = client() as never
    const res = await otherOrgRecord(admin, HOPE, { team_id: id(4) }, { team_id: 'teams' })
    expect(res?.status).toBe(404)
    expect(await res?.json()).toEqual({ error: 'Team not found' })
    expect((await otherOrgRecord(admin, HOPE, { member_id: 'x' }, { member_id: 'members' }))?.status).toBe(404)
  })
})

describe('forms cannot link to another church', () => {
  it('a task cannot be assigned to another church\'s person or team', async () => {
    const { POST } = await import('@/app/api/tasks/route')
    expect((await POST(req('POST', { title: 'Set up chairs', assigned_to_member_id: id(2) }))).status).toBe(404)
    expect((await POST(req('POST', { title: 'Set up chairs', team_id: id(4) }))).status).toBe(404)
    expect(written('tasks')).toHaveLength(0)

    expect((await POST(req('POST', { title: 'Set up chairs', team_id: id(3), assigned_to_member_id: id(1) }))).status).toBe(201)
    expect(written('tasks')).toHaveLength(1)
  })

  it('editing a task cannot move it onto another church\'s team', async () => {
    const { PATCH } = await import('@/app/api/tasks/[id]/route')
    expect((await PATCH(req('PATCH', { team_id: id(4) }), ctx(id(99)))).status).toBe(404)
    expect(written('tasks')).toHaveLength(0)
  })

  it('a donation cannot use another church\'s donor (receipts would print their address)', async () => {
    const { POST } = await import('@/app/api/donations/route')
    expect((await POST(req('POST', { amount: 50, donor_id: id(5) }))).status).toBe(404)
    const { PATCH } = await import('@/app/api/donations/[id]/route')
    expect((await PATCH(req('PATCH', { donor_id: id(5) }), ctx(id(99)))).status).toBe(404)
    expect(written('donations')).toHaveLength(0)
  })

  it('a donor cannot be linked to another church\'s person', async () => {
    const { POST } = await import('@/app/api/donors/route')
    expect((await POST(req('POST', { first_name: 'A', last_name: 'B', member_id: id(2) }))).status).toBe(404)
    expect(written('donors')).toHaveLength(0)
  })

  it('an expense cannot be filed under another church\'s event', async () => {
    const { POST } = await import('@/app/api/expenses/route')
    expect((await POST(req('POST', { title: 'Coffee', amount: 20, event_id: id(6) }))).status).toBe(404)
    expect(written('expenses')).toHaveLength(0)
  })

  it('a team cannot have another church\'s leader or parent team', async () => {
    const { POST } = await import('@/app/api/teams/route')
    expect((await POST(req('POST', { name: 'Ushers', leader_id: id(2) }))).status).toBe(404)
    expect((await POST(req('POST', { name: 'Ushers', parent_team_id: id(4) }))).status).toBe(404)
    expect(written('teams')).toHaveLength(0)
  })

  it('an event or announcement cannot use another church\'s team', async () => {
    const { POST } = await import('@/app/api/events/route')
    expect((await POST(req('POST', { title: 'Picnic', starts_at: '2027-01-10T15:00:00Z', team_id: id(4) }))).status).toBe(404)
    const { PATCH } = await import('@/app/api/announcements/[id]/route')
    expect((await PATCH(req('PATCH', { team_id: id(4) }), ctx(id(99)))).status).toBe(404)
    expect(written('events')).toHaveLength(0)
    expect(written('announcements')).toHaveLength(0)
  })
})

describe('roles of another church', () => {
  it('are not found, not even whether they are the Administrator role', async () => {
    const { PATCH, DELETE } = await import('@/app/api/roles/[id]/route')
    expect((await PATCH(req('PATCH', { name: 'Mine now' }), ctx(id(8)))).status).toBe(404)
    expect((await DELETE(req('DELETE'), ctx(id(8)))).status).toBe(404)
    expect((await DELETE(req('DELETE'), ctx(id(9)))).status).toBe(404)
    expect(written('roles')).toHaveLength(0)
  })

  it('the church\'s own roles still change', async () => {
    const { PATCH } = await import('@/app/api/roles/[id]/route')
    expect((await PATCH(req('PATCH', { name: 'Greeter lead' }), ctx(id(7)))).status).toBe(200)
    expect(written('roles')).toHaveLength(1)
  })
})

describe('health', () => {
  beforeEach(() => {
    for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET',
      'STRIPE_PRICE_ID_STARTER', 'STRIPE_PRICE_ID_GROWTH', 'STRIPE_PRICE_ID_PRO', 'NEXT_PUBLIC_APP_URL', 'RESEND_API_KEY',
      'CRON_SECRET', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']) process.env[k] = 'x'
    state.tables.open_spot_optouts = []
  })

  it('is green when every church stays in its own organization', async () => {
    const { GET } = await import('@/app/api/health/route')
    const res = await GET()
    expect(res.status).toBe(200)
    expect((await res.json()).tenant).toEqual([])
  })

  it('fails and says why when rows link to another church', async () => {
    state.rpc.canopy_tenant_check = { data: ['1 tasks rows link team_id to another organization'], error: null }
    const { GET } = await import('@/app/api/health/route')
    const res = await GET()
    expect(res.status).toBe(503)
    expect((await res.json()).tenant).toEqual(['1 tasks rows link team_id to another organization'])
  })

  it('asks for SQL 017 until it has been run', async () => {
    state.rpc.canopy_tenant_check = { data: null, error: { message: 'function canopy_tenant_check does not exist' } }
    const { GET } = await import('@/app/api/health/route')
    const body = await (await GET()).json()
    expect(body.sqlNotRun).toEqual(['017_tenant_isolation.sql'])
    expect(body.ok).toBe(false)
  })
})
