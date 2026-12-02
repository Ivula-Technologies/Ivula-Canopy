'use client'

import Link from 'next/link'
import { ArrowLeft, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PosterShiftList } from '@/lib/event-poster'

const PAGE_CSS = `
  @page { size: letter; margin: 0.4in; }
  @media print {
    html, body { background: #fff !important; }
    .event-poster { box-shadow: none !important; border: 0 !important; margin: 0 !important; padding: 0 !important; }
  }
  .event-poster { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .event-poster-qr svg { width: 100%; height: 100%; display: block; }
`

// The QR code gives up some room when the shift list is long, so the poster
// stays on one page.
function qrSize(shiftCount: number) {
  const rows = Math.ceil(shiftCount / 2)
  if (rows <= 3) return 'h-[2.9in] w-[2.9in]'
  if (rows === 4) return 'h-[2.4in] w-[2.4in]'
  return 'h-[1.9in] w-[1.9in]'
}

export function PosterSheet({
  backHref,
  orgName,
  title,
  when,
  location,
  shifts,
  qrSvg,
  signupUrl,
}: {
  backHref: string
  orgName: string
  title: string
  when: string
  location: string | null
  shifts: PosterShiftList
  /** Made on the server by the qrcode library from the sign-up URL. */
  qrSvg: string
  signupUrl: string
}) {
  return (
    <div className="min-h-screen bg-gray-100 print:bg-white">
      <style>{PAGE_CSS}</style>

      <div className="print:hidden mx-auto max-w-[8.5in] px-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-canopy-700">
            <ArrowLeft className="h-4 w-4" /> Back to the event
          </Link>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print poster
          </Button>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Put it in the lobby, on the welcome table or in the bulletin. People scan the code with their phone camera and
          pick a shift. The list shows the spots open right now, so print a fresh one before Sunday.
        </p>
      </div>

      <div className="px-4 py-6 print:p-0">
        <article className="event-poster mx-auto flex min-h-[10in] w-full max-w-[7.5in] flex-col items-center rounded-lg bg-white px-[0.4in] py-[0.45in] text-center text-black shadow-md ring-1 ring-gray-200">
          {orgName && (
            <p className="text-[12pt] font-semibold uppercase tracking-[0.18em] text-canopy-700">{orgName}</p>
          )}
          <p className="mt-[0.25in] text-[15pt] text-gray-700">Volunteers needed for</p>
          <h1 className="mt-1 font-display text-[34pt] font-bold leading-[1.1] text-canopy-900 [overflow-wrap:anywhere]">{title}</h1>
          <p className="mt-2 text-[15pt] text-gray-800">{when}</p>
          {location && <p className="mt-0.5 text-[12pt] text-gray-600">{location}</p>}

          <div
            className={`event-poster-qr mt-[0.3in] max-w-full ${qrSize(shifts.shown.length)}`}
            role="img"
            aria-label="QR code for the volunteer sign-up page"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <p className="mt-[0.2in] text-[15pt] font-semibold text-canopy-900">Scan with your phone camera to pick a shift</p>
          <p className="mt-1 text-[11pt] text-gray-600">No account needed. You get a reminder the day before.</p>

          {shifts.allFull ? (
            <p className="mt-[0.3in] text-[14pt] font-medium text-canopy-800">Every spot is filled. Thank you for serving!</p>
          ) : (
            <div className="mt-[0.3in] w-full border-t border-gray-300 pt-[0.2in]">
              <p className="text-[11pt] font-semibold uppercase tracking-[0.12em] text-gray-500">Where we need you</p>
              <ul className="mt-[0.12in] grid grid-cols-1 gap-x-[0.35in] gap-y-[0.1in] text-left sm:grid-cols-2 print:grid-cols-2">
                {shifts.shown.map((s) => (
                  <li key={s.id} className="flex items-baseline justify-between gap-3 border-b border-dotted border-gray-300 pb-[0.06in]">
                    <span className="min-w-0">
                      <span className="block text-[12pt] font-semibold leading-tight text-gray-900">{s.title}</span>
                      {s.when && <span className="block text-[10pt] text-gray-600">{s.when}</span>}
                    </span>
                    <span className="shrink-0 text-[10.5pt] font-medium text-canopy-800">
                      {s.open} {s.open === 1 ? 'spot' : 'spots'} open
                    </span>
                  </li>
                ))}
              </ul>
              {shifts.more > 0 && (
                <p className="mt-[0.1in] text-[10.5pt] text-gray-600">
                  and {shifts.more} more {shifts.more === 1 ? 'shift' : 'shifts'} on the sign-up page
                </p>
              )}
            </div>
          )}

          <div className="mt-auto pt-[0.2in] text-[9pt] text-gray-500">
            <p className="break-all">{signupUrl}</p>
            <p className="mt-0.5">Volunteer sign-ups by Ivula Canopy</p>
          </div>
        </article>
      </div>
    </div>
  )
}
