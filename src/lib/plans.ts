// Canopy pricing tiers. Every plan includes every feature; plans differ only in
// how many member records an organization can keep. Shift sign-ups from public
// links and standalone donor records don't count toward the limit.
// Stripe price IDs come from env so test and live mode can differ.

export type PlanId = 'starter' | 'growth' | 'pro'
export type BillingInterval = 'month' | 'year'

/** Paying yearly costs 10 months, so two months are free. */
export const MONTHS_PAID_PER_YEAR = 10

export interface Plan {
  id: PlanId
  name: string
  monthlyPrice: number
  /** Max people records; null means unlimited. */
  peopleLimit: number | null
  tagline: string
}

export const PLANS: Plan[] = [
  { id: 'starter', name: 'Starter', monthlyPrice: 29, peopleLimit: 150, tagline: 'For small churches and volunteer groups' },
  { id: 'growth', name: 'Growth', monthlyPrice: 59, peopleLimit: 750, tagline: 'For growing congregations and nonprofits' },
  { id: 'pro', name: 'Pro', monthlyPrice: 119, peopleLimit: null, tagline: 'For large and multi-site organizations' },
]

export function getPlan(id: string | null | undefined): Plan | undefined {
  return PLANS.find((p) => p.id === id)
}

export function yearlyPrice(plan: Plan) {
  return plan.monthlyPrice * MONTHS_PAID_PER_YEAR
}

export function isBillingInterval(value: unknown): value is BillingInterval {
  return value === 'month' || value === 'year'
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && PLANS.some((p) => p.id === value)
}

// Server only: env vars without NEXT_PUBLIC_ are not available in the browser.
// Yearly prices are optional: until all three STRIPE_PRICE_ID_*_YEARLY are
// set, nobody is offered yearly billing.
export function priceIdForPlan(id: PlanId, interval: BillingInterval = 'month'): string | undefined {
  const byPlan: Record<PlanId, Record<BillingInterval, string | undefined>> = {
    starter: { month: process.env.STRIPE_PRICE_ID_STARTER, year: process.env.STRIPE_PRICE_ID_STARTER_YEARLY },
    growth: { month: process.env.STRIPE_PRICE_ID_GROWTH, year: process.env.STRIPE_PRICE_ID_GROWTH_YEARLY },
    pro: { month: process.env.STRIPE_PRICE_ID_PRO, year: process.env.STRIPE_PRICE_ID_PRO_YEARLY },
  }
  return byPlan[id][interval] || undefined
}

/** True once a yearly price is set for every plan. */
export function yearlyBillingAvailable(): boolean {
  return PLANS.every((p) => !!priceIdForPlan(p.id, 'year'))
}

// Maps a subscription's Stripe price (monthly or yearly) back to a plan.
// Organizations on a price we don't recognise (such as the original $25 plan)
// are grandfathered with no people limit, so existing customers are never
// locked out.
export function planForPriceId(priceId: string | null | undefined): Plan | undefined {
  if (!priceId) return undefined
  return PLANS.find((p) => priceIdForPlan(p.id, 'month') === priceId || priceIdForPlan(p.id, 'year') === priceId)
}

export function formatPeopleLimit(plan: Plan) {
  return plan.peopleLimit === null ? 'Unlimited people' : `Up to ${plan.peopleLimit.toLocaleString('en-US')} people`
}
