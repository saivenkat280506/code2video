/**
 * The coloured world behind the top of a page. It takes a look, and can change to another one while the page is used.
 * <body data-world="glow" data-world-end="#screen"> names the first look, and the part whose upper half still lies in it.
 */
const LOOKS = {
  poster: { bg: '#ffc233', ink: '#1c1a17', line: '#ffd05f' },
  paper: { bg: '#d9e8c2', ink: '#203322', line: '#b5d196' },
  blueprint: { bg: '#123a7a', ink: '#f1f7ff', line: '#3560a5' },
  glow: { bg: '#17194a', ink: '#f7f3ff', line: '#8b8fe8' },
  folk: { bg: '#7b3524', ink: '#fff3e2', line: '#a85c42' },
  science: { bg: '#c9dcd2', ink: '#24303a', line: '#a9c5b7' },
  sound: { bg: '#43204f', ink: '#fff5fd', line: '#ffffff' },
  heart: { bg: '#b8452f', ink: '#fff8ee', line: '#ffd6c4' },
  waves: { bg: '#0b4358', ink: '#eafaff', line: '#2f7f99' },
  studio: { bg: '#33261c', ink: '#fff4e6', line: '#8a6a4c' },
}
const area = document.querySelector('.world-bg')
let shown

/** Changes the world. `look` is a pattern and, if it has them, colours of its own; `from` is where the new one opens. */
export function setWorld({ pattern, ...own }, from) {
  if (!area || !LOOKS[pattern]) return
  const { bg, ink, line } = { ...LOOKS[pattern], ...own }
  const key = `${pattern} ${bg}`
  if (key === shown) return
  const first = shown === undefined
  shown = key
  const world = document.createElement('i')
  world.dataset.pattern = pattern
  world.style.setProperty('--w-bg', bg)
  world.style.setProperty('--w-line', line)
  const place = from?.getBoundingClientRect()
  const { x, y } = area.getBoundingClientRect()
  if (place) world.style.setProperty('--from', `${place.x + place.width / 2 - x}px ${place.y + place.height / 2 - y}px`)
  document.body.style.setProperty('--w-ink', ink)
  // Several quick changes lie on each other until the last one is open.
  if (first) area.replaceChildren(world)
  else {
    world.addEventListener('animationend', (event) => {
      if (event.target === world && event.animationName === 'world') while (world.previousSibling) world.previousSibling.remove()
    })
    area.append(world)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) while (world.previousSibling) world.previousSibling.remove()
  }
}

if (area) {
  if (shown === undefined) setWorld({ pattern: document.body.dataset.world })
  const main = document.querySelector('main')
  const end = document.querySelector(document.body.dataset.worldEnd)
  const measure = () => {
    const { top, height } = end.getBoundingClientRect()
    // The maker hides its form while a video is open, and then the world goes as well.
    area.style.height = height ? `${top - main.getBoundingClientRect().top + (end.classList.contains('closed') ? height + 20 : Math.min(height * 0.55, 300))}px` : '0px'
  }
  const sizes = new ResizeObserver(measure)
  sizes.observe(main)
  sizes.observe(end)
}
