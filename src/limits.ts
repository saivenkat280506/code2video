export type Counters = {
  take(key: string, limit: number, ttlSeconds: number): Promise<boolean>
  give(key: string): Promise<void>
}

export function createCounters(options: { url: string; token: string; fetch?: typeof fetch }): Counters {
  const fetcher = options.fetch ?? fetch
  async function command(parts: string[]) {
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
      const script = `local value = redis.call('DECR', KEYS[1])
if value < 0 then redis.call('SET', KEYS[1], '0') end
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
      if (record) record.count = Math.max(0, record.count - 1)
    },
  }
}
