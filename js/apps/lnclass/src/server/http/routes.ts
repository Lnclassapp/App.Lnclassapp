import { glob } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { Hono, type MiddlewareHandler } from "hono"
import { DEFAULT_BODY_BYTES, isBodyLimit, limitBody } from "./body.ts"
import type { AppEnv, Router, RoutesFile } from "./env.ts"
import { DEFAULT_GUARD, enforce, type Guard, guardOf } from "./guards.ts"
import { isAtRailsPath, isSecret } from "./protection.ts"
import { isForRailsScripts } from "./rails-pages.ts"

export type Route = {
  readonly method: string
  readonly path: string
  readonly file: string
  /** null : aucune garde écrite. La connexion est alors exigée, et le test des routes échoue. */
  readonly guard: Guard | null
  readonly secret: boolean
  /** alsoAtRailsPath() : la même réponse, à l'adresse sans /api. */
  readonly atRailsPath: boolean
  /** fromRailsScripts() : la même écriture, à l'adresse sans /api. */
  readonly forRailsScripts: boolean
  readonly handlers: readonly MiddlewareHandler<AppEnv>[]
}

type Module = { default?: unknown }

/** Tous les src/server/api/**\/*.routes.ts : par Vite (construction, Vitest) ou, sous Node seul, en lisant le dossier. */
export async function loadRouteFiles(): Promise<Record<string, RoutesFile>> {
  const modules = import.meta.env
    ? import.meta.glob<Module>("../api/**/*.routes.ts", { eager: true })
    : await scan(join(import.meta.dirname, "../api"), "**/*.routes.ts")
  return Object.fromEntries(Object.entries(modules).map(([path, module]) => [fileName(path), routesOf(path, module)]))
}

export async function scan(root: string, pattern: string): Promise<Record<string, Module>> {
  const found: Record<string, Module> = {}
  for await (const path of glob(pattern, { cwd: root })) found[path] = await import(pathToFileURL(join(root, path)).href)
  return found
}

const fileName = (path: string): string => path.replace(/^.*\/api\//, "")
function routesOf(path: string, module: Module): RoutesFile {
  if (typeof module.default !== "function") throw new Error(`${path} : export default (router: Router) => { … } attendu`)
  return module.default as RoutesFile
}

/** Les routes d'un fichier : chaque appel router.get("/api/…", garde, …, réponse) en est une. */
export function routesFrom(file: string, define: RoutesFile): Route[] {
  const router: Router = new Hono<AppEnv>()
  define(router)
  const groups: { method: string; path: string; handlers: MiddlewareHandler<AppEnv>[] }[] = []
  for (const { method, path, handler } of router.routes) {
    if (method === "ALL") throw new Error(`${file} : router.use et router.all sont interdits, chaque route porte sa garde`)
    if (!path.startsWith("/api/")) throw new Error(`${file} : ${path} doit commencer par /api/`)
    const last = groups.at(-1)
    if (last?.method === method && last.path === path) last.handlers.push(handler as MiddlewareHandler<AppEnv>)
    else groups.push({ method, path, handlers: [handler as MiddlewareHandler<AppEnv>] })
  }
  return groups.map((group) => ({
    ...group,
    file,
    guard: guardFor(group.handlers),
    secret: group.handlers.some(isSecret),
    atRailsPath: group.handlers.some(isAtRailsPath),
    forRailsScripts: group.handlers.some(isForRailsScripts),
  }))
}

function guardFor(handlers: readonly object[]): Guard | null {
  const guards = handlers.map(guardOf).filter((guard) => guard !== null)
  if (guards.length > 1) throw new Error("une route porte une seule garde")
  return guards[0] ?? null
}

/** Segment fixe, puis paramètre contraint, puis paramètre libre : « /cours/nouveau » passe avant « /cours/:slug », quel que soit le fichier. */
const specificity = (path: string): string =>
  path
    .split("/")
    .map((part) => (part.startsWith("*") ? "3" : part.startsWith(":") ? (part.includes("{") ? "1" : "2") : "0"))
    .join("")

export function collectRoutes(files: Readonly<Record<string, RoutesFile>>): Route[] {
  return Object.keys(files)
    .sort()
    .flatMap((file) => routesFrom(file, files[file] as RoutesFile))
    .map((route, index) => ({ route, index, rank: specificity(route.path) }))
    .sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.index - b.index))
    .map(({ route }) => route)
}

/** La garde passe avant tout le reste de la route, où qu'elle soit écrite ; puis la limite du corps, 1 Mo si la route ne dit rien. */
export function mountRoutes(app: Router, routes: readonly Route[]): void {
  for (const { method, path, guard, handlers, atRailsPath, forRailsScripts } of routes) {
    const name: MiddlewareHandler<AppEnv> = async (c, next) => {
      c.set("route", `${method} ${path}`)
      await next()
    }
    const paths = (atRailsPath && method === "GET") || forRailsScripts ? [path, path.slice("/api".length)] : [path]
    const limit = handlers.some(isBodyLimit) ? [] : [limitBody(DEFAULT_BODY_BYTES)]
    app.on(method, paths, name, enforce(guard ?? DEFAULT_GUARD), ...limit, ...handlers)
  }
}
