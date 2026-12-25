import { createHmac, timingSafeEqual } from 'crypto'
import type { createServiceClient } from '@/lib/supabase/server'
import { escapeHtml, getResend } from './email'
import { formatDayIn, formatForEmail, orgTimeZone } from './timezone'
import { senderName } from './volunteer-message'
import { logEvent } from './monitoring'

// Open spots: when a volunteer drops a shift (or a coordinator asks for
// cover), Canopy emails people who have served with the church before. Each
// email carries a one-tap "I'll take it" link that books the spot, and the
// coordinator hears about both the drop and whoever takes it. Nobody has to
// chase a replacement by text on Saturday night.

type Admin = Awaited<ReturnType<typeof createServiceClient>>

/** Only shifts starting within this many days get an automatic cover request. */
export const COVER_WINDOW_DAYS = 14
/** At most this many people are asked each time, so nobody's inbox fills up. */
export const MAX_COVER_RECIPIENTS = 40
/** A shift asks the same people again only after this long. */
export const COVER_COOLDOWN_HOURS = 3
/** Past volunteers from this far back are asked. */
const LOOKBACK_DAYS = 365

// ---------------------------------------------------------------------------
// Signed links. The link says who it was for and which shift (or church), and
// a signature made with a server-only key means nobody can forge one.

type TokenPayload = { p: 'claim'; s: string; e: string } | { p: 'stop'; o: string; e: string }

function signingKey(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CRON_SECRET
  if (!secret) throw new Error('No signing secret configured')
  return createHmac('sha256', secret).update('canopy-open-spot-v1').digest()
}

function sign(body: string, key = signingKey()) {
  return createHmac('sha256', key).update(body).digest('base64url').slice(0, 32)
}

