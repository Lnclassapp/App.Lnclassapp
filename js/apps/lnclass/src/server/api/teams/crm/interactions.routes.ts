import { databaseTransaction } from "@lnclass/db"
import { parseIsoDate } from "@lnclass/domain/analytics/entities/iso-date"
import type { Contact } from "@lnclass/domain/crm/entities/contact"
import { FollowUp } from "@lnclass/domain/crm/entities/follow-up"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { RecordInteraction } from "@lnclass/domain/crm/use-cases/record-interaction"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank, strip } from "@lnclass/domain/shared/natural-key"
import type { z } from "zod"
import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import { InteractionBody, type InteractionsModel } from "#contracts/teams/crm/interactions.ts"
import { t } from "#i18n/server.ts"
import { queryParam, readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import { AssignableMembersQuery } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { ContactRepository } from "#server/infrastructure/crm/repositories/contact-repository.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { InteractionRepository } from "#server/infrastructure/crm/repositories/interaction-repository.ts"
import { crmOnly } from "./base.ts"
import { findSchool } from "./school.ts"

const PER_PAGE = 20
const MAX_PAGE = 10_000
const FOLLOW_UP_DELAY = 3 // jours
const FORM = { modelKey: "teams/crm/interactions_controller/form" }

/** Le journal d'une école, en ajout seul : aucune adresse ne modifie ni ne supprime un échange. */
export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/interactions", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const page = pageNumber(queryParam(c, "page"))
    // Une ligne de plus dit s'il en reste.
    const rows = await new InteractionRepository().recentForSchool({
      schoolId: school.id,
      limit: PER_PAGE + 1,
      offset: (page - 1) * PER_PAGE,
    })
    const names = new Map((await new AssignableMembersQuery().call()).map(({ userId, name }) => [userId, name]))
    return c.json({
      schoolPublicId: school.publicId,
      page,
      hasOlder: rows.length > PER_PAGE,
      interactions: rows.slice(0, PER_PAGE).map((row) => ({
        kind: row.kind,
        outcome: row.outcome,
        isDictated: row.source === "dictation",
        authorName: names.get(row.authorId) ?? null,
        occurredAt: row.occurredAt.toISOString(),
        contactName: row.contactName,
        nextStep: row.nextStep,
        note: row.note,
      })),
    } satisfies InteractionsModel)
  })

  router.get("/api/teams/schools/:school_public_id/interactions/new", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const contacts = await new ContactRepository().activeForSchool({ schoolId: school.id })
    const now = systemClock.now()
    return c.json({
      schoolPublicId: school.publicId,
      values: {
        source: "manual",
        kind: null,
        outcome: null,
        contact_name: null,
        contact_public_id: null,
        next_step: null,
        note: null,
        occurred_at: now.toISOString().slice(0, 16),
        create_follow_up: false,
        follow_up_due_on: addDays(toCalendarDate(now), FOLLOW_UP_DELAY),
      },
      contacts: contacts.map(({ publicId, fullName }) => ({ publicId: publicId ?? "", name: fullName })),
    } satisfies InteractionFormModel)
  })

  router.post("/api/teams/schools/:school_public_id/interactions", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const body = await readJson(c, InteractionBody)
    const contact = await chosenContact(body.contact_public_id ?? null, school.id)
    if (contact === "unknown") return sendErrors(c, translateErrors([{ contact_public_id: ["invalid"] }], FORM))
    const occurredAt = parseTime(body.occurred_at ?? "")
    if (occurredAt === null && !isBlank(body.occurred_at ?? null))
      return sendErrors(c, { occurred_at: [t("teams.crm.interactions.create.unreadable_date")] })

    const result = await new RecordInteraction({
      interactions: new InteractionRepository(),
      followUps: new FollowUpRepository(),
      policy: new ManageCrmPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
    }).call({
      actor: c.var.actor,
      schoolId: school.id,
      kind: body.kind ?? null,
      outcome: body.outcome ?? null,
      occurredAt,
      source: body.source === undefined ? "manual" : (body.source ?? ""),
      contactPublicId: contact?.publicId ?? null,
      contactName: contact?.fullName ?? body.contact_name ?? null,
      nextStep: body.next_step ?? null,
      note: body.note ?? null,
      followUp: isTrue(body.create_follow_up) ? followUpOf(body, c.var.actor.userId) : null,
    })
    return sendResult(c, result, () => ({ flash: flashOf({ notice: t("teams.crm.interactions.create.created") }) }), FORM)
  })
}

/** Integer de Rails : les chiffres du début, sinon 0 ; puis de 1 à 10 000. */
const pageNumber = (text = ""): number => Math.min(Math.max(Number.parseInt(text, 10) || 0, 1), MAX_PAGE)

/** « Autre » : null ; un contact inconnu, retiré ou d'une autre école est refusé. */
async function chosenContact(publicId: string | null, schoolId: number): Promise<Contact | "unknown" | null> {
  if (publicId === null || isBlank(publicId)) return null
  const contact = await new ContactRepository().findByPublicId({ publicId })
  return contact && contact.schoolId === schoolId && !contact.isArchived ? contact : "unknown"
}

const FALSE_VALUES: readonly unknown[] = [undefined, null, false, "", "0", "f", "F", "false", "FALSE", "off", "OFF"]
const isTrue = (value: unknown): boolean => !FALSE_VALUES.includes(value)

/** La relance est pour moi ; sa raison est la prochaine étape, coupée à la longueur permise. */
function followUpOf(body: z.infer<typeof InteractionBody>, assigneeId: number) {
  const nextStep = strip(body.next_step ?? "")
  const reason = isBlank(nextStep)
    ? t("teams.crm.interactions.create.default_reason")
    : [...nextStep].slice(0, FollowUp.REASON_MAX).join("")
  return { dueOn: parseIsoDate(body.follow_up_due_on), assigneeId, reason }
}

const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-]\d{2}):?(\d{2}))?)?$/
/**
 * Ce qu'envoie un champ datetime-local, à Abidjan (UTC). Comme Time.zone.parse en Ruby, un 30 février déborde sur mars et un
 * décalage horaire compte.
 */
function parseTime(text: string): Date | null {
  const [, year, ...fields] = DATE_TIME.exec(text.trim()) ?? []
  if (year === undefined) return null
  const [month = 0, day = 0, hour = 0, minute = 0, second = 0] = fields.slice(0, 5).map((part) => Number(part ?? 0))
  const isPossible = month >= 1 && month <= 12 && day >= 1 && day <= 31 && minute <= 59 && second <= 60
  if (!isPossible || hour > 24 || (hour === 24 && minute + second > 0)) return null
  const [hours = "+00", minutes = "00"] = fields.slice(5)
  const offset = Number(`${hours[0]}1`) * (Number(hours.slice(1)) * 60 + Number(minutes))
  return new Date(Date.UTC(Number(year), month - 1, day, hour, minute - offset, second))
}
