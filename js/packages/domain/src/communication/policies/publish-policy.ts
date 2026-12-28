import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

type Audiences = readonly (string | null)[]

const ROLE_AUDIENCES: Audiences = ["all", "students", "teachers", "school_admins"]
/** La direction n'écrit pas « à tous » (ADR-0078 §4.2). */
const SCHOOL_ADMIN_AUDIENCES: Audiences = ["students", "teachers", "school_admins"]

/**
 * Les faits tels qu'envoyés, même forgés : c'est ici qu'ils sont refusés. scope : "national" | "school" ; schoolId :
 * l'établissement visé (null si inconnu ou national) ; classroomIds : les classes cochées (null pour une classe inconnue) ;
 * teachableClassroomIds : celles que l'enseignant peut viser (actives, de son établissement, où il enseigne).
 */
type Facts = {
  readonly scope: string | null
  readonly schoolId: number | null
  readonly audience: string | null
  readonly classroomIds: readonly (number | null)[]
  readonly teachableClassroomIds: readonly number[]
}

const allow = (allowed: boolean): Result => (allowed ? success() : failure("forbidden"))
/** Nationale sans établissement, ou un établissement connu. */
const isTeamPlace = ({ scope, schoolId }: Facts): boolean =>
  (scope === "national" && schoolId === null) || (scope === "school" && schoolId !== null)
const isOwnSchool = (actor: Actor, { scope, schoolId }: Facts): boolean =>
  scope === "school" && schoolId !== null && schoolId === actor.schoolId

/** Qui rédige une annonce, et pour qui : l'équipe (nationale ou un établissement), la direction (le sien), l'enseignant (ses classes). */
export class PublishPolicy {
  call({ actor, ...facts }: Facts & { readonly actor: Actor | null }): Result {
    const toRole = (audiences: Audiences): boolean => audiences.includes(facts.audience) && facts.classroomIds.length === 0
    switch (actor?.role) {
      case "team":
        return allow(isTeamPlace(facts) && toRole(ROLE_AUDIENCES))
      case "school_admin":
        return allow(isOwnSchool(actor, facts) && toRole(SCHOOL_ADMIN_AUDIENCES))
      case "teacher":
        return this.#teacher(actor, facts)
      default:
        return failure("forbidden")
    }
  }

  /**
   * Aucune classe cochée est une erreur de saisie (« Choisis au moins une de tes classes. »), pas un refus : le formulaire est
   * re-rendu en 422. Une classe hors de ses classes est un refus.
   */
  #teacher(actor: Actor, facts: Facts): Result {
    if (!isOwnSchool(actor, facts) || facts.audience !== "classrooms") return failure("forbidden")
    if (facts.classroomIds.length === 0) return failure("invalid", { classroom_public_ids: ["no_classroom"] })

    return allow(facts.classroomIds.every((id) => id !== null && facts.teachableClassroomIds.includes(id)))
  }
}
