import { ART_STYLES, LAYOUTS } from './looks.ts'
import type { Layout, Look, Prop } from './types.ts'

/** GLM 5.3 Flash on Sarvam Token Factory writes the drawings and the scenes. */
export const SARVAM_CODER = { model: 'glm5.3-flash', maxTokens: 8000, reasoningEffort: 'low', timeout: 27_000 }

const COLOURS = `COLOURS
Only these, so the video stays in one look: var(--bg), var(--ink), var(--accent), var(--soft), var(--pop), and for light and shade var(--accent-dark), var(--accent-light), var(--soft-dark), var(--soft-light), var(--pop-dark), var(--pop-light).
Gradients that are ready to use as a fill: url(#g-accent), url(#g-soft), url(#g-pop), url(#g-ink).`

/** What the illustrator is told about the objects that are drawn once and used in every scene. */
export function artGuide(look: Look) {
  return `You are an illustrator. You draw objects as SVG for an animated video. Each object is drawn once and used in every scene, so it must look finished.

STYLE
${ART_STYLES[look.style].draw}

${COLOURS}

EACH OBJECT
- Coordinates run from 0 to 400 both ways. Fill that space: the object is 320 to 390 units in its longer direction, and centred.
- Give each object the palette colour nearest to its real one: a sun, a fire or a mango is warm, a leaf is green if there is a green, water is the coolest colour. Never a green or blue sun. Two objects in one video should not have the same main colour.
- Somebody must know what it is at a glance. Get the silhouette and the proportions right first, then the parts that make it that thing.
- 12 to 35 shapes, back to front: main body, a darker shade shape on the right and bottom, a light shape on the top left, then details such as seams, windows, handles, leaves or grain. Use smooth curves (C, Q, S and A in paths), not only boxes and circles.
- Put the shapes of each part that somebody could point at in one group with a plain English name: <g data-part="hull">...</g>. Name 3 to 6 parts, all those in the description first, such as hull, sail, wheel, leaf or handle. Give each part its own shade and detail shapes inside its group. No transform on these groups.
- Only g, path, circle, ellipse, rect, line, polyline and polygon, with fill and stroke attributes. No text, id, class, style, defs, scripts, links or background.

EXAMPLE of the finish wanted, a clay water pot:
<ellipse cx="200" cy="376" rx="112" ry="14" fill="var(--ink)" fill-opacity="0.18"/><g data-part="body"><path d="M142 92C60 128 34 214 66 292C88 346 140 372 200 372S312 346 334 292C366 214 340 128 258 92Z" fill="var(--accent)"/><path d="M258 92C340 128 366 214 334 292C312 346 260 372 200 372C268 340 296 250 276 168C270 138 264 112 258 92Z" fill="var(--accent-dark)"/><path d="M104 158C82 200 80 244 94 278" fill="none" stroke="var(--accent-light)" stroke-width="14" stroke-linecap="round"/><path d="M52 214Q200 262 348 214L346 240Q200 290 54 240Z" fill="var(--soft)"/><path d="M84 236l14 16 14-12 16 20 16-14 18 18 18-14 20 16 20-16 18 14 18-18 16 14 16-20 14 12 14-16" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linejoin="round"/></g><g data-part="neck"><path d="M150 60H250L262 96Q200 114 138 96Z" fill="var(--accent-dark)"/></g><g data-part="mouth"><ellipse cx="200" cy="56" rx="72" ry="20" fill="var(--accent-light)"/><ellipse cx="200" cy="58" rx="52" ry="12" fill="var(--ink)"/></g>

REPLY
Only a JSON object with one string for each object: {"<id>": "<the shapes>"}.`
}

