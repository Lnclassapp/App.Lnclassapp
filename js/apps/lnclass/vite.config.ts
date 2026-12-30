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
import { flattenImports } from "./scripts/flatten-imports.ts"
import { trimRoutes } from "./scripts/trim-routes.ts"

const RAILS = fileURLToPath(new URL("../../../", import.meta.url))
const IMAGES = join(RAILS, "app/assets/images")

/** Une image changée change l'adresse de toutes : elles restent un an dans le cache du téléphone. */
function imagesVersion(): string {
  const hash = createHash("sha256")
  for (const path of globSync("**/*.*", { cwd: IMAGES }).sort()) hash.update(path).update(readFileSync(join(IMAGES, path)))
  return hash.digest("hex").slice(0, 8)
}

// Ce que portent tous les écrans de l'espace connecté, et seulement eux : un visiteur ne le charge pas.
const SHELL =
  /src\/(web\/(layouts\/shell|components\/(account-menu|navigation|dropdown|theme-switch|avatar|first-exercise-prompt|offline-banner)|lib\/(navigation|theme)|screens\/offline\/use-status)\.tsx?|i18n\/generated\/shared\/(theme_switch|offline)\.ts)$/

writeAssets()

export default defineConfig({
  resolve: { alias: { "@figures": join(RAILS, "app/javascript/lib/figures"), "@fonts": join(RAILS, "app/assets/fonts") } },
  define: { __ASSETS_VERSION__: JSON.stringify(imagesVersion()) },
  server: { fs: { allow: [RAILS] }, proxy: { "/api": { target: process.env.API_URL ?? "http://127.0.0.1:4100", changeOrigin: false } } },
  // Chrome 111 : le plus ancien navigateur de la liste (ADR-0051).
  build: {
    target: "chrome111",
    assetsInlineLimit: 0,
    // La page annonce déjà ses morceaux ; les redire dans le code de chaque route pesait 9 Ko partout (`flattenImports` y supplée). Le style, lui, doit précéder l'écran.
    modulePreload: {
      resolveDependencies: (_, files, { hostType }) => (hostType === "js" ? files.filter((file) => file.endsWith(".css")) : files),
    },
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                // Change rarement : le téléphone le garde d'une livraison à l'autre.
                {
                  name: "framework",
                  test: /node_modules\/(react|react-dom|scheduler|@tanstack|use-sync-external-store)\//,
                  priority: 3,
                  tags: ["$initial"],
                },
                { name: "app", tags: ["$initial"], priority: 2 },
                { name: "shell", test: SHELL, priority: 1, includeDependenciesRecursively: false },
              ],
            },
          },
        },
      },
    },
    // Le nom que charge src/server/main.ts.
    ssr: { build: { rolldownOptions: { output: { entryFileNames: "server.js" } } } },
  },
  plugins: [
    tanstackStart({
      srcDirectory: "src/web",
      router: { entry: "router", routesDirectory: "routes", generatedRouteTree: "routeTree.gen.ts" },
      server: { entry: "entry-server" },
    }),
    react(),
    tailwindcss(),
    designApi(),
    trimRoutes(),
    flattenImports(),
  ],
})
