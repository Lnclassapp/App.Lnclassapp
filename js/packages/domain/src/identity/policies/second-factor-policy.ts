import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { SessionState } from "../entities/session-state.ts"

const STEPS = ["enroll", "verify"] as const

export type SecondFactorStep = (typeof STEPS)[number]

const refuse = (reason: string): Result => failure("forbidden", { base: [reason] })

export class SecondFactorPolicy {
  static readonly STEPS = STEPS

  /** actor : null avant vérification. */
  call({ actor, session, step }: { actor: Actor | null; session: SessionState | null; step: SecondFactorStep }): Result {
    if (!STEPS.includes(step)) throw new Error(`étape inconnue : ${step}`)
    if (!session?.isTeam) return failure("forbidden")
    if (actor && actor.userId !== session.userId) return failure("forbidden")
    if (session.secondFactorConfirmed && step === "enroll") return refuse("already_enrolled")
    if (!session.secondFactorConfirmed && step === "verify") return refuse("not_enrolled")
    if (session.isVerified && step === "verify") return refuse("already_verified")
    return success()
  }
}
