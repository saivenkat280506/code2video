/**
 * Runs inside a scene's sandboxed frame while a video file is being made, after stage.js. The page sends the time
 * first and then asks for the picture; this file answers with the drawn page as text. Only the page turns that text
 * into pixels, so the frame needs no permission it does not already have. A classic script, like stage.js.
 */
;(() => {
  const NAME = /^[A-Za-z_][\w.:-]*$/
  // XML allows no control characters, and refuses the whole picture over one of them.
  const clean = (text) => text.replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
  /** What HTML forgives and XML does not: elements and attributes with broken names, and comments with -- in them. */
  function tidy() {
    for (const script of document.body.querySelectorAll('script')) script.remove()
    for (const el of document.body.querySelectorAll('*')) {
      if (!NAME.test(el.localName) || el.localName.includes(':')) {
        el.replaceWith(...el.childNodes)
        continue
      }
      for (const { name } of [...el.attributes]) if (!NAME.test(name) || (name.includes(':') && !/^(xlink|xml|xmlns):/.test(name))) el.removeAttribute(name)
    }
    const notes = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT),
      found = []
    while (notes.nextNode()) found.push(notes.currentNode)
    for (const note of found) note.remove()
  }
  const send = (message) => window.parent.postMessage({ code2video: true, ...message }, '*')
  const writer = new XMLSerializer()
  let tidied = false
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return
    if (event.data?.type === 'styles')
      send({
        type: 'styles',
        id: event.data.id,
        styles: [...document.head.querySelectorAll('style')].map((style) => clean(style.textContent)),
        lang: document.documentElement.lang,
      })
    if (event.data?.type === 'picture') {
      if (!tidied) tidy()
      tidied = true
      send({ type: 'picture', id: event.data.id, body: clean(writer.serializeToString(document.body)) })
    }
  })
})()
