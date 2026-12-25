/** Studio requests made from this browser, kept locally so the Usage pages have something true to show. */
export interface UsageRecord { service: string; amount: number; unit: string; time: number }

const KEY = 'sarvam-usage'

export function readUsage(): UsageRecord[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as UsageRecord[] } catch { return [] }
}

export function track(service: string, amount: number, unit: string) {
  try {
    const records = [...readUsage(), { service, amount, unit, time: Date.now() }].slice(-2000)
    localStorage.setItem(KEY, JSON.stringify(records))
  } catch { /* storage unavailable: usage is simply not recorded */ }
}

export function clearUsage() {
  try { localStorage.removeItem(KEY) } catch { /* nothing stored */ }
}
