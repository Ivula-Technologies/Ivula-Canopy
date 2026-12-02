'use client'

import Image from 'next/image'
import { CheckCircle, XCircle, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { formatDateTimeIn, formatTimeIn } from '@/lib/timezone'

interface Props {
  signup: {
    id: string
    first_name: string
    email: string
    status: string
    shifts: { title: string; starts_at?: string | null; ends_at?: string | null } | null
    events: { title: string } | null
  } | null
  cancelToken: string
  timeZone: string
}

export default function CancelClient({ signup, cancelToken, timeZone }: Props) {
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [askedOthers, setAskedOthers] = useState(0)
  const [error, setError] = useState('')

  async function handleCancel() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/public/cancel/${cancelToken}`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setAskedOthers(typeof data.askedOthers === 'number' ? data.askedOthers : 0)
        setDone(true)
      } else {
        setError(data.error || 'Something went wrong')
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const invalid = !signup || signup.status === 'cancelled'

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full mx-auto">
        <div className="flex items-center gap-2 mb-6 justify-center">
          <Image src="/canopy-mark.svg" alt="Canopy" width={41} height={32} className="h-8 w-auto object-contain" />
          <span className="font-display font-bold text-canopy-900 text-lg">Canopy</span>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-8 shadow-sm">
          {done ? (
            <div className="text-center">
              <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">Spot cancelled</h1>
              <p className="text-gray-500 text-sm">
                Your spot has been cancelled and we&apos;ve let the organizer know.
                {askedOthers > 0 && ' We\'ve also asked other volunteers if one of them can take it.'}
              </p>
              <p className="text-gray-400 text-xs mt-3">
                Thanks for letting us know in time. If you added this shift to your calendar, you can delete it there.
              </p>
            </div>
          ) : invalid ? (
            <div className="text-center">
              <XCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">Link not valid</h1>
              <p className="text-gray-500 text-sm">
                This cancellation link is no longer valid or your spot was already cancelled.
              </p>
            </div>
          ) : (
            <div>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">Cancel your spot?</h1>
              <p className="text-gray-500 text-sm mb-6">
                Hi {signup.first_name}, you&apos;re about to cancel your sign-up for the following shift.
              </p>

              <div className="bg-gray-50 rounded-xl border border-gray-200 p-4 mb-6 space-y-1">
                <p className="font-medium text-gray-900">{signup.shifts?.title || 'Shift'}</p>
                {signup.events?.title && (
                  <p className="text-sm text-gray-500">{signup.events.title}</p>
                )}
                {(signup.shifts?.starts_at || signup.shifts?.ends_at) && (
                  <div className="flex items-center gap-1 text-sm text-gray-500 pt-1">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {signup.shifts?.starts_at ? formatDateTimeIn(signup.shifts.starts_at, timeZone) : ''}
                      {signup.shifts?.ends_at ? ` – ${formatTimeIn(signup.shifts.ends_at, timeZone)}` : ''}
                    </span>
                  </div>
                )}
              </div>

              {error && <p className="text-red-500 text-sm mb-4">{error}</p>}

              <Button
                className="w-full bg-red-600 hover:bg-red-700 text-white"
                onClick={handleCancel}
                disabled={loading}
              >
                {loading ? 'Cancelling…' : 'Cancel my spot'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
