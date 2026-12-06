import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The test site on GitHub Pages is served from /<repository name>/; the build there passes it
  // in. Everywhere else the app sits at the root.
  base: process.env.PAGES_BASE ?? '/',
  // three.js is only reached through a lazy import. Naming it here lets the dev server prepare
  // it at start; otherwise it finds it on first opening the 3D view and reloads the page, which
  // would throw away the undo history.
  optimizeDeps: {
    include: ['three', 'three/addons/controls/OrbitControls.js'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
