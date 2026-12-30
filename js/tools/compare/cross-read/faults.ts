import type { Copy } from "../lib/databases.ts"
import type { startReader } from "./reader.ts"

/** Des lignes abîmées exprès, une par sorte de défaut que la relecture doit voir. */
const FAULTS = [
  { fault: "secret écrit en clair", table: "totp_credentials", change: "secret = 'ABCDEFGH'" },
  { fault: "jsonb écrit deux fois en JSON", table: "import_reports", change: "details = to_jsonb(details::text)" },
  { fault: "heure décalée d'un fuseau", table: "users", change: "updated_at = updated_at + interval '1 hour'" },
  { fault: "parent absent", table: "essentials", change: "course_id = 999999999" },
  { fault: "valeur que la validation refuse", table: "courses", change: "slug = ''" },
] as const

/** Les défauts que Rails relit sans rien dire : la relecture ne prouverait alors rien. */
export async function unseenFaults(copy: Copy, reader: Awaited<ReturnType<typeof startReader>>): Promise<string[]> {
  const unseen: string[] = []
  for (const { fault, table, change } of FAULTS) {
    await copy.query(
      `BEGIN; SET LOCAL session_replication_role = replica;
       UPDATE ${table} SET ${change} WHERE id = (SELECT min(id) FROM ${table}); COMMIT`,
    )
    const { problems } = await reader.read({ [table]: await copy.writtenIds(table) })
    if (problems.length === 0) unseen.push(fault)
    if (process.env.LNCLASS_VERBOSE) console.log(`défaut voulu, ${fault} : ${problems.join(" | ")}`)
    await copy.restore([table])
  }
  return unseen
}
