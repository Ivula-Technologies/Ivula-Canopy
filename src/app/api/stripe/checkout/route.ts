import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createCheckoutSession } from '@/lib/stripe'
import { ensureStripeCustomer } from '@/lib/stripe-customer'
import { isBillingInterval, isPlanId, priceIdForPlan } from '@/lib/plans'
import { getUserAccess } from '@/lib/permissions'
import { reportError } from '@/lib/monitoring'

export async function POST(_req: NextRequest) {
  try {
    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json({ error: 'Billing is not configured (missing Stripe secret key).' }, { status: 500 })
    }
    const body = await _req.json().catch(() => ({}))
    const plan = isPlanId(body?.plan) ? body.plan : 'starter'
    const interval = isBillingInterval(body?.interval) ? body.interval : 'month'
    const priceId = priceIdForPlan(plan, interval)
    if (!priceId && interval === 'year') {
      return NextResponse.json({ error: 'Yearly billing isn\'t available yet. Please choose monthly.' }, { status: 400 })
    }
    if (!priceId) {
      return NextResponse.json({ error: `Billing is not configured (missing price ID for the ${plan} plan).` }, { status: 500 })
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    // Choosing a plan charges the church's card, so only people whose role
    // includes "Manage billing" may start it.
    const access = await getUserAccess(supabase, user.id)
    if (!access.organizationId) return NextResponse.json({ error: 'No organization' }, { status: 400 })
    if (!access.permissions.manage_billing) {
      return NextResponse.json({ error: 'Only people who manage billing can choose a plan.' }, { status: 403 })
    }

    const { data: org } = await supabase
      .from('organizations').select('*').eq('id', access.organizationId).single()
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

    // An org that already pays should change plans in the billing portal,
    // not start a second subscription.
    if (org.stripe_subscription_id && ['active', 'trialing', 'past_due'].includes(org.subscription_status)) {
      return NextResponse.json(
        { error: 'You already have a subscription. Use "Manage billing" to change plans.' },
        { status: 409 }
      )
    }

    // Create the Stripe customer now if it wasn't created at signup.
    const customerId = await ensureStripeCustomer(org, user.email!)

    // Only the unused part of the 14-day app trial carries over. An org whose
    // trial already ended is charged today instead of getting 14 more free days.
    const trialMsLeft = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() - Date.now() : 0
    const trialDays = org.subscription_status === 'trialing' && trialMsLeft > 0
      ? Math.ceil(trialMsLeft / 86_400_000)
      : 0

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(_req.url).origin
    const session = await createCheckoutSession({
      customerId,
      priceId,
      orgId: org.id,
      trialDays,
      // Stripe fills in the session id, so Settings can save the new plan at
      // once even before the webhook arrives.
      successUrl: `${appUrl}/settings?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${appUrl}/settings?billing=cancelled`,
    })

    return NextResponse.json({ url: session.url })
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Checkout failed'
    await reportError('POST /api/stripe/checkout', error)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
