import { describe, expect, it } from 'vitest'
import { easterSunday, seasonFor } from './season'

describe('season', () => {
  it('knows Easter Sunday', () => {
    expect(easterSunday(2026)).toEqual([4, 5])
    expect(easterSunday(2027)).toEqual([3, 28])
    expect(easterSunday(2025)).toEqual([4, 20])
  })

  it('speaks to Christmas from November to Christmas Eve, then stops', () => {
    expect(seasonFor(new Date(2026, 10, 1))).toBe('christmas')
    expect(seasonFor(new Date(2026, 11, 24))).toBe('christmas')
    expect(seasonFor(new Date(2026, 11, 25))).toBeNull()
    expect(seasonFor(new Date(2026, 9, 31))).toBeNull()
  })

  it('speaks to Easter in the six weeks before it', () => {
    expect(seasonFor(new Date(2027, 2, 1))).toBe('easter')
    expect(seasonFor(new Date(2027, 2, 28))).toBe('easter')
    expect(seasonFor(new Date(2027, 2, 29))).toBeNull()
    expect(seasonFor(new Date(2027, 0, 20))).toBeNull()
  })
})
