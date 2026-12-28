import { db } from "@lnclass/db"
import type { PromptInteraction } from "@lnclass/domain/crm/entities/briefing-prompt"
import { Redaction } from "@lnclass/domain/crm/entities/redaction"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"

export type Masked = (text: string | null) => string | null

/** Masque les numéros et les noms des contacts de l'école, archivés compris : un nom retiré de la liste reste un nom de personne. */
export async function maskFor(schoolId: number): Promise<Masked> {
  const contacts = await db().selectFrom("crm_contacts").where("school_id", "=", schoolId).select("full_name").execute()
  const names = contacts.map((contact) => contact.full_name)
  return (text) => Redaction.call(text, { names })
}

/** Les derniers échanges d'une école, champs libres masqués ; les noms d'élèves ne se filtrent pas. */
export async function lastExchanges(input: { schoolId: number; limit: number; mask: Masked }): Promise<PromptInteraction[]> {
  const { schoolId, limit, mask } = input
  const rows = await db()
    .selectFrom("crm_interactions")
    .where("school_id", "=", schoolId)
    .orderBy("occurred_at", "desc")
    .orderBy("id", "desc")
    .limit(limit)
    .select(["occurred_at", "kind", "outcome", "next_step", "note"])
    .execute()
  return rows.map(({ occurred_at, kind, outcome, next_step, note }) => ({
    occurredOn: toCalendarDate(occurred_at),
    kind,
    outcome,
    nextStep: mask(next_step),
    note: mask(note),
  }))
}
