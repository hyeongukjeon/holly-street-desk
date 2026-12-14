import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
// `vite --mode mock` swaps @forge/bridge for a local stub so the UI can be previewed outside Jira.
export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: 'build', emptyOutDir: true, assetsInlineLimit: 0 }, // Forge CSP blocks data: fonts
  resolve: mode === 'mock' ? { alias: { '@forge/bridge': fileURLToPath(new URL('./dev/mock-bridge.js', import.meta.url)) } } : {},
  publicDir: false,
}));
