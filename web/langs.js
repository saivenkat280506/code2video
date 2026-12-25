/** Languages a sample can be heard in, shared by the home page and the demos. */
const NAMES = {
  en: 'English', hi: 'हिन्दी', te: 'తెలుగు', ta: 'தமிழ்', kn: 'ಕನ್ನಡ', ml: 'മലയാളം',
  mr: 'मराठी', gu: 'ગુજરાતી', bn: 'বাংলা', pa: 'ਪੰਜਾਬੀ', od: 'ଓଡ଼ିଆ', or: 'ଓଡ଼ିଆ',
}

/** 'hi-IN' and 'hi' are the same language. */
export const short = (code) => String(code ?? '').split('-')[0]

/** The known languages of a sample, as short codes. Empty when the sample does not list them. */
export const languagesOf = (sample) =>
  Array.isArray(sample?.languages) ? [...new Set(sample.languages.map(short).filter((code) => Object.hasOwn(NAMES, code)))] : []

/** Whether a sample also has the expressive voice in a language. */
export const isExpressiveIn = (sample, code) => Array.isArray(sample?.expressive) && sample.expressive.includes(short(code))

/** One button per language, the current one pressed. */
export const languageButtons = (codes, current, choose) =>
  codes.map((code) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.lang = code === 'od' ? 'or' : code
    button.dataset.lang = code
    button.textContent = NAMES[code]
    button.setAttribute('aria-pressed', String(code === current))
    button.addEventListener('click', () => choose(code))
    return button
  })
