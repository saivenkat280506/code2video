/** Only on preview copies: keeps a finished demo until it is put into the repository. */
const api = 'https://vercel.com/api/blob'
const token = process.env.BLOB_READ_WRITE_TOKEN ?? ''
const store = token.split('_')[3]
const head = { authorization: `Bearer ${token}`, 'x-api-version': '13' }
const ok = process.env.VERCEL_ENV === 'preview' && token
const name = (request: Request) => /^[a-z0-9-]{1,40}\.(json|wav)$/.exec(new URL(request.url).searchParams.get('name') ?? '')?.[0]
async function access() { return 'private' }
export async function POST(request: Request) {
  const file = name(request)
  if (!ok || !file) return new Response('no', { status: 404 })
  const body = await request.arrayBuffer()
  for (const kind of ['private', 'public']) {
    const r = await fetch(`${api}/?pathname=studio/${file}`, {
      method: 'PUT', body,
      headers: { ...head, 'x-vercel-blob-access': kind, 'x-allow-overwrite': '1', 'x-add-random-suffix': '0', 'x-content-length': String(body.byteLength) },
    })
    if (r.ok) return Response.json({ kept: file, kind, size: body.byteLength })
    if (kind === 'public') return new Response(await r.text(), { status: 502 })
  }
}
export async function GET(request: Request) {
  const file = name(request)
  if (!ok || !file) return new Response('no', { status: 404 })
  for (const kind of ['private', 'public']) {
    const r = await fetch(`https://${store.toLowerCase()}.${kind}.blob.vercel-storage.com/studio/${file}`, { headers: { authorization: `Bearer ${token}` } })
    if (!r.ok) continue
    const bytes = Buffer.from(await r.arrayBuffer())
    return new Response(file.endsWith('.json') ? bytes.toString('utf8') : bytes.toString('base64'), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
  }
  return new Response('missing', { status: 404 })
}
