import { createHash } from "node:crypto"
import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { writeAssets } from "./scripts/assets.ts"
import { designApi } from "./scripts/design-api.ts"

const RAILS = fileURLToPath(new URL("../../../", import.meta.url))
const IMAGES = join(RAILS, "app/assets/images")

/** Une image changée change l'adresse de toutes : elles restent un an dans le cache du téléphone. */
function imagesVersion(): string {
  const hash = createHash("sha256")
  for (const path of globSync("**/*.*", { cwd: IMAGES }).sort()) hash.update(path).update(readFileSync(join(IMAGES, path)))
  return hash.digest("hex").slice(0, 8)
}

writeAssets()

export default defineConfig({
  resolve: { alias: { "@figures": join(RAILS, "app/javascript/lib/figures"), "@fonts": join(RAILS, "app/assets/fonts") } },
  define: { __ASSETS_VERSION__: JSON.stringify(imagesVersion()) },
  server: { fs: { allow: [RAILS] }, proxy: { "/api": { target: process.env.API_URL ?? "http://127.0.0.1:4100", changeOrigin: false } } },
  // Chrome 111 : le plus ancien navigateur de la liste (ADR-0051).
  build: { target: "chrome111", assetsInlineLimit: 0 },
  // Le nom que charge src/server/main.ts.
  environments: { ssr: { build: { rolldownOptions: { output: { entryFileNames: "server.js" } } } } },
  plugins: [
    tanstackStart({
      srcDirectory: "src/web",
      router: { entry: "router", routesDirectory: "routes", generatedRouteTree: "routeTree.gen.ts" },
      server: { entry: "entry-server" },
    }),
    react(),
    tailwindcss(),
    designApi(),
  ],
})
