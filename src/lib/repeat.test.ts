import { describe, expect, it } from 'vitest'
import { MAX_REPEATS, MAX_TITLE_LENGTH, moveByDays, moveByMs, parseCopyRequest, parseRepeatRequest, repeatDayOffsets } from './repeat'

describe('parseRepeatRequest', () => {
  it('accepts every 1, 2 or 4 weeks and copies shifts by default', () => {
    expect(parseRepeatRequest({ every_weeks: 1, count: 8 })).toEqual({ everyWeeks: 1, count: 8, copyShifts: true })
    expect(parseRepeatRequest({ every_weeks: '2', count: '3', copy_shifts: false })).toEqual({ everyWeeks: 2, count: 3, copyShifts: false })
    expect(parseRepeatRequest({ every_weeks: 4, count: MAX_REPEATS })).toEqual({ everyWeeks: 4, count: MAX_REPEATS, copyShifts: true })
  })

  it('rejects other intervals', () => {
    expect(parseRepeatRequest({ every_weeks: 3, count: 2 })).toHaveProperty('error')
    expect(parseRepeatRequest({ count: 2 })).toHaveProperty('error')
  })

  it('rejects too few, too many or fractional dates', () => {
    expect(parseRepeatRequest({ every_weeks: 1, count: 0 })).toHaveProperty('error')
    expect(parseRepeatRequest({ every_weeks: 1, count: MAX_REPEATS + 1 })).toHaveProperty('error')
    expect(parseRepeatRequest({ every_weeks: 1, count: 2.5 })).toHaveProperty('error')
  })

  it('treats a missing body as invalid', () => {
    expect(parseRepeatRequest(null)).toHaveProperty('error')
  })
})

describe('repeatDayOffsets', () => {
  it('lists the days after the original date', () => {
    expect(repeatDayOffsets(1, 3)).toEqual([7, 14, 21])
    expect(repeatDayOffsets(2, 3)).toEqual([14, 28, 42])
  })
})

describe('moveByDays', () => {
  it('keeps a missing time missing', () => {
    expect(moveByDays(null, 7, 'America/Chicago')).toBeNull()
    expect(moveByDays(undefined, 7, 'America/Chicago')).toBeNull()
  })

  it('moves a shift across the end of daylight saving at the same local time', () => {
    // 8:30 AM Eastern greeters' shift on Oct 25 and on Nov 1.
    expect(moveByDays('2026-10-25T12:30:00.000Z', 7, 'America/New_York')).toBe('2026-11-01T13:30:00.000Z')
  })
})

describe('parseCopyRequest', () => {
  it('reads the new start on the church clock', () => {
    // 11 PM Central on Christmas Eve is 5 AM UTC on the 25th.
    expect(parseCopyRequest({ starts_at: '2026-12-24T23:00' }, 'America/Chicago')).toEqual({
      startsAt: '2026-12-25T05:00:00.000Z',
      title: null,
    })
  })

  it('keeps a new name, tidied', () => {
    expect(parseCopyRequest({ starts_at: '2026-12-24T15:00', title: '  Family   Service ' }, 'America/New_York')).toEqual({
      startsAt: '2026-12-24T20:00:00.000Z',
      title: 'Family Service',
    })
    expect(parseCopyRequest({ starts_at: '2026-12-24T15:00', title: 'x'.repeat(500) }, 'UTC')).toMatchObject({ title: 'x'.repeat(MAX_TITLE_LENGTH) })
  })

  it('treats a blank name as keeping the old one', () => {
    expect(parseCopyRequest({ starts_at: '2026-12-24T15:00', title: '   ' }, 'UTC')).toMatchObject({ title: null })
  })

  it('needs a date and time', () => {
    expect(parseCopyRequest({}, 'UTC')).toHaveProperty('error')
    expect(parseCopyRequest({ starts_at: '2026-12-24' }, 'UTC')).toHaveProperty('error')
    expect(parseCopyRequest({ starts_at: 42 }, 'UTC')).toHaveProperty('error')
    expect(parseCopyRequest(null, 'UTC')).toHaveProperty('error')
  })
})

describe('moveByMs', () => {
  it('keeps each shift the same number of minutes from the service', () => {
    const twoHours = 2 * 60 * 60_000
    expect(moveByMs('2026-12-24T22:30:00.000Z', twoHours)).toBe('2026-12-25T00:30:00.000Z')
    expect(moveByMs(null, twoHours)).toBeNull()
    expect(moveByMs('not a date', twoHours)).toBeNull()
  })
})