export function makeToken(payload: TokenPayload, key?: Buffer): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body, key)}`
}

export function readToken(token: unknown, key?: Buffer): TokenPayload | null {
  if (typeof token !== 'string' || token.length > 600) return null
  const [body, sig, extra] = token.split('.')
  if (!body || !sig || extra !== undefined) return null
  let expected: string
  try {
    expected = sign(body, key)
  } catch {
    return null
  }
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>
    const email = typeof data.e === 'string' ? data.e : ''
    if (!email) return null
    if (data.p === 'claim' && typeof data.s === 'string' && data.s) return { p: 'claim', s: data.s, e: email }
    if (data.p === 'stop' && typeof data.o === 'string' && data.o) return { p: 'stop', o: data.o, e: email }
  } catch {
    return null
  }
  return null
}

export const claimLink = (appUrl: string, shiftId: string, email: string) =>
  `${appUrl}/serve/cover/${makeToken({ p: 'claim', s: shiftId, e: email.toLowerCase() })}`
export const stopLink = (appUrl: string, orgId: string, email: string) =>
  `${appUrl}/serve/stop/${makeToken({ p: 'stop', o: orgId, e: email.toLowerCase() })}`

// ---------------------------------------------------------------------------
// Who to ask.

export type PastSignup = {
  email: string
  first_name: string
  event_id: string
  signed_up_at: string
  shift_title?: string | null
}

export type CoverRecipient = { email: string; firstName: string }

const sameTitle = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Picks who to ask: people who have served this same role before come first
 * (the nursery regulars for a nursery spot), then people serving elsewhere at
 * this event, then anyone who has volunteered recently. Each person once, most
 * recent first within each group, and never anyone in `exclude`.
 */
export function rankCoverRecipients(
  rows: PastSignup[],
  { shiftTitle, eventId, exclude, limit = MAX_COVER_RECIPIENTS }: { shiftTitle: string; eventId: string; exclude: Set<string>; limit?: number }
): CoverRecipient[] {
  const best = new Map<string, { firstName: string; score: number; at: number }>()
  for (const row of rows) {
    const email = row.email?.trim().toLowerCase()
    if (!email || exclude.has(email)) continue
    const score = sameTitle(row.shift_title, shiftTitle) ? 3 : row.event_id === eventId ? 2 : 1
    const at = Date.parse(row.signed_up_at) || 0
    const seen = best.get(email)
    if (!seen || score > seen.score || (score === seen.score && at > seen.at)) {
      best.set(email, { firstName: row.first_name?.trim() || seen?.firstName || '', score, at })
    }
  }
  return [...best.entries()]
    .sort(([, a], [, b]) => b.score - a.score || b.at - a.at)
    .slice(0, limit)
    .map(([email, v]) => ({ email, firstName: v.firstName }))
}

/** True when a shift is still ahead and close enough to ask people automatically. */
export function inCoverWindow(startsAt: string | null | undefined, now = Date.now()): boolean {
  if (!startsAt) return false
  const start = Date.parse(startsAt)
  return Number.isFinite(start) && start > now && start - now <= COVER_WINDOW_DAYS * 86_400_000
}

// ---------------------------------------------------------------------------
// Emails.

export type CoverShift = {
  id: string
  title: string
  starts_at?: string | null
  ends_at?: string | null
  capacity: number
  event_id: string
  organization_id: string
}

type CoverContext = {
  shift: CoverShift
  eventTitle: string
  location?: string | null
  orgName: string
  timeZone: string
}

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || 'https://canopy.ivulatechnologies.com').replace(/\/+$/, '')
const from = (orgName: string) => `${senderName(orgName)} <no-reply@ivulatechnologies.com>`

export function coverEmailHtml(ctx: CoverContext & { firstName: string; claimUrl: string; stopUrl: string; spots: number }) {
  const e = escapeHtml
  const when = ctx.shift.starts_at ? formatForEmail(ctx.shift.starts_at, ctx.timeZone) : ''
  return `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color:#374151; font-size:15px; line-height:1.6;">
      <p>Hi ${e(ctx.firstName || 'there')},</p>
      <p>${ctx.spots > 1 ? `${ctx.spots} spots are` : 'A spot is'} open on <strong>${e(ctx.shift.title)}</strong> at <strong>${e(ctx.eventTitle)}</strong>${when ? `, ${when}` : ''}.${ctx.location ? ` (${e(ctx.location)})` : ''}</p>
      <p>If you can serve, one tap saves it for you:</p>
      <p style="margin:24px 0;">
        <a href="${ctx.claimUrl}" style="background:#1b3d33; color:#ffffff; text-decoration:none; padding:12px 22px; border-radius:8px; font-weight:bold; display:inline-block;">I can take it</a>
      </p>
      <p>If you can't, there's nothing to do. Whoever taps first gets the spot.</p>
      <p>Thank you,<br/>${e(ctx.orgName)}</p>
      <hr style="border:none; border-top:1px solid #e5e7eb; margin:24px 0;"/>
      <p style="color:#9ca3af; font-size:12px;">You're getting this because you've volunteered with ${e(ctx.orgName)}.
        <a href="${ctx.stopUrl}" style="color:#9ca3af;">Stop open-spot emails</a></p>
    </div>
  `
}

/** Sends each person their own email (their own claim link), 100 per request. */
async function sendCoverEmails(ctx: CoverContext, recipients: CoverRecipient[], spots: number, replyTo: string | null) {
  const base = appUrl()
  const dayPart = ctx.shift.starts_at ? formatDayIn(ctx.shift.starts_at, ctx.timeZone) : ''
  const subject = `Can you cover ${ctx.shift.title}${dayPart ? ` on ${dayPart}` : ''}?`
  let sent = 0
  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100)
    try {
      const { error } = await getResend().batch.send(chunk.map((r) => ({
        from: from(ctx.orgName),
        to: r.email,
        subject,
        html: coverEmailHtml({
          ...ctx,
          firstName: r.firstName,
          spots,
          claimUrl: claimLink(base, ctx.shift.id, r.email),
          stopUrl: stopLink(base, ctx.shift.organization_id, r.email),
        }),
        ...(replyTo ? { replyTo } : {}),
      })))
      if (error) logEvent('error', 'Open-spot batch failed', { error: error.message })
      else sent += chunk.length
    } catch (err) {
      logEvent('error', 'Open-spot batch failed', { error: err instanceof Error ? err.message : String(err) })
    }
  }
  return sent
}

/** The church's admins, who hear about drops and pick-ups. */
export async function coordinatorEmails(admin: Admin, orgId: string): Promise<string[]> {
  const { data } = await admin
    .from('profiles')
    .select('email')
    .eq('organization_id', orgId)
    .eq('role', 'org_admin')
  return [...new Set((data ?? []).map((p) => p.email?.trim().toLowerCase()).filter((e): e is string => !!e))]
}

async function notifyCoordinators(admin: Admin, orgId: string, orgName: string, subject: string, lines: string[]) {
  const to = await coordinatorEmails(admin, orgId)
  if (to.length === 0) return
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color:#374151; font-size:15px; line-height:1.6;">
      ${lines.map((l) => `<p>${l}</p>`).join('')}
      <p style="color:#9ca3af; font-size:12px; margin-top:24px;">Canopy, for ${escapeHtml(orgName)}</p>
    </div>
  `
  await Promise.allSettled(to.map((address) => getResend().emails.send({ from: 'Canopy <no-reply@ivulatechnologies.com>', to: address, subject, html })))
}

