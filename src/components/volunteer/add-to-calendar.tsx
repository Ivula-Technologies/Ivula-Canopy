import { CalendarPlus } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'

export type CalendarLinks = {
  /** One .ics file with every shift just booked; Apple Calendar, Outlook and most phones open it. */
  ics: string | null
  /** A Google Calendar link per shift id. */
  google: Record<string, string>
}

/** "Add to your calendar" on the screen a volunteer sees right after signing up. */
export function AddToCalendar({ links, googleShiftId }: { links: CalendarLinks | null | undefined; googleShiftId?: string }) {
  if (!links?.ics) return null
  const google = googleShiftId ? links.google[googleShiftId] : undefined
  return (
    <div className="mt-6 border-t border-gray-100 pt-5 text-center">
      <p className="text-sm font-medium text-gray-700 mb-3">Add to your calendar</p>
      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <a href={links.ics} className={buttonVariants({ variant: 'outline' })}>
          <CalendarPlus className="h-4 w-4" /> Apple or Outlook
        </a>
        {google && (
          <a href={google} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'outline' })}>
            <CalendarPlus className="h-4 w-4" /> Google Calendar
          </a>
        )}
      </div>
    </div>
  )
}
