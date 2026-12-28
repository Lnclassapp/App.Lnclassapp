import type { Actor } from "../../identity/entities/actor.ts"
import { strip } from "../../identity/validation.ts"
import { type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { Contact } from "../entities/contact.ts"
import { FollowUp } from "../entities/follow-up.ts"
import { Interaction } from "../entities/interaction.ts"
import { isOneOf } from "../one-of.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { FollowUpRepositoryPort } from "../ports/follow-up-repository-port.ts"
import type { InteractionRepositoryPort } from "../ports/interaction-repository-port.ts"

/** Ce qui a été gardé : l'échange et, s'il était demandé, la relance créée avec lui. */
export type RecordedInteraction = { readonly interaction: Interaction; readonly followUp: FollowUp | null }

export type RecordInteractionInput = {
  actor: Actor | null
  schoolId: number
  kind: string | null
  outcome: string | null
  occurredAt?: Date | null
  /** Le contact choisi, résolu par le dépôt : inconnu → not_found, rien n'est écrit. */
  contactPublicId?: string | null
  contactName?: string | null
  nextStep?: string | null
  note?: string | null
  source?: string
  /** La relance proposée. */
  followUp?: { dueOn: CalendarDate | null; assigneeId: number; reason: string | null } | null
}

type Dependencies = {
  interactions: InteractionRepositoryPort
  followUps: FollowUpRepositoryPort
  policy: ManageCrmPolicy
  transaction: TransactionPort
  clock: Clock
}
type NewFollowUp = { dueOn: CalendarDate; assigneeId: number; reason: string }

// Tolérance d'horloge entre un téléphone et le serveur : un échange noté « maintenant » n'est jamais refusé.
const FUTURE_TOLERANCE_MS = 5 * 60_000
// Un échange noté ne remonte pas à plus d'un an.
const PAST_LIMIT_MS = 366 * 86_400_000

/** Lève dans la transaction pour l'annuler quand une écriture échoue : pas d'échange sans la relance promise. */
class Rollback extends Error {
  readonly failure: Failure

  constructor(cause: Failure) {
    super("relance non créée")
    this.failure = cause
  }
}

const kept = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Rollback(result)
  return result.value
}

const clean = (text: string | null | undefined): string | null => strip(text ?? "") || null
const isTooLong = (text: string | null, max: number): boolean => text !== null && [...text].length > max

export class RecordInteraction {
  static readonly FUTURE_TOLERANCE_MS = FUTURE_TOLERANCE_MS
  static readonly PAST_LIMIT_MS = PAST_LIMIT_MS
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → forbidden, invalid (erreurs par champ), not_found (contact inconnu), conflict (écriture refusée, rien n'est gardé) ; l'échec du
   * dépôt de la relance est rendu tel quel, l'échange annulé
   */
  async call(input: RecordInteractionInput): Promise<Result<RecordedInteraction>> {
    const allowed = this.#deps.policy.call({ actor: input.actor })
    if (!allowed.ok) return allowed

    const now = this.#deps.clock.now()
    const authorId = allowed.value.userId
    const errors: Record<string, string[]> = {}
    const interaction = build(input, authorId, now, errors)
    const followUp = proposed(input.followUp ?? null, now, errors)
    if (interaction === null || Object.keys(errors).length > 0) return failure("invalid", errors)

    return this.#persist(interaction, input.contactPublicId ?? null, followUp, authorId)
  }

  async #persist(
    interaction: Interaction,
    contactPublicId: string | null,
    followUp: NewFollowUp | null,
    createdById: number,
  ): Promise<Result<RecordedInteraction>> {
    const { interactions, transaction } = this.#deps
    try {
      return await transaction.attempt(async () => {
        const saved = kept(await interactions.create({ interaction, contactPublicId }))
        return { interaction: saved, followUp: followUp && kept(await this.#schedule(saved, followUp, createdById)) }
      })
    } catch (error) {
      if (error instanceof Rollback) return error.failure
      throw error
    }
  }

  #schedule(interaction: Interaction, { assigneeId, dueOn, reason }: NewFollowUp, createdById: number): Promise<Result<FollowUp>> {
    return this.#deps.followUps.create({
      followUp: new FollowUp({
        publicId: null,
        schoolId: interaction.schoolId,
        assigneeId,
        dueOn,
        reason,
        status: "open",
        doneAt: null,
        doneById: null,
        createdById,
        interactionId: null, // le dépôt le résout depuis interactionPublicId
      }),
      interactionPublicId: interaction.publicId,
    })
  }
}

/** null seulement quand kind, outcome ou source est hors liste ; les autres erreurs sont ajoutées à `errors`. */
function build(input: RecordInteractionInput, authorId: number, now: Date, errors: Record<string, string[]>): Interaction | null {
  const { kind, outcome, source = "manual" } = input
  const occurredAt = input.occurredAt ?? now
  const contactName = clean(input.contactName)
  const nextStep = clean(input.nextStep)
  const note = clean(input.note)
  const isKind = isOneOf(Interaction.KINDS, kind)
  const isOutcome = isOneOf(Interaction.OUTCOMES, outcome)
  const isSource = isOneOf(Interaction.SOURCES, source)

  const age = now.getTime() - occurredAt.getTime()
  const checks = {
    kind: !isKind,
    outcome: !isOutcome,
    source: !isSource,
    next_step: isTooLong(nextStep, Interaction.NEXT_STEP_MAX),
    note: isTooLong(note, Interaction.NOTE_MAX),
    contact_name: isTooLong(contactName, Contact.NAME_MAX),
    occurred_at: !(age >= -FUTURE_TOLERANCE_MS && age <= PAST_LIMIT_MS),
  }
  for (const [field, isInvalid] of Object.entries(checks)) if (isInvalid) errors[field] = ["invalid"]
  if (!isKind || !isOutcome || !isSource) return null

  return {
    publicId: null,
    schoolId: input.schoolId,
    authorId,
    kind,
    occurredAt,
    contactId: null,
    contactName,
    outcome,
    nextStep,
    note,
    source,
  }
}

function proposed(followUp: RecordInteractionInput["followUp"], now: Date, errors: Record<string, string[]>): NewFollowUp | null {
  if (!followUp) return null

  const { assigneeId, dueOn } = followUp
  const reason = strip(followUp.reason ?? "")
  const isDueOnValid = dueOn !== null && dueOn >= toCalendarDate(now)
  if (!isDueOnValid) errors.follow_up_due_on = ["invalid"]
  if (reason === "" || isTooLong(reason, FollowUp.REASON_MAX)) errors.follow_up_reason = ["invalid"]
  return isDueOnValid ? { assigneeId, dueOn, reason } : null
}