// ---------------------------------------------------------------------------
// The two moments: asking for cover, and someone taking the spot.

async function loadContext(admin: Admin, shiftId: string): Promise<CoverContext | null> {
  const { data } = await admin
    .from('shifts')
    .select('id, title, starts_at, ends_at, capacity, event_id, organization_id, events(title, location, status, starts_at), organizations(name, timezone)')
    .eq('id', shiftId)
    .maybeSingle()
  if (!data) return null
  const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
  const event = one(data.events as unknown as { title: string; location?: string | null; status?: string | null; starts_at?: string | null } | null)
  const org = one(data.organizations as unknown as { name: string; timezone?: string | null } | null)
  if (!event || event.status === 'cancelled') return null
  return {
    // A shift without its own time happens when its event does.
    shift: { id: data.id, title: data.title, starts_at: data.starts_at ?? event.starts_at ?? null, ends_at: data.ends_at, capacity: data.capacity, event_id: data.event_id, organization_id: data.organization_id },
    eventTitle: event.title,
    location: event.location,
    orgName: org?.name || 'Your church',
    timeZone: orgTimeZone(org),
  }
}

async function confirmedEmails(admin: Admin, shiftId: string): Promise<string[]> {
  const { data } = await admin.from('shift_signups').select('email').eq('shift_id', shiftId).eq('status', 'confirmed')
  return (data ?? []).map((r) => r.email.trim().toLowerCase())
}

async function optedOut(admin: Admin, orgId: string): Promise<Set<string>> {
  // Before SQL 016 the table doesn't exist yet; then nobody has opted out.
  const { data, error } = await admin.from('open_spot_optouts').select('email').eq('organization_id', orgId).limit(5000)
  if (error) return new Set()
  return new Set((data ?? []).map((r) => r.email.trim().toLowerCase()))
}

/**
 * Claims the shift's cover slot: true when this shift hasn't asked anyone in
 * the last COVER_COOLDOWN_HOURS. Done as one conditional update so two drops
 * at once can't both send. Before SQL 016 there's no column to record it, so
 * it always says yes.
 */
async function takeCooldown(admin: Admin, shiftId: string, now = new Date()): Promise<{ ok: boolean; lastAskedAt?: string; previous?: string | null }> {
  const cutoff = new Date(now.getTime() - COVER_COOLDOWN_HOURS * 3_600_000).toISOString()
  const { data: before } = await admin.from('shifts').select('cover_requested_at').eq('id', shiftId).maybeSingle()
  const previous = (before as { cover_requested_at?: string | null } | null)?.cover_requested_at ?? null
  const { data, error } = await admin
    .from('shifts')
    .update({ cover_requested_at: now.toISOString() })
    .eq('id', shiftId)
    .or(`cover_requested_at.is.null,cover_requested_at.lt."${cutoff}"`)
    .select('id')
  if (error) return { ok: true, previous }
  if ((data ?? []).length > 0) return { ok: true, previous }
  const { data: shift } = await admin.from('shifts').select('cover_requested_at').eq('id', shiftId).maybeSingle()
  return { ok: false, lastAskedAt: (shift as { cover_requested_at?: string } | null)?.cover_requested_at }
}

/**
 * Hands the cooldown back when no email went out, so the coordinator can try
 * again straight away. Only undoes this request's own mark.
 */
async function releaseCooldown(admin: Admin, shiftId: string, now: Date, previous: string | null) {
  await admin
    .from('shifts')
    .update({ cover_requested_at: previous })
    .eq('id', shiftId)
    .eq('cover_requested_at', now.toISOString())
}

export type CoverResult =
  | { status: 'sent'; asked: number }
  | { status: 'full' | 'past' | 'cooldown' | 'not_found' | 'nobody' | 'failed'; asked: 0; lastAskedAt?: string }

/**
 * Asks past volunteers to take a shift's open spots. `droppedBy` is set when a
 * volunteer just cancelled, so the coordinator hears who dropped.
 */
