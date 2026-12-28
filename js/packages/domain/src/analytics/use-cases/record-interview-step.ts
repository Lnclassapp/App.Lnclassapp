import type { Actor } from "../../identity/entities/actor.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { UserInterview } from "../entities/user-interview.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { UserInterviewPort } from "../ports/user-interview-port.ts"
import type { UserUsageReadPort } from "../ports/user-usage-read-port.ts"

const STEPS = ["contacted", "interviewed", "notes"] as const
export type InterviewStep = (typeof STEPS)[number]

type Ports = {
  users: Pick<UserUsageReadPort, "find">
  interviews: UserInterviewPort
  policy: ReadCockpitPolicy
  clock: Clock
}
type Change = { notes: string | null; at: Date; by: number }

/** String#present? : au moins un signe qui n'est pas une espace. */
const isPresent = (text: string | null): text is string => text !== null && /\P{White_Space}/u.test(text)

/** Le texte saisi dans la zone de notes du même formulaire est écrit aussi, quand il diffère des notes connues. */
function contacted(interview: UserInterview, { notes, at, by }: Change): Result<UserInterview> {
  const contact = interview.contact({ at, by })
  return isPresent(notes) && notes !== interview.notes ? contact.writeNotes(notes, { at, by }) : success(contact)
}

function interviewed(interview: UserInterview, { notes, at, by }: Change): Result<UserInterview> {
  const done = interview.interview({ at, by })
  return isPresent(notes) ? done.writeNotes(notes, { at, by }) : success(done)
}

/** Une étape du suivi d'entretien d'une personne, écrite au nom de l'équipier. */
export class RecordInterviewStep {
  static readonly STEPS = STEPS
  readonly #ports: Ports

  constructor(ports: Ports) {
    this.#ports = ports
  }

  /**
   * expectedUpdatedAt : la version lue à l'ouverture de la fiche (null : pas de ligne ; absente : pas de contrôle) ; périmée : conflict.
   * "" efface les notes. Rien n'est écrit tant que tout n'est pas valide : « entretien fait » avec des notes trop longues n'écrit pas la date.
   */
  async call(input: {
    actor: Actor | null
    publicId: string | null
    step: string | null
    notes: unknown
    expectedUpdatedAt?: Date | null
  }): Promise<Result<UserInterview>> {
    const { actor, publicId } = input
    const { users, interviews, policy, clock } = this.#ports
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!actor) return failure("forbidden")

    const step = STEPS.find((known) => known === input.step)
    const notes = typeof input.notes === "string" ? input.notes : null
    if (!step) return failure("invalid", { step: ["unknown"] })
    if (step === "notes" && notes === null) return failure("invalid", { step: ["notes_required"] })

    const now = clock.now()
    const usage = publicId === null ? null : await users.find({ publicId, today: toCalendarDate(now) })
    if (!usage) return failure("not_found")

    const current = (await interviews.find({ userId: usage.userId })) ?? new UserInterview({ userId: usage.userId })
    const updated = this.#apply(step, current, { notes, at: now, by: actor.userId })
    if (!updated.ok) return updated

    const { expectedUpdatedAt } = input
    const saved = await interviews.save({ interview: updated.value, ...(expectedUpdatedAt !== undefined && { expectedUpdatedAt }) })
    return saved ? success(saved) : failure("conflict", { base: ["conflict"] })
  }

  #apply(step: InterviewStep, interview: UserInterview, change: Change): Result<UserInterview> {
    if (step === "contacted") return contacted(interview, change)
    if (step === "interviewed") return interviewed(interview, change)
    return interview.writeNotes(change.notes ?? "", change)
  }
}
