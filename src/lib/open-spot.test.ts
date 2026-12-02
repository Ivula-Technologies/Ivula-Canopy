import { describe, expect, it } from 'vitest'
import { createHmac } from 'crypto'
import { coverEmailHtml, inCoverWindow, makeToken, rankCoverRecipients, readToken, COVER_WINDOW_DAYS, MAX_COVER_RECIPIENTS } from './open-spot'
import { coverStatus } from './open-spot-ui'

const key = createHmac('sha256', 'test-secret').update('k').digest()
const other = createHmac('sha256', 'other-secret').update('k').digest()

describe('open-spot links', () => {
  it('reads back what it signed', () => {
    const token = makeToken({ p: 'claim', s: 'shift-1', e: 'ann@example.org' }, key)
    expect(readToken(token, key)).toEqual({ p: 'claim', s: 'shift-1', e: 'ann@example.org' })
    const stop = makeToken({ p: 'stop', o: 'org-1', e: 'ann@example.org' }, key)
    expect(readToken(stop, key)).toEqual({ p: 'stop', o: 'org-1', e: 'ann@example.org' })
  })

  it('refuses a link signed with another key, or edited', () => {
    const token = makeToken({ p: 'claim', s: 'shift-1', e: 'ann@example.org' }, key)
    expect(readToken(token, other)).toBeNull()
    const [, sig] = token.split('.')
    const forged = `${Buffer.from(JSON.stringify({ p: 'claim', s: 'shift-2', e: 'ann@example.org' })).toString('base64url')}.${sig}`
    expect(readToken(forged, key)).toBeNull()
  })

  it('refuses junk', () => {
    for (const junk of [undefined, '', 'abc', 'a.b.c', 'x'.repeat(700), `${Buffer.from('{}').toString('base64url')}.zz`]) {
      expect(readToken(junk, key)).toBeNull()
    }
    const noEmail = makeToken({ p: 'claim', s: 'shift-1', e: '' }, key)
    expect(readToken(noEmail, key)).toBeNull()
  })
})

describe('rankCoverRecipients', () => {
  const row = (email: string, title: string, eventId: string, at: string, first = 'X') => ({ email, first_name: first, event_id: eventId, signed_up_at: at, shift_title: title })

  it('asks people who served this role first, then this event, then anyone, newest first', () => {
    const rows = [
      row('anyone@x.org', 'Parking', 'ev-old', '2026-11-20T10:00:00Z'),
      row('event@x.org', 'Greeters', 'ev-1', '2026-11-01T10:00:00Z'),
      row('nursery-old@x.org', 'Nursery', 'ev-old', '2026-06-01T10:00:00Z'),
      row('nursery-new@x.org', ' nursery ', 'ev-old', '2026-10-01T10:00:00Z'),
    ]
    const got = rankCoverRecipients(rows, { shiftTitle: 'Nursery', eventId: 'ev-1', exclude: new Set() })
    expect(got.map((r) => r.email)).toEqual(['nursery-new@x.org', 'nursery-old@x.org', 'event@x.org', 'anyone@x.org'])
  })

  it('lists each person once, under their best match, and skips excluded addresses', () => {
    const rows = [
      row('Ann@X.org', 'Parking', 'ev-9', '2026-11-20T10:00:00Z', 'Ann'),
      row('ann@x.org', 'Nursery', 'ev-9', '2026-01-01T10:00:00Z', 'Ann'),
      row('bob@x.org', 'Nursery', 'ev-9', '2026-11-01T10:00:00Z', 'Bob'),
      row('dropped@x.org', 'Nursery', 'ev-9', '2026-11-25T10:00:00Z'),
    ]
    const got = rankCoverRecipients(rows, { shiftTitle: 'Nursery', eventId: 'ev-1', exclude: new Set(['dropped@x.org']) })
    expect(got).toEqual([{ email: 'bob@x.org', firstName: 'Bob' }, { email: 'ann@x.org', firstName: 'Ann' }])
  })

  it('stops at the limit', () => {
    const rows = Array.from({ length: MAX_COVER_RECIPIENTS + 10 }, (_, i) => row(`v${i}@x.org`, 'Parking', 'ev', '2026-11-01T10:00:00Z'))
    expect(rankCoverRecipients(rows, { shiftTitle: 'Nursery', eventId: 'ev-1', exclude: new Set() })).toHaveLength(MAX_COVER_RECIPIENTS)
  })
})

describe('cover timing', () => {
  const now = Date.parse('2026-12-02T12:00:00Z')
  it('asks automatically only for shifts ahead and within the window', () => {
    expect(inCoverWindow('2026-12-06T15:00:00Z', now)).toBe(true)
    expect(inCoverWindow('2026-12-02T11:00:00Z', now)).toBe(false)
    expect(inCoverWindow(new Date(now + (COVER_WINDOW_DAYS + 1) * 86_400_000).toISOString(), now)).toBe(false)
    expect(inCoverWindow(null, now)).toBe(false)
  })

  it('offers the button only for upcoming shifts with open spots, and says when people were asked', () => {
    expect(coverStatus({ starts_at: '2026-12-06T15:00:00Z' }, 2, now)).toEqual({ canAsk: true, note: null })
    expect(coverStatus({ starts_at: '2026-12-06T15:00:00Z' }, 0, now).canAsk).toBe(false)
    expect(coverStatus({ starts_at: '2026-12-01T15:00:00Z' }, 2, now).canAsk).toBe(false)
    expect(coverStatus({ starts_at: '2026-12-06T15:00:00Z', cover_requested_at: '2026-12-02T10:00:00Z' }, 1, now).note)
      .toBe('Volunteers were asked to cover 2 h ago.')
  })
})

describe('coverEmailHtml', () => {
  it('escapes what people typed and carries both links', () => {
    const html = coverEmailHtml({
      shift: { id: 's', title: 'Kids <3 VBS', starts_at: '2026-12-06T15:00:00Z', capacity: 3, event_id: 'e', organization_id: 'o' },
      eventTitle: 'Food & Fellowship',
      location: null,
      orgName: 'Grace "Church"',
      timeZone: 'America/Chicago',
      firstName: '<b>Ann</b>',
      claimUrl: 'https://app/serve/cover/t',
      stopUrl: 'https://app/serve/stop/u',
      spots: 1,
    })
    expect(html).toContain('Kids &lt;3 VBS')
    expect(html).toContain('Food &amp; Fellowship')
    expect(html).toContain('&lt;b&gt;Ann&lt;/b&gt;')
    expect(html).toContain('https://app/serve/cover/t')
    expect(html).toContain('https://app/serve/stop/u')
    expect(html).toContain('Sun, Dec 6')
  })
})
