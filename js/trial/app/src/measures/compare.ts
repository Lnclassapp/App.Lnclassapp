import type { ServerCopy } from "@lnclass/trial-contract"
import type { KeptCopy } from "@lnclass/trial-queue"
import type { JournalEntry } from "./journal.ts"

export type Comparison = {
  /** Copies promises à l'élève : au journal comme gardées, ou retrouvées sur le téléphone ou au serveur. */
  kept: number
  on_server: number
  lost: string[]
  duplicated: string[]
  waiting: number
  /** App tuée avant « Copie rendue » : rien n'était promis, ce n'est pas une perte. */
  interrupted: number
}

/**
 * Lire dans cet ordre : journal, téléphone, serveur. Une copie qui part entre deux lectures est alors vue au serveur, jamais « perdue ».
 * Une copie refusée par le serveur compte comme perdue : l'élève croyait l'avoir rendue.
 */
export function compareCopies(journal: readonly JournalEntry[], phone: readonly KeptCopy[], server: readonly ServerCopy[]): Comparison {
  const seen = new Map<string, number>()
  for (const { client_copy_id } of server) seen.set(client_copy_id, (seen.get(client_copy_id) ?? 0) + 1)
  const onPhone = new Map(phone.map((copy) => [copy.client_copy_id, copy.status]))

  const result: Comparison = { kept: 0, on_server: 0, lost: [], duplicated: [], waiting: 0, interrupted: 0 }
  for (const { id, kept } of journal) {
    const times = seen.get(id) ?? 0
    const status = onPhone.get(id)
    if (!kept && status === undefined && times === 0) {
      result.interrupted++
      continue
    }
    result.kept++
    if (times > 1) result.duplicated.push(id)
    if (times > 0) result.on_server++
    else if (status === "pending") result.waiting++
    else result.lost.push(id)
  }
  return result
}
