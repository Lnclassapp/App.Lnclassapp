import { db, sql } from "@lnclass/db"
import type { EssentialReadRepositoryPort } from "@lnclass/domain/assessment/ports/essential-read-repository-port"

export class EssentialReadRepository implements EssentialReadRepositoryPort {
  /**
   * Une seule requête, sans lecture préalable : deux ouvertures simultanées ne lèvent pas. La dernière ouverture ne recule
   * jamais : une requête arrivée en retard ne remplace pas une ouverture plus récente.
   */
  async record({ studentId, essentialId, at }: { studentId: number; essentialId: number; at: Date }): Promise<true> {
    await db()
      .insertInto("essential_reads")
      .values({ student_id: studentId, essential_id: essentialId, first_read_at: at, last_read_at: at, created_at: at, updated_at: at })
      .onConflict((conflict) =>
        conflict.columns(["student_id", "essential_id"]).doUpdateSet({
          last_read_at: sql<Date>`GREATEST(essential_reads.last_read_at, excluded.last_read_at)`,
          updated_at: sql<Date>`GREATEST(essential_reads.updated_at, excluded.updated_at)`,
        }),
      )
      .execute()
    return true
  }
}

// Clé étrangère refusée (fiche supprimée entre-temps), interblocage, verrou attendu trop longtemps ; puis connexion refusée par une
// base pleine ou qui démarre. Comme en Rails, une requête trop longue (57014) n'en est pas.
const OUTAGE_STATES = new Set(["23503", "40P01", "55P03", "53300", "57P03"])
const OUTAGE_NETWORK = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
  "EPIPE",
])
// pg n'a pas de code pour une connexion qui n'a pas pu s'ouvrir.
const NOT_CONNECTED = /timeout exceeded when trying to connect|Connection terminated due to connection timeout|not queryable/

/** Les pannes réelles de la base, que la lecture d'une fiche avale (signalées) : elle s'affiche quand même. Toute autre erreur est un bogue. */
export function isOutage(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code = "code" in error && typeof error.code === "string" ? error.code : ""
  return OUTAGE_STATES.has(code) || code.startsWith("08") || OUTAGE_NETWORK.has(code) || NOT_CONNECTED.test(error.message)
}
