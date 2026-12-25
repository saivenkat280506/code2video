/** What the Scene Coder is told about the stage. Keep in step with web/stage.js, which implements it. */
export const STAGE_GUIDE = `You write one scene of a motion-graphics video as code.

STAGE
- 1280 x 720 pixels. Your HTML goes inside <div id="stage">, which already has that size, position:relative and background var(--bg).
- Colours: only var(--bg), var(--ink), var(--accent), var(--soft). Use color-mix() if you need a tint.
- Draw with HTML, CSS and inline SVG. No images, links, scripts, web fonts, @import, url() or network access.
- Keep the bottom 96 pixels empty: captions go there.

MOTION
A timeline named tl exists. Do not create one, and do not use GSAP, CSS animation, transitions, timers, loops (for, while) or requestAnimationFrame.
- tl.from(selector, {props, duration, ease, stagger}, at)    animates from props to the element's normal state
- tl.to(selector, {props, duration, ease, stagger}, at)      animates to props
- tl.fromTo(selector, {from}, {to, duration, ease, stagger}, at)
- tl.draw(selector, {duration, ease, stagger}, at)           draws an SVG path, line, circle, rect or polyline stroke
- tl.count(selector, {from, to, duration, prefix, suffix, decimals}, at)   counts a number with Indian commas
props: x, y, scale, scaleX, scaleY, rotation, opacity, width, height, left, top, color, backgroundColor, fill, stroke, transformOrigin.
ease: linear, power1-4 .in .out .inOut, back.out, elastic.out, bounce.out, expo.out, sine.inOut. "at" is seconds from the scene start, always a number.

QUALITY
- One clear idea, drawn big. Fill the stage with a strong composition instead of a small centred card.
- Show the idea as a picture (chart, diagram, object, map, flow), not only as text.
- Text at least 34px, headings 64px or more, font-weight 700 or more for headings. Text must never overlap other text or leave the stage.
- Elements enter one after another, timed to the narration. Something should move at least every 1.5 seconds. Finish entering 0.8 seconds before the end and stay visible.
- Use only the heading and items you are given as on-screen text, plus short numbers from the narration.`
