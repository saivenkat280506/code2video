/** JavaScript examples of the Sarvam requests the Studio pages send, shown beside each form. */

const BASE = 'https://api.sarvam.ai'

/** Documentation each page links to. */
export const REFERENCES = {
  speech: 'https://docs.sarvam.ai/api-reference/text-to-speech/convert',
  transcribe: 'https://docs.sarvam.ai/api-reference/speech-to-text/transcribe',
  translate: 'https://docs.sarvam.ai/api-reference/text/translate-text',
  documents: 'https://docs.sarvam.ai/api/api-guides-tutorials/document-intelligence/overview',
} as const

/**
 * Write the example of a JSON request.
 * @param path - API path.
 * @param body - the request fields.
 * @param reply - the field the example reads from the reply.
 * @returns the source text; the key is read from the environment.
 */
export function jsonExample(path: string, body: Record<string, unknown>, reply: string): string {
  return [
    `const response = await fetch('${BASE}${path}', {`,
    "  method: 'POST',",
    '  headers: {',
    "    'api-subscription-key': process.env.SARVAM_API_KEY,",
    "    'content-type': 'application/json',",
    '  },',
    `  body: JSON.stringify(${JSON.stringify(body, null, 2).replaceAll('\n', '\n  ')}),`,
    '})',
    `const { ${reply} } = await response.json()`,
  ].join('\n')
}

/**
 * Write the example of a file upload.
 * @param path - API path.
 * @param file - the example file name.
 * @param fields - the form fields beside the file.
 * @param reply - the field the example reads from the reply.
 * @returns the source text; the key is read from the environment.
 */
export function formExample(path: string, file: string, fields: Record<string, string>, reply: string): string {
  return [
    "import { openAsBlob } from 'node:fs'",
    '',
    'const form = new FormData()',
    `form.set('file', await openAsBlob('${file}'), '${file}')`,
    ...Object.entries(fields).map(([name, value]) => `form.set('${name}', '${value}')`),
    '',
    `const response = await fetch('${BASE}${path}', {`,
    "  method: 'POST',",
    "  headers: { 'api-subscription-key': process.env.SARVAM_API_KEY },",
    '  body: form,',
    '})',
    `const { ${reply} } = await response.json()`,
  ].join('\n')
}
