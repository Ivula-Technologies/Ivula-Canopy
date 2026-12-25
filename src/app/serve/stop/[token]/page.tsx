import type { Metadata } from 'next'
import { createServiceClient } from '@/lib/supabase/server'
import { readToken } from '@/lib/open-spot'
import { StopClient } from './stop-client'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Stop open-spot emails',
  robots: { index: false, follow: false },
}

export default async function StopPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const payload = readToken(token)
  let orgName: string | null = null
  if (payload?.p === 'stop') {
    const { data } = await (await createServiceClient()).from('organizations').select('name').eq('id', payload.o).maybeSingle()
    orgName = data?.name ?? null
  }
  return <StopClient token={token} orgName={orgName} email={payload?.p === 'stop' ? payload.e : null} />
}
