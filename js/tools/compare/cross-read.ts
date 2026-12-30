// Rails relit-il tout ce que Node écrit ? Usage : README.md, « Relecture ».
import { rmSync } from "node:fs"
import { join } from "node:path"
import { unseenFaults } from "./cross-read/faults.ts"
import { startPlayer } from "./cross-read/player.ts"
import { startReader } from "./cross-read/reader.ts"
import { REREAD } from "./cross-read/tables.ts"
import { sendUpload, UPLOADS } from "./cross-read/uploads.ts"
import { scriptedCalls } from "./lib/actions.ts"
import { startNode } from "./lib/apps.ts"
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

const read = new Map<string, number>()
/** Problème → la première écriture qui le montre. */
const problems = new Map<string, string>()

async function main(): Promise<void> {
  await Copy.sweep()
  const name = `lnclass_cmp_p${process.pid}_x`
  const copy = await Copy.create(name)
  closing.push(() => copy.drop())
  const node = await startNode(name)
  closing.push(node.stop)
  const player = await startPlayer(name)
  closing.push(player.stop)
  const reader = await startReader(name)
  closing.push(reader.stop)

  const unseen = await unseenFaults(copy, reader)
  if (unseen.length > 0) throw new Error(`la relecture ne voit pas : ${unseen.join(", ")}`)
  if (process.argv.includes("--faults")) return

  let current = ""
  const note = (problem: string): void => void (problems.has(problem) || problems.set(problem, current))
  copy.beforeRestore = async () => {
    for (const { job, payload } of await copy.takeQueuedJobs()) {
      const failure = await player.play({ job, payload })
      if (failure) note(`tâche ${job} : ${failure}`)
    }
    const refused = await copy.query<{ kind: string; reason: string }>(
      `SELECT kind, status || ' ' || import_errors::text AS reason FROM import_reports r
       WHERE (status <> 'completed' OR error_count > 0) AND NOT EXISTS (SELECT 1 FROM seed.import_reports s WHERE s.id = r.id)`,
    )
    for (const { kind, reason } of refused) note(`import ${kind} : ${reason.slice(0, 200)}`)
    const touched = await copy.touched()
    const written: Record<string, string[]> = {}
    for (const table of touched) if (!table.startsWith("solid_")) written[table] = await copy.writtenIds(table)
    const answer = await reader.read(Object.fromEntries(Object.entries(written).filter(([, ids]) => ids.length > 0)))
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
    current = JSON.stringify(order)
    const failure = await player.play(order)
    if (failure) note(failure)
    await settle()
  }

  const missing = REREAD.filter((table) => !read.has(table))
  const surprise = [...read.keys()].filter((table) => !REREAD.includes(table))
  for (const [table, count] of [...read].sort()) if (process.env.LNCLASS_VERBOSE) console.log(`${table} ${count}`)
  for (const [problem, where] of problems) console.log(`- ${problem} (${where})`)
  if (missing.length > 0) console.log(`Jamais écrites, donc jamais relues : ${missing.join(", ")}`)
  if (surprise.length > 0) console.log(`Écrites sans être attendues : ${surprise.join(", ")}`)
  const rows = [...read.values()].reduce((sum, count) => sum + count, 0)
  console.log(`${read.size} tables sur ${REREAD.length}, ${rows} lignes relues par Rails, ${problems.size} problèmes`)
  process.exitCode = problems.size + missing.length + surprise.length > 0 ? 1 : 0
  if (process.exitCode === 0) rmSync(join(REFERENCE, `${name}.log`), { force: true })
}

try {
  await main()
} finally {
  await close()
}
process.exit()
