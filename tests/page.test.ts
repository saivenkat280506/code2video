import assert from 'node:assert/strict'
import { access, readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { ART_STYLES } from '../src/looks.ts'

const web = new URL('../web/', import.meta.url)

test('the video page has one stylesheet, in place before anything is drawn', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((x) => x[1])
  assert.deepEqual(sheets, ['style.css'])
  assert.ok(html.indexOf('style.css') < html.indexOf('<body'))
  await assert.rejects(access(new URL('embedded.css', web)))
  // A class added by app.js would restyle a page the viewer has already seen.
  assert.doesNotMatch(await readFile(new URL('app.js', web), 'utf8'), /document\.body\.classList\.add/)
})
test('a normal sample link opens once with its language and voice', async () => {
  const app = await readFile(new URL('app.js', web), 'utf8')
  assert.match(app, /params\.get\('sample'\)[\s\S]{0,180}params\.get\('lesson'\) !== '1'\)[\s\S]{0,100}playSample\(sample, params\.get\('lang'\), params\.get\('voice'\)\)/)
  assert.match(app, /playSample\(sample, params\.get\('lang'\), params\.get\('voice'\)\)\.then\(/)
})
test('opening a sample keeps the video in view when the sample list arrives', async () => {
  const app = await readFile(new URL('app.js', web), 'utf8')
  assert.match(app, /const openingSample = !!sample[\s\S]*?if \(openingSample\) \$\('samples'\)\.hidden = true/)
  assert.match(app, /\$\('samples'\)\.hidden = openingSample \|\| !list\.length/)
})
test('a failed sample index load is forgotten for the next attempt', async () => {
  const app = await readFile(new URL('app.js', web), 'utf8')
  assert.match(app, /const samples = \(\) => \(list \?\?= fetch\('samples\/index\.json'\)[\s\S]*?list = undefined[\s\S]*?return \[\]/)
  assert.match(app, /if \(!r\.ok\) throw new Error\('The sample list could not be loaded\.'/)
})
test('the player script checks HTTP errors, retries a failed load, and download calls the loader', async () => {
  const app = await readFile(new URL('app.js', web), 'utf8')
  const download = await readFile(new URL('download.js', web), 'utf8')
  assert.match(app, /if \(!r\.ok\) throw new Error\('The player script could not be loaded\. Please try again\.'\)/)
  assert.match(app, /stageScriptPromise = undefined/)
  assert.match(download, /typeof stageScript === 'function' \? await stageScript\(\) : await stageScript/)
})
test('copy link results are announced and a new click replaces the old timer', async () => {
  const demo = await readFile(new URL('demo.js', web), 'utf8')
  assert.match(demo, /button\.setAttribute\('aria-label', text\)/)
  assert.match(demo, /clearTimeout\(copyTimers\.get\(button\)\)/)
  assert.match(demo, /button\.setAttribute\('aria-label', `Copy share link for \$\{sample\.title\}`\)/)
})
test('a picture behind the heading is serious enough to reject a scene', async () => {
  const app = await readFile(new URL('app.js', web), 'utf8'),
    stage = await readFile(new URL('stage.js', web), 'utf8')
  const serious = new RegExp(app.match(/const serious = .*?\/(.+)\/\.test/)![1])
  const message = stage.match(/'(the picture runs behind the heading[^']*)'/)![1]
  assert.match(message, serious)
})
test('labels are moved inside before their lines are aimed, and a growing label is not too small', async () => {
  const stage = await readFile(new URL('stage.js', web), 'utf8')
  assert.match(stage, /seek\(about\.length\)\s+fence\(\)\s+aim\(\)/)
  assert.match(stage, /size < 22 && \(t === times\.at\(-1\) \|\| !line\.block\.matches\('\.tag'\)\)/)
})
test('the look choices are the ones the server knows', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  const styles = [...html.matchAll(/name="style" value="([a-z]*)"/g)].map((x) => x[1])
  assert.deepEqual(styles, ['', ...Object.keys(ART_STYLES)])
})
test('the voice choice is closed until the server says that it has both', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  assert.match(html, /<fieldset [^>]*data-when-expressive hidden disabled>/)
  assert.deepEqual([...html.matchAll(/name="voice" value="([a-z]*)"/g)].map((x) => x[1]), ['natural', 'expressive'])
})
test('teach it back sits above lesson pack and only loads on the interactive video page', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  const app = await readFile(new URL('app.js', web), 'utf8')
  const teachIndex = html.indexOf('<section id="teach"')
  const lessonIndex = html.indexOf('<section id="lesson"')
  assert.ok(teachIndex !== -1 && lessonIndex !== -1 && teachIndex < lessonIndex)
  assert.match(html, /<section id="teach" hidden/)
  assert.match(html, /<textarea id="teach-answer"[^>]*minlength="15"[^>]*maxlength="1500"/)
  assert.match(app, /if \(!demoMode && !hero && !filmed && !host\)\s*import\('\.\/teach\.js'\)/)
})
test('a quiet line under the title has a button that jumps to Teach it back', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  const teach = await readFile(new URL('teach.js', web), 'utf8')
  const note = html.indexOf('id="new-update"')
  assert.ok(note > html.indexOf('id="title-row"') && note < html.indexOf('<section id="teach"'))
  assert.match(html, /<section id="new-update"[^>]*hidden[^>]*>\s*<h2 id="new-update-title"[^>]*>[^<]+<\/h2>\s*<button id="new-update-go"[^>]*>Teach it back<\/button>/)
  assert.match(teach, /updateLabel\.hidden = !available/)
  assert.match(teach, /updateGo\.addEventListener\('click'/)
  assert.match(teach, /target\.scrollIntoView\(/)
})
test('teach.js writes only textContent, uses dictate, tracks retries, and drops stale replies', async () => {
  const teach = await readFile(new URL('teach.js', web), 'utf8')
  assert.doesNotMatch(teach, /innerHTML|insertAdjacentHTML/)
  assert.match(teach, /import \{ dictate, stopRecording \} from '\.\/inputs\.js'/)
  assert.match(teach, /const dictatePost = async/)
  assert.match(teach, /if \(mine !== generation\) return/)
  assert.match(teach, /First try: \$\{firstScore\} of \$\{shown\.length\}\. Now: \$\{latest\} of \$\{shown\.length\}\./)
  assert.match(teach, /watch\(index\)/)
})
test('the home page has a visible label above the hero language buttons', async () => {
  const html = await readFile(new URL('index.html', web), 'utf8')
  const home = await readFile(new URL('home.js', web), 'utf8')
  assert.match(html, /<p id="hero-languages-label"[^>]*>Change the language while it plays<\/p>\s*<div id="hero-languages"[^>]*aria-labelledby="hero-languages-label"/)
  assert.match(home, /\$\('hero-language-box'\)\.hidden = false/)
})
test('the home picture can be pulled back to show the code that is running, by hand or by keyboard', async () => {
  const html = await readFile(new URL('index.html', web), 'utf8')
  const home = await readFile(new URL('home.js', web), 'utf8')
  const app = await readFile(new URL('app.js', web), 'utf8')
  assert.match(html, /<input id="xray-cut"[^>]*type="range"[^>]*aria-label="[^"]+"/)
  // The code comes from the player, at the picture's own time, so it is right in every language.
  assert.match(app, /code2video: 'state', added: scene\.added \?\? \[\], code: scene\.code\.animation, scene: video\.scenes\.indexOf\(scene\), at: pictureTime\(scene, local\)/)
})
test('what is new is a list of days, newest first, and each day has links with words', async () => {
  const html = await readFile(new URL('index.html', web), 'utf8')
  const news = html.slice(html.indexOf('<section class="news"'), html.indexOf('</section>', html.indexOf('<section class="news"')))
  const days = [...news.matchAll(/<li class="news-day">\s*<h3><time datetime="([\d-]+)">[\s\S]*?<\/h3>([\s\S]*?)<\/ul>/g)]
  assert.ok(days.length >= 4)
  assert.deepEqual(days.map((day) => day[1]), days.map((day) => day[1]).sort().reverse())
  for (const [, day, list] of days) assert.ok([...list.matchAll(/<li><a href="[^"]+">(?:<strong>)?[^<]+/g)].length >= 2, day)
})
test('how it works shows what the steps really made, with a mistake that was caught', async () => {
  const html = await readFile(new URL('index.html', web), 'utf8')
  const making = await readFile(new URL('making.js', web), 'utf8')
  const steps = [...html.matchAll(/data-step="(\w+)"/g)].map((m) => m[1])
  assert.equal(steps.length, 7)
  for (const step of steps) assert.match(making, new RegExp(`async ${step}\\(film\\)`))
  const bees = JSON.parse(await readFile(new URL('samples/bees.json', web), 'utf8'))
  const { log } = bees.scenes[1]
  assert.ok(log.length > 1 && /no problems found/.test(log.at(-1)) && !/no problems found/.test(log[0]))
  assert.ok(bees.board.checks.length)
  // It moves by itself, so it can be stopped.
  assert.match(html, /id="making-auto"[^>]*>Pause</)
})
test('every page but the home page has a world of its own, that ends at a part it has', async () => {
  const looks = await readFile(new URL('world.js', web), 'utf8')
  const patterns = await readFile(new URL('world.css', web), 'utf8')
  for (const name of ['video.html', 'demo/index.html', 'play/index.html', 'voices/index.html', 'simulations/index.html', 'showcase/index.html']) {
    const html = await readFile(new URL(name, web), 'utf8')
    const [, look, end] = html.match(/<body class="[^"]*worlded[^"]*" data-world="(\w+)" data-world-end="([^"]+)">/) ?? []
    assert.ok(look, name)
    assert.match(looks, new RegExp(`^  ${look}: \\{ bg:`, 'm'))
    assert.ok(patterns.includes(`[data-pattern="${look}"]`), look)
    const last = end.split(' ').at(-1)!
    assert.match(html, last[0] === '#' ? new RegExp(`id="${last.slice(1)}"`) : new RegExp(`class="[^"]*\\b${last.slice(1)}\\b`), name)
    assert.match(html, /<div class="world-bg" aria-hidden="true"><\/div>/)
  }
})
test('every page has the one shell, before anything else in its body, and no menu of its own', async () => {
  for (const name of ['index.html', 'video.html', '404.html', 'harness.html', 'demo/index.html', 'play/index.html', 'duet/index.html', 'voices/index.html', 'simulations/index.html', 'showcase/index.html']) {
    const html = await readFile(new URL(name, web), 'utf8')
    assert.match(html, /<body[^>]*>\s*<script src="\/?site-shell\.js"><\/script>/, name)
    assert.doesNotMatch(html, /class="topbar"/, name)
    if (name !== 'video.html') assert.match(html, /<link rel="stylesheet" href="\/?site\.css">/, name)
  }
  assert.match(await readFile(new URL('style.css', web), 'utf8'), /^@import url\('site\.css'\);/)
  // Players in a frame, and the harness app, have no sidebar.
  assert.match(await readFile(new URL('site-shell.js', web), 'utf8'), /if \(parent !== window \|\| globalThis\.code2videoHost/)
})
test('the topic box of the home page opens the maker with the same languages and looks, and starts nothing', async () => {
  const home = await readFile(new URL('index.html', web), 'utf8')
  const maker = await readFile(new URL('video.html', web), 'utf8')
  const app = await readFile(new URL('app.js', web), 'utf8')
  assert.match(home, /<form class="tray" action="\/video\.html" method="get"/)
  const options = (name: string) => [...home.match(new RegExp(`<select name="${name}">(.+?)</select>`))![1].matchAll(/value="([^"]*)"/g)].map((x) => x[1])
  for (const name of ['language', 'style']) assert.deepEqual(options(name), [...maker.matchAll(new RegExp(`name="${name}" value="([^"]*)"`, 'g'))].map((x) => x[1]))
  assert.match(app, /if \(!demoMode && !host && params\.get\('topic'\)\)/)
  assert.doesNotMatch(app, /requestSubmit|\.submit\(\)/)
  // Enter sends only from the home page. A form without an action has the page's own address as its `action`.
  assert.match(await readFile(new URL('composer.js', web), 'utf8'), /if \(topic\.form\.getAttribute\('action'\) === '\/video\.html'\)/)
  assert.doesNotMatch(maker, /<form id="form"[^>]*action/)
})
test('a slider that shares its label with an <output> has a name and a spoken value of its own', async () => {
  for (const name of ['simulations.js', 'maker.js']) {
    const js = await readFile(new URL(name, web), 'utf8')
    assert.match(js, /element\('label', \{ className: 'slide' \}/, name)
    assert.match(js, /input\.setAttribute\('aria-label', (control\.)?label\)/, name)
    assert.match(js, /input\.setAttribute\('aria-valuetext', (output|value)\.textContent\)/, name)
  }
})
/** The pages a search engine may list: their files, and their addresses on the site. */
const PAGES = { 'index.html': '/', 'video.html': '/video.html', 'demo/index.html': '/demo', 'play/index.html': '/play', 'duet/index.html': '/duet', 'voices/index.html': '/voices', 'simulations/index.html': '/simulations', 'showcase/index.html': '/showcase', 'harness.html': '/harness.html' }
const SITE = 'https://code2video-inky.vercel.app'
test('the sitemap lists every page once, and robots.txt points at it', async () => {
  const map = await readFile(new URL('sitemap.xml', web), 'utf8')
  const listed = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1])
  assert.deepEqual(listed.sort(), Object.values(PAGES).map((path) => SITE + path).sort())
  assert.match(await readFile(new URL('robots.txt', web), 'utf8'), new RegExp(`^Sitemap: ${SITE}/sitemap\\.xml$`, 'm'))
})
test('every page names its one address, so /demo, /demo/ and shared links with choices count as the same page', async () => {
  for (const [name, path] of Object.entries(PAGES)) {
    const html = await readFile(new URL(name, web), 'utf8')
    assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((x) => x[1]), [SITE + path], name)
  }
})
test('a link to any page is shared with a title, words, a picture and its size', async () => {
  for (const [name, path] of Object.entries(PAGES)) {
    const html = await readFile(new URL(name, web), 'utf8')
    for (const key of ['og:type', 'og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height'])
      assert.match(html, new RegExp(`<meta property="${key}" content="[^"]+">`), `${name} ${key}`)
    assert.ok(html.includes(`<meta property="og:url" content="${SITE + path}">`), name)
    assert.match(html, /<meta name="theme-color"/, name)
  }
})
test('every link, picture, script and style on every page leads to a file or a part that is there', async () => {
  const files = new Set((await readdir(web, { recursive: true })).map((name) => `/${name.replaceAll('\\', '/')}`))
  const broken: string[] = []
  for (const name of [...Object.keys(PAGES), '404.html']) {
    const html = await readFile(new URL(name, web), 'utf8')
    for (const [, link] of html.matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) {
      const url = new URL(link.replaceAll('&amp;', '&'), new URL(`/${name}`, SITE))
      if (url.origin !== SITE) continue
      const path = decodeURIComponent(url.pathname).replace(/(.)\/$/, '$1')
      const file = path === '/' ? '/index.html' : files.has(`${path}/index.html`) ? `${path}/index.html` : path
      if (!files.has(file)) broken.push(`${name}: ${link}`)
      // Only a part of a page that is written in its HTML can be looked up here, so this covers links to the home page.
      else if (url.hash && file === '/index.html' && !(await readFile(new URL('index.html', web), 'utf8')).includes(`id="${url.hash.slice(1)}"`)) broken.push(`${name}: ${link}`)
    }
  }
  assert.deepEqual(broken, [])
})

test('every page gets the same footer from the shell, and no page writes its own', async () => {
  const shell = await readFile(new URL('site-shell.js', web), 'utf8')
  const siteCss = await readFile(new URL('site.css', web), 'utf8')
  const shellCss = await readFile(new URL('shell.css', web), 'utf8')
  const composer = await readFile(new URL('composer.js', web), 'utf8')
  assert.match(shell, /Made in India by a student for the Sarvam Year-End Hackathon\. Not an official Sarvam product\./)
  assert.match(shell, /<a href="https:\/\/github\.com\/saivenkat280506\/code2video">GitHub<\/a>/)
  assert.match(shell, /<a href="\/demo">Demos<\/a>/)
  // Earlier work is always named as earlier work.
  assert.match(shell, /<a href="\/harness\.html">Sarvam Harness, built before the hackathon<\/a>/)
  assert.match(shell, /class="site-footer-cols"/)
  for (const heading of ['Explore', 'Labs', 'Make', 'Project']) assert.match(shell, new RegExp(`<h3>${heading}</h3>`))
  assert.match(shell, /class="site-footer-mark"/)
  assert.match(shell, /main\.after\(footer\)/)
  // Flush with full-bleed pages, container-sized wordmark, harness expands around the footer, and preselected look paints on load.
  assert.match(siteCss, /body > footer\.site-footer \{[^}]*container-type:\s*inline-size;[^}]*margin-top:\s*0;/)
  assert.match(siteCss, /\.site-footer-mark \{[^}]*cqw/)
  assert.doesNotMatch(shellCss, /\.harness\s*\{[^}]*height:\s*100dvh/)
  assert.match(composer, /paintLook\(\)/)
  for (const name of [...Object.keys(PAGES), '404.html']) {
    const html = await readFile(new URL(name, web), 'utf8')
    assert.doesNotMatch(html, /<footer[\s>]/, name)
  }
})

