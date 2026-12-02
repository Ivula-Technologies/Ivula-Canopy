import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { clientIp } from '@/lib/rate-limit'
import { durableRateLimit } from '@/lib/durable-rate-limit'
import { readToken } from '@/lib/open-spot'

// POST: "Stop open-spot emails" for one church. A button press, not the link
// itself, so a mail scanner opening the link doesn't unsubscribe anyone.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await durableRateLimit(`cover-stop:${clientIp(req)}`, 30, 10 * 60_000)
  if (limited) return limited
  const { token } = await params
  const payload = readToken(token)
  if (!payload || payload.p !== 'stop') return NextResponse.json({ error: 'This link is no longer valid.' }, { status: 404 })

  const admin = await createServiceClient()
  const { error } = await admin
    .from('open_spot_optouts')
    .upsert({ organization_id: payload.o, email: payload.e }, { onConflict: 'organization_id,email', ignoreDuplicates: true })
  if (error) return NextResponse.json({ error: 'We could not save that. Please reply to the email and ask to be removed.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
