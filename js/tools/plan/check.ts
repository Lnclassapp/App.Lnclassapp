// Prouve que chaque route, contrôleur, vue, script, aide, tâche, courriel et test de livraison de Rails est dans un seul lot,
// ou dans la liste de ce qu'on abandonne (hors-vague.json).
// Usage : node js/tools/plan/check.ts [sortie de « bin/rails routes --expanded »]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"

type Route = {
  method: string
  also?: string[]
  path: string
  controller: string
  action: string
  kind: string
  roles: string[]
  views: string[]
  lot: string
}
type Shared = { view: string; component: string; used_by: string[] }
type Lot = {
  id: string
  depends_on: string[]
  routes: string[]
  screens: number
  lines: number
  api_files: string[]
  screen_files: string[]
  web_route_files: string[]
  job_files: string[]
  shared: Shared[]
} & Record<(typeof KINDS)[number], string[]>
type Outside = { base: Lot; dropped: { files: Record<string, string>; tests: Record<string, string>; routes: Record<string, string> } }

const KINDS = ["controllers", "concerns", "views", "helpers", "javascript", "jobs", "mailers", "tests"] as const
const TESTS = ["controllers", "helpers", "integration", "javascript", "jobs", "mailers", "performance", "routing", "system", "views"]
const ROLES = [
  "visitor",
  "student",
  "teacher",
  "pending_teacher",
  "school_admin",
  "team:admin",
  "team:content",
  "team:field",
  "team:unverified",
]
const NAMING = {
  api_files: /^js\/apps\/lnclass\/src\/(server\/api|contracts)\/([a-z0-9-]+\/)+[a-z0-9-]+(\.routes)?\.ts$/,
  screen_files: /^js\/apps\/lnclass\/src\/web\/(screens|pwa|components|lib)\/([a-z0-9-]+\/)*[a-z0-9]([a-z0-9-]*)\.tsx?$/,
  web_route_files: /^js\/apps\/lnclass\/src\/web\/routes\/([\w{}$-]+\/)*index\.tsx$/,
  job_files: /^js\/apps\/lnclass\/src\/server\/jobs\/([a-z0-9-]+\/)+[a-z0-9-]+(\.job)?\.ts$/,
} as const

const root = new URL("../../../", import.meta.url).pathname
const json = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as T
const walk = (dir: string): string[] =>
  existsSync(root + dir)
    ? readdirSync(root + dir).flatMap((name) => {
        const path = `${dir}/${name}`
        if (name.startsWith(".")) return []
        return statSync(root + path).isDirectory() ? walk(path) : [path]
      })
    : []

const routes = json<Route[]>("routes.json")
const lots = json<Lot[]>("lots.json")
const { base, dropped } = json<Outside>("hors-vague.json")
const all = [...lots, base]
const byId = new Map(all.map((lot) => [lot.id, lot]))
const problems: string[] = []
const say = (text: string) => problems.push(text)

// 1. Chaque fichier de Rails a un seul propriétaire, et chaque fichier cité existe.
const owners = new Map<string, string[]>()
const claim = (file: string, who: string) => owners.set(file, [...(owners.get(file) ?? []), who])
for (const lot of all) for (const kind of KINDS) for (const file of lot[kind]) claim(file, lot.id)
for (const file of [...Object.keys(dropped.files), ...Object.keys(dropped.tests)]) claim(file, "abandonné")
const rails = [
  ...["controllers", "views", "javascript", "helpers", "jobs", "mailers"].flatMap((dir) => walk(`app/${dir}`)),
  ...TESTS.flatMap((dir) => walk(`test/${dir}`)),
]
for (const file of rails) if (!owners.has(file)) say(`sans lot : ${file}`)
for (const [file, who] of owners) if (who.length > 1) say(`dans ${who.length} lots (${who.join(", ")}) : ${file}`)
const real = new Set(rails)
for (const file of owners.keys()) if (!real.has(file)) say(`n'existe pas dans Rails : ${file}`)

// 2. Chaque route est dans un seul lot, le même dans les deux fichiers, avec des droits connus.
const key = (route: Route) => `${route.method} ${route.path}`
const seen = new Set<string>()
for (const route of routes) {
  if (seen.has(key(route))) say(`route en double : ${key(route)}`)
  seen.add(key(route))
  const holders = all.filter((lot) => lot.routes.includes(key(route))).map((lot) => lot.id)
  if (holders.length !== 1 || holders[0] !== route.lot)
    say(`route ${key(route)} : ${route.lot} attendu, trouvé ${holders.join(", ") || "aucun"}`)
  if (!route.roles.length || route.roles.some((role) => !ROLES.includes(role))) say(`droits à revoir : ${key(route)}`)
  for (const view of route.views) if (!real.has(view)) say(`vue inconnue dans ${key(route)} : ${view}`)
}
for (const lot of all)
  for (const route of lot.routes) if (!seen.has(route)) say(`${lot.id} cite une route absente de routes.json : ${route}`)

