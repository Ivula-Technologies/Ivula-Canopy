import { describe, expect, it } from 'vitest'
import { ROSTER_MAX_BLANKS, rosterShifts } from './event-roster'

const CHICAGO = 'America/Chicago'

describe('rosterShifts', () => {
  const parking = { id: 'p', title: 'Parking', starts_at: '2026-12-24T22:15:00.000Z', ends_at: '2026-12-24T23:15:00.000Z', capacity: 4 }
  const greeters = { id: 'g', title: 'Greeters', starts_at: '2026-12-24T22:30:00.000Z', ends_at: '2026-12-24T23:30:00.000Z', capacity: 2 }
  const setup = { id: 's', title: 'Setup', starts_at: null, ends_at: null, capacity: 10 }

  const person = (id: string, shift_id: string, first: string, last: string, phone: string | null = null) => ({
    id, shift_id, first_name: first, last_name: last, phone, email: `${first.toLowerCase()}@example.com`,
  })

  it('orders shifts by time, untimed first, with people by name', () => {
    const roster = rosterShifts(
      [greeters, parking, setup],
      [person('1', 'p', 'Zoe', 'Adams', ' 555-0101 '), person('2', 'p', 'Ann', 'Baker'), person('3', 'g', 'Sam', 'Cole')],
      CHICAGO,
    )
    expect(roster.map((s) => s.title)).toEqual(['Setup', 'Parking', 'Greeters'])
    expect(roster[1]).toMatchObject({
      when: '4:15 PM to 5:15 PM',
      capacity: 4,
      open: 2,
      blanks: 2,
      people: [
        { id: '2', name: 'Ann Baker', phone: null, email: 'ann@example.com' },
        { id: '1', name: 'Zoe Adams', phone: '555-0101', email: 'zoe@example.com' },
      ],
    })
    expect(roster[0]).toMatchObject({ when: null, people: [], open: 10, blanks: ROSTER_MAX_BLANKS })
  })

  it('leaves no blank lines when a shift is full or over-full', () => {
    const roster = rosterShifts([greeters], [person('1', 'g', 'A', 'A'), person('2', 'g', 'B', 'B'), person('3', 'g', 'C', 'C')], CHICAGO)
    expect(roster[0]).toMatchObject({ open: 0, blanks: 0 })
    expect(roster[0].people).toHaveLength(3)
  })
})
