/**
 * One talk with the voice agent, on Sarvam's own SDK (web/vendor/sarvam-voice). Loaded when a talk starts.
 * It differs from the SDK in three ways: the link comes from our server, the microphone is the one the page already
 * asked for, and the end of the connection is always told.
 */
import { VoiceAgent } from '/vendor/sarvam-voice/modules/voice-agent.js'
import { BrowserAudioInterface } from '/vendor/sarvam-voice/interfaces/browser.js'

const RATE = 16000

class Sound extends BrowserAudioInterface {
  constructor(microphone) {
    super(RATE)
    this.microphone = microphone
  }
  async getMicStreamWithFallback() {
    return this.microphone
  }
  async start(heard) {
    await super.start(heard)
    if (!this.outputGainNode) return
    this.meter = this.playbackContext.createAnalyser()
    this.meter.fftSize = 512
    this.outputGainNode.connect(this.meter)
  }
  /** How loud the teacher is at this moment, 0 to 1. */
  loudness() {
    if (!this.meter || !this.playbackContext) return 0
    const wave = (this.wave ??= new Float32Array(512))
    this.meter.getFloatTimeDomainData(wave)
    return Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length)
  }
  /** Seconds of the teacher's voice that are still to be heard. */
  left() {
    return this.playbackContext ? Math.max(0, this.nextPlayTime - this.playbackContext.currentTime) : 0
  }
}

class Talk extends VoiceAgent {
  constructor({ link, gone, ...options }) {
    super(options)
    this.link = link
    this.gone = gone
  }
  async getSignedUrl() {
    return { signedUrl: this.modifySignedUrlString(this.addUserIdentifierParamsToString(this.link.url)), referenceId: this.link.reference_id }
  }
  async runWebSocketLoop(url) {
    await super.runWebSocketLoop(url).catch(() => (this.failed = true))
    this.gone(!this.failed && this.clean)
  }
}

/**
 * Connects at once. What happens is told to `on`: state(name), said(role, words), event(type), level(loudness of the
 * viewer), over() when the teacher ends the talk, and gone(clean) when the connection has closed.
 */
export function startTalk({ link, microphone, on }) {
  const sound = new Sound(microphone)
  const talk = new Talk({
    link,
    apiKey: '',
    config: {
      org_id: '', workspace_id: '', app_id: '',
      // A new name for each talk, so that talks cannot be put together to one person.
      user_identifier: `visitor-${crypto.randomUUID()}`,
      user_identifier_type: 'custom',
      interaction_type: 'call',
      input_sample_rate: RATE,
      output_sample_rate: RATE,
      initial_language_name: link.language,
    },
    audioInterface: sound,
    audioLevelCallback: ({ direction, rms }) => direction === 'input' && on.level(rms),
    stateCallback: (state) => on.state(state),
    transcriptCallback: ({ role, content }) => on.said(role, content),
    eventCallback: ({ type }) => on.event(type),
    endCallback: () => on.over(),
    telemetryCallback: ({ name, properties }) => {
      if (name === 'ws_disconnected') talk.clean = properties.wasClean
    },
    gone: on.gone,
  })
  talk.start().catch(() => on.gone(false))
  return {
    loudness: () => sound.loudness(),
    left: () => sound.left() + talk.audioQueue.length * 0.05,
    mute: (off) => (off ? talk.mute() : talk.unmute()),
    /** The connection first: the SDK closes it only after the sound, and a hidden page may not get that far. */
    stop() {
      talk.ws?.close()
      return talk.stop().catch(() => {})
    },
  }
}
