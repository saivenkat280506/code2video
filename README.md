# Code2Video

**Type a topic. Get a video. In your language.**

Code2Video writes a narrated video as code, and your browser plays it. No video model. No GPU.

**[Open the site](https://code2video-inky.vercel.app)** · **[Watch the demos](https://code2video-inky.vercel.app/demo)** · **[48-second demo clip](https://code2video-inky.vercel.app/code2video-demo.mp4)**

![The Code2Video home page, with a video playing in Telugu](docs/screenshots/40-code2video-home.jpg)

> [!NOTE]
> A student project for the Sarvam Year-End Hackathon (25-30 December 2026), made in India on Sarvam's AI platform. It is not an official Sarvam product. Sarvam's name belongs to Sarvam AI.
>
> The demos on the site always play. Making your own video there is not switched on yet, to protect the project's credits. It works on your own computer: see [Run it](#run-it).

## What it does

- **Start from anything:** type a topic, say it out loud, or use a photo or PDF of a page.
- **One video, 11 languages:** switch a finished video to English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi or Odia in about 10 seconds. The scenes stay; the words on screen, the voice and the captions change.
- **Checked before it is drawn:** every sum is worked out again in code, and Sarvam Prism looks for wrong facts.
- **Reviews its own work:** Self Review plays each scene, finds mistakes and has them fixed.
- **Your look, your voice:** five art directions, and narration in your own voice if you agree to it.

## Nine Sarvam products, each with a job

| Sarvam product | Its job here | Code |
|---|---|---|
| **Sarvam 105B** | Writes the script and storyboard, and polishes translations | [`director.ts`](code2video/src/director.ts), [`translate.ts`](code2video/src/translate.ts) |
| **Token Factory** (GLM 5.3 Flash) | Draws the objects and writes each scene as code | [`coder.ts`](code2video/src/coder.ts) |
| **Bulbul v4 Flash** | Narrates with a speaker of that language | [`voice.ts`](code2video/src/voice.ts) |
| **Saaras v4** | Times every word for the captions, and checks a cloned voice | [`voice.ts`](code2video/src/voice.ts), [`inputs.ts`](code2video/src/inputs.ts) |
| **Mayura** | Translates a finished video | [`translate.ts`](code2video/src/translate.ts) |
| **Sarvam Prism** | Looks for wrong facts and contradictions in the script | [`script-check.ts`](code2video/src/script-check.ts) |
| **Dictate** | Turns a spoken topic into a clean sentence | [`inputs.ts`](code2video/src/inputs.ts) |
| **Document AI** | Reads a photo or PDF page | [`inputs.ts`](code2video/src/inputs.ts) |
| **Content Studio** (instant voice cloning) | Narrates in your own voice. The clip is not saved as a voice | [`inputs.ts`](code2video/src/inputs.ts) |

## How it works

```
topic, speech or page
        |
     Director -> Script Check -> Voice + Captions -> Scene Coder -> Self Review -> Player
        |                                              ^   ^             |            |
        +------------------> Illustrator --------------+   +-- fix it ---+         Translate
```

Self Review looks for blank scenes, broken code, tiny or overlapping text, text that leaves the screen or is hidden behind shapes, pictures that are too small, and labels that do not point at the part they name. Each scene gets up to three attempts. If Sarvam is busy, the page waits and tries again. If no attempt is good enough, a ready-made layout with the same drawings is used. Every scene shows its review log and its code.

### What testing taught us

- **A model can be sure of a wrong sum.** Prism was 89% sure of a script that said ₹10 a day for 30 days makes ₹500. Now code works out every sum, and the same topic comes back as ₹300.
- **A translator needs to see the whole script.** Line by line, a bee's "Hive" became a skin rash and 36,500 became 32,500. Now numbers stay in digits, and Sarvam 105B reads the whole translation.
- **A cloned voice can keep talking.** The beta sometimes babbles after the last word. The app listens to it and cuts that off.

> Status on 25 December: scripts were made with real Sarvam models in six languages, and two sample videos were translated into all 11. A new video took between 21 and 74 seconds on a laptop. No native speaker has checked every language yet.

### Where to look

| Path | What is there |
|---|---|
| [`code2video/src`](code2video/src) | Every step above, and the local server |
| [`code2video/api`](code2video/api), [`public.ts`](code2video/src/public.ts) | The public site's function, with its limits and signed tickets |
| [`code2video/web`](code2video/web) | The page, the timeline and Self Review ([`stage.js`](code2video/web/stage.js)) |
| [`sarvam-harness/apps/web/sarvam/code2video`](sarvam-harness/apps/web/sarvam/code2video) | Code2Video inside the harness |

## Built before the hackathon: Sarvam Harness

Code2Video also runs inside Sarvam Harness, an AI agent app for desktop and web that I made before 25 December 2026. It has coding and general agents, voice mode, file editing with change review, a terminal, and Sarvam's speech, translation and document tools.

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
- Topics, scripts, recordings and pages are sent to Sarvam. Document AI keeps an uploaded page for up to 8 days.
- Your own voice is used only after you tick a box to agree. The clip stays in your browser tab and is sent with each scene; no voice is saved.
- The harness can run commands on your computer. Use an ask-first permission mode, and do not put it on the public internet.

## The web version

The site has Code2Video, its demos and a small chat from Sarvam Harness. It has no coding agent, because the full harness can run commands and must not be put on a public server.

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
