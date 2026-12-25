'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Plus, Search, QrCode, Users, MapPin, Clock, Pencil, Trash2, CalendarDays, UserCheck, X, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader } from '@/components/layout/page-header'
import type { Event } from '@/types'
import { addHoursToInput, dateBadgeIn, formatTimeIn, fromZonedInput, toZonedInput } from '@/lib/timezone'
import { VolunteerLinkCard } from '@/components/events/volunteer-link-card'
import { dropQueryParams, links } from '@/lib/links'

interface Props {
  initialEvents: Event[]
  /** Check-ins per event id. */
  attendanceCounts: Record<string, number>
  /** ?when=this-month: only events in this calendar month. */
  month: { start: string; end: string } | null
  teams: { id: string; name: string }[]
  orgId: string
  canEdit: boolean
  appUrl: string
  timeZone: string
  volunteerUrl: string | null
}

const statusVariant: Record<string, 'default' | 'secondary' | 'destructive' | 'warning'> = {
  upcoming: 'info',
  active: 'default',
  past: 'secondary',
  completed: 'secondary',
  cancelled: 'destructive',
} as never

// Derive a display status from real timestamps so past events never show "upcoming"
function getEffectiveStatus(event: Event): string {
  if (event.status === 'cancelled') return 'cancelled'
  const now = new Date()
  const start = new Date(event.starts_at)
  const end = event.ends_at ? new Date(event.ends_at) : null
  if (end && now > end) return 'past'
  if (!end && now > start) return 'past'
  if (now >= start && (!end || now <= end)) return 'active'
  return 'upcoming'
}

const emptyForm = {
  title: '', description: '', event_type: 'general',
  location: '', starts_at: '', ends_at: '', team_id: '', budget: '',
}

