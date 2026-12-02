import { afterEach, describe, expect, it, vi } from 'vitest'
import { getPlan, planForPriceId, priceIdForPlan, yearlyBillingAvailable, yearlyPrice } from './plans'

afterEach(() => vi.unstubAllEnvs())

function stubPrices(yearly: boolean) {
  vi.stubEnv('STRIPE_PRICE_ID_STARTER', 'price_s_m')
  vi.stubEnv('STRIPE_PRICE_ID_GROWTH', 'price_g_m')
  vi.stubEnv('STRIPE_PRICE_ID_PRO', 'price_p_m')
  vi.stubEnv('STRIPE_PRICE_ID_STARTER_YEARLY', yearly ? 'price_s_y' : '')
  vi.stubEnv('STRIPE_PRICE_ID_GROWTH_YEARLY', yearly ? 'price_g_y' : '')
  vi.stubEnv('STRIPE_PRICE_ID_PRO_YEARLY', yearly ? 'price_p_y' : '')
}

describe('yearly billing', () => {
  it('costs ten months', () => {
    expect(yearlyPrice(getPlan('starter')!)).toBe(290)
    expect(yearlyPrice(getPlan('growth')!)).toBe(590)
    expect(yearlyPrice(getPlan('pro')!)).toBe(1190)
  })

  it('stays hidden until every yearly price is set', () => {
    stubPrices(false)
    expect(yearlyBillingAvailable()).toBe(false)
    expect(priceIdForPlan('growth', 'year')).toBeUndefined()
    vi.stubEnv('STRIPE_PRICE_ID_STARTER_YEARLY', 'price_s_y')
    expect(yearlyBillingAvailable()).toBe(false)
    stubPrices(true)
    expect(yearlyBillingAvailable()).toBe(true)
  })

  it('maps monthly and yearly prices back to the same plan, so people limits hold', () => {
    stubPrices(true)
    expect(priceIdForPlan('pro')).toBe('price_p_m')
    expect(priceIdForPlan('pro', 'year')).toBe('price_p_y')
    expect(planForPriceId('price_g_m')?.id).toBe('growth')
    expect(planForPriceId('price_g_y')?.id).toBe('growth')
    expect(planForPriceId('price_unknown')).toBeUndefined()
    expect(planForPriceId(null)).toBeUndefined()
  })
})