export async function requestCover(
  admin: Admin,
  { shiftId, droppedBy, replyTo = null, now = new Date() }: { shiftId: string; droppedBy?: { name: string; email: string }; replyTo?: string | null; now?: Date }
): Promise<CoverResult> {
  const ctx = await loadContext(admin, shiftId)
  if (!ctx) return { status: 'not_found', asked: 0 }
  const { shift } = ctx
  const e = escapeHtml
  const when = shift.starts_at ? formatForEmail(shift.starts_at, ctx.timeZone) : ''
  const upcoming = !!shift.starts_at && Date.parse(shift.starts_at) > now.getTime()

  const taken = await confirmedEmails(admin, shift.id)
  const spots = shift.capacity - taken.length
  let result: CoverResult

  if (!upcoming) result = { status: 'past', asked: 0 }
  else if (spots <= 0) result = { status: 'full', asked: 0 }
  else if (droppedBy && !inCoverWindow(shift.starts_at, now.getTime())) result = { status: 'nobody', asked: 0 }
  else {
    const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString()
    const { data: rows } = await admin
      .from('shift_signups')
      .select('email, first_name, event_id, signed_up_at, shifts(title)')
      .eq('organization_id', shift.organization_id)
      .gte('signed_up_at', since)
      .order('signed_up_at', { ascending: false })
      .limit(3000)
    const exclude = new Set([...taken, ...(await optedOut(admin, shift.organization_id))])
    if (droppedBy) exclude.add(droppedBy.email.trim().toLowerCase())
    const recipients = rankCoverRecipients(
      (rows ?? []).map((r) => {
        const s = r.shifts as unknown as { title?: string } | { title?: string }[] | null
        return { ...r, shift_title: (Array.isArray(s) ? s[0]?.title : s?.title) ?? null }
      }),
      { shiftTitle: shift.title, eventId: shift.event_id, exclude }
    )
    if (recipients.length === 0) result = { status: 'nobody', asked: 0 }
    else {
      const cooldown = await takeCooldown(admin, shift.id, now)
      if (!cooldown.ok) result = { status: 'cooldown', asked: 0, lastAskedAt: cooldown.lastAskedAt }
      else {
        const asked = await sendCoverEmails(ctx, recipients, spots, replyTo)
        if (asked > 0) result = { status: 'sent', asked }
        else {
          await releaseCooldown(admin, shift.id, now, cooldown.previous ?? null)
          result = { status: 'failed', asked: 0 }
        }
      }
    }
  }

  if (droppedBy) {
    const next =
      result.status === 'sent'
        ? `We emailed ${result.asked} ${result.asked === 1 ? 'person' : 'people'} who have served before and asked if they can take it. You'll get an email when someone does.`
        : result.status === 'cooldown'
          ? 'Volunteers were already asked to cover this shift in the last few hours, so we didn\'t email them again. You\'ll get an email when someone takes it.'
          : result.status === 'failed'
            ? 'We couldn\'t email your other volunteers just now. You can ask for cover from the event page.'
            : result.status === 'full'
            ? 'The shift is still full, so nobody else needs to be asked.'
            : spots > 0 && upcoming
              ? inCoverWindow(shift.starts_at, now.getTime())
                ? 'There\'s nobody else to ask yet. You can add someone from the event page.'
                : `It's more than ${COVER_WINDOW_DAYS} days away, so the spot is simply open again on your sign-up link. You can ask for cover from the event page closer to the day.`
              : ''
    await notifyCoordinators(admin, shift.organization_id, ctx.orgName, `${droppedBy.name} dropped ${shift.title}`, [
      `<strong>${e(droppedBy.name)}</strong> can no longer serve on <strong>${e(shift.title)}</strong> at <strong>${e(ctx.eventTitle)}</strong>${when ? `, ${when}` : ''}.`,
      `${spots > 0 ? `${spots} of ${shift.capacity} spots ${spots === 1 ? 'is' : 'are'} open now.` : ''} ${next}`.trim(),
    ]).catch(() => {})
  }

  logEvent('info', 'Cover request', { shift: shift.id, status: result.status, asked: result.asked })
  return result
}

/** Tells the coordinator who picked up an open spot. */
export async function notifyCovered(admin: Admin, shiftId: string, name: string) {
  const ctx = await loadContext(admin, shiftId)
  if (!ctx) return
  const e = escapeHtml
  const when = ctx.shift.starts_at ? formatForEmail(ctx.shift.starts_at, ctx.timeZone) : ''
  const taken = await confirmedEmails(admin, shiftId)
  const left = ctx.shift.capacity - taken.length
  await notifyCoordinators(admin, ctx.shift.organization_id, ctx.orgName, `${name} took the open spot on ${ctx.shift.title}`, [
    `<strong>${e(name)}</strong> is now serving on <strong>${e(ctx.shift.title)}</strong> at <strong>${e(ctx.eventTitle)}</strong>${when ? `, ${when}` : ''}.`,
    left > 0 ? `${left} ${left === 1 ? 'spot is' : 'spots are'} still open.` : 'The shift is full again.',
  ])
}
