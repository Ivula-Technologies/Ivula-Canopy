import type { Metadata } from 'next'
import { createServiceClient } from '@/lib/supabase/server'
import { loadClaim } from '@/lib/open-spot-claim'
import { CoverClient } from './cover-client'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Take an open spot',
  robots: { index: false, follow: false },
}

// Where "I can take it" in an open-spot email lands. Opening the page books
// nothing; the button does.
export default async function CoverPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const claim = await loadClaim(await createServiceClient(), token)
  return <CoverClient token={token} claim={claim} />
}
