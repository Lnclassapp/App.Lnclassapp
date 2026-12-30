// Rails relit-il tout ce que Node écrit ? Usage : README.md, « Relecture ».
import { rmSync } from "node:fs"
import { join } from "node:path"
import { Coverage } from "./cross-read/coverage.ts"
import { unseenFaults } from "./cross-read/faults.ts"
import { instantLog } from "./cross-read/instants.ts"
import { type Expected, startPlayer } from "./cross-read/player.ts"
import { startReader } from "./cross-read/reader.ts"
import { NOT_INSERTED, NOT_REREAD, NOT_WRITTEN, REREAD } from "./cross-read/tables.ts"
import { sendUpload, UPLOADS } from "./cross-read/uploads.ts"
import { writtenTables } from "./cross-read/written-tables.ts"
import { scriptedCalls } from "./lib/actions.ts"
import { APP, startNode } from "./lib/apps.ts"
import { nodeSide } from "./lib/compare.ts"
import { Copy } from "./lib/databases.ts"
import { ROLES, type Role } from "./lib/roles.ts"
import { readRoutes } from "./lib/routes.ts"
import { REFERENCE } from "./lib/settings.ts"

const closing: (() => Promise<unknown>)[] = []
const close = async (): Promise<void> => {
  while (closing.length > 0) await closing.pop()?.()
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void close().finally(() => process.exit(130)))

/** Le seul scénario qui écrit un import refusé : partout ailleurs, un refus est un problème. */
const REFUSED_ON_PURPOSE = "import refusé, avec ses motifs"

const read = new Map<string, number>()
/** Problème → la première écriture qui le montre. */
const problems = new Map<string, string>()
const coverage = new Coverage()

async function main(): Promise<void> {
  await Copy.sweep()
  const name = `lnclass_cmp_p${process.pid}_x`
  const copy = await Copy.create(name)
  closing.push(() => copy.drop())
  process.env.LNCLASS_INSTANTS = join(REFERENCE, `${name}.instants`)
  const instants = instantLog(process.env.LNCLASS_INSTANTS)
  closing.push(async () => rmSync(join(REFERENCE, `${name}.instants`), { force: true }))
  const node = await startNode(name)
  closing.push(node.stop)
  const player = await startPlayer(name)
  closing.push(player.stop)
  const reader = await startReader(name)
  closing.push(reader.stop)

  const unseen = await unseenFaults(copy, reader, player, instants)
  if (unseen.length > 0) throw new Error(`la relecture ne voit pas : ${unseen.join(", ")}`)
  if (process.argv.includes("--faults")) return

  let current = ""
  const note = (problem: string): void => void (problems.has(problem) || problems.set(problem, current))
  let expected: Expected[] = []
  copy.beforeRestore = async () => {
    for (const { job, payload } of await copy.takeQueuedJobs()) {
      const { failure } = await player.play({ job, payload })
      if (failure) note(`tâche ${job} : ${failure}`)
    }
    const refused = await copy.query<{ kind: string; reason: string }>(
      `SELECT kind, status || ' ' || import_errors::text AS reason FROM import_reports r
       WHERE (status <> 'completed' OR error_count > 0) AND NOT EXISTS (SELECT 1 FROM seed.import_reports s WHERE s.id = r.id)`,
    )
    if (current !== REFUSED_ON_PURPOSE) for (const { kind, reason } of refused) note(`import ${kind} : ${reason.slice(0, 200)}`)
    const touched = await copy.touched()
    const tables: Record<string, string[]> = {}
    for (const table of touched.filter((name) => !name.startsWith("solid_"))) {
      const written = await copy.written(table)
      coverage.add(table, written)
      if (written.ids.length > 0) tables[table] = written.ids
    }
    const answer = await reader.read({ tables, instants: instants.take(), expected })
    expected = []
    for (const [table, count] of Object.entries(answer.read)) read.set(table, (read.get(table) ?? 0) + count)
    answer.problems.forEach(note)
    return touched
  }
  const settle = async (): Promise<void> => copy.restore(await copy.touched())

  const routes = readRoutes()
  const calls = await scriptedCalls(routes, routes, Object.keys(ROLES) as Role[])
  const side = nodeSide(node.port, copy)
  for (const call of calls) {
    current = `${call.route.lot} : ${call.action}`
    await side.ask(call)
  }
  for (const upload of UPLOADS) {
    current = `envoi : ${upload.name}`
    const status = await sendUpload(node.port, upload)
    if (status >= 400) note(`refusé (${status})`)
    await settle()
  }
  for (const order of player.orders) {
    current = "scenario" in order ? order.scenario : order.job
    const played = await player.play(order)
    expected = played.expected
    if (played.failure) note(played.failure)
    await settle()
  }

  const missing = REREAD.filter((table) => !read.has(table))
  const surprise = [...read.keys()].filter((table) => !REREAD.includes(table))
  const gaps = coverage.gaps({
    inserted: writtenTables(join(APP, "src/server/infrastructure"), { insertsOnly: true }).filter((table) => !(table in NOT_REREAD)),
    sensitive: reader.sensitive.filter((column) => REREAD.includes(column.split(".")[0] ?? "")),
    notInserted: NOT_INSERTED,
    notWritten: NOT_WRITTEN,
  })
  const unwritten = Map.groupBy(coverage.unwritten(await copy.columns(REREAD)), (column) => column.split(".")[0])
  for (const [table, count] of [...read].sort()) if (process.env.LNCLASS_VERBOSE) console.log(`${table} ${count}`)
  for (const [problem, where] of problems) console.log(`- ${problem} (${where})`)
  for (const gap of gaps) console.log(`- ${gap}`)
  if (unwritten.size > 0) console.log("Colonnes que Node n'a jamais remplies (vides, ou restées à leur valeur par défaut) :")
  for (const [table, columns] of unwritten) console.log(`  ${table} : ${columns.map((column) => column.split(".")[1]).join(", ")}`)
  if (missing.length > 0) console.log(`Jamais écrites, donc jamais relues : ${missing.join(", ")}`)
  if (surprise.length > 0) console.log(`Écrites sans être attendues : ${surprise.join(", ")}`)
  const rows = [...read.values()].reduce((sum, count) => sum + count, 0)
  console.log(
    `${read.size} tables sur ${REREAD.length}, ${rows} lignes relues par Rails, ${problems.size} problèmes, ${gaps.length} manques`,
  )
  process.exitCode = problems.size + gaps.length + missing.length + surprise.length > 0 ? 1 : 0
  if (process.exitCode === 0) rmSync(join(REFERENCE, `${name}.log`), { force: true })
}

try {
  await main()
} finally {
  await close()
}
process.exit()
