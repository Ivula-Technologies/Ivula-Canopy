import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { escapeHtml, getResend } from '@/lib/email'
import { formatForEmail, orgTimeZone } from '@/lib/timezone'
import { runDailyJob } from '@/lib/job-runs'
import { allRows } from '@/lib/all-rows'
import { countByShift } from '@/lib/event-poster'
import { coordinatorEmails } from '@/lib/open-spot'
import { isLocked } from '@/lib/subscription'
import { HEADS_UP_RETRY_GAP_MS, headsUpEmail, headsUpWindow, openByEvent, type HeadsUpShift } from '@/lib/coordinator-heads-up'

// Run once a day from a cPanel cron job. Each run reminds volunteers whose
// shift starts 12 to 36 hours from now. The window is exactly 24 hours wide,
// so with one run a day every shift gets one reminder, whatever time of day
// it starts. The same run gives each church's admins a heads-up about events
// three days away that still have open spots (src/lib/coordinator-heads-up.ts).
const HOUR = 3_600_000
const appUrl = () => process.env.NEXT_PUBLIC_APP_URL || 'https://canopy.ivulatechnologies.com'

type Admin = Awaited<ReturnType<typeof createServiceClient>>
type Signup = { id: string; first_name: string; email: string; cancel_token: string }

// Confirmed sign-ups that haven't had a reminder yet, so running the job twice
// (a retried cron, a manual run) never emails anyone twice. Until migration
// 012 adds reminder_sent_at, every confirmed sign-up is returned.
async function unremindedSignups(admin: Admin, shiftId: string, tracking: { on: boolean }): Promise<Signup[]> {
  const base = () => admin
    .from('shift_signups')
    .select('id, first_name, email, cancel_token')
    .eq('shift_id', shiftId)
    .eq('status', 'confirmed')
  if (tracking.on) {
    const { data, error } = await base().is('reminder_sent_at', null)
    if (!error) return data || []
    const missingColumn = error.code === '42703' || error.message?.includes('reminder_sent_at')
    if (!missingColumn) return []
    tracking.on = false
  }
  const { data } = await base()
  return data || []
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return runDailyJob('shift-reminders', async (admin) => {
    const now = Date.now()
    // Read before this run records itself, so a retried cron doesn't repeat the heads-up.
    const { data: lastRun } = await admin.from('job_runs').select('last_ok_at').eq('name', 'shift-reminders').maybeSingle()
    const ranRecently = !!lastRun?.last_ok_at && now - Date.parse(lastRun.last_ok_at) < HEADS_UP_RETRY_GAP_MS
    const reminders = await sendShiftReminders(admin, now)
    const headsUp = ranRecently ? { sent: 0, errors: [] } : await sendCoordinatorHeadsUps(admin, now)
    return {
      summary: { ...reminders.summary, heads_up_emails: headsUp.sent },
      errors: [...(reminders.errors || []), ...headsUp.errors],
    }
  })
}

