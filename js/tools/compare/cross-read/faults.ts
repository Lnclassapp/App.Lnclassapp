import type { Copy } from "../lib/databases.ts"
import { Coverage } from "./coverage.ts"
import type { startPlayer } from "./player.ts"
import type { startReader } from "./reader.ts"

/** Des lignes abîmées exprès, une par sorte de défaut que la relecture doit voir. `after` : le scénario dont on abîme la ligne neuve. */
const FAULTS: readonly { fault: string; after?: string; table: string; change: string }[] = [
  { fault: "secret écrit en clair", table: "totp_credentials", change: "secret = 'ABCDEFGH'" },
  { fault: "jsonb écrit deux fois en JSON", table: "import_reports", change: "details = to_jsonb(details::text)" },
  { fault: "heure décalée d'un fuseau", table: "users", change: "updated_at = updated_at + interval '1 hour'" },
  { fault: "parent absent", table: "essentials", change: "course_id = 999999999" },
  { fault: "valeur que la validation refuse", table: "courses", change: "slug = ''" },
  {
    fault: "secret chiffré, mais un autre",
    after: "double facteur commencé",
    table: "totp_credentials",
    change: "secret = (SELECT secret FROM seed.totp_credentials ORDER BY id LIMIT 1)",
  },
  {
    fault: "échéance décalée d'un fuseau",
    after: "invitation en salle privée",
    table: "private_study_room_invitations",
    change: "expires_at = expires_at + interval '1 hour'",
  },
  {
    fault: "échéance fausse d'une microseconde",
    after: "invitation en salle privée",
    table: "private_study_room_invitations",
    change: "expires_at = expires_at + interval '1 microsecond'",
  },
]

type Reader = Awaited<ReturnType<typeof startReader>>
type Player = Awaited<ReturnType<typeof startPlayer>>

/** Les défauts que la relecture laisse passer : elle ne prouverait alors rien. */
export async function unseenFaults(copy: Copy, reader: Reader, player: Player, instants: { take(): number[] }): Promise<string[]> {
  const unseen: string[] = []
  const say = (fault: string, problems: readonly string[]): void => {
    if (problems.length === 0) unseen.push(fault)
    if (process.env.LNCLASS_VERBOSE) console.log(`défaut voulu, ${fault} : ${problems.join(" | ")}`)
  }
  for (const { fault, after, table, change } of FAULTS) {
    const { failure, expected } = after ? await player.play({ scenario: after }) : { failure: null, expected: [] }
    if (failure) throw new Error(`${after} : ${failure}`)
    const sent = instants.take()
    const read = async (): Promise<string[]> =>
      (await reader.read({ tables: { [table]: (await copy.written(table)).ids }, instants: sent, expected })).problems
    // Témoin : sans le défaut, la même ligne passe.
    const before = after ? await read() : []
    if (before.length > 0) throw new Error(`${after} : ${before.join(" | ")}`)
    await copy.query(
      `BEGIN; SET LOCAL session_replication_role = replica;
       UPDATE ${table} SET ${change} WHERE id = (SELECT ${after ? "max" : "min"}(id) FROM ${table}); COMMIT`,
    )
    say(fault, await read())
    await copy.restore([...new Set([...(await copy.touched()), table])])
  }
  say("ligne de la graine modifiée, prise pour une insertion", await updateTakenForInsert(copy))
  return unseen
}

/** Une écriture sur une ligne de la graine : ni l'insertion ni la colonne chiffrée ne doivent passer pour couvertes. */
async function updateTakenForInsert(copy: Copy): Promise<string[]> {
  const table = "totp_credentials"
  await copy.query(
    `UPDATE ${table} SET last_used_step = 1, updated_at = updated_at + interval '1 minute' WHERE id = (SELECT min(id) FROM ${table})`,
  )
  const coverage = new Coverage()
  coverage.add(table, await copy.written(table))
  await copy.restore([table])
  const gaps = coverage.gaps({ inserted: [table], sensitive: [`${table}.secret`], notInserted: {}, notWritten: {} })
  return gaps.length === 2 && coverage.unwritten([`${table}.last_used_step`]).length === 0 ? gaps : []
}
