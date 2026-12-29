/**
 * The sidebar of every page, in one place. A page loads this as a plain script first in <body>, so it is there
 * before the first paint. A page inside a frame, or inside the Sarvam Harness app, has no sidebar of its own.
 */
;(() => {
  const root = document.documentElement
  if (parent !== window || globalThis.code2videoHost || root.classList.contains('hero')) return

  const ICONS = {
    make: '<path d="M12 3.5c.7 4.6 3.4 7.3 8 8-4.6.7-7.3 3.4-8 8-.7-4.6-3.4-7.3-8-8 4.6-.7 7.3-3.4 8-8Z"/>',
    home: '<path d="M4 10.8 12 4l8 6.8V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM9.5 20.5V14h5v6.5"/>',
    demos: '<rect x="3.5" y="5" width="17" height="14" rx="3.5"/><path d="m10.3 9.3 4.4 2.7-4.4 2.7z"/>',
    play: '<path d="M9.5 4.5v9.2M9.5 7a2 2 0 0 1 4 0v4.2l4.2.9a2 2 0 0 1 1.6 2.2l-.5 3.4a3 3 0 0 1-3 2.6h-3.4a3 3 0 0 1-2.4-1.2L5.5 13.5a1.5 1.5 0 0 1 2.3-1.8l1.7 1.7"/>',
    duet: '<path d="M4 5.5h7.5A1.5 1.5 0 0 1 13 7v4a1.5 1.5 0 0 1-1.5 1.5H8L5 15v-2.5H4A1.5 1.5 0 0 1 2.5 11V7A1.5 1.5 0 0 1 4 5.5ZM16 9.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-1V19l-3-2.5h-3.5A1.5 1.5 0 0 1 11 15"/>',
    voice: '<path d="M4 10v4M8 6.5v11M12 3.5v17M16 7.5v9M20 10v4"/>',
    waves: '<path d="M3 8.5c3-3 6-3 9 0s6 3 9 0M3 15.5c3-3 6-3 9 0s6 3 9 0"/>',
    cube: '<path d="m12 3.5 7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.5 7.7 12 12l7.5-4.3M12 12v8.5"/>',
    how: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.3v4.7M12 8v.1"/>',
    source: '<circle cx="6.5" cy="6" r="2.3"/><circle cx="6.5" cy="18" r="2.3"/><circle cx="17.5" cy="8.5" r="2.3"/><path d="M6.5 8.3v7.4M17.5 10.8c0 3.2-4.5 3.2-9.5 5"/>',
    fold: '<rect x="3.5" y="4.5" width="17" height="15" rx="4"/><path d="M9.5 4.5v15"/>',
    menu: '<path d="M4 8h16M4 16h16"/>',
  }
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`
  // "How it works" is a part of the home page, so it is never the current page.
  const GROUPS = [
    ['', [['/', 'home', 'Home'], ['/demo', 'demos', 'Demos'], ['/play', 'play', 'Playable video'], ['/duet', 'duet', 'Two voices']]],
    ['Labs', [['/voices', 'voice', 'Voice Lab'], ['/simulations', 'waves', 'Simulations'], ['/showcase', 'cube', '3D showcase']]],
    ['About', [['/#how', 'how', 'How it works'], ['https://github.com/saivenkat280506/code2video', 'source', 'GitHub']]],
  ]
  const here = location.pathname.replace(/(\/index)?\.html$/, '').replace(/(.)\/$/, '$1') || '/'
  const current = (href) => (href === here ? ' aria-current="page"' : '')
  const row = ([href, name, label]) => `<li><a href="${href}"${current(href)}>${icon(name)}<span>${label}</span></a></li>`

  // Every word here is written above, so nothing from outside gets into the markup.
  const shell = document.createElement('header')
  shell.className = 'site-shell'
  shell.innerHTML = `
    <div class="site-head">
      <a class="site-brand" href="/" aria-label="Code2Video home"><img src="/images/flower.svg" alt="" width="25" height="25"><span class="site-word">Code2Video</span></a>
      <button class="site-fold" type="button">${icon('fold')}</button>
    </div>
    <a class="site-make" href="/video.html"${current('/video')}>${icon('make')}<span>Make a video</span></a>
    <button class="site-menu" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-drawer">${icon('menu')}</button>
    <div class="site-drawer" id="site-drawer">
      <nav aria-label="Main">${GROUPS.map(([title, rows]) => `${title && `<p>${title}</p>`}<ul>${rows.map(row).join('')}</ul>`).join('')}</nav>
      <div class="site-foot"><p><b>Made on Sarvam's platform</b></p><p>By a student in India. Not an official Sarvam product.</p></div>
    </div>`
  const skip = Object.assign(document.createElement('a'), { className: 'site-skip', href: '#', textContent: 'Skip to content' })
  skip.addEventListener('click', (event) => {
    event.preventDefault()
    const main = document.querySelector('main')
    main.tabIndex = -1
    main.focus()
  })
  document.body.prepend(skip, shell)

  // The footer of every page, in one place. It goes after the page's main part, once that part is there.
  const footer = document.createElement('footer')
  footer.className = 'site-footer'
  footer.innerHTML = `
    <div class="site-footer-inner">
      <div class="site-footer-top">
        <div class="site-footer-brand">
          <a class="site-footer-logo" href="/" aria-label="Code2Video home"><img src="/images/flower.svg" alt="" width="30" height="30"><span>Code2Video</span></a>
          <p class="site-footer-tagline">Type a topic. Get a video. In your language.</p>
          <p class="site-footer-note">Made in India by a student for the Sarvam Year-End Hackathon. Not an official Sarvam product.</p>
          <div class="site-footer-social">
            <a href="https://github.com/saivenkat280506/code2video" aria-label="GitHub" title="GitHub" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12c0 5.303 3.438 9.8 8.205 11.385c.6.113.82-.258.82-.577c0-.285-.01-1.04-.015-2.04c-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729c1.205.084 1.838 1.236 1.838 1.236c1.07 1.835 2.809 1.305 3.495.998c.108-.776.417-1.305.76-1.605c-2.665-.3-5.466-1.332-5.466-5.93c0-1.31.465-2.38 1.235-3.22c-.135-.303-.54-1.523.105-3.176c0 0 1.005-.322 3.3 1.23c.96-.267 1.98-.399 3-.405c1.02.006 2.04.138 3 .405c2.28-1.552 3.285-1.23 3.285-1.23c.645 1.653.24 2.873.12 3.176c.765.84 1.23 1.91 1.23 3.22c0 4.61-2.805 5.625-5.475 5.92c.42.36.81 1.096.81 2.22c0 1.606-.015 2.896-.015 3.286c0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg></a>
            <a href="/demo" aria-label="Demos" title="Demos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-2 6.2 6 3.8-6 3.8V8.2Z"/></svg></a>
          </div>
        </div>
        <nav class="site-footer-cols" aria-label="Footer">
          <div>
            <h3>Explore</h3>
            <ul>
              <li><a href="/">Home</a></li>
              <li><a href="/demo">Demos</a></li>
              <li><a href="/play">Playable video</a></li>
              <li><a href="/duet">Two voices</a></li>
            </ul>
          </div>
          <div>
            <h3>Labs</h3>
            <ul>
              <li><a href="/voices">Voice Lab</a></li>
              <li><a href="/simulations">Simulations</a></li>
              <li><a href="/showcase">3D showcase</a></li>
            </ul>
          </div>
          <div>
            <h3>Make</h3>
            <ul>
              <li><a href="/video.html">Make a video</a></li>
              <li><a href="/#how">How it works</a></li>
              <li><a href="/video.html?sample=bees&amp;lesson=1">Lesson pack</a></li>
              <li><a href="/video.html?sample=bees&amp;presenter=mithu">Presenters</a></li>
            </ul>
          </div>
          <div>
            <h3>Project</h3>
            <ul>
              <li><a href="https://github.com/saivenkat280506/code2video">GitHub</a></li>
              <li><a href="/harness.html">Sarvam Harness, built before the hackathon</a></li>
              <li><a href="https://www.sarvam.ai" target="_blank" rel="noopener noreferrer">Sarvam AI</a></li>
            </ul>
          </div>
        </nav>
      </div>
      <div class="site-footer-bottom">
        <p>© 2026 Code2Video. A student project for the Sarvam Year-End Hackathon.</p>
        <p>Not an official Sarvam product. Sarvam's name belongs to Sarvam AI.</p>
      </div>
    </div>
    <div class="site-footer-mark" aria-hidden="true">Code2Video</div>`
  const placeFooter = () => {
    const main = document.querySelector('main')
    if (main) main.after(footer)
    else document.body.append(footer)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', placeFooter)
  else placeFooter()

  // ---------- Folded to icons: by choice, or while the window is not wide ----------

  const KEY = 'code2video-sidebar'
  const fold = shell.querySelector('.site-fold')
  const wide = matchMedia('(min-width: 1200px)')
  let choice
  try {
    choice = localStorage.getItem(KEY)
  } catch {
    // Without storage the choice lasts for this page only.
  }
  function layOut() {
    // The home page is all picture, so there it starts folded.
    const rail = choice ? choice === 'rail' : !wide.matches || here === '/'
    root.classList.toggle('site-rail', rail)
    fold.setAttribute('aria-expanded', String(!rail))
    fold.setAttribute('aria-label', 'Sidebar labels')
    fold.title = rail ? 'Open the sidebar' : 'Fold the sidebar'
    for (const link of shell.querySelectorAll('li a, .site-make')) link.title = rail ? link.textContent : ''
  }
  fold.addEventListener('click', () => {
    choice = root.classList.contains('site-rail') ? 'full' : 'rail'
    try {
      localStorage.setItem(KEY, choice)
    } catch {
      // As above.
    }
    layOut()
  })
  wide.addEventListener('change', layOut)
  layOut()
  root.classList.add('site')

  // ---------- The menu of a narrow window ----------

  const menu = shell.querySelector('.site-menu')
  const isOpen = () => shell.classList.contains('site-open')
  function open(on) {
    shell.classList.toggle('site-open', on)
    menu.setAttribute('aria-expanded', String(on))
  }
  menu.addEventListener('click', () => open(!isOpen()))
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return
    open(false)
    menu.focus()
  })
  document.addEventListener('pointerdown', (event) => isOpen() && !shell.contains(event.target) && open(false))
  shell.addEventListener('focusout', (event) => event.relatedTarget && !shell.contains(event.relatedTarget) && open(false))
  shell.addEventListener('click', (event) => event.target.closest('li a') && open(false))
})()
