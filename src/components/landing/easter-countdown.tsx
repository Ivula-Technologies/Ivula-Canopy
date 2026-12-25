'use client'

import { useSyncExternalStore } from 'react'
import { nextEasterSunday } from '@/lib/season'

// The page is built ahead of time, so the countdown is worked out in the
// visitor's browser. Before that (and on the server) nothing shows.
const noSubscribe = () => () => {}

function weeksLabel(now: Date): string {
  const days = Math.round((nextEasterSunday(now).getTime() - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000)
  if (days === 0) return 'Easter is today'
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} to Easter`
  return `${Math.floor(days / 7)} weeks to Easter`
}

export function EasterCountdown({ className = '' }: { className?: string }) {
  const label = useSyncExternalStore(noSubscribe, () => weeksLabel(new Date()), () => '')
  if (!label) return null
  return <span className={className}>{label}</span>
}
