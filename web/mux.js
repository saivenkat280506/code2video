/**
 * Puts encoded pictures and sound into a file: MP4 with H.264 and AAC, or WebM with VP9 and Opus. No page here, so tests can use it.
 * Both take { fps, video, audio }. `video` is { width, height, description, colour, chunks } and `audio` is
 * { rate, channels, description, delay, seconds, chunks }. A chunk is { data, key, time } with its time in seconds.
 * `delay` is how many samples the encoder puts before the sound; a player is told to skip them.
 */

const text = (s) => new TextEncoder().encode(s)
const big = (n, size) => Uint8Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** (size - 1 - i)) % 256)
const u16 = (n) => big(n, 2)
const u32 = (n) => big(n, 4)
const sum = (list) => list.reduce((a, b) => a + b, 0)

function glue(parts) {
  const out = new Uint8Array(sum(parts.map((part) => part.length)))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** Pictures that depend on later ones would need a second clock. The encoders used here do not make them. */
function inOrder({ chunks }) {
  if (!chunks.length || !chunks[0].key || chunks.some((chunk, i) => i && chunk.time <= chunks[i - 1].time))
    throw new Error('The encoder returned the pictures out of order.')
}

// ---------- MP4 ----------

const box = (type, ...parts) => {
  const body = glue(parts)
  return glue([u32(body.length + 8), text(type), body])
}
/** A box that begins with a version and flags. */
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts)
const zeros = (n) => new Uint8Array(n)
const MATRIX = glue([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32))
/** Movie times are in milliseconds. */
const MOVIE = 1000
const AAC_FRAME = 1024

/** The numbers MP4 and WebM use for the colours a browser's encoder reports. */
const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 }
const TRANSFER = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13 }
const COLOUR_MATRIX = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 }
const colours = (space) => [PRIMARIES[space?.primaries] ?? 2, TRANSFER[space?.transfer] ?? 2, COLOUR_MATRIX[space?.matrix] ?? 2, space?.fullRange ? 1 : 0]

/** A length-prefixed part of the AAC settings. */
const descriptor = (tag, ...parts) => {
  const body = glue(parts)
  return glue([[tag, 0x80, 0x80, 0x80 | (body.length >> 7), body.length & 0x7f], body])
}

function track(id, kind, { scale, length, samples, entry, step, seconds, skip, runs, sync, width = 0, height = 0 }) {
  const sound = kind === 'soun'
  return box(
    'trak',
    full('tkhd', 3, zeros(8), u32(id), zeros(4), u32(Math.round(seconds * MOVIE)), zeros(12), u16(sound ? 0x100 : 0), zeros(2), MATRIX, u32(width * 65536), u32(height * 65536)),
    box('edts', full('elst', 0, u32(1), u32(Math.round(seconds * MOVIE)), u32(skip), u32(0x10000))),
    box(
      'mdia',
      full('mdhd', 0, zeros(8), u32(scale), u32(length), u16(0x55c4), zeros(2)),
      full('hdlr', 0, zeros(4), text(kind), zeros(12), text('Code2Video\0')),
      box(
        'minf',
        sound ? full('smhd', 0, zeros(4)) : full('vmhd', 1, zeros(8)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box(
          'stbl',
          full('stsd', 0, u32(1), entry),
          full('stts', 0, u32(1), u32(samples.length), u32(step)),
          ...(sync ? [full('stss', 0, u32(sync.length), ...sync.map(u32))] : []),
          full('stsc', 0, u32(runs.length), ...runs.flatMap(({ count }, i) => [u32(i + 1), u32(count), u32(1)])),
          full('stsz', 0, u32(0), u32(samples.length), ...samples.map(({ data }) => u32(data.length))),
          full('stco', 0, u32(runs.length), ...runs.map(({ at }) => u32(at))),
        ),
      ),
    ),
  )
}

/** The index comes first, so a phone can start to play before it has the whole file. */
export function mp4({ fps, video, audio }) {
  inOrder(video)
  const { width, height } = video
  const seconds = video.chunks.length / fps
  const picture = box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    u16(0xffff),
    box('avcC', video.description),
    ...(video.colour ? [box('colr', text('nclx'), ...colours(video.colour).slice(0, 3).map(u16), [colours(video.colour)[3] << 7])] : []),
  )
  const rate = Math.round((sum(audio.chunks.map(({ data }) => data.length)) * 8 * audio.rate) / (audio.chunks.length * AAC_FRAME))
  const voice = box(
    'mp4a',
    zeros(6),
    u16(1),
    zeros(8),
    u16(audio.channels),
    u16(16),
    zeros(4),
    u32(audio.rate * 65536),
    full(
      'esds',
      0,
      descriptor(3, u16(2), [0], descriptor(4, [0x40, 0x15], zeros(3), u32(rate), u32(rate), descriptor(5, audio.description)), descriptor(6, [2])),
    ),
  )
  // Pictures and sound take turns, one second at a time.
  const runs = { video: [], audio: [] },
    data = []
  let size = 0
  const put = (kind, chunks) => {
    if (!chunks.length) return
    runs[kind].push({ at: size, count: chunks.length })
    for (const chunk of chunks) {
      data.push(chunk.data)
      size += chunk.data.length
    }
  }
  const a = Math.ceil(audio.rate / AAC_FRAME)
  for (let s = 0; s * fps < video.chunks.length || s * a < audio.chunks.length; s++) {
    put('video', video.chunks.slice(s * fps, (s + 1) * fps))
    put('audio', audio.chunks.slice(s * a, (s + 1) * a))
  }
  const from = (list, start) => list.map(({ at, count }) => ({ at: at + start, count }))
  const index = (start) =>
    box(
      'moov',
      full('mvhd', 0, zeros(8), u32(MOVIE), u32(Math.round(seconds * MOVIE)), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(3)),
      track(1, 'vide', {
        scale: fps * 1000,
        step: 1000,
        length: video.chunks.length * 1000,
        samples: video.chunks,
        entry: picture,
        seconds,
        skip: 0,
        runs: from(runs.video, start),
        sync: video.chunks.flatMap(({ key }, i) => (key ? [i + 1] : [])),
        width,
        height,
      }),
      track(2, 'soun', {
        scale: audio.rate,
        step: AAC_FRAME,
        length: audio.chunks.length * AAC_FRAME,
        samples: audio.chunks,
        entry: voice,
        seconds: Math.min(audio.seconds, (audio.chunks.length * AAC_FRAME - audio.delay) / audio.rate),
        skip: audio.delay,
        runs: from(runs.audio, start),
      }),
    )
  const type = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'))
  // Where the data begins depends on the length of the index, which does not depend on where the data begins.
  const start = type.length + index(0).length + 8
  return glue([type, index(start), u32(size + 8), text('mdat'), ...data])
}

