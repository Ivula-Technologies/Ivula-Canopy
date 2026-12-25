'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { StarterKey } from '@/lib/starter-schedules'

export type StarterOption = {
  key: StarterKey
  /** "Sunday Worship" */
  title: string
  /** "Sun, Dec 6 at 10:00 AM", already in the church's time zone */
  when: string
  shiftCount: number
}

/**
 * One button per ready-made schedule. Each creates the event with its shifts
 * and opens it on the shifts tab, where the sign-up link is.
 */
export function StarterScheduleButtons({ options, intro }: { options: StarterOption[]; intro: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState<StarterKey | null>(null)
  const [error, setError] = useState('')

  async function create(key: StarterKey) {
    setBusy(key)
    setError('')
    try {
      const res = await fetch('/api/events/starter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template: key }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.event?.id) {
        setError(data.error || 'Something went wrong. Please try again.')
        setBusy(null)
        return
      }
      router.push(`/events/${data.event.id}?tab=shifts`)
    } catch {
      setError('Could not reach Canopy. Check your connection and try again.')
      setBusy(null)
    }
  }

  if (options.length === 0) return null

  return (
    <div className="rounded-lg bg-canopy-50 p-4 ring-1 ring-canopy-100">
      <p className="flex items-center gap-2 text-sm font-medium text-canopy-900">
        <Sparkles className="h-4 w-4 shrink-0 text-canopy-600" />
        {intro}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {options.map((o) => (
          <Button
            key={o.key}
            variant="outline"
            className="h-auto justify-start py-2 text-left"
            loading={busy === o.key}
            disabled={busy !== null}
            onClick={() => create(o.key)}
          >
            <span className="flex flex-col">
              <span className="font-medium text-gray-900">Set up {o.title}</span>
              <span className="text-xs font-normal text-gray-500">{o.when} · {o.shiftCount} shifts ready to share</span>
            </span>
          </Button>
        ))}
      </div>
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
    </div>
  )
}
