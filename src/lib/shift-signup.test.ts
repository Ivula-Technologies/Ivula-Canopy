import { describe, expect, it } from 'vitest'
import { cleanVolunteer, parseShiftIds, SHIFT_FULL, signUpForShift } from './shift-signup'
import { MAX_SHIFTS_PER_SIGNUP } from './volunteer-link'

describe('cleanVolunteer', () => {
  it('trims fields and lowercases the email', () => {
    expect(cleanVolunteer({ first_name: ' Ana ', last_name: 'Diaz', email: ' Ana@Example.COM ', phone: '' })).toEqual({
      first_name: 'Ana',
      last_name: 'Diaz',
      email: 'ana@example.com',
      phone: null,
      notes: null,
    })
  })

  it('requires a first name, last name and email', () => {
    expect(cleanVolunteer({ first_name: 'Ana', last_name: '', email: 'ana@example.com' })).toEqual({ error: 'Missing required fields' })
    expect(cleanVolunteer({ first_name: 'Ana', last_name: 'Diaz' })).toEqual({ error: 'Missing required fields' })
  })

  it('rejects an email without a domain', () => {
    expect(cleanVolunteer({ first_name: 'Ana', last_name: 'Diaz', email: 'ana@' })).toHaveProperty('error')
  })

  it('ignores non-text values and caps long ones', () => {
    const v = cleanVolunteer({ first_name: 'A'.repeat(200), last_name: 'Diaz', email: 'ana@example.com', phone: 5551234 })
    expect(v).toMatchObject({ phone: null })
    expect((v as { first_name: string }).first_name).toHaveLength(80)
  })
})

describe('parseShiftIds', () => {
  it('keeps unique text ids', () => {
    expect(parseShiftIds(['a', 'b', 'a', 7, ''])).toEqual(['a', 'b'])
  })

  it('needs at least one shift', () => {
    expect(parseShiftIds([])).toHaveProperty('error')
    expect(parseShiftIds('a')).toHaveProperty('error')
  })

  it('caps how many shifts one sign-up can take', () => {
    const ids = Array.from({ length: MAX_SHIFTS_PER_SIGNUP + 1 }, (_, i) => `s${i}`)
    expect(parseShiftIds(ids)).toHaveProperty('error')
    expect(parseShiftIds(ids.slice(0, MAX_SHIFTS_PER_SIGNUP))).toHaveLength(MAX_SHIFTS_PER_SIGNUP)
  })
})

describe('signUpForShift', () => {
  // A stand-in for the Supabase client: every query finds nothing, and the
  // insert fails with whatever error the test gives it.
  const fakeAdmin = (insertError: { message: string } | null) => {
    const query = {
      select: () => query,
      eq: () => query,
      ilike: () => query,
      limit: () => query,
      insert: () => query,
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: insertError }),
      then: (resolve: (v: { count: number }) => void) => resolve({ count: 0 }),
    }
    return { from: () => query } as unknown as Parameters<typeof signUpForShift>[0]
  }
  const args = {
    orgId: 'org',
    eventId: 'event',
    shift: { id: 'shift', capacity: 1 },
    volunteer: { first_name: 'Ana', last_name: 'Diaz', email: 'ana@example.com', phone: null, notes: null },
  }

  it('says the shift is full when the database refuses the last spot', async () => {
    expect(await signUpForShift(fakeAdmin({ message: SHIFT_FULL }), args)).toEqual({
      ok: false,
      status: 409,
      error: 'This shift is full. Please choose another.',
    })
  })

  it('reports other database errors as they are', async () => {
    expect(await signUpForShift(fakeAdmin({ message: 'boom' }), args)).toEqual({ ok: false, status: 500, error: 'boom' })
  })
})
