# Sarvam UI reference and harness mapping

Reference: [sarvam.ai](https://www.sarvam.ai/)
Captured: 2026-11-30 from the live homepage at a 912 × 912 browser viewport.

The homepage snapshot showed a warm white surface, a soft saffron-to-blue hero glow, an oversized serif headline, and restrained call-to-action styling. The page title identified Sarvam as India's full-stack sovereign AI platform. The hero headline read “AI for all from India.” Its interactive demo area exposed Indus Cowork, Voice Agents, Text to Speech, Speech to Text, and Parse. The page also linked to account sign-up, login, developer APIs, and contact.

The capture was made in the browser with the visible page and accessibility tree. The available workspace did not expose a separate REA integration. The snapshot was used as a visual and interaction reference; this file records its observed structure and the implementation mapping.

## Mapping to the Sarvam Harness base

- The existing conversation home, session history, workspaces, composer, attachments, voice controls, and agent tools remain the functional app surfaces.
- The sidebar shows the text name “Harness” with “powered by Sarvam AI” attribution. There is no logo mark; app icons are a plain gradient tile.
- The conversation home uses the Sarvam-style serif heading and a quiet saffron-to-indigo glow.
- Shared theme tokens recolor chat, plugin management, settings, automation, workspace, and other bundled views in both light and dark modes.
- Sarvam 105B is available from the model selector through the Sarvam v2 OpenAI-compatible chat endpoint.

## Enable Sarvam chat

Open **Settings → Models**, select the **Sarvam AI** provider, and enter a Sarvam API subscription key for the `SARVAM_API_KEY` credential reference. Select **Sarvam 105B** for a conversation. The route targets `https://api.sarvam.ai/v2`; the endpoint and 128K context window follow Sarvam's current [model documentation](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b) and [Chat Completions v2 reference](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2).

## Studio pages

The sidebar adds Text to Speech, Speech to Text, Translate and Documents. The browser calls authenticated, owner-only routes under `/studio/sarvam` in `packages/client/ui-brand-official` (`src/studio-host.ts`), which hold the `SARVAM_API_KEY` credential. Run `DSH_BUILD_CLIENT_PROFILE=official pnpm run build`, then start the `dsh-sarvam` entry in the parent folder's `.claude/launch.json`.

Limits: speech-to-text clips under 30 seconds, documents up to 20 pages and about 14 MB, voices limited to 12 Bulbul v3 speakers. Page copy is English only and not yet in the locale dictionaries.

## Navigation

The official build splits the sidebar into an area rail (Agent, Studio, Explore, Extend) and the chosen area's panel (`packages/client/ui-sidebar/src/client/areas.ts`). The home offers starter chips, and the Explore page lists capabilities that open an example request. Desktop shells keep the single-column sidebar.

## UI kit mapping

`packages/client/ui-theme/src/styles/sarvam-theme.css` maps the supplied Sarvam UI kit (tokens.json 1.0.0, plus motion, overlay shadow and tooltip values from its component reference v2) onto harness theme variables: white ground, `#E6651B` accent, `#A5460F` hover and links, neutral ink and hairlines. Dark mode is derived, since the kit defines none. The kit's gradient appears only as a band on the empty home. Season Mix, Matter and Matter Mono are named first in the font stacks but their files are not in the repository (licensed faces); bundled Newsreader and Figtree render otherwise.
\nLayout pass (site captures of 2026-11-30, used for reference only; no images or copy are included): centred serif page headings, pill buttons, near-black primary actions in light mode, and a soft indigo wash on the empty home.\n
## Sheet layout (from the signed-in Sarvam app, viewed 2026-11-30 for reference only)

The web app shows the sidebar and the page as rounded sheets on a grey canvas, lists New Session as a navigation row, groups the Studio entries under a label, joins the workspace controls to the top of the home composer, places Studio shortcut cards under it through the `conversation.hero.footer` slot, and lays out the Plugins page as featured tiles above a two-column list. Icons and copy are this project's own. The earlier home gradient wash and `SarvamFrame` were removed.
