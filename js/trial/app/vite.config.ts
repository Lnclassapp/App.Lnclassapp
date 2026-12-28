import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { writeStyles } from "./scripts/styles.ts"

// Les mêmes écrans, deux sorties : « app » (fichiers statiques de la PWA) et « site » (rendu par le serveur).
const target = process.env["TARGET"] === "site" ? "site" : "app"
const rails = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url))

export const alias = {
  "@figures": rails("app/javascript/lib/figures"),
  "@icons": rails("vendor/heroicons"),
  "@images": rails("app/assets/images"),
  "@public": rails("public"),
}

writeStyles()

export default defineConfig({
  resolve: { alias },
  define: { __APP_VERSION__: JSON.stringify(process.env["APP_VERSION"] ?? "essai") },
  server: { fs: { allow: [rails("")] }, proxy: { "/api": "http://127.0.0.1:4100" } },
  build: { outDir: process.env["OUT_DIR"] ?? `dist-${target}`, target: "chrome111", assetsInlineLimit: 2048 },
  plugins: [
    tanstackStart(target === "app" ? { spa: { enabled: true, prerender: { outputPath: "/index.html" } } } : {}),
    react(),
    tailwindcss(),
  ],
})
