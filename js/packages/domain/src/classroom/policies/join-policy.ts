import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Entrée d'un visiteur ou d'un élève dans une classe active sous son plafond (ADR-0085). */
export class JoinPolicy {
  /**
   * classroom : chargée sous verrou, avec l'effectif ; viaLink : l'entrée vient d'un jeton de lien valide ; removed : l'élève a été
   * retiré de cette classe, il n'y revient que par le lien.
   */
  call({
    actor,
    classroom,
    viaLink = false,
    removed = false,
  }: {
    actor: Actor | null
    classroom: { readonly isActive: boolean; readonly isFull: boolean }
    viaLink?: boolean
    removed?: boolean
  }): Result {
    if (actor !== null && !actor.isStudent) return failure("forbidden")
    if (!classroom.isActive) return refuse("classroom_archived")
    if (removed && !viaLink) return refuse("removed_from_classroom")
    if (classroom.isFull) return refuse("classroom_full")

    return success()
  }
}

const refuse = (reason: string): Result => failure("forbidden", { base: [reason] })
