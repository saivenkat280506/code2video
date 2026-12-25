import { readdirSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { clientBuildEnvironmentDefines } from '../../../scripts/client-build-environment.ts'

const at = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url))
const store = at('../../../node_modules/.pnpm/')
/** Resolve a package already installed in the workspace store; the Sarvam app adds no installs. */
function installed(name: string, version: string): string {
  const dir = readdirSync(store).find(entry => entry === `${name.replace('/', '+')}@${version}` || entry.startsWith(`${name.replace('/', '+')}@${version}_`))
  if (dir === undefined) throw new Error(`sarvam web: ${name}@${version} is not installed`)
  return `${store}${dir}/node_modules/${name}`
}

export default defineConfig({
  root: at('.'),
  base: './',
  plugins: [react()],
  build: { target: 'es2022', outDir: at('../dist-sarvam'), emptyOutDir: true, rollupOptions: { input: [at('index.html'), at('code2video/index.html')] } },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: /^@deepseek-ai\/dsh-cua\/remote$/, replacement: at('../../../packages/experimental/cua/lib/typert.remote-client.js') },
      { find: /^node:module$/, replacement: at('../src/node-module-stub.ts') },
      { find: /^@deepseek-ai\/cordis-plugin-loader$/, replacement: realpathSync(at('../../../packages/client/web/node_modules/@deepseek-ai/cordis-plugin-loader')) },
      { find: /^marked$/, replacement: `${installed('marked', '18.0.11')}/lib/marked.esm.js` },
      { find: /^dompurify$/, replacement: `${installed('dompurify', '3.4.16')}/dist/purify.es.mjs` },
      { find: /^@xterm\/xterm\/css\/xterm\.css$/, replacement: `${installed('@xterm/xterm', '6.0.0')}/css/xterm.css` },
      { find: /^@xterm\/xterm$/, replacement: `${installed('@xterm/xterm', '6.0.0')}/lib/xterm.mjs` },
      { find: /^@xterm\/addon-fit$/, replacement: `${installed('@xterm/addon-fit', '0.11.0')}/lib/addon-fit.mjs` },
    ],
  },
  define: {
    ...clientBuildEnvironmentDefines(process.env),
    'process.versions.node': '"0.0.0"',
    'process.execArgv': '[]',
    'process.platform': '"browser"',
    'process.env.CORDIS_SHARED': 'undefined',
  },
})
