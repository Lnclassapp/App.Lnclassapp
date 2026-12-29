import { db } from "@lnclass/db"
import { t } from "#i18n/server.ts"
import { create, daysAgo, type Id, teacher } from "../../../school/queries/support.ts"
import { refusal } from "../teams/structure-support.ts"

export const notice = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
export const FORBIDDEN = refusal(403, "alert", "Vous n'avez pas accès à cette action.")
export const NOT_FOUND = refusal(404, "alert", "Introuvable.")
export const SENTENCE = "ne permet pas ces gestes. Le chef d'établissement ou son adjoint peut les faire."
export const rankNoteOf = (position: "educator" | "secretary"): string =>
  `Votre fonction (${t(`shared.staff_positions.${position}`)}) ${SENTENCE}`

/** Un enseignant retiré de l'établissement par la direction donnée, rattaché à aucun autre. */
export async function departed(school: Id, by: Id, { at = daysAgo(1), ...attributes }: Parameters<typeof teacher>[0] = {}) {
  const user = await teacher({ school: null, ...attributes })
  await create("teacher_school_departures", { teacher_id: user.id, school_id: school.id, detached_by_id: by.id, detached_at: at })
  return user
}
/** Ses rattachements, dans l'ordre d'arrivée : l'établissement et « principal ». */
export const attachments = async ({ id }: Id): Promise<[number, boolean][]> =>
  (await db().selectFrom("teacher_schools").selectAll().where("teacher_id", "=", id).orderBy("created_at").orderBy("id").execute()).map(
    (row) => [row.school_id, row.primary],
  )
export const departures = ({ id }: Id) => db().selectFrom("teacher_school_departures").selectAll().where("teacher_id", "=", id).execute()
export const assignmentOf = ({ id }: Id) =>
  db().selectFrom("classroom_assignments").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
