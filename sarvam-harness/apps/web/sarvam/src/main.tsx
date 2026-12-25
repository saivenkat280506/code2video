/**
 * Sarvam Harness web entry. Boots only the harness's headless client plugins
 * (transport, remotes, controllers) and renders this app's own interface over
 * them; none of the bundled DeepSeek screens are activated.
 */
import { createRoot } from 'react-dom/client'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { applyIndexInjections, getStaticModules } from '@deepseek-ai/dsh-client-web'
import cuaRemote from '@deepseek-ai/dsh-cua/remote'
import { App, stored } from './app.tsx'
import { applyTheme } from './themes.ts'
import { createHarness, createSlot } from './harness.ts'
import './styles.css'

/** Allow-list of Host-advertised client plugins; everything else (every `ui-*` screen) stays inactive. */
const HEADLESS = [
  'client-modules', 'typert-registry', 'client-connection', 'api-gateway', 'api-remotes', 'client-file-upload',
  'api-session-controller', 'api-workspace-controller', 'api-job-controller', 'api-terminal-controller',
].map(name => `@deepseek-ai/dsh-${name}`)

const NAMESPACES = [
  'session', 'workspaceFiles', 'permissionPresets', 'pluginManager', 'mcpManager', 'schedule', 'settings', 'credentials', 'agentPresets', 'skills', 'commands', 'userQuestions', 'directoryPicker', 'llm',
]

/** The desktop shell hands over boot injections and the stream URL; a browser page has them inline. */
async function desktopHandoff(win: any): Promise<void> {
  const desktop = win.dshDesktopBoot
  if (desktop === undefined) return
  const gate = win.__DSH_BOOT_READY__
  if (gate === undefined) throw new Error('desktop boot readiness is missing')
  try {
    const { injections, streamBaseUrl } = await desktop.ready()
    win.__DSH_TRANSPORT__ = { ownsHost: true, streamBaseUrl }
    await applyIndexInjections(injections, (src: string) => new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.onload = () => resolve()
      script.onerror = () => reject(new Error(`failed to load ${src}`))
      document.head.append(script)
    }))
    gate.resolve()
  } catch (error) {
    gate.reject(error)
    void desktop.failed(error instanceof Error ? error.message : String(error))
  }
}

async function boot(container: HTMLElement): Promise<void> {
  const win = window as any
  // Before the first paint that matters, so a dark theme does not start out light.
  applyTheme(stored('sarvam-theme', 'light'))
  // The desktop shell draws its own title bar area: leave room for the macOS window buttons and let the top edge drag the window.
  if (win.dshDesktopBoot !== undefined) document.documentElement.classList.add('desktop', ...(/Mac/.test(navigator.platform) ? ['mac'] : []))
  void desktopHandoff(win)
  await win.__DSH_BOOT_READY__?.promise
  if (win.__ModuleLoader__ === undefined) throw new Error('Open this page through the Sarvam Harness server (dsh web).')
  const transport = win.__DSH_TRANSPORT__
  const modules = win.__ModuleLoader__.create({
    boot: win.__DSH_BOOT__, staticModules: getStaticModules(),
    ...transport?.loadBundle === undefined ? {} : { loadBundle: transport.loadBundle },
    ...transport?.resolveAsset === undefined ? {} : { resolveAsset: transport.resolveAsset },
  })
  const plugins = modules.manifest.plugins.filter((row: { id: string }) => HEADLESS.includes(row.id))
  const missing = HEADLESS.filter(id => !plugins.some((row: { id: string }) => row.id === id))
  if (missing.length > 0) console.warn('Host does not advertise:', missing.join(', '))

  const ctx = new Context()
  await ctx.plugin(Loader)
  const loader = (ctx as any).loader
  loader.internal = modules
  await modules.entries.start(loader, { ...modules.manifest, plugins })
  await loader.await()

  // Computer use is an optional bundle: its Remote is mounted beside the interface and never gates startup.
  const computer = createSlot<any>()
  // Mounting registers with `typert`, so that service is injected alongside `remote`.
  ctx.inject(['remote', 'typert'] as any, (scope: any) => {
    scope.remote.$mount(cuaRemote).catch((error: unknown) => { console.warn('sarvam: computer access', error) })
  })
  ctx.inject(['remote', 'remote.cuaAccess'] as any, (scope: any) => {
    computer.set(scope.remote.cuaAccess)
    scope.effect(() => () => { computer.set(undefined) }, 'sarvam: computer access')
  })

  // Cordis grants access to a Remote namespace only to a scope that injects it by name.
  const services = ['sessions', 'workspaces', 'remote', 'connection', 'webTerminals', ...NAMESPACES.map(name => `remote.${name}`)]
  ctx.inject(services as any, (scope: any) => {
    const harness = createHarness(scope, computer)
    const root = createRoot(container)
    root.render(<App harness={harness} />)
    scope.effect(() => () => { root.unmount() }, 'sarvam: interface')
  })
  setTimeout(() => {
    if (container.querySelector('.boot') === null) return
    const absent = services.filter(name => (ctx as any).get(name) === undefined)
    if (absent.length > 0) container.textContent = `Sarvam Harness could not start. Missing services: ${absent.join(', ')}`
  }, 15000)
}

const root = document.getElementById('root')!
boot(root).catch((error: unknown) => {
  console.error(error)
  root.textContent = `Sarvam Harness could not start: ${error instanceof Error ? error.message : String(error)}`
})
