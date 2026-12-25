---
description: "Harness product name, home shortcuts, and Sarvam Studio pages for the web client."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

English | [中文](README.zh.md)

## Summary

This package shows the Harness product name with its Sarvam AI attribution, adds four Studio pages that call Sarvam (Text to Speech, Speech to Text, Translate, Documents), a local Voice Library, and an Explore page of capabilities, and places starter chips under the composer on the blank home. It ships no logo artwork. The Studio pages add no content to a conversation and no model requests to the agent.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The shipped Web and Desktop compositions mount this plugin. Add a `SARVAM_API_KEY` credential under **Settings → Models → Sarvam AI**, or set it in the environment of a composition without a credential store.

### Choosing the profile

`DSH_CLIENT_BUILD_PROFILE` selects whether the sidebar shows the Harness name: an `official` build registers it, and any other value keeps the shell's local-build label. The home shortcuts and Studio pages are registered in every profile. `DSH_CLIENT_TITLE` sets the browser title.

### Studio pages

Open a page from the Studio area of the sidebar. Speech to Text takes a recording or an audio file under 30 seconds. Documents reads a PDF or image of up to 20 pages. Both reject files over 14 MB before uploading them.

Each page puts its form beside two tabs. Code shows the request the form would send, as JavaScript that reads the key from `SARVAM_API_KEY`; Output shows the result and takes over when a request is run. A link in the title bar opens the matching Sarvam API reference. Narrow windows stack the tabs under the form.

### Voice Library

Add your own audio files, then name them, file them under a use case and gender, and play them in the bar at the foot of the page. Favourites appear as featured cards. The page ships no voices. Files stay in this browser's IndexedDB and are never uploaded.

### Explore page

Open Explore from its area of the sidebar. Choosing a card starts a conversation with that card's example request in the composer. The filters narrow the cards to code, research, planning or language work.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The browser half ([`src/client/index.ts`](src/client/index.ts)) registers the dictionaries, the `main` panels and their `sidebar.panellist` rows, the `conversation.hero.footer` starters, the Explore panel, an empty hero mark, and, in `official` builds, the sidebar mark and name. The sidebar mark is a panel glyph marked rail-only, so the collapsed rail keeps a visible expand control. The node half ([`src/index.ts`](src/index.ts)) registers one authenticated, owner-only prefix route, `/studio/sarvam`, whose handler ([`src/studio-host.ts`](src/studio-host.ts)) validates a JSON body, adds the API key, and calls Sarvam. The key never reaches the browser.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ui-sidebar](../ui-sidebar/README.md) — declares the brand slots and the panel list.
- [ui-conversation](../ui-conversation/README.md) — declares the hero mark and footer slots.
- [Sarvam reference notes](../../../SARVAM_REFERENCE.md) — records the API routes and limits used.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package contributes browser pages and a Host proxy for them; nothing here reaches an agent's model request.

#### KV Cache effect

None; this package neither assembles nor sends an agent's provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Fixed Sarvam models** — the model of each Studio page and the API address are constants rather than `Config` fields.
- **Short clips only** — Speech to Text uses the REST route, so longer audio needs Sarvam's batch API.
- **Twelve voices** — Text to Speech lists a fixed set of Bulbul v3 speakers.
- **Fixed capability list** — the Explore cards are written in the package and do not follow which tools the active preset mounts.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
