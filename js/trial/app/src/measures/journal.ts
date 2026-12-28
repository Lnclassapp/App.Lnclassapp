// Le journal des copies : l'identifiant y est écrit AVANT de rendre la copie, dans une base à part.
// Une app tuée au milieu laisse donc une trace, et une copie perdue se voit en comparant avec le serveur.
import { type Db, journalDb } from "../lib/db.ts"

/** kept : la copie était écrite sur le disque ; « Copie rendue » a pu s'afficher. */
export type JournalEntry = { id: string; student: string; at: string; kept: boolean }

const isEntry = (value: unknown): value is JournalEntry =>
  typeof value === "object" && value !== null && "id" in value && "student" in value && "kept" in value

export const createJournal = (db: Pick<Db<"entries">, "put" | "entries"> = journalDb) => {
  const write = (entry: JournalEntry) => db.put("entries", entry.id, entry, { strict: true })
  return {
    async begin(student: string, id: string, now = new Date()): Promise<JournalEntry> {
      const entry = { id, student, at: now.toISOString(), kept: false }
      await write(entry)
      return entry
    },
    kept: (entry: JournalEntry): Promise<void> => write({ ...entry, kept: true }),
    async list(student: string): Promise<JournalEntry[]> {
      const entries = (await db.entries("entries")).map(([, value]) => value)
      return entries.filter(isEntry).filter((entry) => entry.student === student)
    },
  }
}

export type Journal = ReturnType<typeof createJournal>
