import { describe, expect, it } from 'vitest'
import { countByShift, POSTER_MAX_SHIFTS, posterShifts, posterWhen, shareMessage } from './event-poster'

const CHICAGO = 'America/Chicago'

const shift = (id: string, title: string, start: string | null, capacity: number, end: string | null = null) => ({
  id,
  title,
  starts_at: start,
  ends_at: end,
  capacity,
})

describe('posterShifts', () => {
  it('lists shifts with open spots, earliest first, in the church time zone', () => {
    const list = posterShifts(
      [
        shift('b', 'Ushers', '2026-12-24T22:40:00Z', 6, '2026-12-25T00:15:00Z'),
        shift('a', 'Parking', '2026-12-24T22:15:00Z', 4, '2026-12-24T23:15:00Z'),
        shift('c', 'Nursery', '2026-12-24T22:45:00Z', 3),
      ],
      { a: 1, c: 3 },
      CHICAGO,
    )
    expect(list.shown).toEqual([
      { id: 'a', title: 'Parking', when: '4:15 PM to 5:15 PM', open: 3 },
      { id: 'b', title: 'Ushers', when: '4:40 PM to 6:15 PM', open: 6 },
    ])
    expect(list.allFull).toBe(false)
    expect(list.more).toBe(0)
  })

  it('puts shifts without a time last and never shows negative spots', () => {
    const list = posterShifts(
      [shift('x', 'Setup crew', null, 5), shift('y', 'Greeters', '2026-12-06T15:30:00Z', 2)],
      { y: 4 },
      CHICAGO,
    )
    expect(list.shown).toEqual([{ id: 'x', title: 'Setup crew', when: null, open: 5 }])
    expect(list.allFull).toBe(false)
  })

  it('says when every shift is full', () => {
    expect(posterShifts([shift('y', 'Greeters', null, 2)], { y: 2 }, CHICAGO).allFull).toBe(true)
    expect(posterShifts([], {}, CHICAGO).allFull).toBe(false)
  })

  it(`shows at most ${POSTER_MAX_SHIFTS} shifts and counts the rest`, () => {
    const many = Array.from({ length: POSTER_MAX_SHIFTS + 3 }, (_, i) => shift(`s${i}`, `Shift ${i}`, null, 1))
    const list = posterShifts(many, {}, CHICAGO)
    expect(list.shown).toHaveLength(POSTER_MAX_SHIFTS)
    expect(list.more).toBe(3)
  })
})

describe('posterWhen', () => {
  it('writes the day and time in the church time zone', () => {
    expect(posterWhen('2026-12-24T23:00:00Z', CHICAGO)).toBe('Thursday, December 24 at 5:00 PM')
    expect(posterWhen('2026-12-06T03:00:00Z', CHICAGO)).toBe('Saturday, December 5 at 9:00 PM')
  })
})

describe('countByShift', () => {
  it('counts rows per shift', () => {
    expect(countByShift([{ shift_id: 'a' }, { shift_id: 'b' }, { shift_id: 'a' }])).toEqual({ a: 2, b: 1 })
  })
})

describe('shareMessage', () => {
  const base = { title: 'Christmas Eve Candlelight Service', when: 'Thu, Dec 24, 5:00 PM', url: 'https://canopy.example/signup/abc' }

  it('names the roles that still need people', () => {
    expect(shareMessage({ ...base, open: [{ title: 'Greeters', open: 6 }, { title: 'Parking', open: 4 }] })).toBe(
      'Can you help at Christmas Eve Candlelight Service (Thu, Dec 24, 5:00 PM)? We still need Greeters (6) and Parking (4). Pick a shift here, no account needed: https://canopy.example/signup/abc',
    )
  })

  it('keeps the list short and leaves it out when nothing is open', () => {
    const open = Array.from({ length: 8 }, (_, i) => ({ title: `Role ${i + 1}`, open: 1 }))
    expect(shareMessage({ ...base, open })).toContain('Role 6 (1) and 2 more.')
    expect(shareMessage({ ...base, open: [] })).toBe(
      'Can you help at Christmas Eve Candlelight Service (Thu, Dec 24, 5:00 PM)? Pick a shift here, no account needed: https://canopy.example/signup/abc',
    )
  })
})
