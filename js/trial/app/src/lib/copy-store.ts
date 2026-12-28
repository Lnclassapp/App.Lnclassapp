import type { CopyStore, KeptCopy } from "@lnclass/trial-queue"
import { type Db, phone } from "./db.ts"

const STATUSES: readonly unknown[] = ["pending", "synced", "rejected"]
const TEXTS = ["client_copy_id", "exercise_public_id", "pack_token", "started_at", "submitted_at", "student_public_id"]
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

/** Une copie relue du téléphone : ce qui n'en a pas la forme est signalé, jamais envoyé ni jeté. */
export function isKeptCopy(value: unknown): value is KeptCopy {
  if (!isRecord(value) || !TEXTS.every((key) => typeof value[key] === "string")) return false
  return isRecord(value["answers"]) && STATUSES.includes(value["status"]) && typeof value["provisional_percent"] === "number"
}

/** Une transaction IndexedDB « strict » par copie. Rien n'est gardé en mémoire : la page et le service worker écrivent la même base. */
export const idbCopyStore = (db: Pick<Db<"copies">, "put" | "entries" | "update"> = phone): CopyStore => ({
  write: (copy) => db.put("copies", copy.client_copy_id, copy, { strict: true }),
  update: (id, change) =>
    db.update("copies", id, (saved) => change(isKeptCopy(saved) && saved.client_copy_id === id ? saved : null), { strict: true }),
  async readAll() {
    const copies: KeptCopy[] = []
    const corrupt: string[] = []
    for (const [key, value] of await db.entries("copies")) {
      if (isKeptCopy(value) && value.client_copy_id === key) copies.push(value)
      else corrupt.push(key)
    }
    return { copies, corrupt }
  },
})
