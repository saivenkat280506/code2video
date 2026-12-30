# Code2Video

**Type a topic. Get a narrated video in your language. The video is code, so your browser plays it: no video model, no GPU.**

[![Tests](https://github.com/saivenkat280506/code2video/actions/workflows/test.yml/badge.svg)](https://github.com/saivenkat280506/code2video/actions/workflows/test.yml) [![Live site](https://img.shields.io/badge/live-code2video--inky.vercel.app-e6651b)](https://code2video-inky.vercel.app) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f4d33)](LICENSE)

[![A film changing from English to Hindi to Tamil while it plays. Press to watch the one-minute tour](docs/screenshots/tour.gif)](https://code2video-inky.vercel.app/tour.mp4)

**[Open the site](https://code2video-inky.vercel.app)** · **[Watch the tour](https://code2video-inky.vercel.app/tour.mp4)** · **[Try the demos](https://code2video-inky.vercel.app/demo)** · **[Run it yourself](#quickstart)**

> [!NOTE]
> A student project for the Sarvam Year-End Hackathon (25-30 December 2026), made in India on Sarvam's AI platform. It is not an official Sarvam product. Sarvam's name belongs to Sarvam AI.
>
> [Make your own video](https://code2video-inky.vercel.app/video.html) on the site, up to 3 a day for each visitor. There are also daily and total limits to protect the project's credits.

## The problem

A student may think in Kannada and have to learn from a video in English. An MP4 is finished the moment it is saved, so another language usually means recording and editing again. A film made of code can change its language, narrator, speed, shape and what is drawn in it.

## What you can do

| You want to | You get |
|---|---|
| explain something | a narrated film from a topic, a spoken question or a photo or PDF of a page |
| reach every home | the same film in 11 languages, with captions in a second one |
| have someone tell it | five presenters drawn in code, or two of them in two languages ([duet](https://code2video-inky.vercel.app/duet)) |
| check it was understood | a [playable video](https://code2video-inky.vercel.app/play) that stops and asks, "Teach it back", a quiz and homework |
| try it yourself | [simulations](https://code2video-inky.vercel.app/simulations) with sliders: water, wind, ink, birds |
| keep it | one file that plays offline, an MP4, a phone video or a comic page |

## Engineering decisions

1. **Don't trust the model with arithmetic.** Sums in a script are worked out again in code, and Sarvam Prism looks for wrong facts ([`script-check.ts`](src/script-check.ts)). If Prism errors or is slow, the video is made without that check.
2. **Generated code is boxed in.** Each scene runs in a sandboxed frame whose content security policy blocks every request it could make ([`scene.js`](web/scene.js), [`app.js`](web/app.js)). Simulations also run in a worker, so a hang can be ended ([`sim-frame.js`](web/sim-frame.js)).
3. **The browser reviews what the model wrote.** Self Review plays each scene and looks for blank frames, broken code, overlapping or off-screen text and misplaced labels. A scene gets up to three attempts, then a ready-made layout ([`stage.js`](web/stage.js), [`app.js`](web/app.js)).
4. **A public site that strangers cannot drain.** Per-visitor, daily and total quotas are counted in Redis, and HMAC-signed tickets mean the server voices and codes only scripts it wrote. If limits cannot be checked, no video is made ([`public.ts`](src/public.ts), [`limits.ts`](src/limits.ts), [`api/[step].ts`](api/%5Bstep%5D.ts)).
5. **Nothing to install.** There are no npm dependencies. Node runs the TypeScript directly, the browser code is plain JavaScript, and the two browser libraries are vendored with their licences ([`package.json`](package.json), [`web/vendor`](web/vendor)).

## How it works

```mermaid
flowchart TD
  A["Topic, speech or a page"] --> B["Director: script and storyboard"]
  B --> C["Script check: sums and facts"]
  C --> D["Voice and captions"]
  B --> E["Illustrator: drawings"]
  D --> F["Scene coder: each scene as code"]
  E --> F
  F --> G["Self Review in the browser"]
  G -- "fix it" --> F
  G --> H["Player"]
  H --> I["Another language, or one changed scene"]
  H --> J["One file, MP4 or comic page"]
```

## Screenshots

| | |
|---|---|
| [![Tara, Kabir, Gajju the elephant, Mithu the parrot and Bittu the robot](docs/screenshots/presenters.jpg)](https://code2video-inky.vercel.app/demo?video=seed-story&presenter=gajju) **Presenters:** their mouths follow the voice | [![The bees film with Mithu the parrot, in Kannada with English under it](docs/screenshots/film-with-presenter.jpg)](https://code2video-inky.vercel.app/video.html?sample=bees&lang=kn&second=en&presenter=mithu) **A film:** one language heard, another read |
| [![A question about the heart, with a slider](docs/screenshots/playable-film.jpg)](https://code2video-inky.vercel.app/play) **Playable film** | [![A ball in a water tank, with controls](docs/screenshots/water-tank.jpg)](https://code2video-inky.vercel.app/simulations) **Water tank** |

<details>
<summary><strong>More screens</strong></summary>

| | |
|---|---|
| [![Two presenters and the bees film between them](docs/screenshots/two-voices.jpg)](https://code2video-inky.vercel.app/duet) **Two voices** | [![The demos page](docs/screenshots/demos.jpg)](https://code2video-inky.vercel.app/demo) **Demos** |
| [![Thousands of birds at sunset and a falcon](docs/screenshots/birds.jpg)](https://code2video-inky.vercel.app/simulations#flock) **Birds** | [![Headphones in studio light](docs/screenshots/showcase.jpg)](https://code2video-inky.vercel.app/showcase) **3D showcase** |
| [![One Hindi line in eight feelings](docs/screenshots/voice-lab.jpg)](https://code2video-inky.vercel.app/voices) **Voice Lab** | [![The home page](docs/screenshots/home.jpg)](https://code2video-inky.vercel.app) **Home** |

Short clips: [the film as one file](https://code2video-inky.vercel.app/one-file.mp4), [for phones](https://code2video-inky.vercel.app/for-phones.mp4), [tell the film what to change](https://code2video-inky.vercel.app/tell-the-film.mp4), [presenters](https://code2video-inky.vercel.app/presenter.mp4), [two voices](https://code2video-inky.vercel.app/two-voices.mp4).

</details>

<details>
<summary><strong>Every feature</strong></summary>

- **Languages:** English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi and Odia. A finished video switches language while keeping its scenes.
- **Change one thing:** say "Make scene 2 simpler" and only that scene is made again. On the home page, say "make the bee purple": the model only picks from fixed lists ([`remix.js`](web/remix.js)), or drag an underlined number in the code.
- **Look and voice:** six art directions, narration in your own voice if you agree to it, and 30 ready science drawings ([`bio.ts`](src/bio.ts)).
- **Acting voice:** with Sarvam's latest TTS model (early preview, only where the server has access), the Director marks each sentence's feeling and the picture moves with the voice ([`feel.js`](web/feel.js)). Try the [Voice Lab](https://code2video-inky.vercel.app/voices).
- **Offline and export:** one self-contained web page ([`onefile.js`](web/onefile.js)), MP4 ([`download.js`](web/download.js)) and an A4 comic page ([`comic.js`](web/comic.js)), all made by your browser.
- **Learning:** word-by-word script, half speed, "Teach it back", lesson pack with quiz and homework, and "Ask the teacher", a voice agent you can interrupt.
- **Simulation Lab:** a question becomes a simulation with three experiments, and Self Review checks that the meter moves the way the answer says.
- **3D product films and talking ads:** a product is described as data (never code), rendered with three.js; you can open your own `.glb`, which stays on your device.

</details>

## Tech stack

| Layer | Technology | Role |
|---|---|---|
| Server | Node.js 24, TypeScript, `node:http` | Local server, no build step ([`server.ts`](src/server.ts)) |
| Hosting | Vercel function | Public API ([`vercel.json`](vercel.json)) |
| Quotas | Upstash Redis over REST | Visitor, daily and total limits ([`limits.ts`](src/limits.ts)) |
| Front end | Plain JavaScript, HTML, CSS | Player, editor, Self Review |
| Media | Web Audio, WebCodecs | Lip movement and voice measures; MP4 export |
| 3D | three.js (vendored) | Product showcase |
| Voice agent | Sarvam Voice Agents SDK (vendored) | "Ask the teacher" |
| Tests and CI | `node:test`, GitHub Actions | Run without a key, against a stand-in for Sarvam |

### Sarvam products and their jobs

| Sarvam product | Its job here | Code |
|---|---|---|
| Sarvam 105B | Script, storyboard, translation polish | [`director.ts`](src/director.ts), [`translate.ts`](src/translate.ts) |
| Token Factory (GLM 5.3 Flash) | Draws objects and writes each scene as code | [`coder.ts`](src/coder.ts), [`stage-guide.ts`](src/stage-guide.ts) |
| Bulbul v4 Flash, or Sarvam's latest TTS model | Narration | [`voice.ts`](src/voice.ts), [`expressive.ts`](src/expressive.ts) |
| Saaras v4 | Word timing for captions; checks a cloned voice | [`voice.ts`](src/voice.ts), [`inputs.ts`](src/inputs.ts) |
| Mayura | Translates a finished video | [`translate.ts`](src/translate.ts) |
| Sarvam Prism | Looks for wrong facts | [`script-check.ts`](src/script-check.ts) |
| Dictate, Document AI | Spoken topic; reads a photo or PDF | [`inputs.ts`](src/inputs.ts) |
| Instant voice cloning | Narrates in your own voice | [`inputs.ts`](src/inputs.ts) |
| Voice Agents (Samvaad) | The teacher you talk with | [`teacher.ts`](src/teacher.ts) |
| Cowork (Managed Agents) | Lesson plan, quiz and homework | [`lesson.ts`](src/lesson.ts) |

### Who made what

- **Sarvam's models make the films:** script, translations, fact checks, voices, word timing, and each scene's drawings and code. They also make the lesson packs, requested simulations, product films and ads. In the heart film, four of the five pictures were redrawn by hand.
- **Written as code for this project, with an AI coding assistant:** the presenters, the site, the player and Self Review, the comic page, saved files, Two voices and the ready simulations. No Sarvam model drew the presenters.

## Quickstart

You need Node.js 24 or later and a [Sarvam API key](https://indus.sarvam.ai). There is nothing to install.

```bash
git clone https://github.com/saivenkat280506/code2video.git
cd code2video
cp .env.example .env   # then set SARVAM_API_KEY
npm start              # then open the address it prints
```

Tests need no key:

```bash
npm test
```

| Variable | Needed for |
|---|---|
| `SARVAM_API_KEY` | Everything that calls Sarvam |
| `SARVAM_EXPRESSIVE_MODEL` | The expressive voice (optional) |
| `SARVAM_AGENT_KEY`, `SARVAM_AGENT` | "Ask the teacher" (both; talks are billed by the minute) |
| `SARVAM_LESSON_AGENT`, `SARVAM_LESSON_KEY` | Lesson pack (the key falls back to `SARVAM_API_KEY`) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Only for a public copy on Vercel |

To create the lesson agent once: `node --env-file-if-exists=.env scripts/create-lesson-agent.mjs`. It prints the id for `SARVAM_LESSON_AGENT`.

<details>
<summary><strong>Running a public copy, and its limits</strong></summary>

Deploy this repository to Vercel, add an Upstash Redis store and set `SARVAM_API_KEY`. Every limit is a setting, listed in [`.env.example`](.env.example).

| Use | Per visitor per day | All per day | Overall |
|---|---|---|---|
| Videos | 3 | 40 | 300 |
| Chat messages (off until all three `CHATS_*` are set) | 20 | 400 | 3,000 |
| Talks with the teacher | 2 | 20 | 80 |
| Lesson packs | 2 | 40 | 200 |
| "Teach it back" checks | 10 | 150 | 1,000 |
| Changes by words | 20 | 250 | 1,500 |

Daily limits start again at midnight in India; overall limits do not. Visitor addresses are never stored, only a code that changes every day.

For "Ask the teacher", the agent needs a committed version, the 11 languages and preferably its own time limit.

</details>

## Project structure

| Path | What is there |
|---|---|
| [`src`](src) | Pipeline steps and local server |
| [`api`](api) | Public site's function |
| [`web`](web) | Pages, player, Self Review, presenters, simulations, exports |
| [`tests`](tests) | `node:test` suites |
| [`scripts`](scripts), [`agents`](agents) | Sample and agent setup |
| [`docs/screenshots`](docs/screenshots) | Images used here |

## Safety and privacy

- Code written by the AI runs in a sandboxed frame. It cannot use the network or read the page.
- Your Sarvam key stays on the server and is never sent to the browser.
- Topics, scripts, recordings and pages are sent to Sarvam. Document AI keeps an uploaded page for up to 8 days.
- A lesson pack sends the video's title and narrations to a Sarvam agent, which is told to treat them as data. Its answer is checked on the server and shown as text.
- In "Ask the teacher" the microphone opens only after you press Start talking. Your voice goes from your browser straight to Sarvam over a one-time link. This site stores neither sound nor words; Sarvam may keep a record that the agent's owner can open. A talk ends after 110 seconds, 20 seconds of silence, or when the page is hidden.
- Your own voice is used only after you tick a box. The clip stays in your browser tab and is sent with each scene; no voice is saved.

## Known limits

- Scripts are written by AI. Check facts before you rely on them.
- Self Review does not catch everything. Shapes can still leave the screen, and small labels can be wrong.
- No native speaker has checked every language yet. Corrections are welcome.
- A presenter's mouth follows loudness and brightness of the voice; it does not form each letter.
- A plain explainer in the expressive voice can come out mostly calm.
- MP4 downloads and the comic page work in Chrome and Edge for now, not in Safari, Firefox or on an iPhone.
- A film saved as one file was tried in Chrome and WebKit on a Mac, not on a phone or in Firefox. Its picture does not move with an expressive voice.

## Related work

Making videos by writing code is not a new idea, and neither is the name. **[Code2Video](https://github.com/showlab/Code2Video)** by Show Lab ([paper](https://arxiv.org/abs/2510.01174), ICML 2026) makes teaching videos with a planner, a coder and a critic that write Manim. This project is separate and not connected to it. Its focus is Indian languages and voice.

## Sarvam Harness

**[Sarvam Harness](https://github.com/saivenkat280506/Sarvam-harness)** is my AI agent app, made before the hackathon on top of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT, © DeepSeek). It is not part of this entry.

The code here was written from 25 December 2026, with one exception: the site's colours, card and topic box shapes and flower ([`site.css`](web/site.css), [`flower.svg`](web/images/flower.svg)) come from Sarvam Harness. On the first day this repository also held a copy of Sarvam Harness, removed that evening and still in the history.

## Licence and credits

Code2Video is [MIT](LICENSE). The 3D showcase uses [three.js](https://threejs.org) (MIT), in [`web/vendor/three`](web/vendor/three) with its licence. "Ask the teacher" uses Sarvam's [Voice Agents SDK](https://www.npmjs.com/package/@sarvam/voice-agents-sdk) (MIT), in [`web/vendor/sarvam-voice`](web/vendor/sarvam-voice) with its licence and a list of changes. The lettering is [Anek](https://github.com/EkType/Anek) by Ek Type, under the [SIL Open Font License](web/fonts/ANEK-LICENSE.txt).
