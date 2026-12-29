import type { Note } from './credits.ts'
import type { Tally } from './guesses.ts'

export type Counters = {
  take(key: string, limit: number, ttlSeconds: number): Promise<boolean>
  give(key: string): Promise<void>
}

type Store = { url: string; token: string; fetch?: typeof fetch }
/** Sends one command to the Redis store. */
function commands(options: Store) {
  const fetcher = options.fetch ?? fetch
  return async function command(parts: string[]) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    try {
      const response = await fetcher(options.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(parts),
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('Counter store request failed.')
      const data = await response.json()
      if (data?.error || !('result' in data)) throw new Error('Counter store request failed.')
      return data.result
    } finally {
      clearTimeout(timer)
    }
  }
}

export function createCounters(options: Store): Counters {
  const command = commands(options)
  return {
    async take(key, limit, ttlSeconds) {
      const script = `local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current >= tonumber(ARGV[1]) then return 0 end
local value = redis.call('INCR', KEYS[1])
if value == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
return 1`
      return Number(await command(['EVAL', script, '1', key, String(limit), String(ttlSeconds)])) === 1
    },
    async give(key) {
      const script = `local value = tonumber(redis.call('GET', KEYS[1]) or '0')
if value > 0 then redis.call('DECR', KEYS[1]) end
return 1`
      await command(['EVAL', script, '1', key])
    },
  }
}

export function memoryCounters(): Counters {
  const values = new Map<string, { count: number; expires: number }>()
  return {
    async take(key, limit, ttlSeconds) {
      const current = values.get(key)
      const record = current && current.expires > Date.now() ? current : { count: 0, expires: Date.now() + ttlSeconds * 1000 }
      if (record.count >= limit) return false
      record.count++
      values.set(key, record)
      return true
    },
    async give(key) {
      const record = values.get(key)
      if (record && record.expires > Date.now() && record.count > 0) record.count--
    },
  }
}

/** One short note that every server of the site can read. It is forgotten after a day. */
export function createNote(options: Store, key = 'public:credits-out'): Note {
  const command = commands(options)
  return {
    read: async () => (await command(['GET', key])) as string | null,
    write: async (value) => void (await command(['SET', key, value, 'EX', '86400'])),
    clear: async () => void (await command(['DEL', key])),
  }
}

/** Counts that are kept for good: one hash in the store. */
export function createTally(options: Store, key = 'public:guesses'): Tally {
  const command = commands(options)
  return {
    async add(field) {
      await command(['HINCRBY', key, field, '1'])
    },
    async all() {
      const list = (await command(['HGETALL', key])) as string[]
      const out: Record<string, number> = {}
      for (let i = 0; i + 1 < list.length; i += 2) out[list[i]] = Number(list[i + 1])
      return out
    },
  }
}

export function memoryTally(): Tally {
  const counts: Record<string, number> = {}
  return {
    async add(field) {
      counts[field] = (counts[field] ?? 0) + 1
    },
    all: async () => ({ ...counts }),
  }
}
