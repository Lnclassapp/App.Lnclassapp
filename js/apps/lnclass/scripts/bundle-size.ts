// Le poids du JavaScript envoyé au téléphone, écran par écran : cible 130 Ko (gzip) pour un écran simple.
import { globSync, readFileSync } from "node:fs"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"
import { gzipSync } from "node:zlib"

type Route = { parent?: string; preloads?: string[]; scripts?: { attrs?: { src?: string } }[]; children?: string[] }

const DIST = join(import.meta.dirname, "../dist")
const BUDGET = 130 * 1024

const [manifestFile] = globSync("**/_tanstack-start-manifest*.js", { cwd: join(DIST, "server") })
if (!manifestFile) throw new Error("manifeste du rendu serveur introuvable : lancer `vite build` d'abord")
const module: { tsrStartManifest(): { routes: Record<string, Route> } } = await import(
  pathToFileURL(join(DIST, "server", manifestFile)).href
)
const { routes } = module.tsrStartManifest()

const sizes = new Map(
  globSync("assets/*.js", { cwd: join(DIST, "client") }).map((file) => [
    basename(file),
    gzipSync(readFileSync(join(DIST, "client", file))).length,
  ]),
)
const parents = new Map(Object.entries(routes).flatMap(([id, { children = [] }]) => children.map((child) => [child, id] as const)))

function filesOf(id: string | undefined, files = new Set<string>()): Set<string> {
  const route = id === undefined ? undefined : routes[id]
  if (id === undefined || !route) return files
  for (const file of [...(route.preloads ?? []), ...(route.scripts ?? []).map((script) => script.attrs?.src ?? "")])
    if (file.endsWith(".js")) files.add(basename(file))
  return filesOf(parents.get(id), files)
}

const kilo = (bytes: number) => `${(bytes / 1024).toFixed(1).replace(".", ",")} Ko`
const weights = Object.keys(routes)
  .map((id) => [id, [...filesOf(id)].reduce((total, file) => total + (sizes.get(file) ?? 0), 0)] as const)
  .sort((a, b) => b[1] - a[1])
for (const [id, weight] of weights) console.log(`${kilo(weight).padStart(9)}  ${weight > BUDGET ? "TROP LOURD  " : ""}${id}`)
