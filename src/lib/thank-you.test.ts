import { describe, expect, it } from 'vitest'
import { thankYouMessage } from './thank-you'

describe('thankYouMessage', () => {
  it('thanks people for the event and links the next sign-up', () => {
    const { subject, message } = thankYouMessage({ eventTitle: 'Christmas Eve Candlelight Service', volunteerUrl: 'https://canopy.example/serve/abc' })
    expect(subject).toBe('Thank you for serving at Christmas Eve Candlelight Service')
    expect(message).toContain('Thank you for serving at Christmas Eve Candlelight Service.')
    expect(message).toContain('Pick your next shift here, no account needed: https://canopy.example/serve/abc')
  })

  it('leaves the link out when the church has none', () => {
    const { message } = thankYouMessage({ eventTitle: 'Food Drive', volunteerUrl: null })
    expect(message).not.toContain('serve again')
    expect(message.split('\n\n')).toHaveLength(1)
  })

  it('keeps the subject within the email limit for a long event name', () => {
    const { subject, message } = thankYouMessage({ eventTitle: 'x'.repeat(200), volunteerUrl: null })
    expect(subject).toBe('Thank you for serving')
    expect(message).toContain('x'.repeat(200))
  })
})
