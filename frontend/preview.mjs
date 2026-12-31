// Local review only. Do not publish the embedded reference footage.
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const root = fileURLToPath(new URL('.', import.meta.url))
const localLandingMedia = fileURLToPath(new URL('./src/pages/auth/landingMedia.js', import.meta.url))
process.chdir(root)
const { output } = await build({
  root,
  configFile: false,
  envFile: false,
  envPrefix: 'AGRIMART_PREVIEW_',
  mode: 'local-review',
  resolve: { alias: { '@landing-media': localLandingMedia } },
  plugins: [react()],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:1'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('local-preview-only'),
  },
  build: {
    write: false,
    assetsInlineLimit: 8 * 1024 * 1024,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})

const js = output.find(file => file.type === 'chunk' && file.isEntry).code
const css = output.find(file => file.fileName.endsWith('.css')).source
const html = output.find(file => file.fileName === 'index.html').source
  .replace(/\s*<link rel="icon"[^>]+>/, '')
  .replace(/<link rel="stylesheet"[^>]+>/, () => `<style>${css}</style>`)
  .replace(/<script type="module"[^>]*><\/script>/, () =>
    `<script type="module">${js.replaceAll('</script', '<\\/script')}</script>`)
if (html.includes('/assets/') || !html.includes('<style>') || !html.includes('<script type="module">')) {
  throw Error('Expected a self-contained preview')
}
await mkdir('dist', { recursive: true })
await writeFile('dist/AgriMart-preview.html', html)
console.log('Wrote dist/AgriMart-preview.html')
