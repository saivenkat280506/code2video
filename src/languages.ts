import type { Language } from './types.ts'

/**
 * Every language Bulbul v4 Flash speaks. `script` finds letters of the language, which is how a reply in the wrong
 * language is caught; `strangers` finds everyday words of a neighbour that shares the script.
 * Speaker ids are from Sarvam's voice list. Odia's ids say "or" while its language code is od-IN.
 * `performer` is the storyteller of the expressive voice. Not every speaker works there, so Malayalam and Odia borrow one.
 */
export const LANGUAGES: Record<
  Language,
  { name: string; speaker: string; performer: string; script: RegExp; strangers?: RegExp; style: string }
> = {
  'en-IN': {
    name: 'simple Indian English',
    speaker: 'simran_en_conversation',
    performer: 'chandrika_en_stories',
    script: /[a-z]/gi,
    style: 'Use short, plain words that a school student in India would use. Write rupees in narration, never the ₹ sign.',
  },
  'hi-IN': {
    name: 'Hindi, in Devanagari script',
    speaker: 'ishita_hi_social',
    performer: 'roopa_hi_narration',
    script: /[\u0900-\u097f]/g,
    strangers: /(?<!\p{L}|\p{M})(आहे|आहेत|आणि|नाही|होते)(?!\p{L}|\p{M})/gu,
    style:
      'Write the way people talk every day in simple Hindi. Common English words are fine. No Sanskrit-heavy or translated-sounding words. Write रुपये in narration, never the ₹ sign.',
  },
  'te-IN': {
    name: 'Telugu, in Telugu script',
    speaker: 'kavitha_te_conversation',
    performer: 'kavitha_te_narration',
    script: /[\u0c00-\u0c7f]/g,
    style:
      'Write the way people in Andhra Pradesh and Telangana talk every day, without strong dialect. Common English words are fine. No bookish or translated-sounding words: రూపాయలు (never the ₹ sign in narration), పాయింట్, నుంచి, వడ్డీ మీద వడ్డీ rather than చక్రవడ్డీ.',
  },
  'ta-IN': {
    name: 'Tamil, in Tamil script',
    speaker: 'gokul_ta_narration',
    performer: 'gokul_ta_narration',
    script: /[\u0b80-\u0bff]/g,
    style:
      'Write simple spoken-style Tamil that any Tamil speaker follows at once, without strong dialect and without literary (செந்தமிழ்) forms. Common English words are fine. Write ரூபாய் in narration, never the ₹ sign.',
  },
  'kn-IN': {
    name: 'Kannada, in Kannada script',
    speaker: 'chaitra_kn_narration',
    performer: 'suchitra_kn_narration',
    script: /[\u0c80-\u0cff]/g,
    style:
      'Write simple everyday Kannada, as people in Karnataka talk, without strong dialect or bookish words. Common English words are fine. Write ರೂಪಾಯಿ in narration, never the ₹ sign.',
  },
  'ml-IN': {
    name: 'Malayalam, in Malayalam script',
    speaker: 'anagha_ml_companion',
    performer: 'simran_en_conversation',
    script: /[\u0d00-\u0d7f]/g,
    style:
      'Write simple everyday Malayalam, as people in Kerala talk, without strong dialect or bookish words. Common English words are fine. Write രൂപ in narration, never the ₹ sign.',
  },
  'mr-IN': {
    name: 'Marathi (not Hindi), in Devanagari script',
    speaker: 'neha_mr_narration',
    performer: 'mrunal_mr_narration',
    script: /[\u0900-\u097f]/g,
    strangers: /(?<!\p{L}|\p{M})(है|हैं|और|में|नहीं|था|थे)(?!\p{L}|\p{M})/gu,
    style:
      'Write simple everyday Marathi with Marathi grammar (आहे, आणि, नाही), never Hindi. Common English words are fine. No bookish words. Write रुपये in narration, never the ₹ sign.',
  },
  'gu-IN': {
    name: 'Gujarati, in Gujarati script',
    speaker: 'pooja_gu_conversational',
    performer: 'pooja_gu_conversational',
    script: /[\u0a80-\u0aff]/g,
    style:
      'Write simple everyday Gujarati, as people talk at home. Common English words are fine. No bookish words. Write રૂપિયા in narration, never the ₹ sign.',
  },
  'bn-IN': {
    name: 'Bengali, in Bengali script',
    speaker: 'roopa_bn_conversational',
    performer: 'roopa_bn_conversational',
    script: /[\u0980-\u09ff]/g,
    style:
      'Write simple everyday Bengali in the standard spoken form (চলিত ভাষা), as people in West Bengal talk. Common English words are fine. No bookish words. Write টাকা in narration, never the ₹ sign.',
  },
  'pa-IN': {
    name: 'Punjabi, in Gurmukhi script',
    speaker: 'harpreet_pa_narration',
    performer: 'harpreet_pa_narration',
    script: /[\u0a00-\u0a7f]/g,
    style:
      'Write simple everyday Punjabi, as people in Punjab talk. Common English words are fine. No bookish words. Write ਰੁਪਏ in narration, never the ₹ sign.',
  },
  'od-IN': {
    name: 'Odia, in Odia script',
    speaker: 'debasish_or_narration',
    performer: 'roopa_hi_narration',
    script: /[\u0b00-\u0b7f]/g,
    style:
      'Write simple everyday Odia, as people in Odisha talk. Common English words are fine. No bookish words. Write ଟଙ୍କା in narration, never the ₹ sign.',
  },
}

export const LANGUAGE_CODES = Object.keys(LANGUAGES) as Language[]
export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && Object.hasOwn(LANGUAGES, value)
export const LANGUAGE_ERROR = `language must be one of ${LANGUAGE_CODES.join(', ')}.`
