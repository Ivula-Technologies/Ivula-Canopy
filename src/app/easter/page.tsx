import type { Metadata } from 'next'
import Link from 'next/link'
import { Check, Clock3, HeartHandshake, Printer, QrCode, Users } from 'lucide-react'
import { LandingNav } from '@/components/landing/nav'
import { LandingFooter } from '@/components/landing/footer'
import { LandingPricing } from '@/components/landing/pricing'
import { LandingMotion, Reveal, Stagger, StaggerItem } from '@/components/landing/motion'
import { EasterCountdown } from '@/components/landing/easter-countdown'
import { BOOKING_URL } from '@/lib/booking'
import { nextEasterSunday } from '@/lib/season'
import { STARTERS } from '@/lib/starter-schedules'

// Easter page for churches: the season's own landing page, linked from
// posters, social posts and the seasonal note. Rebuilt daily so the dates
// always point at the coming Easter.
export const revalidate = 86400

export const metadata: Metadata = {
  title: 'Easter Volunteer Scheduling for Churches | Ivula Canopy',
  description:
    'Set up Good Friday and Easter Sunday with their volunteer shifts in one click, share one sign-up link and QR poster, and send day-before reminders. 14 days free, no credit card.',
  alternates: { canonical: '/easter' },
  openGraph: {
    title: 'Fill every Easter volunteer spot before Holy Week',
    description: 'One sign-up link for greeters, parking, nursery and every Easter service. Built for churches.',
    url: '/easter',
    type: 'website',
  },
}

const DAY = 86_400_000

