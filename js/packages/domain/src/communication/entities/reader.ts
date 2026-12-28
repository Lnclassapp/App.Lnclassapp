import type { Actor } from "../../identity/entities/actor.ts"

/** L'acteur vu par la lecture des annonces : l'Actor ne porte ni l'établissement d'un élève ni sa classe principale active. */
export type Reader = {
  readonly userId: number
  readonly role: Actor["role"]
  readonly schoolId: number | null
  readonly classroomId: number | null
}
