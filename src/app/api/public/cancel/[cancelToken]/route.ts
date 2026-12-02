import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { clientIp } from '@/lib/rate-limit'
import { durableRateLimit } from '@/lib/durable-rate-limit'
import { requestCover } from '@/lib/open-spot'
import { reportError } from '@/lib/monitoring'

export async function POST(req: NextRequest, { params }: { params: Promise<{ cancelToken: string }> }) {
  const limited = await durableRateLimit(`cancel:${clientIp(req)}`, 60, 10 * 60_000)
  if (limited) return limited
  const { cancelToken } = await params
  const admin = await createServiceClient()

  const { data: signup, error } = await admin
    .from('shift_signups')
    .select('id, status, shift_id, first_name, last_name, email')
    .eq('cancel_token', cancelToken)
    .single()

  if (error || !signup) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (signup.status === 'cancelled') return NextResponse.json({ error: 'Already cancelled' }, { status: 409 })

  // Only the request that actually flips it to cancelled goes on to ask for
  // cover, so a double tap can't email everyone twice.
  const { data: flipped } = await admin
    .from('shift_signups')
    .update({ status: 'cancelled' })
    .eq('id', signup.id)
    .eq('status', 'confirmed')
    .select('id')
  if (!flipped || flipped.length === 0) return NextResponse.json({ error: 'Already cancelled' }, { status: 409 })

  // Tell the coordinator, and ask past volunteers to take the open spot.
  // The cancellation already counts even if the emails fail.
  let askedOthers = 0
  try {
    const result = await requestCover(admin, {
      shiftId: signup.shift_id,
      droppedBy: { name: `${signup.first_name} ${signup.last_name}`.trim(), email: signup.email },
    })
    askedOthers = result.asked
  } catch (err) {
    await reportError('cancel: cover request', err, { shift: signup.shift_id })
  }

  return NextResponse.json({ ok: true, askedOthers })
}
