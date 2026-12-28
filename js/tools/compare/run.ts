// Compare l'app Node au Rails de référence. Usage : README.md.
import { readdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { alteredSide } from "./lib/altered.ts"
import { sharedRails, startNode, stopRails } from "./lib/apps.ts"
import { type Action, answerDifferences, type Call, nodeSide, railsSide, type Side } from "./lib/compare.ts"
import { Copy } from "./lib/databases.ts"
import { type Accepted, type Case, isFailed, sortAccepted, writeReport } from "./lib/report.ts"
import { isRole, ROLES, type Role } from "./lib/roles.ts"
import { type Route, readRoutes, routeOf } from "./lib/routes.ts"
import { samplesFrom } from "./lib/samples.ts"
import { Screens } from "./lib/screens.ts"
import { HERE, REFERENCE } from "./lib/settings.ts"

const { values: options } = parseArgs({
  options: {
    lot: { type: "string", multiple: true, default: [] },
    path: { type: "string", multiple: true, default: [] },
    method: { type: "string", default: "GET" },
    role: { type: "string", multiple: true, default: [] },
    all: { type: "boolean", default: false },
    screens: { type: "boolean", default: false },
    self: { type: "boolean", default: false },
    altered: { type: "boolean", default: false },
    stop: { type: "boolean", default: false },
  },
})

const routes = readRoutes()

function chosenRoles(): Role[] {
  const names = options.role.length > 0 ? options.role : Object.keys(ROLES)
  return names.map((name) => {
    if (!isRole(name)) throw new Error(`rôle inconnu : ${name}. Rôles : ${Object.keys(ROLES).join(", ")}`)
    return name
  })
}

async function chosenCalls(copy: Copy): Promise<Call[]> {
  const roles = chosenRoles()
  const calls = (route: Route, path: string): Call[] => roles.map((role) => ({ route, path, role }))
  const addressed = options.path.flatMap((path) => {
    const route = routeOf(options.method.toUpperCase(), path, routes)
    if (!route) throw new Error(`aucune route ${options.method.toUpperCase()} ${path}`)
    return calls(route, path)
  })
  const unknown = options.lot.filter((lot) => !routes.some((route) => route.lot === lot))
  if (unknown.length > 0)
    throw new Error(`lot inconnu : ${unknown.join(", ")}. Lots : ${[...new Set(routes.map((route) => route.lot))].join(", ")}`)
  const listed = routes.filter((route) => options.all || options.lot.includes(route.lot))
  if (listed.length === 0) return addressed
  const samples = await samplesFrom(copy)
  const matrix = listed.flatMap((route) => samples(route.path).flatMap((path) => calls(route, path)))
  return [...addressed, ...matrix, ...(await scriptedCalls(listed, roles))]
}

async function scriptedCalls(listed: readonly Route[], roles: readonly Role[]): Promise<Call[]> {
  const files = readdirSync(join(HERE, "actions")).filter((file) => listed.some((route) => file === `${route.lot}.ts`))
  const modules = (await Promise.all(files.map((file) => import(join(HERE, "actions", file))))) as { default: readonly Action[] }[]
  return modules
    .flatMap((module) => module.default)
    .filter((action) => roles.includes(action.role))
    .map(({ name, method, ...call }) => {
      const route = routeOf(method, call.path, routes)
      if (!route) throw new Error(`action « ${name} » : aucune route ${method} ${call.path}`)
      return { ...call, route, action: name }
    })
}

async function compareCall(
  call: Call,
  sides: readonly [Side, Side],
  accepted: readonly Accepted[],
  screens: Screens | null,
): Promise<Case> {
  const [left, right] = await Promise.all([sides[0].ask(call), sides[1].ask(call)])
  const differences = answerDifferences(call, left, right, [sides[0].name, sides[1].name])
  const isScreen = call.route.kind === "page" || call.route.kind === "modal"
  const shown = screens && isScreen && left.status === "ok" && right.status === "ok" ? await screens.compare(call, sides) : null
  return {
    lot: call.route.lot,
    method: call.route.method,
    route: call.route.path,
    path: call.path,
    role: call.role,
    ...(call.action && { action: call.action }),
    left: left.status,
    right: right.status,
    // Avec un navigateur, le contenu se lit une fois le JavaScript passé.
    ...sortAccepted(
      call,
      shown ? [...differences.filter(({ kind }) => ["statut", "page", "base"].includes(kind)), ...shown.differences] : differences,
      accepted,
    ),
    jobs: [left.jobs, right.jobs],
    screens: shown?.screens ?? [],
  }
}

async function main(): Promise<void> {
  if (options.stop) return console.log(stopRails())
  if (!options.all && options.lot.length + options.path.length === 0)
    throw new Error("--lot <lot>, --path <adresse> ou --all (voir README.md)")
  const accepted = JSON.parse(readFileSync(join(HERE, "accepted.json"), "utf8")) as Accepted[]
  const rails = await sharedRails()
  await Copy.sweep()
  const closing: (() => Promise<unknown>)[] = []
  const close = async (): Promise<void> => {
    while (closing.length > 0) await closing.pop()?.()
  }
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void close().finally(() => process.exit(130)))
  try {
    const name = `lnclass_cmp_p${process.pid}`
    const copies: Copy[] = []
    for (const letter of ["a", "b"]) {
      const copy = await Copy.create(`${name}_${letter}`)
      closing.push(() => copy.drop())
      copies.push(copy)
    }
    const [first, second] = copies as [Copy, Copy]
    const calls = await chosenCalls(first)
    let other = railsSide("Rails bis", rails, second)
    if (options.altered) other = alteredSide(other)
    else if (!options.self) {
      const node = await startNode(second.name)
      closing.push(node.stop)
      other = nodeSide(node.port, second)
    }
    const sides = [railsSide("Rails", rails, first), other] as const
    const folder = join(
      process.env.LNCLASS_RESULTS ?? join(REFERENCE, "resultats"),
      [...options.lot, ...options.path, ...(options.all ? ["tout"] : [])]
        .join("+")
        .replace(/[^\w+-]+/g, "_")
        .slice(0, 120),
    )
    const screens = options.screens ? await Screens.open(join(folder, "ecrans")) : null
    if (screens) closing.push(() => screens.close())
    const cases: Case[] = []
    const started = Date.now()
    for (const call of calls) cases.push(await compareCall(call, sides, accepted, screens))
    const names = [sides[0].name, sides[1].name] as const
    const file = writeReport(folder, cases, names)
    const failed = cases.filter(isFailed).length
    console.log(
      `${names.join(" / ")} : ${cases.length} appels, ${failed} avec écart, ${Math.round((Date.now() - started) / 1000)} s\n${file}`,
    )
    const log = join(REFERENCE, `${second.name}.log`)
    if (cases.some((entry) => entry.right === "500")) console.log(`Erreurs 500 : ${log}`)
    else rmSync(log, { force: true })
    process.exitCode = failed > 0 ? 1 : 0
  } finally {
    await close()
  }
}

await main()
process.exit()