export function EventsClient({ initialEvents, attendanceCounts, month: initialMonth, teams, orgId, canEdit, appUrl, timeZone, volunteerUrl }: Props) {
  const router = useRouter()
  const [events, setEvents] = useState<Event[]>(initialEvents)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [qrEvent, setQrEvent] = useState<Event | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [month, setMonth] = useState(initialMonth)

  const filtered = events.filter((e) =>
    e.title.toLowerCase().includes(search.toLowerCase()) &&
    (!month || (new Date(e.starts_at) >= new Date(month.start) && new Date(e.starts_at) < new Date(month.end)))
  )
  const monthCheckins = month ? filtered.reduce((sum, e) => sum + (attendanceCounts[e.id] || 0), 0) : 0
  // Soonest first for what's coming up, most recent first for what's done, so
  // a season of repeated Sundays doesn't push next week to the bottom.
  const upcoming = filtered
    .filter((e) => ['upcoming', 'active'].includes(getEffectiveStatus(e)))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const past = filtered
    .filter((e) => !['upcoming', 'active'].includes(getEffectiveStatus(e)))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at))

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setSaveError('')
    setOpen(true)
  }

  function openEdit(event: Event) {
    setEditingId(event.id)
    setForm({
      title: event.title || '',
      description: event.description || '',
      event_type: event.event_type || 'general',
      location: event.location || '',
      starts_at: toZonedInput(event.starts_at, timeZone),
      ends_at: toZonedInput(event.ends_at, timeZone),
      team_id: event.team_id || '',
      budget: event.budget != null ? String(event.budget) : '',
    })
    setSaveError('')
    setOpen(true)
  }

  async function handleSave() {
    setSaving(true)
    setSaveError('')
    const res = await fetch(
      editingId ? `/api/events/${editingId}` : '/api/events',
      {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          // The inputs hold wall-clock time in the organization's time zone.
          starts_at: fromZonedInput(form.starts_at, timeZone),
          ends_at: fromZonedInput(form.ends_at, timeZone),
          budget: form.budget === '' ? null : parseFloat(form.budget),
          organization_id: orgId,
        }),
      }
    )
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      if (editingId) {
        setEvents((prev) => prev.map((e) => (e.id === editingId ? { ...e, ...data.event } : e)))
      } else {
        // Straight to the new event's volunteer sign-ups, the next step for most events.
        router.push(`/events/${data.event.id}?tab=shifts`)
        return
      }
      setOpen(false)
      setForm(emptyForm)
      setEditingId(null)
      router.refresh()
    } else {
      setSaveError(data.error || 'Failed to save event. Please try again.')
    }
    setSaving(false)
  }

  async function handleDelete(id: string) {
    setDeletingId(id)
    const res = await fetch(`/api/events/${id}`, { method: 'DELETE' })
    if (res.ok) {
      setEvents((prev) => prev.filter((e) => e.id !== id))
      router.refresh()
    }
    setDeletingId(null)
  }

  const checkinUrl = (token: string) => `${appUrl}/checkin/${token}`

  return (
    <div>
      <PageHeader
        title={`Events (${events.length})`}
        description="Schedule events and track attendance"
        action={
          canEdit && (
            <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> New Event</Button>
          )
        }
      />

      {/* Create / Edit dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editingId ? 'Edit Event' : 'Create Event'}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <Input label="Event title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Start date & time *"
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => setForm({
                  ...form,
                  starts_at: e.target.value,
                  // Suggest a two-hour event; easy to change.
                  ends_at: form.ends_at || (e.target.value ? addHoursToInput(e.target.value, 2) : ''),
                })}
              />
              <Input label="End date & time" type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} />
            </div>
            <Input label="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Address or 'Online'" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select value={form.event_type} onValueChange={(v) => setForm({ ...form, event_type: v })}>
                <SelectTrigger label="Event type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {['general', 'meeting', 'service', 'volunteer', 'training', 'social'].map((t) => (
                    <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={form.team_id} onValueChange={(v) => setForm({ ...form, team_id: v })}>
                <SelectTrigger label="Team (optional)">
                  <SelectValue placeholder="All members" />
                </SelectTrigger>
                <SelectContent>
                  {teams.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input label="Budget (USD)" type="number" min="0" step="0.01" placeholder="Optional" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
            <Textarea label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
          </div>
          {saveError && (
            <div className="mt-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{saveError}</div>
          )}
          <div className="flex gap-3 mt-4">
            <Button variant="outline" onClick={() => setOpen(false)} className="flex-1">Cancel</Button>
            <Button onClick={handleSave} loading={saving} disabled={!form.title || !form.starts_at} className="flex-1">
              {editingId ? 'Save Changes' : 'Create Event'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {volunteerUrl && events.length > 0 && <VolunteerLinkCard url={volunteerUrl} canEdit={canEdit} />}

      {events.length > 0 && (
        <Link
          href={links.volunteerSchedule()}
          className="mb-4 flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm hover:shadow-sm"
        >
          <UserPlus className="h-4 w-4 text-emerald-600" />
          <span className="flex-1 font-medium text-gray-900">Volunteer schedule</span>
          <span className="text-xs text-gray-500">Every upcoming shift, who&apos;s on it and what&apos;s still open</span>
        </Link>
      )}

      {month && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <span>
            Showing this month: {filtered.length} event{filtered.length !== 1 ? 's' : ''}, {monthCheckins} check-in{monthCheckins !== 1 ? 's' : ''}.
          </span>
          <button
            onClick={() => { setMonth(null); dropQueryParams('when') }}
            className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-200"
          >
            All events <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="relative mb-6 max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-canopy-600"
          placeholder="Search events..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          search || month ? (
            <div className="text-center py-16 text-gray-400">
              <p>{search ? <>No events match &ldquo;{search}&rdquo;.</> : 'No events this month.'}</p>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
              <CalendarDays className="mx-auto mb-3 h-10 w-10 text-canopy-600" />
              <h2 className="text-lg font-semibold text-gray-900">Schedule your first event</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
                Add Sunday service, a food drive or a youth night. Then add volunteer shifts and share one link so
                people can sign themselves up.
              </p>
              {canEdit && (
                <Button className="mt-5" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> New Event
                </Button>
              )}
            </div>
          )
        ) : (
          [{ label: 'Upcoming', list: upcoming }, { label: 'Past', list: past }].filter((group) => group.list.length > 0).map((group) => (
            <section key={group.label} className="space-y-3">
              <h2 className="pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{group.label} ({group.list.length})</h2>
              {group.list.map((event) => {
                const badge = dateBadgeIn(event.starts_at, timeZone)
                return (
                <div key={event.id} className="relative bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-3 hover:shadow-sm transition-shadow">
                  <div className="flex flex-col items-center text-center min-w-[50px] border-r border-gray-100 pr-4">
                    <span className="text-xs text-gray-400 uppercase font-medium">{badge.month}</span>
                    <span className="text-2xl font-bold text-gray-900 leading-none">{badge.day}</span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {/* The stretched link makes the whole row open the event. */}
                      <Link href={links.event(event.id)} className="font-semibold text-gray-900 hover:text-canopy-600 transition-colors after:absolute after:inset-0 after:rounded-xl">
                        {event.title}
                      </Link>
                      <Badge variant={statusVariant[getEffectiveStatus(event)] || 'secondary'}>{getEffectiveStatus(event)}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatTimeIn(event.starts_at, timeZone)}
                      </span>
                      {event.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />{event.location}
                        </span>
                      )}
                      <Badge variant="secondary" className="text-xs">{event.event_type}</Badge>
                      {event.team_id && event.team?.name && (
                        <Link href={links.team(event.team_id)} className="relative z-10 hover:text-canopy-700 hover:underline">
                          {event.team.name}
                        </Link>
                      )}
                      {(attendanceCounts[event.id] || 0) > 0 && (
                        <Link href={links.event(event.id, 'attendance')} className="relative z-10 flex items-center gap-1 text-canopy-700 hover:underline">
                          <UserCheck className="h-3 w-3" />
                          {attendanceCounts[event.id]} checked in
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 flex w-full items-center justify-end gap-1 sm:w-auto sm:gap-2">
                    <Link href={links.event(event.id)}>
                      <Button variant="outline" size="sm">
                        <Users className="h-4 w-4" /> Volunteers &amp; attendance
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setQrEvent(event)}
                      title="QR Check-in"
                    >
                      <QrCode className="h-4 w-4" />
                    </Button>
                    {canEdit && (
                      <>
                        <Button variant="ghost" size="sm" onClick={() => openEdit(event)} title="Edit">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={deletingId === event.id}
                          onClick={() => {
                            if (confirm(`Delete event "${event.title}"? This also removes its attendance records and cannot be undone.`)) {
                              handleDelete(event.id)
                            }
                          }}
                          title="Delete"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                )
              })}
            </section>
          ))
        )}
      </div>

      {/* QR Dialog */}
      {qrEvent && (
        <Dialog open={!!qrEvent} onOpenChange={() => setQrEvent(null)}>
          <DialogContent className="max-w-sm text-center">
            <DialogHeader>
              <DialogTitle>QR Check-in — {qrEvent.title}</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-gray-500 mb-4">
              Members scan this QR code to self-check-in at the event.
            </p>
            <div className="flex justify-center">
              {/* QR code rendered via API route; next/image adds nothing for a generated PNG */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/events/${qrEvent.id}/qr`}
                alt="QR Code"
                width={192}
                height={192}
                className="w-48 h-48 border border-gray-200 rounded-lg"
              />
            </div>
            <p className="text-xs text-gray-400 mt-3 break-all">{checkinUrl(qrEvent.checkin_token)}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => navigator.clipboard.writeText(checkinUrl(qrEvent.checkin_token))}
            >
              Copy link
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