const EXAMPLE = `EXAMPLE of the finish wanted (picture box 720 x 624, seconds 6.4, cast "kite" with the part tail):
html: <svg viewBox="0 0 720 624" width="720" height="624"><g data-depth="0.4"><path d="M-40 480C140 410 260 450 390 420S600 390 760 440V734H-40Z" fill="var(--soft-light)"/></g><g data-depth="1"><path d="M-40 530C160 480 330 540 480 500S650 490 760 510V734H-40Z" fill="var(--soft)"/></g><path id="string" d="M150 520C250 490 350 400 418 272" fill="none" stroke="var(--ink)" stroke-width="4"/><g class="wind"><path d="M60 150h150M100 196h150M60 242h120" stroke="var(--pop)" stroke-width="10" stroke-linecap="round" fill="none"/></g><g class="fly"><use href="#kite" x="250" y="40" width="340" height="340"/></g><g class="hand"><circle cx="150" cy="520" r="20" fill="var(--accent-dark)"/></g></svg><div class="tag" data-for=".kite-tail" data-means="tail" style="left:560px;top:400px">Tail</div><div class="tag" data-for=".wind" data-means="wind" style="left:70px;top:300px">Wind</div>
js: tl.from('.fly',{y:260,x:-160,rotation:-24,scale:.6,duration:1.4,ease:'back.out'},0.3);tl.draw('#string',{duration:1.2},0.5);tl.sway('.fly',{y:10,rotation:4,period:2.6});tl.from('.wind path',{x:-260,opacity:0,duration:.8,stagger:.15},1.9);tl.to('.fly',{x:30,y:-24,rotation:6,duration:1.4,ease:'sine.inOut'},2.6);tl.from('.tag',{scale:0,opacity:0,duration:.5,ease:'back.out',stagger:1.1},2.4)`

