/** The Voice Library's audio files, kept in this browser's own storage and never uploaded. */

/** Kinds of use a voice is filed under, which are also the featured filters. */
export const USES = ['audiobooks', 'podcasts', 'education', 'marketing'] as const

/** How a voice may be described. */
export const GENDERS = ['female', 'male', 'unspecified'] as const

/** One saved voice. */
export interface Voice {
  id: string
  name: string
  use: (typeof USES)[number]
  gender: (typeof GENDERS)[number]
  favourite: boolean
  audio: Blob
}

/** Where voices are kept. */
export interface VoiceStore {
  load: () => Promise<Voice[]>
  put: (voice: Voice) => Promise<void>
  remove: (id: string) => Promise<void>
}

const DATABASE = 'harness-voices'
const TABLE = 'voices'

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => { resolve(request.result) }
    request.onerror = () => { reject(request.error ?? new Error('Voice storage failed.')) }
  })
}

async function using<T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1)
  opening.onupgradeneeded = () => { opening.result.createObjectStore(TABLE, { keyPath: 'id' }) }
  const database = await settled(opening)
  try {
    const transaction = database.transaction(TABLE, mode)
    const result = await settled(act(transaction.objectStore(TABLE)))
    // A write counts only once its transaction commits; a full disk fails it after the request succeeds.
    if (mode === 'readwrite') {
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => { resolve() }
        transaction.onabort = () => { reject(transaction.error ?? new Error('Voice storage failed.')) }
      })
    }
    return result
  } finally {
    database.close()
  }
}

/** The browser's IndexedDB; every call rejects where the browser offers no storage. */
export const browserVoices: VoiceStore = {
  load: () => using('readonly', table => table.getAll() as IDBRequest<Voice[]>),
  put: async (voice) => { await using('readwrite', table => table.put(voice)) },
  remove: async (id) => { await using('readwrite', table => table.delete(id)) },
}
