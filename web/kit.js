/**
 * The six art directions: background, heading, labels, light and shade. Scenes bring only their picture,
 * so every scene of a video belongs together. Keep in step with src/looks.ts and src/stage-guide.ts.
 */

/** Boxes on the 1280 x 720 stage: x, y, width, height. The art boxes match LAYOUTS in src/looks.ts. */
export const BOXES = {
  left: { art: [560, 0, 720, 624], head: [68, 90, 440, 480], size: 92, column: true },
  right: { art: [0, 0, 720, 624], head: [784, 90, 440, 480], size: 92, column: true },
  top: { art: [64, 172, 1152, 440], head: [64, 40, 1152, 116], size: 82 },
  wide: { art: [0, 160, 1280, 464], head: [72, 40, 1136, 108], size: 82 },
  low: { art: [64, 40, 1152, 456], head: [64, 500, 1152, 112], size: 82 },
}

const COMMON = `:root{
--accent-dark:color-mix(in oklab,var(--accent) 72%,#000);--accent-light:color-mix(in oklab,var(--accent) 62%,#fff);
--soft-dark:color-mix(in oklab,var(--soft) 74%,#000);--soft-light:color-mix(in oklab,var(--soft) 55%,#fff);
--pop-dark:color-mix(in oklab,var(--pop) 72%,#000);--pop-light:color-mix(in oklab,var(--pop) 60%,#fff);
--shade:color-mix(in srgb,#000 30%,transparent)}
#backdrop,#frame{position:absolute;left:0;top:0;width:1280px;height:720px;pointer-events:none;overflow:hidden}
#backdrop svg,#frame svg{position:absolute;left:0;top:0;overflow:visible}
#panel{position:absolute}
.l-left #panel,.l-right #panel{height:720px!important;overflow:hidden;background:color-mix(in oklab,var(--soft) 40%,var(--bg))}
.l-right{--side:-1}.l-left{--side:1}
#art{position:absolute;left:0;top:0;width:100%}#art>svg{display:block;overflow:visible}
#leaders{position:absolute;left:0;top:0;pointer-events:none}
#head{position:absolute;display:flex;flex-direction:column;justify-content:center;gap:18px}
#head h1{font-weight:800;line-height:1.08;letter-spacing:-.012em;text-wrap:balance}
#head h1 span{display:inline-block}
#head i{display:block;width:112px;height:12px;background:var(--accent);flex:none;transform-origin:left}
.l-top #head,.l-low #head{align-items:center;text-align:center}
.l-top #head i,.l-low #head i,.l-wide #head i{display:none}
:lang(ml) #head h1,:lang(ta) #head h1,:lang(or) #head h1,:lang(kn) #head h1,:lang(te) #head h1{line-height:1.2;letter-spacing:0}
.tag{position:absolute;white-space:nowrap;font-size:34px;font-weight:650;line-height:1.3;padding:5px 18px 3px}
.figure{position:absolute;white-space:nowrap;font-size:120px;font-weight:800;line-height:1.05;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
`

const wave = (y, a, w = 320) => {
  let d = `M-80 ${y}`
  for (let x = -80, up = 1; x < 1360; x += w, up = -up) d += `q${w / 2} ${-a * up} ${w} 0`
  return `${d}V760H-80Z`
}

