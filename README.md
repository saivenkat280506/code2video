# Sarvam Harness + Code2Video

**Made in India, on Sarvam's AI platform, for the languages India speaks.**

No video model. No GPU. Just code.

**[Open the web version](https://code2video-inky.vercel.app)**: chat and Code2Video, nothing to install. The [seven sample videos](https://code2video-inky.vercel.app/demo) play at once, and there is a [48-second demo clip](https://code2video-inky.vercel.app/code2video-demo.mp4). Making new videos and chatting there are not switched on yet, to protect the project's credits.

Sarvam Harness is an AI agent app for desktop and web, made by a student in India and centred on Sarvam's models. **Code2Video is its new video generator.** A video model generates pixels. Code2Video writes the video as code, and your browser plays it, with narration and captions.

> [!NOTE]
> A student project for the Sarvam Year-End Hackathon (25-30 December 2026). It is not an official Sarvam product. Sarvam's name belongs to Sarvam AI.

![Code2Video inside Sarvam Harness, playing a video about the moon](docs/screenshots/30-code2video.jpg)

## New in the hackathon: Code2Video

Type a topic and choose one of 11 languages: English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi or Odia. The script, the voice, the captions and the words on screen are all meant to be in that language.

> Status on 25 December: tested with real Sarvam models in English, Hindi, Telugu, Kannada and Tamil. The other six languages are built but only tested with stand-in answers so far. A video took between 21 and 61 seconds to make on a laptop.

| Feature | What it does | Runs on |
|---|---|---|
| **Director** | Writes the script and storyboard, and picks an art direction | Sarvam 105B Conversations |
| **Voice** | Narrates each scene with a speaker of that language | Bulbul v4 Flash |
| **Smart Captions** | Times every word to the voice | Saaras v4 |
| **Illustrator** | Draws the video's main objects once, so they look the same in every scene | GLM 5.3 Flash on Sarvam Token Factory |
| **Scene Coder** | Writes each scene as HTML, CSS and SVG, timed to the spoken words | GLM 5.3 Flash on Sarvam Token Factory |
| **Self Review** | Watches each scene, finds mistakes and asks for a fix | Your browser |
| **Player** | Plays the scenes in step with the voice | Your browser, with our own timeline |

### How it works

```
topic -> Director -> Voice + Smart Captions -> Scene Coder -> Self Review -> Player
             |                                  ^  ^               |
             +-------> Illustrator -------------+  +---- fix it ---+
```

There are five art directions: paper cut-out, bold poster, blueprint, night glow and Indian folk print. Each has colours chosen by hand, its own background, labels and change of scene.

Self Review looks for blank scenes, broken code, tiny or overlapping text, text that leaves the screen or is hidden behind shapes, pictures that are too small, and labels that do not point at the part they name. Each scene gets up to three attempts. If Sarvam is busy, the page waits and tries again. If no attempt is good enough, a ready-made layout with the same drawings is used. Every scene shows its review log and its code.

### Where to look

| Path | What is there |
|---|---|
| [`code2video/src`](code2video/src) | Director, Voice, Scene Coder and the local server |
| [`code2video/api`](code2video/api), [`public.ts`](code2video/src/public.ts) | The public site's function, with its limits and signed tickets |
| [`code2video/web`](code2video/web) | The page, the timeline and Self Review ([`stage.js`](code2video/web/stage.js)) |
| [`sarvam-harness/apps/web/sarvam/code2video`](sarvam-harness/apps/web/sarvam/code2video) | Code2Video inside the harness |

## Built before the hackathon: Sarvam Harness

The app that Code2Video lives in was made before 25 December 2026. It has coding and general agents, voice mode, file editing with change review, a terminal, and Sarvam's speech, translation and document tools.

[EARLIER-WORK.md](EARLIER-WORK.md) lists exactly what is old, what is new and what it builds on.

![Sarvam Harness home](docs/screenshots/01-home.png)

## Run it

You need Node.js 24 and a [Sarvam API key](https://indus.sarvam.ai).

**Code2Video on its own.** Nothing to install:

```bash
git clone https://github.com/saivenkat280506/code2video.git
cd code2video/code2video
cp .env.example .env   # then add your key
npm start
```

**The whole harness**, with Code2Video in the sidebar. This also needs [pnpm](https://pnpm.io) 11:

```bash
cd code2video
cp .env.example .env   # then add your key
cd sarvam-harness
pnpm install
pnpm run build
node --env-file-if-exists=../.env --import tsx/esm apps/cli/src/bin.ts web
```

Tests: `npm test` inside `code2video/code2video`.

## Safety

- Code written by the AI runs in a sandboxed frame. It cannot use the network or read the page.
- Your Sarvam key stays on the server side and is never sent to the browser.
- Topics and scripts are sent to Sarvam.
- The harness can run commands on your computer. Use an ask-first permission mode, and do not put it on the public internet.

## The web version

It has the harness's look, a chat and Code2Video. It has no coding agent, because the full harness can run commands and must not be put on a public server.

Strangers must not be able to spend the project's Sarvam credits, so the server checks every request:

- 3 videos and 20 chat messages per visitor per day, 40 videos and 400 messages in total per day, and 300 videos and 3,000 messages overall. Each number is a setting.
- Each script comes with a signed ticket. The server only voices and codes the scenes it wrote for that ticket.
- Visitor addresses are never stored, only a code that changes every day.
- If the limits cannot be checked, no video is made.

To run your own copy, deploy the inner `code2video` folder to Vercel, add an Upstash Redis store, and set `SARVAM_API_KEY`.

## Known limits

- Self Review does not catch everything. Shapes can still leave the screen, and small labels can be wrong.
- Scripts are written by AI. Check facts before you rely on them.
- No native speaker has checked every language yet. Corrections are welcome.
- There is no video file download yet.

## Licence and credits

Code2Video is [MIT](LICENSE). Its letters are [Anek](https://github.com/EkType/Anek) by Ek Type, under the [SIL Open Font License](code2video/web/fonts/ANEK-LICENSE.txt). Sarvam Harness is built on DeepSeek Harness, used under its [MIT licence](sarvam-harness/LICENSE).
