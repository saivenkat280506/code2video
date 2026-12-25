/** The composer's `/` and `@` menus as pure logic: token detection, filtering, ordering and text replacement. */

export type PanelTab = 'changes' | 'terminal' | 'files' | 'context' | 'computer'

export interface Suggestion {
  name: string
  description: string
  kind: 'app' | 'command' | 'skill' | 'plugin' | 'server' | 'manage' | 'file' | 'directory'
  /** App commands and menu actions run in the browser and are never sent to the model. */
  run?(): void
}

/** Most files listed under `@`. */
export const FILE_LIMIT = 20

/** The command name being typed, when the whole message is one `/word`. */
export const slashQuery = (text: string): string | undefined => text.startsWith('/') && !/\s/.test(text) ? text.slice(1).toLowerCase() : undefined

/** The `@word` or unfinished `@"quoted path` at the end of the message; empty for a bare `@`. */
const MENTION = /(?:^|\s)@(?:"([^"]*)|([^\s@"]*))$/
export function mentionQuery(text: string): string | undefined {
  const match = MENTION.exec(text)
  return match ? match[1] ?? match[2] : undefined
}

/** App commands for this screen, leaving out any name a Host command or skill already uses. */
export function appCommands(
  options: { panel?(tab: PanelTab): void; newChat?(): void; chooseFolder?(): void },
  host: readonly Suggestion[],
): Suggestion[] {
  const { panel, newChat, chooseFolder } = options
  const all: Array<[string, string, (() => void) | undefined]> = [
    ...([['context', 'Show context and usage'], ['files', 'Browse the files in this folder'], ['terminal', 'Open a terminal'], ['changes', 'Review file changes'], ['computer', 'Show computer use']] as const)
      .map(([tab, description]): [string, string, (() => void) | undefined] => [tab, description, panel && (() => panel(tab))]),
    ['new', 'Start a new chat', newChat],
    ['folder', 'Choose a folder', chooseFolder],
  ]
  return all.flatMap(([name, description, run]) => run && !host.some(item => item.name === name) ? [{ name, description, kind: 'app' as const, run }] : [])
}

const ORDER: Partial<Record<Suggestion['kind'], number>> = { app: 0, command: 1, skill: 2 }

/** Every match, grouped as app commands, Host commands, then skills; names starting with the query lead their group. */
export function slashMatches(items: readonly Suggestion[], query: string): Suggestion[] {
  const starts = (item: Suggestion) => Number(item.name.toLowerCase().startsWith(query))
  return items.filter(item => item.name.toLowerCase().includes(query))
    .sort((a, b) => (ORDER[a.kind] ?? 3) - (ORDER[b.kind] ?? 3) || starts(b) - starts(a))
}

/**
 * The row highlighted before any arrow key: the exactly typed name, otherwise the first.
 * The manage row leaves the page, so it is never the default; -1 when it is the only row.
 */
export function defaultPick(matches: readonly Suggestion[], query: string | undefined): number {
  const exact = matches.findIndex(item => item.name.toLowerCase() === query)
  return exact >= 0 ? exact : matches.findIndex(item => item.kind !== 'manage')
}

/** The message without its unfinished `@` token. */
export const withoutMention = (text: string): string => text.replace(/@(?:"[^"]*|[^\s@"]*)$/, '')

/** The app command typed in full, if the message is exactly one. */
export const appCommandOf = (text: string, items: readonly Suggestion[]): Suggestion | undefined =>
  items.find(item => item.kind === 'app' && text.trim() === `/${item.name}`)

/** The `@` rows: matching plugins and tool servers with their manage row, then files. */
export function mentionMatches(plugins: readonly Suggestion[], files: readonly Suggestion[], query: string): Suggestion[] {
  const wanted = query.toLowerCase()
  const matching = plugins.filter(item => item.kind !== 'manage' && item.name.toLowerCase().includes(wanted))
  // The manage row must not become the default choice while a file path is being typed.
  const manage = plugins.filter(item => item.kind === 'manage' && (matching.length > 0 || item.name.toLowerCase().includes(wanted)))
  return [...matching, ...manage, ...files.slice(0, FILE_LIMIT)]
}

/** The message after choosing a row that inserts text. */
export function applySuggestion(text: string, item: Suggestion): string {
  if (item.kind === 'command' || item.kind === 'skill' || item.kind === 'app') return `/${item.name} `
  let insert: string
  // Plugins are deliberately not written as `@` tokens: the Host tells the model those are file paths.
  if (item.kind === 'plugin') insert = `[Use the ${item.name} plugin] `
  else if (item.kind === 'server') insert = `[Use the ${item.name} tool server] `
  else {
    const path = `${item.name}${item.kind === 'directory' ? '/' : ''}`
    insert = /\s/.test(path) ? `@"${path}" ` : `@${path} `
  }
  return text.replace(/@(?:"[^"]*|[^\s@"]*)$/, () => insert)
}
