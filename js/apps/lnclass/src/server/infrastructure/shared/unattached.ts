import { sql } from "@lnclass/db"
import type { RawBuilder } from "kysely"

/**
 * L'enseignant n'est rattaché nulle part ; teacher : la colonne de son compte. Une demande de rattachement reste « pending » quand
 * son auteur rejoint un établissement par ailleurs, et la confirmer échouerait toujours : elle n'attend plus personne.
 */
export const isUnattached = (teacher: string): RawBuilder<boolean> =>
  sql<boolean>`NOT EXISTS (SELECT 1 FROM teacher_schools WHERE teacher_schools.teacher_id = ${sql.ref(teacher)})`
