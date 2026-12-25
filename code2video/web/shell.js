/** The website: chat, Code2Video in a frame, and a page about the desktop app. */
const $ = (id) => document.getElementById(id)
const NOTE = $('chat-status').textContent
const messages = []
const welcome = $('welcome')

// ---------- Pages ----------

const PAGES = ['chat', 'video', 'desktop']
function show() {
  const page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'video'
  for (const id of PAGES) $(id).hidden = id !== page
  for (const link of document.querySelectorAll('.item')) {
    if (link.hash === `#${page}`) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (page === 'video') openVideo()
}
function openVideo(topic) {
  let frame = $('video').firstElementChild
  if (!frame) {
    frame = Object.assign(document.createElement('iframe'), {
      src: 'video.html',
      title: 'Code2Video',
      allow: 'autoplay; fullscreen',
    })
    $('video').append(frame)
    if (topic) frame.addEventListener('load', () => fill(frame, topic), { once: true })
  } else if (topic) fill(frame, topic)
}
function fill(frame, topic) {
  const box = frame.contentDocument.getElementById('topic')
  box.value = topic.slice(0, 1500)
  box.focus()
}
addEventListener('hashchange', show)

// ---------- Chat ----------

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}

/** Bold and code inside a line. Built as nodes, so a reply can never become page code. */
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part) => {
    if (/^\*\*.+\*\*$/.test(part)) return element('strong', { textContent: part.slice(2, -2) })
    if (/^`.+`$/.test(part)) return element('code', { textContent: part.slice(1, -1) })
    return part
  })
}
function markdown(text) {
  const out = []
  let list
  const parts = text.split(/```[\w-]*\n?([\s\S]*?)(?:```|$)/)
  parts.forEach((part, i) => {
    if (i % 2) return out.push(element('pre', {}, element('code', { textContent: part.trimEnd() })))
    for (const raw of part.split('\n')) {
      const line = raw.trim()
      const item = /^(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line)
      if (item) {
        const tag = item[1] ? 'OL' : 'UL'
        if (list?.tagName !== tag) out.push((list = element(tag, item[1] ? { start: Number(item[1]) } : {})))
        list.append(element('li', {}, ...inline(item[2])))
        continue
      }
      // A blank line does not end a list: models often leave one between items.
      if (!line) continue
      list = undefined
      const heading = /^#{1,6}\s+(.*)$/.exec(line)
      out.push(heading ? element('h3', {}, ...inline(heading[1])) : element('p', {}, ...inline(line)))
    }
    list = undefined
  })
  return out
}

function status(text = NOTE, bad = false) {
  $('chat-status').textContent = text
  $('chat-status').classList.toggle('bad', bad)
}
function add(el) {
  welcome.remove()
  $('thread').append(el)
  el.scrollIntoView({ block: 'end' })
  return el
}

let busy = false
async function send(text) {
  text = text.trim()
  if (!text || busy) return
  busy = $('send').disabled = true
  $('message').value = ''
  status()
  const mine = add(element('div', { className: 'you', textContent: text }))
  const reply = add(element('div', { className: 'reply thinking', textContent: 'Thinking…' }))
  try {
    // The server keeps nothing, so the recent conversation goes along with each message.
    const recent = [...messages.slice(-10), { role: 'user', content: text }]
    // Oldest exchanges go first when the conversation is near the server's size limit.
    while (recent.length > 2 && recent.reduce((n, m) => n + m.content.length, 0) > 15000) recent.splice(0, 2)
    const response = await fetch('api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: recent }),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error ?? 'Something went wrong. Try again.')
    messages.push({ role: 'user', content: text }, { role: 'assistant', content: body.reply.slice(0, 6000) })
    reply.className = 'reply'
    reply.replaceChildren(
      ...markdown(body.reply),
      element('button', {
        type: 'button',
        className: 'to-video',
        textContent: 'Make a video about this',
        onclick: () => {
          location.hash = 'video'
          openVideo(text)
        },
      }),
    )
    reply.scrollIntoView({ block: 'nearest' })
  } catch (error) {
    reply.remove()
    mine.remove()
    if (!$('thread').children.length) $('thread').append(welcome)
    $('message').value = text
    status(
      error instanceof TypeError ? 'The server could not be reached. Check your connection and try again.' : error.message,
      true,
    )
  } finally {
    busy = $('send').disabled = false
    $('message').focus()
  }
}
$('composer').addEventListener('submit', (event) => {
  event.preventDefault()
  send($('message').value)
})
$('message').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  send($('message').value)
})
$('starters').addEventListener('click', (event) => {
  if (event.target.matches('button')) send(event.target.textContent)
})

show()
