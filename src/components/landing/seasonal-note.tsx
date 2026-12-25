'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'
import { seasonFor, type Season } from '@/lib/season'

// The page is built ahead of time, so the season is worked out in the visitor's
// browser. Before that (and on the server) nothing shows.
const noSubscribe = () => () => {}
const NOT_YET = 'not-yet'

const lines: Record<Exclude<Season, null>, { title: string; text: string }> = {
  christmas: {
    title: 'Christmas Eve is the biggest volunteer day of the year',
    text: 'Greeters, ushers, parking, nursery and the candle team for every service. Set up the service and its shifts in one click, share one link, and when someone drops out the open spot goes to your other volunteers to claim.',
  },
  easter: {
    title: 'Easter Sunday is coming',
    text: 'Extra services mean extra greeters, parking and nursery. Set the shifts up once, share one link, and when someone drops out the open spot goes to your other volunteers to claim.',
  },
}

export function SeasonalNote({ className = '' }: { className?: string }) {
  const season = useSyncExternalStore<Season | typeof NOT_YET>(noSubscribe, () => seasonFor(new Date()), () => NOT_YET)
  const pathname = usePathname()
  if (season === NOT_YET || season === null) return null
  const line = lines[season]
  const easterLink = season === 'easter' && pathname !== '/easter'
  return (
    <div className={`rounded-2xl bg-sun-50 p-5 ring-1 ring-sun-200 ${className}`}>
      <p className="font-semibold text-canopy-900">{line.title}</p>
      <p className="mt-1 text-sm text-gray-700">{line.text}</p>
      {easterLink && (
        <Link href="/easter" className="mt-2 inline-block text-sm font-semibold text-canopy-700 underline-offset-4 hover:underline">
          See the week-by-week Easter plan
        </Link>
      )}
    </div>
  )
}
