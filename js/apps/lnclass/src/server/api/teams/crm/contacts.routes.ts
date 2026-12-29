import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { AddContact } from "@lnclass/domain/crm/use-cases/add-contact"
import { ArchiveContact } from "@lnclass/domain/crm/use-cases/archive-contact"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type ArchiveContactModel, ContactBody, type ContactsModel, type NewContactModel } from "#contracts/teams/crm/contacts.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, sendResult } from "#server/http/responses.ts"
import { ContactRepository } from "#server/infrastructure/crm/repositories/contact-repository.ts"
import { crmOnly } from "./base.ts"
import { findSchool } from "./school.ts"

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/contacts", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const contacts = await new ContactRepository().activeForSchool({ schoolId: school.id })
    return c.json({
      schoolPublicId: school.publicId,
      contacts: contacts.map(({ publicId, fullName, position, phone, note }) => ({
        publicId: publicId ?? "",
        fullName,
        position,
        phone,
        note,
      })),
    } satisfies ContactsModel)
  })

  router.get("/api/teams/schools/:school_public_id/contacts/new", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    return school ? c.json({ schoolPublicId: school.publicId } satisfies NewContactModel) : notFound(c)
  })

  router.post("/api/teams/schools/:school_public_id/contacts", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const { full_name, position, phone, note } = await readJson(c, ContactBody)
    const result = await new AddContact({ contacts: new ContactRepository(), policy: new ManageCrmPolicy() }).call({
      actor: c.var.actor,
      schoolId: school.id,
      fullName: full_name,
      position,
      phone,
      note,
    })
    const done = () => ({ flash: flashOf({ notice: t("teams.crm.contacts.create.done") }) })
    return sendResult(c, result, done, { modelKey: "contact_form" })
  })

  router.get("/api/teams/schools/:school_public_id/contacts/:public_id/archive", team(), crmOnly, async (c) => {
    const found = await findContact(c.req.param())
    if (!found) return notFound(c)
    return c.json(found satisfies ArchiveContactModel)
  })

  router.delete("/api/teams/schools/:school_public_id/contacts/:public_id", team(), crmOnly, async (c) => {
    const found = await findContact(c.req.param())
    if (!found) return notFound(c)
    const result = await new ArchiveContact({
      contacts: new ContactRepository(),
      policy: new ManageCrmPolicy(),
      clock: systemClock,
    }).call({ actor: c.var.actor, publicId: found.publicId })
    return sendResult(c, result, () => ({ flash: flashOf({ notice: t("teams.crm.contacts.destroy.done") }) }))
  })
}

/** Le contact de cette école, même déjà retiré ; null pour celui d'une autre. */
async function findContact(params: { school_public_id: string; public_id: string }): Promise<ArchiveContactModel | null> {
  const school = await findSchool(params.school_public_id)
  const contact = school && (await new ContactRepository().findByPublicId({ publicId: params.public_id }))
  if (!contact || contact.schoolId !== school.id) return null
  return { schoolPublicId: school.publicId, publicId: params.public_id, fullName: contact.fullName }
}
