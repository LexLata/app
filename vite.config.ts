import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react()],
  build: {
    // Vites bisherige Browserziele einschließlich des expliziten WKWebView-Ziels.
    target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    rollupOptions: { input: ['index.html', 'ziehvorschau.html'] },
  },
  resolve: {
    // Ersetzt das vormals genutzte Plugin `vite-tsconfig-paths` – seit Vite 8
    // wird tsconfig-paths-Auflösung nativ unterstützt.
    tsconfigPaths: true,
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // Rust-Dateien und erzeugte Arbeitsdaten lösen keine Frontend-Aktualisierung aus.
      ignored: ['**/src-tauri/**', '**/arbeitsdaten/**'],
    },
  },
}));
