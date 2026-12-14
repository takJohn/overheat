import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  server: {
    port: 5173,
    open: false,
    // A full reload discards the current run. Opt in with npm run dev -- --mode live.
    hmr: mode === 'live',
  },
}));