async function sendShiftReminders(admin: Admin, now: number): Promise<{ summary: { shifts: number; emails: number }; errors?: string[] }> {
  const windowStart = new Date(now + 12 * HOUR).toISOString()
  const windowEnd = new Date(now + 36 * HOUR).toISOString()

  const { data: shifts, error: shiftsError } = await admin
    .from('shifts')
    .select('id, title, starts_at, ends_at, events(title, location), organizations(*)')
    .gte('starts_at', windowStart)
    .lt('starts_at', windowEnd)
  if (shiftsError) throw new Error(`Loading shifts failed: ${shiftsError.message}`)

  if (!shifts?.length) return { summary: { shifts: 0, emails: 0 } }

  const resend = getResend()
  const e = escapeHtml
  let emailCount = 0
  const errors: string[] = []
  // Switched off for the rest of the run if migration 012 hasn't been applied.
  const tracking = { on: true }

  for (const shift of shifts) {
    const event = (Array.isArray(shift.events) ? shift.events[0] : shift.events) as { title: string; location?: string | null } | null
    const org = (Array.isArray(shift.organizations) ? shift.organizations[0] : shift.organizations) as { name?: string; timezone?: string | null } | null
    const signups = await unremindedSignups(admin, shift.id, tracking)

    const shiftTime = shift.starts_at ? formatForEmail(shift.starts_at, orgTimeZone(org)) : ''

    const results = await Promise.allSettled(
      signups.map((s) =>
        resend.emails.send({
          from: 'Ivula Canopy <no-reply@ivulatechnologies.com>',
          to: s.email,
          subject: `Reminder: ${shift.title}${shiftTime ? `, ${shiftTime}` : ''}`,
          html: `
            <p>Hi ${e(s.first_name)},</p>
            <p>A reminder that you're signed up for <strong>${e(shift.title)}</strong>${event?.title ? ` at <strong>${e(event.title)}</strong>` : ''}${org?.name ? ` with ${e(org.name)}` : ''}.</p>
            ${shiftTime ? `<p><strong>When:</strong> ${shiftTime}</p>` : ''}
            ${event?.location ? `<p><strong>Where:</strong> ${e(event.location)}</p>` : ''}
            <p>We'll see you there!</p>
            <p style="margin-top:24px;font-size:12px;color:#999;">
              Can't make it? <a href="${appUrl()}/signup/cancel/${s.cancel_token}">Cancel your spot</a> so someone else can take it.
            </p>
          `,
        })
      )
    )
    const sentIds = signups.filter((_, i) => {
      const r = results[i]
      return r.status === 'fulfilled' && !r.value.error
    }).map((s) => s.id)
    emailCount += sentIds.length
    results.forEach((r, i) => {
      if (r.status === 'rejected') errors.push(`signup ${signups[i].id}: ${String(r.reason)}`)
      else if (r.value.error) errors.push(`signup ${signups[i].id}: ${r.value.error.message}`)
    })
    if (sentIds.length && tracking.on) {
      await admin.from('shift_signups').update({ reminder_sent_at: new Date().toISOString() }).in('id', sentIds)
    }
  }

  return { summary: { shifts: shifts.length, emails: emailCount }, errors }
}

/** One email per church to its admins about events three days out that still have open spots. */
async function sendCoordinatorHeadsUps(admin: Admin, now: number): Promise<{ sent: number; errors: string[] }> {
  const { from, to } = headsUpWindow(now)
  const { data: rows, error } = await admin
    .from('events')
    .select('id, title, starts_at, status, organization_id')
    .gte('starts_at', from)
    .lt('starts_at', to)
    .limit(500)
  if (error) return { sent: 0, errors: [`heads-up events: ${error.message}`] }
  const events = (rows || []).filter((ev) => ev.status !== 'cancelled' && ev.starts_at)
  if (events.length === 0) return { sent: 0, errors: [] }

  const eventIds = events.map((ev) => ev.id)
  const orgIds = [...new Set(events.map((ev) => ev.organization_id as string))]
  const [shifts, signups, { data: orgs }] = await Promise.all([
    allRows<HeadsUpShift>((a, b) => admin.from('shifts').select('id, event_id, title, starts_at, capacity').in('event_id', eventIds).order('id').range(a, b)),
    allRows<{ shift_id: string }>((a, b) => admin.from('shift_signups').select('shift_id').in('event_id', eventIds).eq('status', 'confirmed').order('id').range(a, b)),
    admin.from('organizations').select('id, name, timezone, subscription_status, trial_ends_at, current_period_end').in('id', orgIds),
  ])
  const confirmed = countByShift(signups)

  let sent = 0
  const errors: string[] = []
  for (const org of orgs || []) {
    // A church that let its trial or plan lapse doesn't get nudged about events.
    if (isLocked(org, new Date(now))) continue
    const timeZone = orgTimeZone(org)
    const email = headsUpEmail({
      orgName: org.name,
      timeZone,
      appUrl: appUrl(),
      items: openByEvent(events.filter((ev) => ev.organization_id === org.id), shifts, confirmed, timeZone),
    })
    if (!email) continue
    const recipients = await coordinatorEmails(admin, org.id)
    const results = await Promise.allSettled(
      recipients.map((address) =>
        getResend().emails.send({ from: 'Canopy <no-reply@ivulatechnologies.com>', to: address, subject: email.subject, html: email.html })
      )
    )
    results.forEach((r, i) => {
      if (r.status === 'fulfilled' && !r.value.error) sent++
      else errors.push(`heads-up ${org.id} to admin ${i + 1}: ${r.status === 'rejected' ? String(r.reason) : r.value.error?.message}`)
    })
  }
  return { sent, errors }
}
