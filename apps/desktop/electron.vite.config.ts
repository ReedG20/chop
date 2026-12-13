import { resolve } from "node:path"

import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "electron-vite"
import type { Plugin } from "vite"

const shared = resolve(__dirname, "src/shared")

/**
 * The packaged app's page may load its own files and nothing else, except from
 * the loopback server: the preview is framed from it, and thumbnails, the
 * frame shown while trimming and the sound Chop plays are fetched from it. In development Vite needs inline
 * scripts and a websocket, so the policy is only added to real builds.
 */
function contentSecurityPolicy(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: http://127.0.0.1:*",
    "media-src 'self' http://127.0.0.1:*",
    "font-src 'self' data:",
    "frame-src http://127.0.0.1:*",
    "connect-src 'self' http://127.0.0.1:*",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ")
  return {
    name: "chop-csp",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  }
}

export default defineConfig({
  main: {
    resolve: { alias: { "@shared": shared } },
    build: {
      // Workspace packages ship TypeScript source, so they are bundled; every
      // npm dependency stays external and is loaded from node_modules.
      externalizeDeps: { exclude: ["@workspace/composition"] },
      rollupOptions: { input: { index: resolve(__dirname, "src/main/index.ts") } },
    },
  },
  preload: {
    resolve: { alias: { "@shared": shared } },
    build: {
      // A sandboxed preload must be one CommonJS file.
      externalizeDeps: false,
      rollupOptions: {
        input: { index: resolve(__dirname, "src/preload/index.ts") },
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, "src/renderer"),
    resolve: {
      alias: {
        "@shared": shared,
        "@": resolve(__dirname, "src/renderer/src"),
      },
    },
    plugins: [react(), tailwindcss(), contentSecurityPolicy()],
    build: {
      rollupOptions: { input: { index: resolve(__dirname, "src/renderer/index.html") } },
    },
  },
})
