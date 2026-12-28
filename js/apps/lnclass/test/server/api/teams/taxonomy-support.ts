import { db } from "@lnclass/db"
import type { SignedInClient } from "../../../support/index.ts"

type Counted = "levels" | "series" | "materials" | "level_series" | "classrooms" | "courses" | "audit_events"
export const countOf = async (table: Counted): Promise<number> => (await db().selectFrom(table).select("id").execute()).length

export const audits = () =>
  db()
    .selectFrom("audit_events")
    .select(["action", "actor_id", "subject_type", "subject_id", "metadata"])
    .orderBy("action")
    .orderBy("id")
    .execute()

/** Les trois rôles hors de l'équipe sont refusés, le visiteur est renvoyé à la connexion. */
export const teamOnly = (team: number) => ({ visitor: 401, student: 403, teacher: 403, school_admin: 403, team })

/** Le succès d'un geste : 200 et son message, sans redirection. */
export const said = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
/** Le refus rendu en place, avec sa raison. */
export const refusedWith = (message: string, title?: string) => ({
  status: 422,
  json: { flash: { kind: "alert", message, ...(title && { title }) } },
})
/** Une saisie refusée : 422 et le texte de chaque champ. */
export const invalid = (errors: Record<string, string[]>) => ({ status: 422, json: { errors } })

export const modelOf = async <T>(client: SignedInClient, path: string): Promise<T> => (await client.get<T>(path)).json