// ---------- WebM ----------

const id = (n) => big(n, n > 0xffffff ? 4 : n > 0xffff ? 3 : n > 0xff ? 2 : 1)
/** Sizes always take eight bytes, the first of which only says so. */
const tag = (name, ...parts) => {
  const body = glue(parts)
  return glue([id(name), [1], big(body.length, 7), body])
}
const float = (n) => {
  const out = new Uint8Array(8)
  new DataView(out.buffer).setFloat64(0, n)
  return out
}

export function webm({ fps, video, audio }) {
  inOrder(video)
  const [primaries, transfer, matrix, range] = colours(video.colour)
  const blocks = [
    ...video.chunks.map((chunk) => ({ ...chunk, track: 1 })),
    ...audio.chunks.map((chunk) => ({ ...chunk, track: 2, key: true })),
  ].sort((a, b) => a.time - b.time || a.track - b.track)
  const groups = []
  for (const block of blocks) {
    if (!groups.length || (block.track === 1 && block.key)) groups.push({ time: Math.round(block.time * 1000), blocks: [] })
    groups.at(-1).blocks.push(block)
  }
  const clusters = groups.map(({ time, blocks }) =>
    tag(
      0x1f43b675,
      tag(0xe7, u32(time)),
      ...blocks.map((b) => tag(0xa3, [0x80 | b.track], u16(Math.max(0, Math.round(b.time * 1000) - time)), [b.key ? 0x80 : 0], b.data)),
    ),
  )
  const info = tag(0x1549a966, tag(0x2ad7b1, u32(1e6)), tag(0x4489, float((video.chunks.length / fps) * 1000)), tag(0x4d80, text('Code2Video')), tag(0x5741, text('Code2Video')))
  const tracks = tag(
    0x1654ae6b,
    tag(
      0xae,
      tag(0xd7, [1]),
      tag(0x73c5, [1]),
      tag(0x83, [1]),
      tag(0x23e383, u32(1e9 / fps)),
      tag(0x86, text('V_VP9')),
      tag(0xe0, tag(0xb0, u16(video.width)), tag(0xba, u16(video.height)), tag(0x55b0, tag(0x55b1, [matrix]), tag(0x55b9, [range + 1]), tag(0x55ba, [transfer]), tag(0x55bb, [primaries]))),
    ),
    tag(
      0xae,
      tag(0xd7, [2]),
      tag(0x73c5, [2]),
      tag(0x83, [2]),
      tag(0x86, text('A_OPUS')),
      tag(0x63a2, audio.description),
      tag(0x56aa, u32(Math.round((audio.delay * 1e9) / audio.rate))),
      tag(0x56bb, u32(80e6)),
      tag(0xe1, tag(0xb5, float(audio.rate)), tag(0x9f, [audio.channels])),
    ),
  )
  const cues = (at) =>
    tag(
      0x1c53bb6b,
      ...groups.map(({ time }, i) => {
        const cue = tag(0xbb, tag(0xb3, u32(time)), tag(0xb7, tag(0xf7, [1]), tag(0xf1, u32(at))))
        at += clusters[i].length
        return cue
      }),
    )
  const before = info.length + tracks.length
  const head = tag(0x1a45dfa3, tag(0x4286, [1]), tag(0x42f7, [1]), tag(0x42f2, [4]), tag(0x42f3, [8]), tag(0x4282, text('webm')), tag(0x4287, [4]), tag(0x4285, [2]))
  return glue([head, tag(0x18538067, info, tracks, cues(before + cues(0).length), ...clusters)])
}