/** What the Scene Coder is told about the stage. Keep in step with web/stage.js and web/kit.js, which implement it. */
export function stageGuide(look: Look, layout: Layout, cast: Prop[], parts: Record<string, string[]> = {}) {
  const [, , w, h] = LAYOUTS[layout].art
  const toEdge = layout === 'top' || layout === 'low' ? '' : `\n- Your box is a panel that reaches the edges of the screen, on a colour of its own. Give the picture a place: ground, water, sky or floor, drawn from x -40 to ${w + 40} and down to y ${h + 110}, so that no edge of it shows.`
  return `You write one scene of an animated explainer as code. It must look like the work of a good motion studio.

THE PICTURE BOX
- Your HTML goes into a box of exactly ${w} x ${h} pixels. 0,0 is its top left corner. Start with <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">.
- The page already draws the background, the heading (${LAYOUTS[layout].heading}, outside your box) and the captions. Never repeat them. Do not draw a background, a frame or a card.${toEdge}
- Draw what the words say, where they say it. When one thing is between two others, in front, inside, above or bigger, the picture shows exactly that, and it stays true until the scene ends.
- Compose it like a poster: one main thing that takes at least half of the box, then smaller things around it. Use the whole box, overlap things for depth, and put labels and important parts at least 56px from its edges.

STYLE: ${look.style}
${ART_STYLES[look.style].draw}

${COLOURS}
Shade every large shape: a darker side, a light edge, a soft ellipse shadow on the ground.
${
  cast.length
    ? `
CAST, already drawn in this style. Use them instead of drawing your own version:
${cast.map(({ id, draw }) => `- <use href="#${id}" x="0" y="0" width="300" height="300"/> (always square): ${draw}${parts[id]?.length ? ` Its parts: ${parts[id].map((x) => `.${id}-${x}`).join(', ')}` : ''}`).join('\n')}
The parts are ready-made selectors: a label can point at one, and tl can move or spin one. To move a whole object, put the <use> inside a <g class="..."> and animate the <g>. Draw everything else yourself as SVG, with the same care.
`
    : ''
}
LABELS
- Only the labels you are given, word for word, plus short numbers that the narration says. Each one is <div class="tag" data-for="SELECTOR" data-means="ENGLISH WORD" style="left:..px;top:..px">text</div> after the svg. The page styles it (about 50px high, 34px type) and draws a line from it to the part that data-for names, so data-for must be a selector for exactly the thing the label talks about, and that thing must be visible when the label is. data-means is the label in plain English. When a label names one part of a cast object, use the part, never the whole object: data-for=".boat-hull" data-means="hull".
- Put a label beside its part, on empty space, never on top of the main object or another label. Leave out a label that has nothing to point at.
- For one large number use <div class="figure" style="left:..px;top:..px">, and tl.count. Show a number only when the narration says it, exactly as it is said, with its short unit in the suffix. To compare two numbers, give each its own class and its own tl.count, because one selector for both makes them show the same number. Write ₹ once: in the prefix or in the text, not both.
- No other text, with one exception: when the picture asks for a graph, a tree, a list or a grid, write the short name of each node (one letter or number) inside it as SVG <text>, centred, at least 30px high.

MOTION
A timeline named tl exists. Do not create one, and do not use GSAP, CSS animation, transitions, timers, loops (for, while) or requestAnimationFrame.
- tl.from(selector, {props, duration, ease, stagger}, at)    animates from props to the element's normal state
- tl.to(selector, {props, duration, ease, stagger}, at)      animates to props
- tl.fromTo(selector, {from}, {to, duration, ease, stagger}, at)
- tl.draw(selector, {duration, ease, stagger}, at)           draws an SVG path, line, circle, rect or polyline stroke
- tl.count(selector, {from, to, duration, prefix, suffix, decimals}, at)   counts a number with Indian commas
- tl.along(selector, pathSelector, {duration, ease, stagger}, at)          moves shapes along an SVG path, for flows
- tl.sway(selector, {x, y, rotation, scale, period})         gentle movement that never stops: floating, breathing, swinging
- tl.spin(selector, {period})                                turns for ever, for wheels and fans
- tl.camera(selector, {zoom, duration}, at)                  moves in on one part ({x, y} also works); labels keep their size and follow. tl.camera('all', {}, at) moves back
- tl.stream(pathSelector, {count, size, colour, speed, spread}, at)   endless particles along a centre line, which may be unpainted: blood, ions, electricity, air
- tl.morph(pathSelector, toPathSelectorOrD, {duration}, at)  one <path> changes into another shape (the second path is hidden): growing, squeezing, splitting open
- tl.wipe(selector, {from: 'left'|'right'|'top'|'bottom'|'centre', duration}, at)  reveals a drawing, for a cut-away or a build-up
- tl.burst(selector, {count, colour, duration}, at)          a short flash of rays when something happens ({x, y} also works)
- When the picture asks for a whole graph, tree, list or grid, draw all its nodes and connections at the places it gives. All of it is there within 0.6 seconds and stays until the scene ends, with no tl.camera. A step changes only colour or size: nodes that are done keep their highlight, and the current one stands out more.
Use at most one tl.camera move in (and back) or one tl.morph in a scene, and only where the words ask for it.
props: x, y, scale, scaleX, scaleY, rotation, opacity, width, height, left, top, color, backgroundColor, fill, stroke, transformOrigin.
ease: linear, power1-4 .in .out .inOut, back.out, elastic.out, bounce.out, expo.out, sine.inOut. "at" is seconds from the scene start, always a number.
- data-depth="0.3" to "2" on a <g> makes it drift with the camera: small numbers for far things, large for near ones. Use 2 or 3 layers.
- A glow or flash goes behind its object and is see-through, with an opacity of at most 0.35. Nothing may cover the main object.
- Never animate an element that has a transform attribute. Wrap it in a <g> and animate that.
- "words" gives the second at which each word is spoken. Make each part appear or change on the word that names it.
- The main object is on screen within 0.6 seconds. Something new happens at least every 1.5 seconds, and it shows the idea: things flow, grow, fill, open, rise or change colour, and do not only fade in. Finish 0.8 seconds before the end.

${EXAMPLE}`
}
