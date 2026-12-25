import { beforeEach, describe, expect, it, vi } from 'vitest'

// Sign-up creates the church, links the admin's login to it, then adds the
// admin's member record. The database only lets a member record point at a
// login of the same church (SQL 017), so the login must be linked first.

const ADMIN = '11111111-0000-4000-8000-000000000001'

const state = vi.hoisted(() => ({
  writes: [] as { table: string; op: string; values: Record<string, unknown> }[],
  profileUpdateError: null as null | { message: string },
}))

function from(table: string) {
  let op = 'select'
  let values: Record<string, unknown> = {}
  const result = () => {
    if (op !== 'select') state.writes.push({ table, op, values })
    if (table === 'organizations' && op === 'insert') return { data: { id: 'org-new', ...values }, error: null }
    if (table === 'roles' && op === 'insert') return { data: [{ id: 'role-admin', name: 'Administrator' }], error: null }
    if (table === 'profiles' && op === 'update') return { data: null, error: state.profileUpdateError }
    if (table === 'profiles') return { data: { organization_id: null }, error: null }
    return { data: null, error: null }
  }
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq']) b[m] = () => b
  b.insert = (v: Record<string, unknown>) => { op = 'insert'; values = v; return b }
  b.update = (v: Record<string, unknown>) => { op = 'update'; values = v; return b }
  b.single = async () => result()
  b.maybeSingle = async () => result()
  // Linking the login takes a moment, like a real round trip; a write is
  // recorded when it finishes.
  b.then = (resolve: (v: unknown) => unknown) =>
    table === 'profiles' && op === 'update'
      ? new Promise((r) => setTimeout(r, 5)).then(() => resolve(result()))
      : resolve(result())
  return b
}

vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: async () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: { id: ADMIN, email: 'pastor@hope.org' } }, error: null }) } },
    from,
  }),
}))
vi.mock('@/lib/email', () => ({ sendWelcomeEmail: async () => {} }))
vi.mock('@/lib/monitoring', () => ({ reportError: async () => {} }))

const signUp = async () => {
  const { POST } = await import('@/app/api/organizations/route')
  const body = { name: 'Hope Church', adminId: ADMIN, adminEmail: 'pastor@hope.org', adminName: 'Pat Lee' }
  return POST(new Request('https://canopy.test/api/organizations', { method: 'POST', body: JSON.stringify(body) }) as never)
}

beforeEach(() => {
  state.writes = []
  state.profileUpdateError = null
})

describe('church sign-up', () => {
  it('links the admin\'s login to the church before adding their member record', async () => {
    expect((await signUp()).status).toBe(201)
    const order = state.writes.map((w) => `${w.table}.${w.op}`)
    expect(order.indexOf('profiles.update')).toBeGreaterThan(-1)
    expect(order.indexOf('profiles.update')).toBeLessThan(order.indexOf('members.insert'))
    expect(state.writes.find((w) => w.table === 'members')?.values).toMatchObject({ organization_id: 'org-new', profile_id: ADMIN })
  })

  it('still adds the member record, without the login, if linking the login fails', async () => {
    state.profileUpdateError = { message: 'boom' }
    expect((await signUp()).status).toBe(201)
    expect(state.writes.find((w) => w.table === 'members')?.values).toMatchObject({ organization_id: 'org-new', profile_id: null })
  })
})
