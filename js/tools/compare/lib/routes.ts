import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { HERE, REFERENCE } from "./settings.ts"

export type Route = { method: string; path: string; kind: "page" | "modal" | "frame" | "redirect" | "json" | "raw" | "write"; lot: string }

/** Le plan (js/tools/plan/routes.json) donne le lot et la nature ; sans lui, les routes lues dans Rails. /join n'a pas de contrôleur. */
export function readRoutes(): Route[] {
  const plan = join(HERE, "../plan/routes.json")
  const listed = JSON.parse(readFileSync(existsSync(plan) ? plan : join(REFERENCE, "routes.json"), "utf8")) as (Pick<
    Route,
    "method" | "path"
  > &
    Partial<Route>)[]
  return [...listed, { method: "GET", path: "/join", kind: "redirect" as const, lot: "inscription-eleve" }].map((route) => ({
    method: route.method,
    path: route.path,
    kind: route.kind ?? (route.method === "GET" ? "page" : "write"),
    lot: route.lot ?? "sans-lot",
  }))
}

/** La route d'une adresse concrète : un segment fixe passe avant un paramètre. */
export function routeOf(method: string, address: string, routes: readonly Route[]): Route | undefined {
  const path = address.split("?")[0] ?? address
  return routes
    .filter((route) => route.method === method && pattern(route.path).test(path))
    .sort((a, b) => a.path.split(":").length - b.path.split(":").length)[0]
}
const pattern = (path: string): RegExp =>
  new RegExp(
    `^${path
      .replace(/[.]/g, "\\.")
      .replace(/\(([^)]*)\)/g, "(?:$1)?")
      .replace(/:\w+/g, "[^/]+")}$`,
  )