function shortDate(d: Date) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function longDate(d: Date) {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

// What a full Easter Sunday schedule looks like a few weeks out. Sample numbers only.
const sampleFilled: Record<string, number> = {
  Greeters: 6,
  Ushers: 4,
  Parking: 3,
  Nursery: 2,
  'Kids check-in': 3,
  'Guest welcome table': 1,
  'Easter egg hunt': 4,
  Hospitality: 2,
}

const reasons = [
  {
    icon: Users,
    title: 'No accounts, no app to download',
    text: 'Volunteers open one link on their phone, pick a shift and get a confirmation email. That is it.',
  },
  {
    icon: QrCode,
    title: 'One QR code for the bulletin',
    text: 'Print a poster for the lobby or drop the code in the bulletin. It lists every Easter service that still needs people.',
  },
  {
    icon: Clock3,
    title: 'Reminders you never have to send',
    text: 'Everyone who signed up gets an email the day before. If someone drops out, the open spot goes to your other volunteers to claim with one tap.',
  },
  {
    icon: Printer,
    title: 'A roster for every team lead',
    text: 'Print who is serving where, with phone numbers, so Easter morning runs without a clipboard hunt.',
  },
]

const faqs = [
  {
    q: 'Is January too early to plan Easter?',
    a: 'It is the right time. Easter Sunday usually needs two or three times your normal volunteer team, and the people you want are easier to book before Lent fills their calendars.',
  },
  {
    q: 'We have a sunrise service and two morning services. Does that work?',
    a: 'Yes. Set up Easter Sunday once, then use "Add another service time" to copy it to every service. Volunteers see all of them on the same sign-up page.',
  },
  {
    q: 'Do volunteers need to create an account?',
    a: 'No. They open your link, enter their name and email, and pick a shift. Only your staff log in.',
  },
  {
    q: 'Can you set it up for us?',
    a: 'Yes. Founding churches get free setup: we import your volunteer list and build your Easter schedule with you. Book a call or email hello@ivulatechnologies.com.',
  },
  {
    q: 'What does it cost after the trial?',
    a: 'Plans start at $29 a month, with every feature on every plan. Your first 14 days are free and need no credit card.',
  },
]

export default function EasterPage() {
  const easter = nextEasterSunday(new Date())
  const goodFriday = new Date(easter.getTime() - 2 * DAY)
  const at = (days: number) => shortDate(new Date(easter.getTime() - days * DAY))
  const easterShifts = STARTERS['easter-sunday'].shifts

  const plan = [
    {
      when: `By ${at(56)}`,
      label: '8 weeks out',
      title: 'Set up Good Friday and Easter Sunday',
      text: 'One click builds each service with greeters, ushers, parking, nursery, kids check-in and more. Add your other service times and change any shift.',
    },
    {
      when: `By ${at(42)}`,
      label: '6 weeks out',
      title: 'Share one sign-up link',
      text: 'Put it in the bulletin, the church newsletter, a text to your teams and the screen before service. Print the QR poster for the lobby.',
    },
    {
      when: `By ${at(21)}`,
      label: '3 weeks out',
      title: 'Fill the gaps',
      text: 'See every open spot at a glance and send the link again to the teams that are short, with a ready-made group text.',
    },
    {
      when: `${shortDate(new Date(easter.getTime() - 7 * DAY))} to ${shortDate(easter)}`,
      label: 'Holy Week',
      title: 'Let Canopy chase people for you',
      text: 'Day-before reminders go out on their own. Drop-outs free their spot for someone else to claim. Print each team lead a roster.',
    },
    {
      when: 'After Easter',
      label: 'The Monday after',
      title: 'Say thank you',
      text: 'Thank everyone who served in one step, and keep their names for the next big Sunday.',
    },
  ]

  return (
    <LandingMotion>
      <div className="min-h-screen bg-white">
        <LandingNav anchorBase="/" />

        {/* Hero */}
        <section className="relative overflow-hidden bg-gradient-to-br from-canopy-950 via-canopy-900 to-canopy-700 px-6 py-16 sm:py-20 lg:py-24">
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
            <Stagger stagger={0.1}>
              <StaggerItem>
                <p className="mb-4 inline-flex flex-wrap items-center gap-2 rounded-full border border-sun-300/30 bg-white/5 px-4 py-2 text-sm font-semibold text-sun-200">
                  <span>Easter Sunday is {longDate(easter)}</span>
                  <EasterCountdown className="rounded-full bg-sun-400 px-2.5 py-0.5 text-xs font-bold text-canopy-950" />
                </p>
              </StaggerItem>
              <StaggerItem>
                <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-sun-100 sm:text-5xl md:text-6xl">
                  Fill every Easter volunteer spot before Holy Week.
                </h1>
              </StaggerItem>
              <StaggerItem>
                <p className="mt-6 max-w-2xl text-lg leading-8 text-canopy-100">
                  Easter brings extra services, a full parking lot and more first-time guests than any Sunday in spring. Canopy sets up
                  Good Friday and Easter Sunday with their volunteer shifts in one click, gives you one sign-up link for all of them,
                  and reminds every volunteer the day before.
                </p>
              </StaggerItem>
              <StaggerItem>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Link
                    href="/signup"
                    className="inline-flex justify-center rounded-lg bg-sun-400 px-6 py-3 font-semibold text-canopy-950 shadow-lg shadow-sun-500/30 transition-colors duration-200 hover:bg-sun-300"
                  >
                    Start your Easter schedule free
                  </Link>
                  <a
                    href={BOOKING_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex justify-center rounded-lg border border-sun-200/60 px-6 py-3 font-semibold text-sun-100 transition-colors duration-200 hover:bg-white/10"
                  >
                    Have us set it up for you
                  </a>
                </div>
                <p className="mt-3 text-center text-sm text-canopy-200 sm:text-left">14 days free. No credit card required.</p>
              </StaggerItem>
            </Stagger>

            {/* Sample sign-up page */}
            <Reveal delay={0.15} className="mx-auto w-full max-w-md">
              <div className="rounded-3xl bg-white p-6 text-gray-900 shadow-2xl shadow-black/30 ring-1 ring-black/5">
                <p className="text-xs font-semibold uppercase tracking-wide text-canopy-700">Volunteer sign-up</p>
                <p className="mt-1 font-display text-2xl font-bold text-canopy-900">{STARTERS['easter-sunday'].title}</p>
                <p className="text-sm text-gray-500">
                  {shortDate(easter)} · 10:00 AM · and {shortDate(goodFriday)}, Good Friday 7:00 PM
                </p>
                <ul className="mt-5 space-y-2.5">
                  {easterShifts.map((shift) => {
                    const filled = Math.min(sampleFilled[shift.title] ?? 0, shift.capacity)
                    const open = shift.capacity - filled
                    return (
                      <li key={shift.title} className="flex items-center justify-between gap-3 rounded-xl bg-canopy-50 px-3.5 py-2.5 ring-1 ring-canopy-100">
                        <span className="text-sm font-medium">{shift.title}</span>
                        {open === 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-canopy-700">
                            <Check className="h-3.5 w-3.5" /> Full
                          </span>
                        ) : (
                          <span className="rounded-full bg-sun-100 px-2.5 py-0.5 text-xs font-semibold text-sun-900">
                            {open} spot{open === 1 ? '' : 's'} left
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-4 text-center text-xs text-gray-400">Sample schedule. Every shift can be changed.</p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Week by week */}
        <section className="bg-sun-50 px-6 py-20">
          <div className="mx-auto max-w-5xl">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-wide text-canopy-700">Your Easter volunteer plan</p>
              <h2 className="mt-3 font-display text-4xl font-bold text-gray-900">Five steps, starting this week</h2>
              <p className="mt-4 text-lg text-gray-600">
                The dates count back from {shortDate(easter)}. Start late and Canopy still gets you there; it just takes the same few clicks.
              </p>
            </Reveal>
            <Stagger className="mt-12 space-y-4" stagger={0.08}>
              {plan.map((step, i) => (
                <StaggerItem key={step.title} className="grid gap-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-sun-200 sm:grid-cols-[10rem_1fr]">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-sun-800">{step.label}</p>
                    <p className="mt-1 font-display text-xl font-bold text-canopy-900">{step.when}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900">
                      <span className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-canopy-700 text-xs font-bold text-white">{i + 1}</span>
                      {step.title}
                    </p>
                    <p className="mt-2 text-gray-600">{step.text}</p>
                  </div>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        </section>

        {/* What Easter Sunday needs */}
        <section className="bg-white px-6 py-20">
          <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2">
            <Reveal>
              <p className="text-sm font-semibold uppercase tracking-wide text-canopy-700">Ready in one click</p>
              <h2 className="mt-3 font-display text-4xl font-bold text-gray-900">The Easter Sunday most churches need</h2>
              <p className="mt-4 text-lg text-gray-600">
                Start from a ready-made Easter Sunday and Good Friday, then rename, resize or delete any shift. Volunteers read each
                description on the sign-up page, so they know exactly what they said yes to.
              </p>
              <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                {easterShifts.map((shift) => (
                  <li key={shift.title} className="flex items-start gap-2 text-gray-700">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-canopy-600" />
                    <span>
                      <span className="font-medium text-gray-900">{shift.title}</span>
                      <span className="text-sm text-gray-500"> · {shift.capacity} people</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Stagger className="grid gap-4 sm:grid-cols-2" stagger={0.08}>
              {reasons.map(({ icon: Icon, title, text }) => (
                <StaggerItem key={title} hover className="rounded-2xl bg-canopy-50 p-6 ring-1 ring-canopy-100">
                  <Icon className="h-6 w-6 text-canopy-700" />
                  <p className="mt-3 font-semibold text-gray-900">{title}</p>
                  <p className="mt-2 text-sm leading-6 text-gray-600">{text}</p>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        </section>

        <LandingPricing />

        {/* FAQ */}
        <section className="bg-canopy-50 px-6 py-20">
          <div className="mx-auto max-w-3xl">
            <Reveal className="text-center">
              <p className="text-sm font-semibold uppercase tracking-wide text-canopy-700">Easter questions</p>
              <h2 className="mt-3 font-display text-4xl font-bold text-gray-900">Before you start</h2>
            </Reveal>
            <div className="mt-10 space-y-3">
              {faqs.map((f) => (
                <details key={f.q} className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-canopy-100">
                  <summary className="cursor-pointer list-none font-semibold text-gray-900 marker:hidden">
                    <span className="flex items-center justify-between gap-4">
                      {f.q}
                      <span className="text-canopy-600 transition-transform group-open:rotate-45">+</span>
                    </span>
                  </summary>
                  <p className="mt-3 text-gray-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Closing */}
        <section className="bg-canopy-800 px-6 py-20 text-white">
          <Reveal className="mx-auto max-w-3xl text-center">
            <HeartHandshake className="mx-auto h-10 w-10 text-sun-300" />
            <h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">This Easter, spend Saturday night with your family.</h2>
            <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-canopy-100">
              Not texting around for a parking volunteer. Set up your Easter services today and let volunteers sign themselves up.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/signup" className="rounded-lg bg-white px-6 py-3 font-semibold text-canopy-800 transition-colors hover:bg-canopy-50">
                Start free for 14 days
              </Link>
              <a href={BOOKING_URL} target="_blank" rel="noreferrer" className="rounded-lg border border-canopy-300 px-6 py-3 font-semibold text-white transition-colors hover:bg-canopy-700">
                Book a call with our founder
              </a>
            </div>
          </Reveal>
        </section>

        <LandingFooter />
      </div>
    </LandingMotion>
  )
}
