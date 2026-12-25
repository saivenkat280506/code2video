/** Sarvam account figures shared by the usage meter and the context panel. */

/** Where a person sees spend and remaining credits; Sarvam publishes no API for the balance. */
export const BILLING_URL = 'https://indus.sarvam.ai/usage'

/**
 * Sarvam 105B list prices per million tokens, in rupees before GST (api.sarvam.ai/v2/models, 24 December 2026).
 * Shown as an estimate only: plans, discounts and cached-input rates vary by account.
 */
const RUPEES_PER_MILLION = { input: 10, cached: 0.25, output: 25 }

export const compactNumber = (value: number): string => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}M` : value >= 1000 ? `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}K` : String(value)

/** A Session's token totals and their estimated Sarvam 105B cost, from the `tokenUsage` projection. */
export function spend(usage: any): { input: number; cached: number; output: number; total: number; rupees: string } {
  const input = usage?.uncachedInputTokens ?? 0,
    cached = (usage?.cacheReadTokens ?? 0) + (usage?.cacheWriteTokens ?? 0),
    output = usage?.outputTokens ?? 0
  const rupees = (input * RUPEES_PER_MILLION.input + cached * RUPEES_PER_MILLION.cached + output * RUPEES_PER_MILLION.output) / 1_000_000
  return { input, cached, output, total: input + cached + output, rupees: rupees < 1 ? rupees.toFixed(2) : rupees.toFixed(1) }
}

/** Whether a Host error message reports that the account has no credits left (HTTP 402). */
export const outOfCredits = (message: string | undefined): boolean =>
  message !== undefined && new RegExp(
    String.raw`^\W*402\b|\b(http|status( code)?|error( code)?)\W{0,3}402\b|\b402 (status|payment)|payment required|insufficient[ _](credits?|quota|balance)|credits? (are |have been )?(exhausted|used up)|no credits`,
    'i',
  ).test(message)
