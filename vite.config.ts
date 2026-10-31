import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Two rules learned the hard way:
  // 1. the Tauri dev window and the browser preview can run at once —
  //    they need SEPARATE dep caches or they EBUSY-fight;
  // 2. caches must live OUTSIDE Dropbox (like the cargo target dir) —
  //    Dropbox locks files mid-write and kills dev servers.
  cacheDir: `${process.env.LOCALAPPDATA}/medici-v8-vite/` +
    (process.env.TAURI_ENV_PLATFORM ? "tauri" : "web"),
})
