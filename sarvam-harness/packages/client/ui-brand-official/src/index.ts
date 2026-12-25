/**
 * Brand plugin, node half: authenticated routes that call Sarvam's speech,
 * translation and document APIs for the Studio pages. The key stays on the Host.
 */
import { handleStudio, STUDIO_PATH, type StudioRequest, type StudioResponse } from './studio-host.ts'

/**
 * Host services this half needs. `credentials` is injected (not only looked up) so the Studio routes see the
 * profile's credential store: a key saved in Settings must win over a stale SARVAM_API_KEY in the environment.
 */
export const inject = ['webServer', 'credentials']

/** The members of the Host context this half uses; the loader supplies the full context. */
export interface StudioHostContext {
  effect(run: () => () => void, label: string): unknown
  webServer: {
    register(route: {
      kind: 'prefix'
      auth: 'required'
      path: string
      handler: (req: StudioRequest, res: StudioResponse, peer?: { principal: { kind: string } }) => Promise<void>
    }): () => void
  }
  get(name: 'credentials'): { resolve(ref: string): Promise<{ value: string } | undefined> } | undefined
}

/**
 * Register the Studio API routes.
 * @param ctx - Host plugin context.
 */
export function apply(ctx: StudioHostContext): void {
  // The store resolves a saved key first, then the environment and .env files.
  const apiKey = async (): Promise<string | undefined> => (await ctx.get('credentials')?.resolve('SARVAM_API_KEY'))?.value
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    auth: 'required',
    path: STUDIO_PATH,
    handler: async (req, res, peer) => {
      const owner = peer?.principal.kind === 'owner'
      await handleStudio(req, res, { owner, apiKey, fetch })
    },
  }), 'ui-brand-official: Studio API')
}
