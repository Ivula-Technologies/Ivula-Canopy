'use client'

import Image from 'next/image'
import { useState } from 'react'
import { CheckCircle, XCircle, Clock, MapPin, HeartHandshake } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTimeIn, formatTimeIn } from '@/lib/timezone'
import type { ClaimView } from '@/lib/open-spot-claim'

export function CoverClient({ token, claim }: { token: string; claim: ClaimView | null }) {
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')

  async function take() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/public/cover/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ first_name: first, last_name: last }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) setDone(true)
      else setError(data.error || 'Something went wrong. Please try again.')
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const closed = !claim
    ? { title: 'Link not valid', text: 'This link has expired or the shift was removed.' }
    : claim.started
      ? { title: 'This shift has started', text: 'Thank you for offering to help.' }
      : null
  const already = !!claim && (claim.alreadyOn || done)
  const full = !!claim && !already && claim.spotsLeft <= 0

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full mx-auto">
        <div className="flex items-center gap-2 mb-6 justify-center">
          <Image src="/canopy-mark.svg" alt="Canopy" width={41} height={32} className="h-8 w-auto object-contain" />
          <span className="font-display font-bold text-canopy-900 text-lg">Canopy</span>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-8 shadow-sm">
          {closed ? (
            <div className="text-center">
              <XCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">{closed.title}</h1>
              <p className="text-gray-500 text-sm">{closed.text}</p>
            </div>
          ) : already ? (
            <div className="text-center">
              <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">You&apos;re on {claim!.shift.title}</h1>
              <p className="text-gray-500 text-sm">
                Thank you! We&apos;ve emailed you the details and let {claim!.org.name} know. You&apos;ll get a reminder the day before.
              </p>
            </div>
          ) : full ? (
            <div className="text-center">
              <HeartHandshake className="h-12 w-12 text-canopy-700 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">Already covered</h1>
              <p className="text-gray-500 text-sm">Someone took this spot first. Thank you for offering to help!</p>
            </div>
          ) : (
            <div>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">
                {claim!.person ? `Can you take it, ${claim!.person.first_name}?` : 'Can you take this spot?'}
              </h1>
              <p className="text-gray-500 text-sm mb-6">
                {claim!.org.name} needs {claim!.spotsLeft > 1 ? 'a few more people' : 'one more person'} for this shift.
              </p>

              <div className="bg-gray-50 rounded-xl border border-gray-200 p-4 mb-6 space-y-1">
                <p className="font-medium text-gray-900">{claim!.shift.title}</p>
                <p className="text-sm text-gray-500">{claim!.event.title}</p>
                {claim!.shift.description && <p className="text-sm text-gray-500">{claim!.shift.description}</p>}
                {claim!.shift.starts_at && (
                  <div className="flex items-center gap-1 text-sm text-gray-500 pt-1">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {formatDateTimeIn(claim!.shift.starts_at, claim!.timeZone)}
                      {claim!.shift.ends_at ? ` – ${formatTimeIn(claim!.shift.ends_at, claim!.timeZone)}` : ''}
                    </span>
                  </div>
                )}
                {claim!.event.location && (
                  <div className="flex items-center gap-1 text-sm text-gray-500">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{claim!.event.location}</span>
                  </div>
                )}
                <p className="text-xs text-gray-400 pt-1">
                  {claim!.spotsLeft} {claim!.spotsLeft === 1 ? 'spot' : 'spots'} open
                </p>
              </div>

              {!claim!.person && (
                <div className="grid gap-3 sm:grid-cols-2 mb-4">
                  <Input label="First name" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" />
                  <Input label="Last name" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" />
                </div>
              )}

              {error && <p className="text-red-500 text-sm mb-4" role="alert">{error}</p>}

              <Button
                className="w-full"
                onClick={take}
                disabled={loading || (!claim!.person && (!first.trim() || !last.trim()))}
              >
                {loading ? 'Saving…' : 'Yes, I’ll take it'}
              </Button>
              <p className="text-xs text-gray-400 text-center mt-3">Signing up as {claim!.email}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
