# Code2Video

**No video model. No GPU. Just code.**

Type a topic. An agent writes the script, records the narration and writes every scene as code. Your browser plays it as a video.

Built for the Sarvam Year-End Hackathon (25-30 December 2026) on Sarvam's models, as the video feature of [Sarvam Harness](https://github.com/saivenkat280506/Sarvam-harness). A student project, not an official Sarvam product.

> Work in progress. Started on 25 December 2026.

| Part | What it does | Runs on |
|---|---|---|
| Director | Script and storyboard in simple English, Hindi or Telugu | Sarvam 105B Conversations |
| Voice | Narration | Bulbul |
| Smart Captions | Word timings | Saaras |
| Scene Coder | Writes each scene as HTML, CSS and SVG | GLM 5.3 Flash on Sarvam Token Factory |
| Self Review | Plays each scene, finds mistakes, asks for a fix | Your browser |

## Run

Needs Node.js 24 or newer and a [Sarvam API key](https://indus.sarvam.ai). There is nothing to install.

```bash
cp .env.example .env   # then add your key
npm start
```

Open http://127.0.0.1:4848.

## Licence

MIT
