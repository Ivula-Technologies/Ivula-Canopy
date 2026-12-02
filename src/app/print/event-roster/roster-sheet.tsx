'use client'

import Link from 'next/link'
import { ArrowLeft, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RosterShift } from '@/lib/event-roster'

const PAGE_CSS = `
  @page { size: letter; margin: 0.5in; }
  @media print {
    html, body { background: #fff !important; }
    .event-roster { box-shadow: none !important; border: 0 !important; margin: 0 !important; padding: 0 !important; max-width: none !important; }
  }
  .event-roster { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .event-roster section { break-inside: avoid; }
`

export function RosterSheet({
  backHref,
  orgName,
  title,
  when,
  location,
  shifts,
}: {
  backHref: string
  orgName: string
  title: string
  when: string
  location: string | null
  shifts: RosterShift[]
}) {
  const signedUp = shifts.reduce((sum, s) => sum + s.people.length, 0)
  const open = shifts.reduce((sum, s) => sum + s.open, 0)

  return (
    <div className="min-h-screen bg-gray-100 print:bg-white">
      <style>{PAGE_CSS}</style>

      <div className="print:hidden mx-auto max-w-[8.5in] px-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-canopy-700">
            <ArrowLeft className="h-4 w-4" /> Back to the event
          </Link>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print roster
          </Button>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          For the welcome desk on the day: tick people off as they arrive, call anyone who is late, and write in anyone who
          steps in on the blank lines. Print it the morning of the service so it has the latest sign-ups.
        </p>
      </div>

      <div className="px-4 py-6 print:p-0">
        <article className="event-roster mx-auto w-full max-w-[7.5in] rounded-lg bg-white px-[0.45in] py-[0.45in] text-black shadow-md ring-1 ring-gray-200">
          <header className="border-b border-gray-300 pb-3">
            {orgName && <p className="text-[10pt] font-semibold uppercase tracking-[0.16em] text-canopy-700">{orgName}</p>}
            <h1 className="mt-1 font-display text-[20pt] font-bold leading-tight text-canopy-900 [overflow-wrap:anywhere]">
              Serving roster: {title}
            </h1>
            <p className="mt-1 text-[11pt] text-gray-700">
              {when}
              {location ? ` · ${location}` : ''}
            </p>
            <p className="mt-1 text-[9.5pt] text-gray-500">
              {signedUp} signed up{open > 0 ? ` · ${open} ${open === 1 ? 'spot' : 'spots'} still open` : ' · every spot filled'}
            </p>
          </header>

          <div className="mt-4 space-y-5">
            {shifts.map((shift) => (
              <section key={shift.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b-2 border-canopy-800 pb-1">
                  <h2 className="text-[12.5pt] font-semibold text-gray-900">
                    {shift.title}
                    {shift.when && <span className="ml-2 text-[10pt] font-normal text-gray-600">{shift.when}</span>}
                  </h2>
                  <span className="text-[9.5pt] text-gray-600">
                    {shift.people.length} of {shift.capacity}
                  </span>
                </div>
                <table className="w-full table-fixed text-left text-[10.5pt]">
                  <colgroup>
                    <col className="w-[0.45in]" />
                    <col />
                    <col className="w-[1.6in]" />
                    <col className="hidden w-[2.2in] sm:table-column print:table-column" />
                  </colgroup>
                  <tbody>
                    {shift.people.map((p) => (
                      <tr key={p.id} className="border-b border-gray-200">
                        <td className="py-1.5"><span className="inline-block h-[0.17in] w-[0.17in] rounded-sm border border-gray-500 align-middle" aria-label="Arrived" /></td>
                        <td className="py-1.5 pr-2 font-medium text-gray-900 [overflow-wrap:anywhere]">{p.name}</td>
                        <td className="py-1.5 pr-2 text-gray-800">{p.phone || ''}</td>
                        <td className="hidden py-1.5 text-[9pt] text-gray-500 [overflow-wrap:anywhere] sm:table-cell print:table-cell">{p.email || ''}</td>
                      </tr>
                    ))}
                    {Array.from({ length: shift.blanks }, (_, i) => (
                      <tr key={`blank-${i}`} className="border-b border-dotted border-gray-300">
                        <td className="py-2"><span className="inline-block h-[0.17in] w-[0.17in] rounded-sm border border-gray-300 align-middle" /></td>
                        <td className="py-2" colSpan={3}>&nbsp;</td>
                      </tr>
                    ))}
                    {shift.people.length === 0 && shift.blanks === 0 && (
                      <tr><td colSpan={4} className="py-2 text-[9.5pt] text-gray-500">No one signed up.</td></tr>
                    )}
                  </tbody>
                </table>
              </section>
            ))}
          </div>

          <p className="mt-6 text-center text-[8.5pt] text-gray-400">Volunteer sign-ups by Ivula Canopy</p>
        </article>
      </div>
    </div>
  )
}
