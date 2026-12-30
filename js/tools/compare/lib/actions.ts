import { readdirSync } from "node:fs"
import { join } from "node:path"
import { type Action, actionsOf, type Call } from "./compare.ts"
import type { Role } from "./roles.ts"
import { type Route, routeOf } from "./routes.ts"
import { HERE } from "./settings.ts"

/** Les saisies de actions/<lot>.ts, pour ces lots et ces rôles. */
export async function scriptedCalls(routes: readonly Route[], listed: readonly Route[], roles: readonly Role[]): Promise<Call[]> {
  const files = readdirSync(join(HERE, "actions")).filter((file) => listed.some((route) => file === `${route.lot}.ts`))
  const modules = (await Promise.all(files.map((file) => import(join(HERE, "actions", file))))) as { default: readonly Action[] }[]
  return modules
    .flatMap((module) => actionsOf(module.default, roles))
    .map(({ name, method, ...call }) => {
      const route = routeOf(method, call.path, routes)
      if (!route) throw new Error(`action « ${name} » : aucune route ${method} ${call.path}`)
      return { ...call, route, action: name }
    })
}