test('the presenter picker starts at None under the title, and only the pages with a player load it', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  const app = await readFile(new URL('app.js', web), 'utf8')
  assert.ok(html.indexOf('id="title-row"') < html.indexOf('id="presenters" hidden'))
  assert.match(html, /<button type="button" data-id="" aria-pressed="true">None<\/button>/)
  // The camera moves inside its own box, under the studio and the captions.
  assert.match(html, /<div id="picture"><div id="frames"><\/div><\/div>\s*<canvas id="presenter"[^>]*hidden><\/canvas>\s*<p id="caption"/)
  assert.match(app, /if \(!hero && !filmed && !host && \$\('presenters'\)\)\s+import\('\.\/presenter\.js'\)/)
})

test('the video maker comes first on the home page, and then the big update: five presenters that speak, pictures that lead somewhere, and a short note', async () => {
  const html = await readFile(new URL('index.html', web), 'utf8')
  const start = html.indexOf('<section class="update"')
  const section = html.slice(start, html.indexOf('</section>', start))
  assert.ok(html.indexOf('id="headline"') < html.indexOf('id="topic"') && html.indexOf('id="topic"') < start)
  const links = new Set([...section.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&')))
  for (const link of ['/duet', '/video.html?sample=bees&presenter=mithu', '/tour.mp4', '/simulations', '/play', '/demo']) assert.ok(links.has(link), link)
  // Each presenter has a language of its own, and its recording and words are there.
  const cast = [...section.matchAll(/<button type="button" data-presenter="(\w+)" data-lang="(\w+)"[^>]*aria-label="[^"]+"/g)]
  assert.deepEqual(cast.map((m) => m[1]).sort(), ['bittu', 'gajju', 'kabir', 'mithu', 'tara'])
  assert.equal(new Set(cast.map((m) => m[2])).size, 5)
  for (const [, , lang] of cast) {
    const name = `samples/bees${lang === 'en' ? '' : `.${lang}`}`
    await access(new URL(`${name}.mp3`, web))
    const { words } = JSON.parse(await readFile(new URL(`${name}.json`, web), 'utf8')).scenes[0]
    assert.ok(words.some(({ text }: { text: string }) => text.endsWith('?')), lang)
  }
  // The note asks for a look, not for a score, and names no model.
  const note = section.slice(section.indexOf('class="up-note"')).replace(/<[^>]+>/g, ' ')
  assert.doesNotMatch(note, /score|point|prize|\bwin|\bvote|rank|bulbul|saaras|mayura|model|\bv\d/i)
  assert.doesNotMatch(section, /—/)
  assert.ok(section.match(/<aside[\s\S]*<\/aside>/)![0].replace(/<ol>[\s\S]*<\/ol>|<h3[\s\S]*<\/h3>|<[^>]+>/g, ' ').trim().split(/\s+/).length <= 60)
})
