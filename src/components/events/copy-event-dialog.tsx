'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatDayIn, formatTimeIn, toZonedInput } from '@/lib/timezone'
import { MAX_TITLE_LENGTH } from '@/lib/repeat'
import { links } from '@/lib/links'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  event: { id: string; title: string; starts_at: string }
  timeZone: string
}

type Done = { id: string; startsAt: string; shifts: number; existed: boolean }

/** The form's first guess: the same day, two hours later. */
function suggestedStart(startsAt: string, timeZone: string) {
  const later = new Date(Date.parse(startsAt) + 2 * 60 * 60_000).toISOString()
  const value = toZonedInput(later, timeZone)
  return { date: value.slice(0, 10), time: value.slice(11, 16) }
}

// Copies the event and its volunteer shifts to another start time, for
// churches with more than one service: Christmas Eve at 5 and at 11, or
// Sunday at 9 and at 11.
export function CopyEventDialog({ open, onOpenChange, event, timeZone }: Props) {
  const [form, setForm] = useState(() => ({ ...suggestedStart(event.starts_at, timeZone), title: '' }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<Done | null>(null)

  function close(next: boolean) {
    onOpenChange(next)
    if (!next) { setDone(null); setError('') }
  }

  function another() {
    // Suggest the slot after the one just added.
    if (done) setForm({ ...suggestedStart(done.startsAt, timeZone), title: form.title })
    setDone(null)
  }

  async function submit() {
    setSaving(true)
    setError('')
    const res = await fetch(`/api/events/${event.id}/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starts_at: `${form.date}T${form.time}`, title: form.title }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.event?.id) {
      setDone({ id: data.event.id, startsAt: data.event.starts_at, shifts: data.shifts || 0, existed: !!data.existed })
    } else {
      setError(data.error || 'Could not add the new service. Please try again.')
    }
    setSaving(false)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Add another service time</DialogTitle></DialogHeader>
        {done ? (
          <div className="space-y-4 text-sm text-gray-600">
            <div className="flex gap-3 rounded-lg bg-canopy-50 border border-canopy-200 p-4 text-canopy-900">
              <CheckCircle className="h-5 w-5 flex-shrink-0 text-canopy-600" />
              <p>
                {done.existed
                  ? `There is already a service at ${formatTimeIn(done.startsAt, timeZone)} on ${formatDayIn(done.startsAt, timeZone)}, so nothing new was added.`
                  : `Added the ${formatTimeIn(done.startsAt, timeZone)} service on ${formatDayIn(done.startsAt, timeZone)}${done.shifts > 0 ? ` with its ${done.shifts} volunteer shift${done.shifts !== 1 ? 's' : ''}. Volunteers can pick it on your church-wide sign-up link too` : ''}.`}
              </p>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={another}>Add another time</Button>
              <Link href={links.event(done.id, 'shifts')} className="flex-1" onClick={() => close(false)}>
                <Button className="w-full">Open it</Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-gray-500">
              Copies &ldquo;{event.title}&rdquo; and its volunteer shifts to another time, with each shift starting the same
              number of minutes before or after the service. Sign-ups aren&apos;t copied.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <Input label="Start time" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
            </div>
            <Input
              label="Name (optional)"
              placeholder={event.title}
              maxLength={MAX_TITLE_LENGTH}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => close(false)}>Cancel</Button>
              <Button className="flex-1" loading={saving} disabled={!form.date || !form.time} onClick={submit}>Add this service</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
