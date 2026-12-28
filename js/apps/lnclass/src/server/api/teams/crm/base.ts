import type { FollowUp } from "@lnclass/domain/crm/entities/follow-up"
import type { Generation } from "@lnclass/domain/crm/entities/generation"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import type { GenerationLogger } from "@lnclass/domain/crm/use-cases/start-generation"
import { isBlank, strip } from "@lnclass/domain/shared/natural-key"
import type { MiddlewareHandler } from "hono"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import { config } from "#server/config.ts"
import type { SignedInEnv } from "#server/http/env.ts"
import { log } from "#server/http/log.ts"
import { forbidden } from "#server/http/responses.ts"
import { WhatsappDraftInputsQuery } from "#server/infrastructure/crm/queries/whatsapp-draft-inputs-query.ts"
import { ContactRepository } from "#server/infrastructure/crm/repositories/contact-repository.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

const BRIEFING_LINES = 5

/** Après team() : `admin` et `field` seuls, 403 pour tout autre rôle de l'équipe. */
export const crmOnly: MiddlewareHandler<SignedInEnv> = async (c, next) => {
  if (!new ManageCrmPolicy().call({ actor: c.var.actor }).ok) return forbidden(c)
  return next()
}

/** La clé reste au serveur : l'écran sait seulement qu'elle existe. */
export const isAssistantConfigured = (): boolean => !isBlank(config().languageModels.apiKey)

/** Le journal des cas d'usage : le type et l'identifiant public, jamais le texte envoyé ou reçu. */
export const generationLogger: GenerationLogger = { error: (message) => log.error("crm_generation", { message }) }

/** Null si la relance est inconnue ou déjà faite. */
export async function openFollowUp(publicId: string): Promise<FollowUp | null> {
  const followUp = await new FollowUpRepository().findByPublicId({ publicId })
  return followUp?.isOpen ? followUp : null
}

const nonEmptyLines = (text: string): string[] =>
  text
    .split("\n")
    .map(strip)
    .filter((line) => line !== "")

/** L'état d'une génération pour l'écran : de quoi relancer, et la réponse prête, sans rien d'interne. */
export async function generationModel(generation: Generation): Promise<GenerationModel> {
  const { publicId, status, errorCode, isDone, schoolId } = generation
  const school = (await new SchoolRepository().findById({ id: schoolId }))?.publicId ?? null
  const state = { publicId: publicId ?? "", status, errorCode }
  const ofSchool = (path: string): string | null => school && `/teams/schools/${school}/${path}`
  const text = generation.content ?? ""
  switch (generation.kind) {
    case "briefing": {
      const createdAt = (generation.createdAt ?? new Date()).toISOString()
      const ready = isDone ? { lines: nonEmptyLines(text).slice(0, BRIEFING_LINES), createdAt } : null
      return { ...state, kind: "briefing", retryHref: ofSchool("briefing"), ready }
    }
    case "whatsapp_draft": {
      // « Réessayer » porte la relance, pas l'école.
      const followUp = await new WhatsappDraftInputsQuery().publicIdOf({ id: generation.followUpId })
      const retryHref = followUp && `/teams/follow-ups/${followUp}/whatsapp-draft`
      return { ...state, kind: "whatsapp_draft", retryHref, ready: isDone ? { text, recipients: await recipients(schoolId) } : null }
    }
    case "pedagogy_report":
      return {
        ...state,
        kind: "pedagogy_report",
        retryHref: ofSchool("pedagogy-reports"),
        ready: isDone ? { lines: nonEmptyLines(text) } : null,
      }
    case "dictation": {
      const prefillPath = ofSchool(`dictation/new?generation=${publicId}`)
      return { ...state, kind: "dictation", retryHref: ofSchool("dictation"), ready: isDone && prefillPath ? { prefillPath } : null }
    }
  }
}

async function recipients(schoolId: number) {
  const contacts = await new ContactRepository().activeForSchool({ schoolId })
  return contacts.flatMap(({ fullName, phone }) => (phone === null || isBlank(phone) ? [] : [{ name: fullName, phone }]))
}
