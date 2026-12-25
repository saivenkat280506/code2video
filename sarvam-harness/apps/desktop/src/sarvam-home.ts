/**
 * Give the packaged application its own data folders, so a first install starts empty instead of reading another
 * harness installation's chats, keys and settings. Imported before any module reads either location.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'

if (app?.isPackaged) {
  process.env.DSH_HOME ||= join(homedir(), '.sarvam-harness')
  app.setPath('userData', join(app.getPath('appData'), 'Sarvam Harness'))
}
