# Sarvam Voice Agents SDK, vendored

`@sarvam/voice-agents-sdk` 0.0.42 (MIT, see LICENSE), used only by "Ask the teacher" on /play. It loads when a talk starts.

Source: https://registry.npmjs.org/@sarvam/voice-agents-sdk/-/voice-agents-sdk-0.0.42.tgz
Integrity: sha512-j+5Y+FQiCiVQyUs1HZ9c26FkHtm3lThSEezZ44zAIYWfnS2U6YKH7uDqYsGMNfT0kUfnoDp13SUjtrVJTzDynw==

These are the files of `dist/` that a voice talk in a browser needs: `modules/voice-agent.js`, `interfaces/browser.js` and what they import. The text agent, React Native and the type files are left out.

Changed, so that they load without a bundler and keep quiet:

- Import paths have their file endings (`"../types"` is `"../types/index.js"`), and the `sourceMappingURL` lines are gone.
- `modules/socket-manager.js`, `modules/voice-agent.js`, `utils/audio-queue.js` and `utils/message.js` start with a silent `console` of their own. The original prints the one-time link of each talk, and what people say.
- `modules/socket-manager.js`: the browser's 100 ms sending timer stops when its connection is closed. The original never stops it.

What this site does differently is in `web/teacher-agent.js`, which extends these classes: the link comes from our server, so there is no key in the browser.
