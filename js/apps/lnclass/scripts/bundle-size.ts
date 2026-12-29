// Le JavaScript envoyé au téléphone à la première ouverture, écran par écran. Échoue au-dessus du plafond (`bundle-budget.ts`)
// et sur deux morceaux en boucle.
// `node scripts/bundle-size.ts [dossier]` : une autre construction que `dist`.
import { globSync, readFileSync, statSync } from "node:fs"
import { basename, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { gzipSync } from "node:zlib"
import { CONNECTED_BUDGET, EXCEPTIONS, PUBLIC_BUDGET } from "./bundle-budget.ts"

type Route = { parent?: string; preloads?: string[]; scripts?: { attrs?: { src?: string } }[]; children?: string[] }

const DIST = resolve(process.argv[2] ?? join(import.meta.dirname, "../dist"))

// Un dossier qui garde les anciens morceaux a plusieurs manifestes : le dernier écrit compte.
const [manifestFile] = globSync("server/**/_tanstack-start-manifest*.js", { cwd: DIST })
  .map((file) => join(DIST, file))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
if (!manifestFile) throw new Error("manifeste du rendu serveur introuvable : lancer `vite build` d'abord")
const module: { tsrStartManifest(): { routes: Record<string, Route> } } = await import(pathToFileURL(manifestFile).href)
const { routes } = module.tsrStartManifest()

const sizes = new Map(
  globSync("client/assets/*.js", { cwd: DIST }).map((file) => [basename(file), gzipSync(readFileSync(join(DIST, file))).length]),
)
const parents = new Map(Object.entries(routes).flatMap(([id, { children = [] }]) => children.map((child) => [child, id] as const)))

function filesOf(id: string | undefined, files = new Set<string>()): Set<string> {
  const route = id === undefined ? undefined : routes[id]
  if (id === undefined || !route) return files
  for (const file of [...(route.preloads ?? []), ...(route.scripts ?? []).map((script) => script.attrs?.src ?? "")])
    if (file.endsWith(".js")) files.add(basename(file))
  return filesOf(parents.get(id), files)
}

function weightOf(files: Set<string>): number {
  let total = 0
  for (const file of files) {
    const size = sizes.get(file)
    if (size === undefined) throw new Error(`morceau annoncé mais absent : ${file}`)
    total += size
  }
  return total / 1024
}

const caps = new Map(EXCEPTIONS.flatMap((exception) => Object.entries(exception.caps)))
const kilo = (weight: number) => `${weight.toFixed(1).replace(".", ",")} Ko`
const screens = Object.keys(routes)
  .map((id) => {
    const files = filesOf(id)
    const connected = [...files].some((file) => file.startsWith("shell-"))
    return { id, weight: weightOf(files), cap: caps.get(id) ?? (connected ? CONNECTED_BUDGET : PUBLIC_BUDGET) }
  })
  .sort((a, b) => b.weight - a.weight)
for (const { id, weight, cap } of screens)
  console.log(`${kilo(weight).padStart(9)} / ${cap}  ${weight > cap ? "TROP LOURD  " : ""}${id}${caps.has(id) ? "  (exception)" : ""}`)

const heavy = screens.filter(({ weight, cap }) => weight > cap)
for (const { id, weight, cap } of heavy) console.error(`Trop lourd : ${id} pèse ${kilo(weight)}, plafond ${cap} Ko.`)
const unknown = [...caps.keys()].filter((id) => !(id in routes))
for (const id of unknown) console.error(`Exception sans écran : ${id}, à retirer de bundle-budget.ts.`)

// Deux morceaux qui s'importent l'un l'autre : selon la page, l'un lit les textes de l'autre avant qu'ils existent.
const STATIC = /(?:from|import)\s*["']\.\/([^"']+\.js)["']/g
const ANY = /["'`]\.\/([^"'`]+\.js)["'`]/g
const named = (file: string, pattern: RegExp) =>
  [...readFileSync(join(DIST, "client/assets", file), "utf8").matchAll(pattern)].flatMap(([, name = ""]) => (sizes.has(name) ? [name] : []))
function reach(starts: string[], pattern: RegExp): Set<string> {
  const found = new Set(starts)
  for (const file of found) for (const name of named(file, pattern)) found.add(name)
  return found
}
const live = reach(
  Object.keys(routes).flatMap((id) => [...filesOf(id)]),
  ANY,
)
const circular = [...live].filter((file) => reach(named(file, STATIC), STATIC).has(file))
if (circular.length > 0) console.error(`Morceaux en boucle : ${circular.join(", ")}. Revoir les groupes de vite.config.ts.`)
if (heavy.length + unknown.length + circular.length > 0) process.exitCode = 1
