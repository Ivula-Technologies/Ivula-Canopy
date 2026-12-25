import { describe, expect, it } from 'vitest'
import { headsUpEmail, headsUpWindow, openByEvent } from './coordinator-heads-up'

const CHICAGO = 'America/Chicago'
const fivePm = { id: 'e1', title: 'Christmas Eve Candlelight Service', starts_at: '2026-12-24T23:00:00.000Z' }
const elevenPm = { id: 'e2', title: 'Christmas Eve Late Service', starts_at: '2026-12-25T05:00:00.000Z' }
const shifts = [
  { id: 's1', event_id: 'e1', title: 'Parking', starts_at: '2026-12-24T22:15:00.000Z', capacity: 4 },
  { id: 's2', event_id: 'e1', title: 'Greeters', starts_at: '2026-12-24T22:30:00.000Z', capacity: 6 },
  { id: 's3', event_id: 'e1', title: 'Nursery', starts_at: null, capacity: 2 },
  { id: 's4', event_id: 'e2', title: 'Ushers', starts_at: '2026-12-25T04:40:00.000Z', capacity: 3 },
]

describe('headsUpWindow', () => {
  it('covers the day that starts three days from now', () => {
    const now = Date.parse('2026-12-21T14:00:00.000Z')
    expect(headsUpWindow(now)).toEqual({ from: '2026-12-24T14:00:00.000Z', to: '2026-12-25T14:00:00.000Z' })
  })
})

describe('openByEvent', () => {
  it('lists only what is still open, per event, in time order', () => {
    const items = openByEvent([elevenPm, fivePm], shifts, { s1: 4, s2: 3, s3: 1, s4: 3 }, CHICAGO)
    expect(items).toEqual([
      {
        event: fivePm,
        open: 4,
        shifts: [
          { title: 'Nursery', time: null, open: 1 },
          { title: 'Greeters', time: '4:30 PM', open: 3 },
        ],
      },
    ])
  })

  it('leaves out events with no shifts or nothing open', () => {
    expect(openByEvent([fivePm], [], {}, CHICAGO)).toEqual([])
    expect(openByEvent([elevenPm], shifts, { s4: 5 }, CHICAGO)).toEqual([])
  })
})

describe('headsUpEmail', () => {
  const base = { orgName: 'Grace <Church>', timeZone: CHICAGO, appUrl: 'https://canopy.example' }

  it('says nothing when nothing is open', () => {
    expect(headsUpEmail({ ...base, items: [] })).toBeNull()
  })

  it('names one event in the subject and links to its shifts', () => {
    const items = openByEvent([fivePm], shifts, { s1: 4, s2: 5, s3: 2 }, CHICAGO)
    const email = headsUpEmail({ ...base, items })!
    expect(email.subject).toBe('Christmas Eve Candlelight Service is in 3 days: 1 spot still open')
    expect(email.html).toContain('https://canopy.example/events/e1?tab=shifts')
    expect(email.html).toContain('Greeters (4:30 PM): 1 spot open')
    expect(email.html).toContain('Grace &lt;Church&gt;')
    expect(email.html).toContain('This event is 3 days away and still needs volunteers')
  })

  it('counts several events in one email', () => {
    const items = openByEvent([fivePm, elevenPm], shifts, {}, CHICAGO)
    const email = headsUpEmail({ ...base, items })!
    expect(email.subject).toBe('2 events in 3 days still have 15 spots open')
    expect(email.html).toContain('/events/e2?tab=shifts')
  })
})
