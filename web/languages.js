/** What the page needs to know about each language: its short HTML name, its own name for itself and its letters. Anek (SIL Open Font License) covers them all. */
const RUPEE = ['anek-latin-ext', 'U+20B9']
const LATIN = ['anek-latin', 'U+0-FF,U+2000-206F,U+2212']
export const LANGUAGES = {
  'en-IN': { lang: 'en', name: 'English', own: 'English', fonts: [LATIN, RUPEE] },
  'hi-IN': { lang: 'hi', name: 'Hindi', own: 'हिन्दी', fonts: [LATIN, ['anek-devanagari', 'U+900-97F,U+200C-200D,U+20B9,U+25CC']] },
  'te-IN': { lang: 'te', name: 'Telugu', own: 'తెలుగు', fonts: [LATIN, RUPEE, ['anek-telugu', 'U+964-965,U+C00-C7F,U+200C-200D,U+25CC']] },
  'ta-IN': { lang: 'ta', name: 'Tamil', own: 'தமிழ்', fonts: [LATIN, ['anek-tamil', 'U+964-965,U+B82-BFA,U+200C-200D,U+20B9,U+25CC']] },
  'kn-IN': { lang: 'kn', name: 'Kannada', own: 'ಕನ್ನಡ', fonts: [LATIN, ['anek-kannada', 'U+964-965,U+C80-CF3,U+200C-200D,U+20B9,U+25CC']] },
  'ml-IN': { lang: 'ml', name: 'Malayalam', own: 'മലയാളം', fonts: [LATIN, ['anek-malayalam', 'U+964-965,U+D00-D7F,U+200C-200D,U+20B9,U+25CC']] },
  'mr-IN': { lang: 'mr', name: 'Marathi', own: 'मराठी', fonts: [LATIN, ['anek-devanagari', 'U+900-97F,U+200C-200D,U+20B9,U+25CC']] },
  'gu-IN': { lang: 'gu', name: 'Gujarati', own: 'ગુજરાતી', fonts: [LATIN, ['anek-gujarati', 'U+964-965,U+A80-AFF,U+200C-200D,U+20B9,U+25CC']] },
  'bn-IN': { lang: 'bn', name: 'Bengali', own: 'বাংলা', fonts: [LATIN, ['anek-bangla', 'U+964-965,U+980-9FE,U+200C-200D,U+20B9,U+25CC']] },
  'pa-IN': { lang: 'pa', name: 'Punjabi', own: 'ਪੰਜਾਬੀ', fonts: [LATIN, ['anek-gurmukhi', 'U+964-965,U+A01-A76,U+200C-200D,U+20B9,U+25CC,U+262C']] },
  // od-IN is Sarvam's code; the language's name in HTML is "or".
  'od-IN': { lang: 'or', name: 'Odia', own: 'ଓଡ଼ିଆ', fonts: [LATIN, ['anek-odia', 'U+964-965,U+B01-B77,U+200C-200D,U+20B9,U+25CC']] },
}

/** Sarvam's code for a short one, such as te-IN for te. */
export const codeOf = (short) => Object.keys(LANGUAGES).find((code) => LANGUAGES[code].lang === short)

const files = new Map()
function dataUrl(file, load) {
  if (!files.has(file))
    files.set(
      file,
      load(file)
        .then((blob) => new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(`data:font/woff2;base64,${String(reader.result).split(',')[1]}`)
          reader.onerror = reject
          reader.readAsDataURL(blob)
        }))
        .catch(() => {
          files.delete(file)
        }),
    )
  return files.get(file)
}
/** Font rules for a scene's frame, which has no network. A font that fails to load leaves the device's own. */
export async function fontCss(language, load) {
  const fonts = LANGUAGES[language]?.fonts ?? []
  const rules = await Promise.all(
    fonts.map(async ([file, range]) => {
      const url = await dataUrl(file, load)
      return url && `@font-face{font-family:Anek;src:url(${url}) format('woff2');font-weight:100 800;unicode-range:${range}}`
    }),
  )
  return rules.filter(Boolean).join('')
}
