import type { StudentAccessPort } from "../../billing/ports/student-access-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { LevelAudience } from "../entities/level-audience.ts"
import { type Check, PracticeGrading } from "../entities/practice-grading.ts"
import type { ReadOwnLevelPolicy } from "../policies/read-own-level-policy.ts"
import type { ReadPublishedPolicy } from "../policies/read-published-policy.ts"
import type { EssentialRepositoryPort, PracticeNotion } from "../ports/essential-repository-port.ts"

type Dependencies = {
  notions: Pick<EssentialRepositoryPort, "practiceFor">
  policy: ReadPublishedPolicy
  levelPolicy: ReadOwnLevelPolicy
  access: StudentAccessPort
  clock: Clock
}

/**
 * Juge un essai de « Je m'entraîne » sans rien garder. Aucun port d'écriture : l'absence de trace tient à la construction. Les réponses
 * sont celles de la fiche, par question (clé = position, de 0) : { blanks: { "0": "4,8" }, ids: ["2"], order: ["1", "0", "2"] }. Les
 * propositions sont désignées par leur indice d'affichage, jamais leur identifiant : la fiche et le use case mélangent avec la même
 * graine, tirée de l'empreinte de l'entraînement.
 */
export class CheckPractice {
  readonly #deps: Dependencies
  static readonly shown = PracticeGrading.shown
  static readonly displayIds = PracticeGrading.displayIds
  static readonly expectedFor = PracticeGrading.expectedFor

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** audience : null hors élève. Refus : locked { base: ["subscription_required"] } (élève bloqué), not_found, conflict. */
  async call(input: {
    actor: Actor
    audience: LevelAudience | null
    courseSlug: string
    notionSlug: string
    digest: string
    responses: unknown
  }): Promise<Result<Check>> {
    const { notions, access, clock } = this.#deps
    const { actor, courseSlug, notionSlug, digest, responses } = input
    const current = await access.call({ studentId: actor.userId, at: clock.now() })
    if (current.isBlocked) return failure("locked", { base: ["subscription_required"] })

    const statuses = actor.isTeam ? (["draft", "published"] as const) : (["published"] as const)
    const notion = await notions.practiceFor({ courseSlug, notionSlug, statuses })
    if (notion === null || this.#isRefused(actor, input.audience, notion)) return failure("not_found")
    return new PracticeGrading().call({ notion, digest, responses })
  }

  #isRefused(actor: Actor, audience: LevelAudience | null, notion: PracticeNotion): boolean {
    const courseLevel = { levelId: notion.levelId, seriesId: notion.seriesId }
    return !this.#deps.policy.call({ actor, content: notion }).ok || !this.#deps.levelPolicy.call({ actor, audience, courseLevel }).ok
  }
}
