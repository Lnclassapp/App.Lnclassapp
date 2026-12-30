import { db } from "@lnclass/db"
import type { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { regenerationSelection } from "../../school/repositories/school-scope.ts"

/**
 * Les classes actives des établissements d'une sélection, d'une année (null : toutes). Lu par la modale et par le repository, pour
 * que le nombre confirmé soit celui de la tâche (ADR-0096 §4.5).
 */
export const linkRegeneration = ({ selection, schoolYear }: { selection: SchoolSelection; schoolYear: string | null }) =>
  db()
    .selectFrom("classrooms")
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_id", "in", db().selectFrom("schools").select("schools.id").where(regenerationSelection(selection)))
    .$if(schoolYear !== null, (query) => query.where("classrooms.school_year", "=", schoolYear))
