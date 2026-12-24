import { describe, expect, it } from 'vitest'
import { availableStarters, buildStarterSchedule, isStarterKey, STARTERS } from './starter-schedules'

const CHICAGO = 'America/Chicago'

describe('buildStarterSchedule', () => {
  it('sets up the coming Sunday at 10 AM in the church time zone', () => {
    // Wednesday, Dec 2, 2026
    const plan = buildStarterSchedule('sunday', new Date('2026-12-02T15:00:00Z'), CHICAGO)!
    expect(plan.event.starts_at).toBe('2026-12-06T16:00:00.000Z') // 10:00 CST
    expect(plan.event.ends_at).toBe('2026-12-06T17:30:00.000Z')
    expect(plan.shifts).toHaveLength(STARTERS.sunday.shifts.length)
    const greeters = plan.shifts.find((s) => s.title === 'Greeters')!
    expect(greeters.starts_at).toBe('2026-12-06T15:30:00.000Z') // 9:30 CST
    expect(greeters.capacity).toBe(4)
  })

  it('uses the church calendar, not UTC, late on Saturday night', () => {
    // 9 PM Saturday Dec 5 in Chicago is already Sunday in UTC.
    const plan = buildStarterSchedule('sunday', new Date('2026-12-06T03:00:00Z'), CHICAGO)!
    expect(plan.event.starts_at).toBe('2026-12-06T16:00:00.000Z')
  })

  it('picks next week when today is Sunday', () => {
    const plan = buildStarterSchedule('sunday', new Date('2026-12-06T14:00:00Z'), CHICAGO)!
    expect(plan.event.starts_at).toBe('2026-12-13T16:00:00.000Z')
  })

  it('sets up Christmas Eve at 5 PM local, and not once it has started', () => {
    const plan = buildStarterSchedule('christmas-eve', new Date('2026-12-02T15:00:00Z'), 'America/New_York')!
    expect(plan.event.starts_at).toBe('2026-12-24T22:00:00.000Z') // 17:00 EST
    expect(plan.shifts.map((s) => s.title)).toContain('Candle team')
    expect(buildStarterSchedule('christmas-eve', new Date('2026-12-24T23:00:00Z'), 'America/New_York')).toBeNull()
  })
})

describe('Easter starters', () => {
  it('sets up Good Friday at 7 PM and Easter Sunday at 10 AM local', () => {
    const now = new Date('2027-01-04T15:00:00Z')
    const friday = buildStarterSchedule('good-friday', now, CHICAGO)!
    expect(friday.event.starts_at).toBe('2027-03-27T00:00:00.000Z') // Fri Mar 26, 19:00 CDT
    const sunday = buildStarterSchedule('easter-sunday', now, CHICAGO)!
    expect(sunday.event.starts_at).toBe('2027-03-28T15:00:00.000Z') // 10:00 CDT
    expect(sunday.shifts.map((s) => s.title)).toContain('Guest welcome table')
    expect(sunday.shifts.find((s) => s.title === 'Greeters')!.capacity).toBe(6)
  })

  it('stops offering each service once it has started', () => {
    expect(buildStarterSchedule('good-friday', new Date('2027-03-27T01:00:00Z'), CHICAGO)).toBeNull()
    expect(buildStarterSchedule('easter-sunday', new Date('2027-03-27T01:00:00Z'), CHICAGO)).not.toBeNull()
    expect(buildStarterSchedule('easter-sunday', new Date('2027-03-28T16:00:00Z'), CHICAGO)).toBeNull()
  })
})

describe('availableStarters', () => {
  it('offers Good Friday and Easter in the twelve weeks before Easter', () => {
    expect(availableStarters(new Date('2027-01-04T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday', 'good-friday', 'easter-sunday'])
    expect(availableStarters(new Date('2026-12-30T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday'])
    // Saturday before Easter: Good Friday is over, Easter Sunday is still ahead.
    expect(availableStarters(new Date('2027-03-27T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday', 'easter-sunday'])
    expect(availableStarters(new Date('2027-03-29T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday'])
  })

  it('offers Christmas Eve only in the Christmas season', () => {
    expect(availableStarters(new Date('2026-12-02T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday', 'christmas-eve'])
    expect(availableStarters(new Date('2026-10-14T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday'])
    expect(availableStarters(new Date('2026-12-26T15:00:00Z'), CHICAGO).map((s) => s.key)).toEqual(['sunday'])
  })
})

describe('isStarterKey', () => {
  it('accepts only known schedules', () => {
    expect(isStarterKey('sunday')).toBe(true)
    expect(isStarterKey('christmas-eve')).toBe(true)
    expect(isStarterKey('easter-sunday')).toBe(true)
    expect(isStarterKey('toString')).toBe(false)
    expect(isStarterKey(undefined)).toBe(false)
  })
})
