# Code2Video

**Type a topic. Get a video. In your language.**

Code2Video writes a narrated video as code, and your browser plays it. No video model. No GPU.

[![Tests](https://github.com/saivenkat280506/code2video/actions/workflows/test.yml/badge.svg)](https://github.com/saivenkat280506/code2video/actions/workflows/test.yml) [![Live site](https://img.shields.io/badge/live-code2video--inky.vercel.app-e6651b)](https://code2video-inky.vercel.app) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f4d33)](LICENSE)

[![A film changing from English to Hindi to Tamil while it plays. Press to watch the one-minute tour](docs/screenshots/tour.gif)](https://code2video-inky.vercel.app/tour.mp4)

**[Open the site](https://code2video-inky.vercel.app)** · **[Watch the tour](https://code2video-inky.vercel.app/tour.mp4)** · **[Try the demos](https://code2video-inky.vercel.app/demo)** · **[Run it yourself](#run-it)**

> [!NOTE]
> A student project for the Sarvam Year-End Hackathon (25-30 December 2026), made in India on Sarvam's AI platform. It is not an official Sarvam product. Sarvam's name belongs to Sarvam AI.
>
> [Make your own video](https://code2video-inky.vercel.app/video.html) on the site: up to 3 a day for each visitor. There is also a daily and a total limit, to protect the project's credits. To make more, [run it](#run-it) with your own Sarvam key.

**On this page:** [The problem](#the-problem) · [At a glance](#at-a-glance) · [Why code](#why-a-video-made-of-code) · [Presenters](#meet-the-presenters) · [Screenshots](#screenshots) · [What it does](#what-it-does) · [Sarvam products](#eleven-sarvam-products-each-with-a-job) · [How it works](#how-it-works) · [Run it](#run-it) · [Safety](#safety) · [Known limits](#known-limits)

## The problem

A student may think in Kannada and have to learn from a video in English. Making a video again in another language usually means recording and editing it again, so many good lessons exist in only one or two languages.

**Code2Video makes the film once and lets it change:** its language, its narrator, its speed, its shape, and even what is drawn in it.

## At a glance

| You want to | You get |
|---|---|
| explain something | a narrated film from a topic, a spoken question or a photo of a page |
| reach every home | the same film in 11 languages, with captions in a second one |
| have someone tell it | five drawn presenters whose mouths follow the voice, or two of them in two languages |
| check that it was understood | a film that stops and asks, "Teach it back", a quiz and homework |
| try it yourself | simulations with sliders: water, wind, ink, birds, a heart, a tsunami |
| keep it | one file that plays offline, an MP4, a phone video or a comic page |

## Why a video made of code

An MP4 is finished the moment it is saved. A film made of code can still change. Most of what is here comes from that:

| | |
|---|---|
| [![The bees film in Telugu, playing from a saved file without internet](web/images/new/one-file.jpg)](https://code2video-inky.vercel.app/one-file.mp4) | [![Three phone videos, with large captions in one language or two](web/images/new/for-phones.jpg)](https://code2video-inky.vercel.app/for-phones.mp4) |
| **The whole film in one small file.** The bees film is 0.8 MB in Kannada, 6.4 MB with all 11. It opens in a browser without internet, and still changes its language. [Watch, 29 seconds](https://code2video-inky.vercel.app/one-file.mp4) | **Made again in the shape of a phone.** For WhatsApp Status, Reels and Shorts, with large captions in two languages. [Watch, 28 seconds](https://code2video-inky.vercel.app/for-phones.mp4) |
| [![The bees film with huge purple bees and the new lines of code in pink](web/images/new/tell.jpg)](https://code2video-inky.vercel.app/tell-the-film.mp4) | [![A Kannada caption with the same sentence in English under it](web/images/new/second.jpg)](https://code2video-inky.vercel.app/video.html?sample=bees&lang=kn&second=en) |
| **Tell the film what to change.** Say “make the bee purple” in any of 11 languages, and it changes while it plays. [Watch, 49 seconds](https://code2video-inky.vercel.app/tell-the-film.mp4) | **Hear one language, read another.** The voice in Kannada and the same sentence in English, or any two of 11. [Try it](https://code2video-inky.vercel.app/video.html?sample=bees&lang=kn&second=en) |
| [![Kabir says it in Tamil and Tara says it in English, with the bees film between them](docs/screenshots/two-voices.jpg)](https://code2video-inky.vercel.app/duet) | [![The home page, with the big update and five presenters](docs/screenshots/home.jpg)](https://code2video-inky.vercel.app) |
| **One film in two voices.** Kabir says a sentence in Tamil, and Tara says the same one in English. Any two of 11 languages. [Try it](https://code2video-inky.vercel.app/duet) · [Watch, 30 seconds](https://code2video-inky.vercel.app/two-voices.mp4) | **The big update.** What is new this week, and five presenters who speak when you press them. [Open the site](https://code2video-inky.vercel.app) |
| [![Mithu, a green parrot, stands beside the bees film and speaks](web/images/new/presenter.jpg)](https://code2video-inky.vercel.app/presenter.mp4) | [![Two printed pages of the bees film, in Hindi and in Kannada](web/images/new/comic.jpg)](https://code2video-inky.vercel.app/video.html?sample=bees&lang=hi&second=en&comic=1) |
| **Someone to tell it.** Five presenters drawn by code. The mouth follows the voice, in every language of the film. [Watch, 40 seconds](https://code2video-inky.vercel.app/presenter.mp4) | **The whole film on one sheet of paper.** Every scene and its words, to print for a class. [Try it](https://code2video-inky.vercel.app/video.html?sample=bees&lang=hi&second=en&comic=1) |

## Meet the presenters

[![Tara, Kabir, Gajju the elephant, Mithu the parrot and Bittu the robot stand side by side](docs/screenshots/presenters.jpg)](https://code2video-inky.vercel.app/demo?video=seed-story&presenter=gajju)

They were drawn as code for this project. They speak with Sarvam's voices, and your own browser moves the mouth with the sound. They also talk with their hands and wave hello. [Hear one tell a story](https://code2video-inky.vercel.app/demo?video=seed-story&presenter=gajju).

## Screenshots

| | |
|---|---|
| [![Two voices: a film between two presenters](docs/screenshots/two-voices.jpg)](https://code2video-inky.vercel.app/duet) **Two voices:** Tamil and English, in turn | [![The demos page, with a story told by Gajju the elephant](docs/screenshots/demos.jpg)](https://code2video-inky.vercel.app/demo) **Demos:** finished films, their languages and presenters |
| [![The bees film with Mithu the parrot, in Kannada with English under it](docs/screenshots/film-with-presenter.jpg)](https://code2video-inky.vercel.app/video.html?sample=bees&lang=kn&second=en&presenter=mithu) **A film:** a presenter, two languages and three ways to keep it | [![A question about the heart, with a slider to try the answer](docs/screenshots/playable-film.jpg)](https://code2video-inky.vercel.app/play) **Playable film:** it stops, asks, and lets you try |
| [![Thousands of birds at sunset, and a falcon](docs/screenshots/birds.jpg)](https://code2video-inky.vercel.app/simulations#flock) **Birds:** 4,000 of them, and nobody leads | [![A ball in a water tank, with controls and measurements](docs/screenshots/water-tank.jpg)](https://code2video-inky.vercel.app/simulations) **Water tank:** push the ball, change the gravity |
| [![Headphones turning in studio light](docs/screenshots/showcase.jpg)](https://code2video-inky.vercel.app/showcase) **3D showcase:** describe a product, and it can talk | [![One Hindi line in eight feelings, with measurements](docs/screenshots/voice-lab.jpg)](https://code2video-inky.vercel.app/voices) **Voice Lab:** one line, eight feelings, 11 languages |

## What it does

Press a line to open it.

<details>
<summary><strong>Make a video</strong></summary>

- **Start from anything:** type a topic, say it out loud, or use a photo or PDF of a page.
- **One video, 11 languages:** switch a finished video to English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi or Odia in about 10 seconds. The scenes stay; the words on screen, the voice and the captions change.
- **Checked before it is drawn:** every sum is worked out again in code, Sarvam Prism looks for wrong facts, and a second model reads the planned pictures for myths. A script with a known mistake is written again up to twice. If the mistake is still there, the page says what is wrong.
- **Reviews its own work:** Self Review plays each scene, finds mistakes and has them fixed.
- **Change one thing:** type or say "Make scene 2 simpler", and only that scene is made again.
- **Your look, your voice:** six art directions, and narration in your own voice if you agree to it.
- **A presenter:** Tara, Kabir, Gajju the elephant, Mithu the parrot or Bittu the robot stands beside the film and says it, in any of its languages. They are drawn by code ([`avatar.js`](web/avatar.js)), and your browser measures the voice to move the mouth. With the expressive voice, the face shows the feeling of each sentence too, except in a film saved as one file. No real person, no video model, no extra cost. [Meet Mithu](https://code2video-inky.vercel.app/video.html?sample=bees&presenter=mithu).
- **Science figures:** a science look, 30 drawings of cells, organs and molecules made for this project, and motion for them: a camera that zooms into a part, flowing particles, shapes that change into each other and cut-aways.

</details>

<details>
<summary><strong>Take it with you</strong></summary>

All of this is made by your own browser, and nothing is asked of Sarvam.

- **One file** ([`onefile.js`](web/onefile.js)): the film as a web page of its own, with its voice, letters and code inside. It plays without internet, in one language, in the two you chose for the captions, or in all that the film has.
- **MP4** ([`download.js`](web/download.js)): wide, or upright for phones, with voice and captions in one language or two. In Chrome and Edge for now.
- **Comic page** ([`comic.js`](web/comic.js)): every scene and its words on a sheet of A4, to print for a class. In Chrome and Edge for now.

</details>

<details>
<summary><strong>Learn with it</strong></summary>

- **Two voices** ([`duet.js`](web/duet.js), [`duet-plan.js`](web/duet-plan.js)): two presenters tell one film together, sentence by sentence, each in a language of its own. It uses the ready recordings of two films in 11 languages, cut in the pauses. [Hear Tamil and English](https://code2video-inky.vercel.app/duet).
- **Two languages at once:** the same sentence in a second language under the captions, so a class can hear Kannada and read English ([`study.js`](web/study.js)).
- **Press a word, hear it:** the script lights up word by word, and any word can be pressed to hear the film from there. If it is too fast, play it at three quarters or half of the speed.
- **Teach it back:** explain the video in your own words by voice or typing. Sarvam 105B checks which scenes you covered and lets you jump to any part you missed.
- **Lesson pack:** one button turns a finished video's script into a lesson plan, a five-question quiz and one homework task, in the video's language, made by a Cowork (Managed Agents) agent on Sarvam. The quiz marks each answer, gives the reason and keeps score. The ready samples come with packs the same agent made earlier, so they open at once: [try one](https://code2video-inky.vercel.app/video.html?sample=bees&lesson=1).
- **Play the video:** a [playable video](https://code2video-inky.vercel.app/play) stops by itself and asks what happens next. The picture opens into the live simulation, you guess and move one slider, and the film goes on from the same place. A question is only asked if Self Review proved its answer on your device. In the first one, about the heart, Sarvam's models made the script, the voice and the first scene; the other four pictures were redrawn by hand.
- **Ask the teacher:** on the same page, press a button and the film waits while you talk aloud with a voice agent on Sarvam Voice Agents. It answers by voice in any of the 11 languages, and you can interrupt it.

</details>

<details>
<summary><strong>Change it while it plays</strong></summary>

- **By words:** on the [home page](https://code2video-inky.vercel.app) say or type a change. Sarvam 105B only picks from fixed lists ([`remix.js`](web/remix.js)); the code that runs is ours. A changed film can be shared as a link.
- **By hand:** pull the picture back to see its code, and drag any underlined number.

</details>

<details>
<summary><strong>A voice that acts</strong></summary>

- **Acting:** the Director marks how each sentence should feel, and Sarvam's latest TTS model (early preview) acts it. The voice shows only where the server has access to that model.
- **A picture that feels the voice:** the page measures the recording and moves the picture with it. A frightened line dims it and moves in, a shout shakes it. It stays still for people who ask for less motion.
- **It listens to itself:** a whisper or a shout that does not measure like one is recorded once more, and the better take stays.
- **Voice Lab:** [one line in 8 feelings and 11 languages](https://code2video-inky.vercel.app/voices), with measurements. In its [listening game](https://code2video-inky.vercel.app/voices#game) real listeners choose the feeling they hear, and the answers are counted.

</details>

<details>
<summary><strong>More than video</strong></summary>

- **Ask, predict, try:** in the [Simulation Lab](https://code2video-inky.vercel.app/simulations) a question becomes a simulation with sliders, meters and three experiments. Sarvam 105B plans it and GLM on Token Factory writes it as code. Self Review then runs every experiment and checks that the meter really goes the way the answer says. An experiment that does not is sent back, or left out.
- **Simulations to touch:** a live water tank, wind tunnel, ink and a murmuration of birds in three dimensions, worked out on your own device. A finger moves them, or a voice clip does: its loudness, pitch and breath are the numbers that push them.
- **3D product films:** on the [3D showcase](https://code2video-inky.vercel.app/showcase) you describe a product and GLM on Token Factory writes it as data: shapes, colours and finishes, never code. It turns in studio light and is saved as an MP4. You can also open your own `.glb` model, which stays on your device.
- **Talking ads:** Sarvam 105B writes a short ad, Bulbul v4 Flash speaks it in any of 11 languages, and the camera goes to each part as the voice names it. An ad may only use what the name, tagline, details and description say; a check in code sends back new numbers, prices, and the common words for awards, guarantees, cures and big brands.

</details>

## Eleven Sarvam products, each with a job

| Sarvam product | Its job here | Code |
|---|---|---|
| **Sarvam 105B** | Writes the script and storyboard, and polishes translations | [`director.ts`](src/director.ts), [`translate.ts`](src/translate.ts) |
| **Token Factory** (GLM 5.3 Flash) | Draws the objects and writes each scene as code | [`coder.ts`](src/coder.ts) |
| **Bulbul v4 Flash**, or Sarvam's latest TTS model | Narrates with a speaker of that language, or acts the script with feeling | [`voice.ts`](src/voice.ts), [`expressive.ts`](src/expressive.ts) |
| **Saaras v4** | Times every word for the captions, and checks a cloned voice | [`voice.ts`](src/voice.ts), [`inputs.ts`](src/inputs.ts) |
| **Mayura** | Translates a finished video | [`translate.ts`](src/translate.ts) |
| **Sarvam Prism** | Looks for wrong facts and contradictions in the script | [`script-check.ts`](src/script-check.ts) |
| **Dictate** | Turns a spoken topic into a clean sentence | [`inputs.ts`](src/inputs.ts) |
| **Document AI** | Reads a photo or PDF page | [`inputs.ts`](src/inputs.ts) |
| **Content Studio** (instant voice cloning) | Narrates in your own voice. The clip is not saved as a voice | [`inputs.ts`](src/inputs.ts) |
| **Voice Agents** (Samvaad) | The teacher you talk with while the film waits | [`teacher.ts`](src/teacher.ts), [`teacher.js`](web/teacher.js) |
| **Cowork** (Managed Agents) | Turns a finished video into a lesson plan, quiz and homework | [`src/lesson.ts`](src/lesson.ts) |

### Who made what

- **Sarvam's models make the films:** the script, the translations, the fact checks, the voices, the time of every word, and the drawings and code of each scene (GLM on Sarvam's Token Factory). They also make the lesson packs, the simulations people ask for, the product films and the ads. In the heart film, four of the five pictures were redrawn by hand.
- **Written as code for this project, with an AI coding assistant:** the five presenters and how they move, the site, the player and Self Review, the comic page, the saved files, Two voices, and the ready simulations (water, wind, ink, birds and the five with a question). The presenters speak with Sarvam's voices, but no Sarvam model drew them.

## How it works

```mermaid
flowchart TD
  A["Topic, speech or a page"] --> B["Director: script and storyboard"]
  B --> C["Script Check: sums and facts"]
  C --> D["Voice and captions"]
  B --> E["Illustrator: the drawings"]
  D --> F["Scene Coder: each scene as code"]
  E --> F
  F --> G["Self Review: plays it, finds mistakes"]
  G -- "fix it" --> F
  G --> H["Player, in your browser"]
  H --> I["Another language, or one changed scene"]
  H --> J["One file, MP4 or comic page"]
```

Self Review looks for blank scenes, broken code, tiny or overlapping text, text that leaves the screen or is hidden behind shapes, pictures that are too small, labels that do not point at the part they name, and large numbers that the narration never says. Each scene gets up to three attempts. If Sarvam is busy, the page waits and tries again. If no attempt is good enough, a ready-made layout with the same drawings is used. Every scene shows its review log and its code.

### What testing taught us

- **A model can be sure of a wrong sum.** Prism was 89% sure of a script that said ₹10 a day for 30 days makes ₹500. Now code works out every sum, and the same topic comes back as ₹300.
- **A translator needs to see the whole script.** Line by line, a bee's "Hive" became a skin rash and 36,500 became 32,500. Now numbers stay in digits, and Sarvam 105B reads the whole translation.
- **A picture can teach a myth.** The words about moon phases were right, but the planned picture showed Earth's shadow causing them. Now a second model reads words and pictures together, and sends such a scene back with the truth.
- **Tell the actor to be brave.** At first the Director marked nearly every sentence as calm, and the expressive voice sounded like the normal one. The Voice Lab showed that a shout sits about 10 semitones above calm, so the Director is now asked to keep calm for at most half of a script. It suits stories well, but a plain explainer can still come out mostly calm.
- **A cloned voice can keep talking.** The beta sometimes babbles after the last word. The app listens to it and cuts that off.

> Status updated on 27 December: the home page includes lesson packs, and samples with ready packs can open them. The measurements below were made on 25 December: scripts were made with real Sarvam models in six languages, and two sample videos were translated into all 11. We played the 80 translated narrations back through Saaras: each one matched its script, and every number was heard correctly. A new video took between 21 and 74 seconds on a laptop. No native speaker has checked every language yet.

<details>
<summary><strong>Where to look in the code</strong></summary>

| Path | What is there |
|---|---|
| [`src`](src) | Every step above, and the local server |
| [`avatar.js`](web/avatar.js) | The presenters: how they are drawn, and how the sound of the voice moves the mouth |
| [`feel.js`](web/feel.js) | Measures the voice, moves the picture with it, and tells when a take missed its feeling |
| [`simulate.ts`](src/simulate.ts), [`maker.js`](web/maker.js), [`sim-worker.js`](web/sim-worker.js) | A question becomes a tested simulation: the plan and the code, the page, and Self Review |
| [`play.js`](web/play.js), [`play-spec.js`](web/play-spec.js), [`plays`](web/plays) | The playable video: the page, what one may contain, and the ready ones |
| [`teacher.ts`](src/teacher.ts), [`teacher.js`](web/teacher.js), [`teacher-agent.js`](web/teacher-agent.js) | "Ask the teacher": the server's request for a one-time link, the panel, and the talk on Sarvam's SDK |
| [`lesson.ts`](src/lesson.ts), [`lesson.js`](web/lesson.js), [`lesson-pack.json`](agents/lesson-pack.json) | "Lesson pack": the agent's instructions and schema, the server's calls and sealed ticket, and the pack with its quiz. [`create-lesson-agent.mjs`](scripts/create-lesson-agent.mjs) makes the agent |
| [`teach.ts`](src/teach.ts), [`teach.js`](web/teach.js), [`update-teach-samples.mjs`](scripts/update-teach-samples.mjs) | "Teach it back": checks a learner's explanation against the script, tracks retries, and keeps the sample digest allow-list |
| [`showcase.ts`](src/showcase.ts), [`showcase-spec.js`](web/showcase-spec.js), [`showcase-stage.js`](web/showcase-stage.js) | The 3D showcase: the request, what a product may be made of, and the studio |
| [`ad.ts`](src/ad.ts), [`showcase-ad-spec.js`](web/showcase-ad-spec.js), [`showcase-talk.js`](web/showcase-talk.js) | Talking ads: the words and their check, the timing, and the page. [`save-ad.mjs`](scripts/save-ad.mjs) keeps one as a ready ad |
| [`bio.ts`](src/bio.ts) | The science drawings |
| [`simulations.js`](web/simulations.js), [`sim-water.js`](web/sim-water.js), [`sim-wind.js`](web/sim-wind.js), [`sim-fluid.js`](web/sim-fluid.js), [`sim-flock.js`](web/sim-flock.js) | The Simulation Lab, written without a library |
| [`guesses.ts`](src/guesses.ts), [`guess.js`](web/guess.js) | The listening game and its counts |
| [`direct.ts`](src/direct.ts), [`remix.js`](web/remix.js), [`knobs.js`](web/knobs.js) | "Tell the film what to change": the model's choice from fixed lists, the lists and the code behind them, and the handles inside the code |
| [`edit.ts`](src/edit.ts) | Changes one or two scenes of a finished video |
| [`api`](api), [`public.ts`](src/public.ts) | The public site's function, with its limits and signed tickets |
| [`web`](web) | The page, the timeline and Self Review ([`stage.js`](web/stage.js)) |
| [`download.js`](web/download.js), [`mux.js`](web/mux.js), [`frame.js`](web/frame.js) | "Download video" and "Video for phones": the viewer's own browser makes the MP4 (Chrome and Edge for now) |
| [`onefile.js`](web/onefile.js), [`onefile-player.js`](web/onefile-player.js) | "Save as one file": packs the film, and the small player that goes inside it |

</details>

## Run it

You need Node.js 24 and a [Sarvam API key](https://indus.sarvam.ai). There is nothing to install.

```bash
git clone https://github.com/saivenkat280506/code2video.git
cd code2video
cp .env.example .env   # then add your key
npm start              # then open the address it prints
```

Tests, which need no key: `npm test`.

To turn on **Lesson pack** on your computer, make the agent once: `node --env-file-if-exists=.env scripts/create-lesson-agent.mjs`. It reads [`agents/lesson-pack.json`](agents/lesson-pack.json), creates the agent, commits its first version, deploys it, and prints only the new agent id, which goes in `SARVAM_LESSON_AGENT`. Lesson packs use `SARVAM_LESSON_KEY`, or `SARVAM_API_KEY` when that is empty.

The automatic tests use a stand-in for Sarvam's Cowork (Managed Agents) API. On 26 December 2026 the create script was also run for real, and the agent made packs in all 11 languages: the 17 saved with the samples, and new ones through the live site in English and Hindi.

## Safety

- A simulation's code runs in a worker inside a sandboxed frame, so code that hangs can be ended without freezing the page.
- The five ready simulations were written while building the site, not by visitors' requests. They pass the same Self Review, on the viewer's device, each time they are opened.
- Code written by the AI runs in a sandboxed frame. It cannot use the network or read the page.
- Your Sarvam key stays on the server side and is never sent to the browser.
- Topics, scripts, recordings and pages are sent to Sarvam. Document AI keeps an uploaded page for up to 8 days.
- The lesson pack sends the finished video's script (its title and narrations) to a Sarvam Cowork (Managed Agents) agent. The agent is told to treat the script as data, never as instructions. Its answer is checked on the server, and only its words and numbers reach the page, shown as text.
- In "Ask the teacher" the microphone opens only after you press Start talking. Your voice goes from your browser straight to Sarvam, over a link that works once. This site stores neither the sound nor the words; Sarvam may keep a record of the talk that the owner of the agent can open. A talk ends by itself after 110 seconds, after 20 seconds of silence, or when the page is hidden.
- Your own voice is used only after you tick a box to agree. The clip stays in your browser tab and is sent with each scene; no voice is saved.

<details>
<summary><strong>The web version: limits, and how to run your own copy</strong></summary>

The site has Code2Video, its demos and a small chat.

Strangers must not be able to spend the project's Sarvam credits, so the server checks every request:

- 3 videos and 20 chat messages per visitor per day, 40 videos and 400 messages in total per day, and 300 videos and 3,000 messages overall. Each number is a setting.
- 2 talks with the teacher per visitor per day, 20 a day and 80 overall, counted separately (`TALKS_PER_VISITOR`, `TALKS_PER_DAY`, `TALKS_TOTAL`; `GUEST_TALKS` for the private link, 10). If Sarvam gives no link, the talk is not counted.
- 2 lesson packs per visitor per day, 40 a day and 200 overall, counted separately (`LESSONS_PER_VISITOR`, `LESSONS_PER_DAY`, `LESSONS_TOTAL`). If a pack cannot start, it is not counted.
- 20 changes by words to a home page film per visitor per day, 250 a day and 1,500 overall (`DIRECT_PER_VISITOR`, `DIRECT_PER_DAY`, `DIRECT_TOTAL`), and 10 "Teach it back" checks, 150 a day and 1,000 overall (`TEACH_PER_VISITOR`, `TEACH_PER_DAY`, `TEACH_TOTAL`).
- A refusal says which limit was met: one that starts again at midnight in India, or one that is for good.
- Each script comes with a signed ticket. The server only voices and codes the scenes it wrote for that ticket.
- Visitor addresses are never stored, only a code that changes every day.
- If the limits cannot be checked, no video is made.

To run your own copy, deploy this repository to Vercel, add an Upstash Redis store, and set `SARVAM_API_KEY`.

"Ask the teacher" needs two more settings: `SARVAM_AGENT_KEY`, and `SARVAM_AGENT` as `org/workspace/app`. The agent must have a committed version, allow the 11 languages, and should have its own time limit (ours stops at two minutes), because the page's limit is only as good as the browser that keeps it. Without both settings the button is not shown.

"Lesson pack" needs `SARVAM_LESSON_AGENT`, the agent id printed by `scripts/create-lesson-agent.mjs`, and a key: `SARVAM_LESSON_KEY`, falling back to `SARVAM_API_KEY` when it is empty. Without the agent id and a key, the button is not shown. The agent's instructions and output schema are in [`agents/lesson-pack.json`](agents/lesson-pack.json). The page gets a sealed ticket for polling, never the key or the agent's session and response ids, and the server checks every field of the answer before the page shows it. On the public site a lesson pack needs the signed ticket of the video it was made from, so a sample opens its saved pack instead of asking the agent for a new one. A script for a lesson pack is at most 3,120 characters, the title and all the narrations together (the most a finished video can have).

</details>

## Known limits

- A presenter's mouth follows how loud and how bright the voice sounds. It does not form each letter.
- Self Review does not catch everything. Shapes can still leave the screen, and small labels can be wrong.
- Scripts are written by AI. Check facts before you rely on them.
- No native speaker has checked every language yet. Corrections are welcome.
- MP4 downloads and the comic page work in Chrome and Edge for now, not yet in Safari, Firefox or on an iPhone.
- A film saved as one file was tried in Chrome and in WebKit, the engine of Safari, on a Mac. It has not been tried on a phone or in Firefox yet. The sizes above are for the ready films, whose voices are MP3. A film you make here has a larger kind of sound file (WAV): one with two languages was 4.5 MB. That was tried on a computer with a stand-in for Sarvam, not with a new film on the live site. In it the picture does not move with an expressive voice, as it does on the site.

## Related work

Making videos by writing code is not a new idea, and neither is the name. **[Code2Video](https://github.com/showlab/Code2Video)** by Show Lab ([paper](https://arxiv.org/abs/2510.01174), ICML 2026) makes teaching videos with a planner, a coder and a critic that write Manim, a Python animation library. This project is separate and is not connected to it. What this one works on is Indian languages and voice: scenes that play in the browser, one video that changes language while it plays, and narration that acts.

## Also by me: Sarvam Harness

**[Sarvam Harness](https://github.com/saivenkat280506/Sarvam-harness)** is an AI agent app for desktop and web, centred on Sarvam's models. I made it before the hackathon, on top of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT). It is not part of this entry.

The code in this repository was written from 25 December 2026, with one exception: the site's colours, card and topic box shapes and flower (in [`site.css`](web/site.css), [`flower.svg`](web/images/flower.svg)) come from Sarvam Harness. On the first day it also held a copy of Sarvam Harness, which was removed that evening and is still in the history.

## Licence and credits

The 3D showcase uses [three.js](https://threejs.org) (MIT), kept in [`web/vendor/three`](web/vendor/three) with its licence. "Ask the teacher" uses Sarvam's [Voice Agents SDK](https://www.npmjs.com/package/@sarvam/voice-agents-sdk) (MIT), kept in [`web/vendor/sarvam-voice`](web/vendor/sarvam-voice) with its licence and a list of our changes.

Code2Video is [MIT](LICENSE). Its letters are [Anek](https://github.com/EkType/Anek) by Ek Type, under the [SIL Open Font License](web/fonts/ANEK-LICENSE.txt).
