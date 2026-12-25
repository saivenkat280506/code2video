/** Browser calls to the Host's Studio routes. */

/** Languages offered by every Studio tool, each under its own name. */
export const LANGUAGES = [
  ['en-IN', 'English'], ['hi-IN', 'हिन्दी'], ['bn-IN', 'বাংলা'], ['gu-IN', 'ગુજરાતી'], ['kn-IN', 'ಕನ್ನಡ'],
  ['ml-IN', 'മലയാളം'], ['mr-IN', 'मराठी'], ['od-IN', 'ଓଡ଼ିଆ'], ['pa-IN', 'ਪੰਜਾਬੀ'], ['ta-IN', 'தமிழ்'], ['te-IN', 'తెలుగు'],
] as const

/** Largest file a Studio upload accepts, in MiB; its base64 form stays under the Host's body limit. */
export const UPLOAD_LIMIT_MB = 14

/** A failure the page words for the reader. */
export class StudioFailure extends Error {
  /**
   * Describe one failure.
   * @param kind - which message the page shows.
   * @param detail - the Host's own message, shown instead when present.
   * @param status - HTTP status of a refused request.
   */
  constructor(readonly kind: 'request' | 'network' | 'file' | 'tooLarge', detail = '', readonly status = 0) {
    super(detail)
  }
}

/**
 * Call one Studio route.
 * @param path - route below `studio/sarvam/`.
 * @param body - JSON body; its presence makes the call a POST.
 * @returns the decoded reply.
 * @throws StudioFailure when the Host cannot be reached or refuses the request.
 */
export async function studio<T>(path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(new URL(`studio/sarvam/${path}`, document.baseURI), body === undefined
      ? {}
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch (_unreachable) {
    // Every transport failure reads the same to the person using the page.
    throw new StudioFailure('network')
  }
  const payload = await response.json().catch(() => undefined) as (T & { message?: string }) | undefined
  if (!response.ok || payload === undefined) throw new StudioFailure('request', payload?.message, response.status)
  return payload
}

/**
 * Encode a file for a Studio upload.
 * @param file - the bytes to send.
 * @param name - the file name Sarvam reads the format from.
 * @returns the upload fields of a request body.
 * @throws StudioFailure when the file is over {@link UPLOAD_LIMIT_MB} or cannot be read.
 */
export async function upload(file: Blob, name: string): Promise<{ name: string; type: string; data: string }> {
  if (file.size > UPLOAD_LIMIT_MB * 1024 * 1024) throw new StudioFailure('tooLarge')
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => { resolve(reader.result as string) }
    reader.onerror = () => { reject(new StudioFailure('file')) }
    reader.readAsDataURL(file)
  })
  return { name, type: file.type.split(';', 1)[0] ?? '', data: url.slice(url.indexOf(',') + 1) }
}
