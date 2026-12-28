// Après le build des écrans : le manifeste, les icônes de Rails, puis le service worker avec la liste des fichiers à garder.
import { createHash } from "node:crypto"
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "vite"
import { type Precache, SHELL_URL, type ShellFile } from "../src/worker/shell.ts"

const APP = join(dirname(fileURLToPath(import.meta.url)), "..")
const RAILS = join(APP, "../../..")
const ICONS = ["icon-192.png", "icon.png", "icon-maskable.png", "apple-touch-icon.png", "favicon.ico"]

const read = (path: string) => readFileSync(join(RAILS, path), "utf8")

/** Les couleurs viennent de config/application.rb (config.x.pwa), comme celles de la fiche de Rails. */
export function manifest(application: string) {
  const color = (name: string) => {
    const found = new RegExp(`${name}: "(#[0-9a-f]{6})"`).exec(application)?.[1]
    if (!found) throw new Error(`${name} introuvable dans config/application.rb`)
    return found
  }
  return {
    id: "/",
    name: "Lnclass essai",
    short_name: "Lnclass essai",
    description: "L'essai de l'app Lnclass : leçons et exercices, avec ou sans réseau.",
    lang: "fr",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    theme_color: color("theme_color"),
    background_color: color("background_color"),
    icons: [
      { src: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/icon.png", type: "image/png", sizes: "512x512" },
      { src: "/icon-maskable.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  }
}

/** Les polices de formules rares (gothique, script…) attendent d'être lues : elles ne servent dans aucune leçon courante. */
const RARE = /^KaTeX_(Caligraphic|Fraktur|SansSerif|Script|Typewriter)/
/** Lu par le système seulement, quand l'app s'installe. */
const NOT_KEPT = ["/icon-maskable.png", "/apple-touch-icon.png", "/favicon.ico", "/sw.js"]

export const isKept = (url: string): boolean => !NOT_KEPT.includes(url) && !RARE.test(url.split("/").at(-1) ?? "")

export function listFiles(directory: string): ShellFile[] {
  const paths = readdirSync(directory, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  return paths
    .map((entry) => {
      const file = join(entry.parentPath, entry.name)
      const path = file.slice(directory.length).replaceAll("\\", "/")
      const integrity = `sha256-${createHash("sha256").update(readFileSync(file)).digest("base64")}`
      return { url: path === "/index.html" ? SHELL_URL : path, integrity, hashed: path.startsWith("/assets/") }
    })
    .filter(({ url }) => isKept(url))
    .sort((a, b) => (a.url < b.url ? -1 : 1))
}

async function buildWorker(out: string): Promise<void> {
  // Le service worker n'est pas dans la liste : on retire celui d'un build précédent avant de compter.
  rmSync(join(out, "sw.js"), { force: true })
  const files = listFiles(out)
  if (!files.some((file) => file.url === SHELL_URL)) throw new Error("index.html absent du build")
  await build({
    configFile: false,
    root: APP,
    logLevel: "warn",
    publicDir: false,
    build: {
      outDir: out,
      emptyOutDir: false,
      target: "chrome111",
      rollupOptions: { input: join(APP, "src/worker/worker.ts"), output: { format: "iife", entryFileNames: "sw.js" } },
    },
  })
  const code = readFileSync(join(out, "sw.js"), "utf8")
  if (!code.includes("__PRECACHE__")) throw new Error("place de la liste introuvable dans le service worker")
  const version = createHash("sha256").update(code).update(JSON.stringify(files)).digest("hex").slice(0, 12)
  const precache: Precache = { version, files }
  writeFileSync(
    join(out, "sw.js"),
    code.replaceAll("__PRECACHE__", () => `(${JSON.stringify(precache)})`),
  )
  console.log(`service worker ${version} : ${files.length} fichiers gardés`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(APP, process.env["OUT_DIR"] ?? "dist-app", "client")
  for (const icon of ICONS) copyFileSync(join(RAILS, "public", icon), join(out, icon))
  writeFileSync(join(out, "manifest.webmanifest"), JSON.stringify(manifest(read("config/application.rb")), null, 2))
  await buildWorker(out)
}