// 3. Chaque action publique d'un contrôleur a sa route, chaque route son action, dans le lot de son contrôleur.
const actions = new Map<string, Set<string>>()
for (const route of routes) actions.set(route.controller, (actions.get(route.controller) ?? new Set()).add(route.action))
for (const file of rails.filter((name) => name.startsWith("app/controllers/") && !name.includes("/concerns/"))) {
  if (file in dropped.files) continue
  const name = file.slice("app/controllers/".length, -"_controller.rb".length)
  const source = readFileSync(root + file, "utf8")
  const indent = `${source.match(/^( *)class \w+Controller\b/m)?.[1] ?? ""}  `
  const open = source.split(new RegExp(`^${indent}private\\s*$`, "m"))[0] ?? ""
  const routed = actions.get(name)
  if (routed)
    for (const [, action] of open.matchAll(new RegExp(`^${indent}def (?!self)(\\w+)`, "gm")))
      if (action && !routed.has(action)) say(`action sans route : ${name}#${action}`)
  const holder = owners.get(file)?.[0]
  for (const route of routes)
    if (route.controller === name && route.lot !== holder) say(`${key(route)} n'est pas dans le lot de son contrôleur`)
}
for (const name of actions.keys())
  if (/^[a-z_/]+$/.test(name) && !name.startsWith("rails/") && !real.has(`app/controllers/${name}_controller.rb`))
    say(`contrôleur inconnu : ${name}`)

// 4. Aucun fichier cible partagé par deux lots, et des noms conformes aux conventions.
const targets = new Map<string, string>()
for (const lot of lots)
  for (const kind of Object.keys(NAMING) as (keyof typeof NAMING)[])
    for (const file of lot[kind]) {
      if (!NAMING[kind].test(file)) say(`nom non conforme (${lot.id}) : ${file}`)
      if (targets.has(file)) say(`fichier cible en double (${targets.get(file)}, ${lot.id}) : ${file}`)
      targets.set(file, lot.id)
    }

// 5. Un bloc partagé est livré par son propriétaire, avant ceux qui l'attendent.
const rank = new Map(lots.map((lot, index) => [lot.id, index]))
for (const lot of lots) {
  for (const shared of lot.shared) {
    if (owners.get(shared.view)?.[0] !== lot.id) say(`${lot.id} partage un fichier d'un autre lot : ${shared.view}`)
    if (!lot.screen_files.includes(shared.component)) say(`${lot.id} partage un composant qu'il ne livre pas : ${shared.component}`)
    for (const user of shared.used_by) {
      if (!byId.has(user)) say(`lot inconnu : ${user}`)
      else if (user !== base.id && !byId.get(user)?.depends_on.includes(lot.id)) say(`${user} devrait attendre ${lot.id}`)
    }
  }
  for (const before of lot.depends_on)
    if ((rank.get(before) ?? Number.POSITIVE_INFINITY) >= (rank.get(lot.id) ?? -1)) say(`${lot.id} passe avant ${before}, qu'il attend`)
  const screens = routes.filter((route) => route.lot === lot.id && (route.kind === "page" || route.kind === "modal")).length
  if (screens !== lot.screens) say(`${lot.id} : ${lot.screens} écrans annoncés, ${screens} trouvés`)
}
if (lots.length < 30 || lots.length > 40) say(`${lots.length} lots : il en faut 30 à 40`)

// 6. Avec la sortie de Rails : exactement les mêmes routes, ni plus ni moins.
const listing = process.argv[2]
if (listing) {
  const known = new Set(routes.flatMap((route) => [route.method, ...(route.also ?? [])].map((method) => `${method} ${route.path}`)))
  const patterns = Object.keys(dropped.routes)
  const isDropped = (path: string) => patterns.some((p) => (p.endsWith("*") ? path.startsWith(p.slice(0, -1)) : path === p))
  const found = new Set<string>()
  for (const block of (readFileSync(listing, "utf8").split("[ Routes for MissionControl")[0] ?? "")
    .split(/--\[ Route \d+ \]-+\n/)
    .slice(1)) {
    const verb = block.match(/^Verb\s*\| ?(.*)$/m)?.[1]?.trim() ?? ""
    const path = (block.match(/^URI\s*\| ?(.*)$/m)?.[1] ?? "").trim().replace("(.:format)", "")
    if (isDropped(path)) continue
    for (const method of verb.split("|")) {
      found.add(`${method} ${path}`)
      if (!known.has(`${method} ${path}`)) say(`route de Rails sans lot : ${method} ${path}`)
    }
  }
  for (const route of known) if (!found.has(route)) say(`route absente de Rails : ${route}`)
  console.log(`${found.size} routes de Rails comparées.`)
}

const sizes = lots.map((lot) => lot.lines)
console.log(`${lots.length} lots, ${routes.length} routes, ${rails.length} fichiers Rails, ${targets.size} fichiers à écrire.`)
console.log(
  `Lignes par lot : ${Math.min(...sizes)} à ${Math.max(...sizes)}, ${Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length)} en moyenne.`,
)
console.log(
  `Abandonné : ${Object.keys(dropped.files).length} fichiers, ${Object.keys(dropped.tests).length} tests, ${Object.keys(dropped.routes).length} familles de routes.`,
)
for (const [file, reason] of Object.entries(dropped.files)) if (!file.startsWith("app/views/design/")) console.log(`  ${file} : ${reason}`)
if (problems.length) {
  console.error(`\n${problems.length} problème(s) :\n${problems.map((text) => `- ${text}`).join("\n")}`)
  process.exit(1)
}
console.log("\nTout est dans un seul lot.")
