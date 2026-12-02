import { describe, expect, it } from 'vitest'
import { calendarPath, foldLine, googleCalendarUrl, icsFile, icsText, shiftTimes } from './calendar'
import { calendarLinks, calendarShiftFor } from './shift-signup'

const NOW = new Date('2026-12-02T15:00:00Z')
const greeters = {
  id: 'signup-1',
  title: 'Greeters at Christmas Eve Candlelight Service',
  start: '2026-12-24T22:15:00Z',
  end: '2026-12-24T23:15:00Z',
  location: 'Main entrance, 100 Church St, Raleigh',
  description: 'Thank you; please arrive early.',
}

describe('shiftTimes', () => {
  it('gives a shift without an end time one hour', () => {
    expect(shiftTimes({ start: '2026-12-06T15:00:00Z' })?.end.toISOString()).toBe('2026-12-06T16:00:00.000Z')
    expect(shiftTimes({ start: '2026-12-06T15:00:00Z', end: '2026-12-06T14:00:00Z' })?.end.toISOString()).toBe('2026-12-06T16:00:00.000Z')
    expect(shiftTimes({ start: 'not a date' })).toBeNull()
  })
})

describe('icsFile', () => {
  it('writes one event per shift in UTC with a reminder an hour before', () => {
    const ics = icsFile([greeters, { id: 'signup-2', title: 'Parking', start: '2026-12-24T22:00:00Z' }], NOW)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(ics).toContain('UID:signup-1@canopy.ivulatechnologies.com\r\n')
    expect(ics).toContain('DTSTAMP:20261202T150000Z\r\n')
    expect(ics).toContain('DTSTART:20261224T221500Z\r\nDTEND:20261224T231500Z\r\n')
    expect(ics).toContain('DTSTART:20261224T220000Z\r\nDTEND:20261224T230000Z\r\n')
    expect(ics).toContain('LOCATION:Main entrance\\, 100 Church St\\, Raleigh\r\n')
    expect(ics).toContain('TRIGGER:-PT1H')
  })

  it('skips shifts without a start time', () => {
    expect(icsFile([{ id: 'x', title: 'Setup', start: '' }], NOW)).not.toContain('BEGIN:VEVENT')
  })

  it('keeps every line within 75 bytes', () => {
    const ics = icsFile([{ ...greeters, description: 'Ünïcödé '.repeat(40) }], NOW)
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toContain(`DESCRIPTION:${'Ünïcödé '.repeat(40)}`)
  })
})

describe('icsText and foldLine', () => {
  it('escapes the characters calendar files treat as special', () => {
    expect(icsText('A; B, C\\D\nE')).toBe('A\\; B\\, C\\\\D\\nE')
  })
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:Greeters')).toBe('SUMMARY:Greeters')
  })
})

describe('googleCalendarUrl', () => {
  it('fills in the title, times, place and notes', () => {
    const url = new URL(googleCalendarUrl(greeters)!)
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('text')).toBe(greeters.title)
    expect(url.searchParams.get('dates')).toBe('20261224T221500Z/20261224T231500Z')
    expect(url.searchParams.get('location')).toBe(greeters.location)
    expect(url.searchParams.get('details')).toBe(greeters.description)
  })
  it('has nothing to offer without a start time', () => {
    expect(googleCalendarUrl({ id: 'x', title: 'Setup', start: '' })).toBeNull()
  })
})

describe('calendar links for a sign-up', () => {
  const confirmed = {
    shiftId: 'shift-a',
    shiftTitle: 'Ushers',
    eventTitle: 'Sunday Worship',
    startsAt: '2026-12-06T15:30:00Z',
    endsAt: null,
    location: 'Sanctuary',
    cancelToken: '6f1c2b8e-0d7a-4b8e-9a51-1f2d3c4b5a69',
  }

  it('names the shift and event and carries the cancel link', () => {
    const entry = calendarShiftFor(confirmed, 'Grace Church', 'https://canopy.example')!
    expect(entry.title).toBe('Ushers at Sunday Worship')
    expect(entry.id).toBe(`signup-${confirmed.cancelToken}`)
    expect(entry.description).toContain(`https://canopy.example/signup/cancel/${confirmed.cancelToken}`)
    expect(entry.description).toContain('Grace Church')
  })

  it('builds one file link for every dated shift and a Google link per shift', () => {
    const undated = { ...confirmed, shiftId: 'shift-b', startsAt: null, cancelToken: '0b7c1f3e-2a4d-4c6b-8e9f-a1b2c3d4e5f6' }
    const links = calendarLinks([confirmed, undated], 'Grace Church', 'https://canopy.example')
    expect(links.ics).toBe(calendarPath([confirmed.cancelToken]))
    expect(links.ics).toBe(`/api/public/calendar?t=${confirmed.cancelToken}`)
    expect(Object.keys(links.google)).toEqual(['shift-a'])
    expect(calendarLinks([undated], 'Grace Church', 'https://canopy.example').ics).toBeNull()
  })
})
