import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { BriefingInputsQuery } from "#server/infrastructure/crm/queries/briefing-inputs-query.ts"
import { WhatsappDraftInputsQuery } from "#server/infrastructure/crm/queries/whatsapp-draft-inputs-query.ts"
import {
  account,
  contact,
  database,
  dayOf,
  daysAgo,
  followUp,
  interaction,
  pick,
  queriesOf,
  school,
  TODAY,
  teacher,
  teamMember,
  update,
} from "./support.ts"

database()
const briefing = new BriefingInputsQuery()
const whatsapp = new WhatsappDraftInputsQuery()
const textOf = (prompt: { messages: readonly { content: string }[] } | null): string => pick(prompt?.messages ?? [], "content").join("\n")

async function world() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const own = await school({ name: "Lycée Classique d'Abidjan", drena_id: drena.id })
  return { own, field: await teamMember({ team_role: "field" }) }
}

test(
  "R2 : ni le nom d'un contact, même archivé, ni un numéro n'atteignent la fiche de briefing",
  inRollback(async () => {
    const { own } = await world()
    await contact(own.id, "Mme Kouassi Ahou", "director")
    await contact(own.id, "Yao Archivé", "censor", { archived_at: daysAgo(1) })
    await interaction(own.id, { note: "Kouassi Ahou joignable au 07 01 02 03 04, Yao Archivé aussi", next_step: "Devis" })

    const text = textOf(await briefing.call({ publicId: own.public_id, today: TODAY }))
    for (const secret of ["Kouassi", "Ahou", "Yao", "Archivé", "07 01 02 03 04"]) expect(text).not.toContain(secret)
    for (const mark of ["[numéro]", "[contact]"]) expect(text).toContain(mark)
  }),
)

test(
  "briefing : l'école, sa DRENA, l'étape calculée et l'usage, par publicId ou par id ; null pour une inconnue",
  inRollback(async () => {
    const { own } = await world()
    await account(own.id, { stage: "demo_done" })
    const prompt = await briefing.call({ publicId: own.public_id, today: TODAY })
    expect(prompt).toMatchObject({
      schoolId: own.id,
      schoolName: "Lycée Classique d'Abidjan",
      drenaName: "Abidjan 1",
      stage: "demo_done",
      accountsCount: 0,
      activeStudentsCount: 0,
      lastActivityOn: null,
    })
    expect(await briefing.call({ schoolId: own.id, today: TODAY })).toEqual(prompt)

    await teacher({ school: own })
    expect((await briefing.call({ schoolId: own.id, today: TODAY }))?.accountsCount).toBe(1)
    expect(await briefing.call({ publicId: "inconnue" })).toBeNull()
    expect(await briefing.call({ schoolId: 0 })).toBeNull()
  }),
)

test(
  "briefing : les cinq derniers échanges, les relances ouvertes et les fonctions des contacts ; autant de requêtes quel que soit leur nombre",
  inRollback(async () => {
    const { own, field } = await world()
    const read = () => queriesOf(() => briefing.call({ publicId: own.public_id, today: TODAY }))
    const few = (await read()).statements.length
    for (let index = 0; index < 7; index++) await interaction(own.id, { note: `Échange ${index}`, occurred_at: daysAgo(index + 1) })
    await followUp(own.id, field.id, { due_on: dayOf(2) })
    await followUp(own.id, field.id, { due_on: TODAY, reason: "Faite", status: "done" })
    await contact(own.id, "Mme Kouassi", "director", { phone: "0701020304" })
    await contact(own.id, "Archivée", "censor", { archived_at: daysAgo(1) })

    const { result: prompt, statements } = await read()
    expect(pick(prompt?.interactions ?? [], "note")).toEqual([0, 1, 2, 3, 4].map((index) => `Échange ${index}`))
    expect(prompt?.interactions[0]).toMatchObject({ occurredOn: dayOf(-1), kind: "call", outcome: "neutral" })
    expect(prompt?.followUps).toEqual([{ dueOn: dayOf(2), reason: "Rappeler" }])
    expect(prompt?.contactPositions).toEqual(["director"])
    expect(textOf(prompt)).not.toContain("Kouassi")
    expect(statements).toHaveLength(few)
  }),
)

test(
  "R2 : ni nom de contact ni numéro, dans une note, une suite ou un motif, n'atteignent le brouillon WhatsApp",
  inRollback(async () => {
    const { own, field } = await world()
    await contact(own.id, "Mme Kouassi Ahou", "director")
    await interaction(own.id, { note: "Kouassi Ahou au 07 01 02 03 04", next_step: "Rappeler Ahou au +225 05 11 22 33 44" })
    const { public_id } = await followUp(own.id, field.id, { reason: "Appeler Mme Kouassi Ahou (0701020304)" })

    const text = textOf(await whatsapp.call({ publicId: public_id }))
    for (const secret of ["Kouassi", "Ahou", "0701020304", "11 22 33 44"]) expect(text).not.toContain(secret)
    for (const mark of ["[numéro]", "[contact]"]) expect(text).toContain(mark)
  }),
)

test(
  "WhatsApp : trois échanges ; une relance faite se lit encore par id, plus par publicId ; null pour une inconnue",
  inRollback(async () => {
    const { own, field } = await world()
    for (let index = 0; index < 4; index++) await interaction(own.id, { note: `Échange ${index}`, occurred_at: daysAgo(index + 1) })
    const { id, public_id: publicId } = await followUp(own.id, field.id)
    const prompt = await whatsapp.call({ publicId })
    expect(prompt).toMatchObject({ schoolId: own.id, followUpId: id, drenaName: "Abidjan 1", reason: "Rappeler", dueOn: dayOf(-1) })
    expect(pick(prompt?.interactions ?? [], "note")).toEqual(["Échange 0", "Échange 1", "Échange 2"])

    await update("crm_follow_ups", id, { status: "done", done_at: daysAgo(0), done_by_id: field.id })
    expect(await whatsapp.call({ publicId })).toBeNull()
    expect(await whatsapp.call({ id })).toEqual(prompt)
    expect(await whatsapp.call({ publicId: "inconnue" })).toBeNull()
    expect(await whatsapp.call({ id: 0 })).toBeNull()
    expect([await whatsapp.publicIdOf({ id }), await whatsapp.publicIdOf({ id: null }), await whatsapp.publicIdOf({ id: 0 })]).toEqual([
      publicId,
      null,
      null,
    ])
  }),
)