const STYLES = {
  paper: {
    css: `.lift{filter:drop-shadow(0 7px 5px color-mix(in srgb,var(--ink) 26%,transparent))}
#backdrop .sheet{filter:drop-shadow(0 -5px 6px color-mix(in srgb,var(--ink) 13%,transparent))}
#stage{background:radial-gradient(120% 90% at 50% 20%,color-mix(in oklab,var(--bg) 70%,#fff),var(--bg) 70%)}
#head i{border-radius:3px}
.l-left #panel{clip-path:polygon(2% 0,100% 0,100% 100%,0 100%,1.6% 82%,.3% 61%,2.2% 43%,.8% 22%)}.l-right #panel{clip-path:polygon(0 0,98% 0,99.2% 22%,97.8% 43%,99.7% 61%,98.4% 82%,100% 100%,0 100%)}
.tag{background:color-mix(in oklab,var(--bg) 25%,#fff);color:var(--ink);border-radius:7px;box-shadow:0 5px 9px color-mix(in srgb,var(--ink) 24%,transparent)}`,
    back: `<svg width="1280" height="720"><g data-depth=".25" fill="var(--soft)"><circle cx="1150" cy="70" r="250" fill-opacity=".2"/><circle cx="1150" cy="70" r="170" fill-opacity=".22"/></g>
<path class="sheet" data-depth=".3" d="${wave(610, 60, 420)}" fill="color-mix(in oklab,var(--soft) 24%,var(--bg))"/>
<path class="sheet" data-depth=".6" d="${wave(664, 46, 300)}" fill="color-mix(in oklab,var(--soft) 44%,var(--bg))"/></svg>`,
  },
  poster: {
    css: `.lift{filter:drop-shadow(9px 9px 0 color-mix(in srgb,#000 34%,transparent))}
#head h1{text-transform:uppercase;letter-spacing:-.02em}#head i{height:18px}
#panel{--edge:9%}.l-left #panel,.l-right #panel{background:color-mix(in oklab,var(--soft) 45%,var(--bg))}.l-left #panel{clip-path:polygon(var(--edge) 0,100% 0,100% 100%,0 100%)}.l-right #panel{clip-path:polygon(0 0,100% 0,calc(100% - var(--edge)) 100%,0 100%)}
.tag{background:var(--ink);color:var(--bg);font-weight:750;box-shadow:6px 6px 0 color-mix(in srgb,#000 30%,transparent)}`,
    back: `<svg width="1280" height="720"><defs><pattern id="k-dots" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="11" cy="11" r="5" fill="var(--soft)"/></pattern><linearGradient id="k-fade" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="k-mask"><rect x="-60" y="380" width="1400" height="380" fill="url(#k-fade)"/></mask></defs>
<g data-depth=".3" fill="var(--soft)" fill-opacity=".34">${Array.from({ length: 12 }, (_, i) => `<path d="M640 330L${640 + 1100 * Math.cos((i * Math.PI) / 6)} ${330 + 1100 * Math.sin((i * Math.PI) / 6)}L${640 + 1100 * Math.cos((i * Math.PI) / 6 + 0.26)} ${330 + 1100 * Math.sin((i * Math.PI) / 6 + 0.26)}Z"/>`).join('')}</g>
<rect x="-60" y="380" width="1400" height="380" fill="url(#k-dots)" mask="url(#k-mask)" fill-opacity=".9"/></svg>`,
  },
  blueprint: {
    css: `.lift{filter:none}
#head h1{font-weight:700}#head i{height:4px;width:180px;background:var(--accent)}
.l-left #panel,.l-right #panel{background:color-mix(in oklab,var(--soft) 16%,transparent);box-shadow:inset calc(var(--side)*3px) 0 0 var(--ink)}
.tag{background:var(--bg);color:var(--ink);border:2.5px solid var(--ink);font-weight:600}`,
    back: `<svg width="1280" height="720"><defs><pattern id="k-fine" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="var(--soft)" stroke-opacity=".2"/></pattern><pattern id="k-grid" width="160" height="160" patternUnits="userSpaceOnUse"><rect width="160" height="160" fill="url(#k-fine)"/><path d="M160 0H0V160" fill="none" stroke="var(--soft)" stroke-opacity=".42" stroke-width="2"/></pattern><radialGradient id="k-light"><stop stop-color="var(--soft)" stop-opacity=".34"/><stop offset="1" stop-color="var(--soft)" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="640" cy="330" rx="760" ry="430" fill="url(#k-light)"/><rect data-depth=".3" x="-160" y="-160" width="1600" height="1040" fill="url(#k-grid)"/></svg>`,
    frame: `<svg width="1280" height="720" fill="none" stroke="var(--ink)" stroke-opacity=".75" stroke-width="3"><path d="M22 62V22H62M1218 22H1258V62M22 658V698H62M1258 658V698H1218"/></svg>`,
  },
  glow: {
    css: `.lift{filter:drop-shadow(0 0 16px color-mix(in srgb,var(--accent) 75%,transparent)) drop-shadow(0 0 46px color-mix(in srgb,var(--accent) 45%,transparent))}
#stage{background:radial-gradient(80% 80% at 74% 26%,color-mix(in oklab,var(--soft) 46%,var(--bg)),transparent 70%),radial-gradient(70% 70% at 16% 92%,color-mix(in oklab,var(--pop) 20%,var(--bg)),transparent 70%),var(--bg)}
#head h1{text-shadow:0 0 34px color-mix(in srgb,var(--soft) 80%,transparent)}
.l-left #panel,.l-right #panel{background:radial-gradient(70% 70% at 50% 45%,color-mix(in oklab,var(--soft) 42%,transparent),transparent);-webkit-mask:linear-gradient(calc(var(--side)*90deg),transparent,#000 14%);mask:linear-gradient(calc(var(--side)*90deg),transparent,#000 14%)}
#head i{border-radius:9px;height:8px;background:linear-gradient(90deg,var(--accent),var(--pop))}
.tag{background:color-mix(in oklab,var(--bg) 82%,#000);color:var(--ink);border:2px solid var(--pop);border-radius:99px;box-shadow:0 0 18px color-mix(in srgb,var(--pop) 38%,transparent)}`,
    back: `<svg width="1280" height="720">${[0.2, 0.5, 0.9]
      .map(
        (depth, layer) =>
          `<g data-depth="${depth}" fill="var(--ink)">${Array.from({ length: 22 }, (_, i) => {
            const n = i * 97 + layer * 53
            return `<circle cx="${(n * 71) % 1300}" cy="${(n * 37) % 660}" r="${1 + ((n * 13) % (layer + 2)) * 0.8}" fill-opacity="${0.25 + ((n * 7) % 5) / 10}"/>`
          }).join('')}</g>`,
      )
      .join('')}</svg>`,
  },
  folk: {
    css: `.lift{filter:none}
#head i{height:16px;width:168px;background:radial-gradient(circle at 8px 8px,var(--accent) 6px,transparent 6.8px) 0 0/21px 16px}
.l-left #panel,.l-right #panel{background:color-mix(in oklab,var(--soft) 34%,var(--bg));box-shadow:inset calc(var(--side)*5px) 0 0 var(--ink),inset calc(var(--side)*15px) 0 0 var(--accent),inset calc(var(--side)*19px) 0 0 var(--ink)}
.tag{background:var(--ink);color:var(--bg);border-radius:4px;outline:3px solid var(--ink);outline-offset:3px}`,
    back: `<svg width="1280" height="720"><defs><pattern id="k-buti" width="104" height="104" patternUnits="userSpaceOnUse" patternTransform="translate(20 10)"><g id="k-flower" fill="var(--soft)" fill-opacity=".3"><circle cx="26" cy="26" r="4"/>${[0, 60, 120, 180, 240, 300].map((r) => `<ellipse cx="26" cy="15" rx="3.6" ry="7" transform="rotate(${r} 26 26)"/>`).join('')}</g><use href="#k-flower" x="52" y="52"/></pattern></defs>
<rect data-depth=".3" x="-104" y="-104" width="1500" height="940" fill="url(#k-buti)"/></svg>`,
    frame: `<svg width="1280" height="720"><defs><pattern id="k-band" width="30" height="36" patternUnits="userSpaceOnUse"><rect width="30" height="36" fill="var(--accent)"/><path d="M0 0L16 18L0 36Z" fill="var(--ink)"/><circle cx="21" cy="0" r="4" fill="var(--pop)"/><circle cx="21" cy="36" r="4" fill="var(--pop)"/><circle cx="6" cy="18" r="3" fill="var(--bg)"/></pattern></defs>
<rect width="30" height="720" fill="url(#k-band)"/><rect x="30" width="4" height="720" fill="var(--ink)"/><g transform="translate(1280 0) scale(-1 1)"><rect width="30" height="720" fill="url(#k-band)"/><rect x="30" width="4" height="720" fill="var(--ink)"/></g></svg>`,
  },
  science: {
    css: `.lift{filter:drop-shadow(0 8px 10px color-mix(in srgb,#000 16%,transparent))}
#stage{background:radial-gradient(110% 100% at 50% 40%,var(--bg) 45%,color-mix(in oklab,var(--soft) 13%,var(--bg)))}
#head h1{font-weight:700}#head i{height:5px;width:72px;border-radius:3px}
.l-left #panel,.l-right #panel{background:color-mix(in oklab,var(--soft) 10%,var(--bg));box-shadow:inset calc(var(--side)*1px) 0 0 color-mix(in srgb,var(--ink) 16%,transparent)}
.tag{background:color-mix(in oklab,var(--bg) 92%,var(--soft));color:var(--ink);border:1.5px solid color-mix(in srgb,var(--ink) 24%,transparent);border-radius:8px;font-weight:600}
#leaders path:first-child{stroke-width:6px}#leaders path:nth-child(2){stroke-width:2px}#leaders circle{r:5px;stroke-width:2px}`,
    back: `<svg width="1280" height="720"><defs><pattern id="k-graph" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="20" cy="20" r="1.4" fill="var(--ink)" fill-opacity=".09"/></pattern></defs>
<rect data-depth=".3" x="-80" y="-80" width="1440" height="880" fill="url(#k-graph)"/></svg>`,
  },
}

const gradient = (name, from, to) =>
  `<linearGradient id="g-${name}" x1=".2" y1="0" x2=".8" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`
const GRADIENTS =
  ['accent', 'soft', 'pop'].map((n) => gradient(n, `color-mix(in oklab,var(--${n}) 80%,#fff)`, `color-mix(in oklab,var(--${n}) 82%,#000)`)).join('') +
  gradient('ink', 'color-mix(in oklab,var(--ink) 82%,var(--bg))', 'var(--ink)')

/** Everything around a scene's picture: CSS, shared drawings and the layers behind and in front of it. */
export function kit(look, symbols = '') {
  const style = STYLES[look.style]
  return {
    css: COMMON + style.css,
    defs: `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${GRADIENTS}</defs>${symbols}</svg>`,
    back: `<div id="backdrop">${style.back}</div>`,
    frame: `<div id="frame">${style.frame ?? ''}</div>`,
  }
}
