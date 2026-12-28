import { db } from "@lnclass/db"
import { WhatsappDraftPrompt } from "@lnclass/domain/crm/entities/whatsapp-draft-prompt"
import { lastExchanges, maskFor } from "./exchanges.ts"

const EXCHANGES = 3

/** Les faits d'une relance pour le brouillon WhatsApp : aucun nom d'élève ni de contact, aucun numéro ; requêtes en nombre constant. */
export class WhatsappDraftInputsQuery {
  static readonly EXCHANGES = EXCHANGES

  /** Une relance ouverte par publicId (le clic) ; par id (le job), même faite depuis. */
  async call(input: { publicId: string } | { id: number }): Promise<WhatsappDraftPrompt | null> {
    const followUps = db()
      .selectFrom("crm_follow_ups")
      .innerJoin("schools", "schools.id", "crm_follow_ups.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .select([
        "crm_follow_ups.id",
        "crm_follow_ups.public_id",
        "crm_follow_ups.school_id as schoolId",
        "crm_follow_ups.reason",
        "crm_follow_ups.due_on",
        "schools.name as schoolName",
        "drenas.name as drenaName",
      ])
    const followUp = await ("id" in input
      ? followUps.where("crm_follow_ups.id", "=", input.id)
      : followUps.where("crm_follow_ups.status", "=", "open").where("crm_follow_ups.public_id", "=", input.publicId)
    ).executeTakeFirst()
    if (!followUp) return null

    const { schoolId, schoolName, drenaName } = followUp
    const mask = await maskFor(schoolId)
    return new WhatsappDraftPrompt({
      schoolId,
      followUpId: followUp.id,
      followUpPublicId: followUp.public_id,
      schoolName,
      drenaName,
      reason: mask(followUp.reason),
      dueOn: followUp.due_on,
      interactions: await lastExchanges({ schoolId, limit: EXCHANGES, mask }),
    })
  }

  /** L'identifiant public d'une relance, pour « Réessayer » (la génération ne garde que l'id). */
  async publicIdOf({ id }: { id: number | null }): Promise<string | null> {
    if (id === null) return null
    const row = await db().selectFrom("crm_follow_ups").where("id", "=", id).select("public_id").executeTakeFirst()
    return row?.public_id ?? null
  }
}
