'use client'

import Image from 'next/image'
import { useState } from 'react'
import { CheckCircle, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function StopClient({ token, orgName, email }: { token: string; orgName: string | null; email: string | null }) {
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  async function stop() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/public/cover-stop/${token}`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (res.ok) setDone(true)
      else setError(data.error || 'Something went wrong. Please try again.')
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full mx-auto">
        <div className="flex items-center gap-2 mb-6 justify-center">
          <Image src="/canopy-mark.svg" alt="Canopy" width={41} height={32} className="h-8 w-auto object-contain" />
          <span className="font-display font-bold text-canopy-900 text-lg">Canopy</span>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-8 shadow-sm text-center">
          {!orgName || !email ? (
            <>
              <XCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">Link not valid</h1>
              <p className="text-gray-500 text-sm">Reply to the email you got and ask to be removed instead.</p>
            </>
          ) : done ? (
            <>
              <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-gray-900 mb-2">Done</h1>
              <p className="text-gray-500 text-sm">
                {orgName} won&apos;t send open-spot emails to {email} anymore. You&apos;ll still get confirmations and reminders for shifts you sign up for.
              </p>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold text-gray-900 mb-2">Stop open-spot emails?</h1>
              <p className="text-gray-500 text-sm mb-6">
                {orgName} emails past volunteers when a shift needs someone to fill in. This stops those emails for {email}.
              </p>
              {error && <p className="text-red-500 text-sm mb-4" role="alert">{error}</p>}
              <Button className="w-full" onClick={stop} disabled={loading}>{loading ? 'Saving…' : 'Stop these emails'}</Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
