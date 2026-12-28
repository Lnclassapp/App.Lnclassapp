import { db, jsonb, transaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Message, type MessageFields } from "@lnclass/domain/communication/entities/message"
import { expect, test } from "vitest"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { DAY, HOUR, pick, race, rows, shift, teamMember, testDatabase } from "./support.ts"

testDatabase()
const messages = new MessageRepository()
const NOW = new Date("2026-10-03T10:00:00Z")
const MONTH = 30 * DAY

async function setup() {
  const school = await create("schools")
  const teacher = await create("users", { role: "teacher" })
  const classroom = async () => (await create("classrooms", { school_id: school.id })).id
  const [first, second, third] = [await classroom(), await classroom(), await classroom()]
  const draft = (changes: Partial<MessageFields> = {}) =>
    new Message({
      authorId: teacher.id,
      title: "Nouvelles fiches",
      body: "Elles sont en ligne.",
      audience: "classrooms",
      schoolId: school.id,
      classroomIds: [second, first],
      illustration: "sheets",
      status: "published",
      publishedAt: NOW,
      endsAt: shift(NOW, MONTH),
      ...changes,
    })
  /** Une ligne écrite sans le dépôt. */
  const posted = async (attributes: Parameters<typeof create<"messages">>[1] = {}, classroomIds = [first]) => {
    const publishedAt = attributes.published_at instanceof Date ? attributes.published_at : NOW
    const row = await create("messages", {
      author_id: teacher.id,
      audience: "classrooms",
      school_id: school.id,
      status: "published",
      published_at: publishedAt,
      ends_at: shift(publishedAt, MONTH),
      ...(attributes.status === "withdrawn" ? { withdrawn_at: NOW, withdrawn_by_id: teacher.id } : {}),
      ...attributes,
    })
    for (const id of classroomIds) await create("message_classrooms", { message_id: row.id, classroom_id: id })
    return row
  }
  const stored = (message: { publicId: string | null } | { public_id: string }) =>
    messages.findByPublicId({ publicId: ("public_id" in message ? message.public_id : message.publicId) ?? "" })
  const live = (authorId = teacher.id, now = NOW, schoolId: number | null = null) =>
    transaction(() => messages.liveOf({ authorId, now, schoolId }))
  return { school, teacher, first, second, third, draft, posted, stored, live }
}

test(
  "create écrit l'annonce et ses classes, une fois chacune, et la rend avec son id et son public_id",
  inRollback(async () => {
    const { first, second, draft, stored } = await setup()
    const created = await messages.create({ message: draft({ classroomIds: [second, first, second] }) })
    expect(created).toEqual(draft({ id: created.id, publicId: created.publicId, classroomIds: [first, second] }))
    expect(created.id).toEqual(expect.any(Number))
    expect(created.publicId).toHaveLength(14)
    expect(await stored(created)).toEqual(created)
  }),
)

test(
  "create garde un public_id tiré par le domaine ; une annonce par rôle n'a aucune classe",
  inRollback(async () => {
    const { draft } = await setup()
    const created = await messages.create({ message: draft({ publicId: "abcdefghijkmno", audience: "students", classroomIds: [] }) })
    expect(created.publicId).toBe("abcdefghijkmno")
    expect((await messages.findByPublicId({ publicId: "abcdefghijkmno" }))?.classroomIds).toEqual([])
    expect(await rows("message_classrooms")).toEqual([])
  }),
)

test(
  "une annonce dont une classe ne s'écrit pas ne s'écrit pas non plus",
  inRollback(async () => {
    const { draft } = await setup()
    await expect(messages.create({ message: draft({ classroomIds: [0] }) })).rejects.toThrow(/foreign key/)
    expect(await rows("messages")).toEqual([])
  }),
)

test(
  "findByPublicId lit toutes les colonnes ; null pour une annonce inconnue",
  inRollback(async () => {
    const { school, teacher, third, posted, stored } = await setup()
    const team = await teamMember()
    const instants = { edited_at: shift(NOW, HOUR), withdrawn_at: shift(NOW, 2 * HOUR) }
    const row = await posted({ status: "withdrawn", withdrawn_by_id: team.id, theme: "nuit", push_requested: true, ...instants }, [third])
    expect(await stored(row)).toEqual(
      new Message({
        id: row.id,
        publicId: row.public_id,
        authorId: teacher.id,
        title: "Annonce",
        body: "Texte",
        audience: "classrooms",
        schoolId: school.id,
        classroomIds: [third],
        illustration: "info",
        status: "withdrawn",
        publishedAt: NOW,
        endsAt: shift(NOW, MONTH),
        editedAt: instants.edited_at,
        withdrawnAt: instants.withdrawn_at,
        withdrawnById: team.id,
        theme: "nuit",
        pushRequested: true,
      }),
    )
    expect(await messages.findByPublicId({ publicId: "inconnu" })).toBeNull()
  }),
)

test(
  "update réécrit l'annonce et ses classes, jamais son auteur ni son public_id ; sans changement, updated_at reste",
  inRollback(async () => {
    const { teacher, third, draft, stored } = await setup()
    const created = await messages.create({ message: draft() })
    const changes = {
      title: "Fiches corrigées",
      body: "Version 2.",
      illustration: "homework",
      editedAt: shift(NOW, DAY),
      classroomIds: [third],
    }
    const foreign = { authorId: (await create("users")).id, publicId: "zzzzzzzzzzzzzz" }
    const updated = await messages.update({ message: created.with({ ...changes, ...foreign }) })
    expect(updated).toEqual(created.with(changes))
    expect(updated?.authorId).toBe(teacher.id)
    expect(await stored(created)).toEqual(updated)

    await db().updateTable("messages").set({ updated_at: NOW }).execute()
    await messages.update({ message: created.with({ ...changes, classroomIds: [] }) })
    expect(await rows("messages")).toMatchObject([{ updated_at: NOW }])
    expect((await stored(created))?.classroomIds).toEqual([])
    await expect(messages.update({ message: created.with({ id: 0 }) })).rejects.toThrow()
  }),
)

test(
  "update ne réécrit jamais une annonce archivée ou retirée depuis sa lecture : null, rien d'écrit (ADR-0078 §4.2)",
  inRollback(async () => {
    const { teacher, third, draft, stored } = await setup()
    const created = await messages.create({ message: draft() })
    for (const frozen of [{ status: "archived" }, { status: "withdrawn", withdrawn_at: NOW, withdrawn_by_id: teacher.id }]) {
      await db().updateTable("messages").set(frozen).execute()
      expect(await messages.update({ message: created.with({ title: "Remise en ligne", classroomIds: [third] }) })).toBeNull()
      expect(await messages.update({ message: created.with({ status: "archived" }) })).toBeNull()
      expect(await stored(created)).toMatchObject({
        ...{ status: frozen.status, title: created.title },
        classroomIds: created.classroomIds,
      })
    }
  }),
)

test(
  "clearDismissals efface les rejets de cette annonce seule, et les compte",
  inRollback(async () => {
    const { posted } = await setup()
    const [message, other] = [await posted(), await posted()]
    for (const { id } of [message, message, other]) await create("message_dismissals", { message_id: id })
    expect(await messages.clearDismissals({ messageId: message.id })).toBe(2)
    expect(pick(await rows("message_dismissals"), "message_id")).toEqual([other.id])
    expect(await messages.clearDismissals({ messageId: message.id })).toBe(0)
  }),
)

test(
  "AN-07 — dueForPublication rend les annonces programmées dont l'heure est venue, la plus ancienne d'abord",
  inRollback(async () => {
    const { first, second, third, posted } = await setup()
    const scheduled = (delay: number, classroomIds?: number[]) =>
      posted({ status: "scheduled", published_at: shift(NOW, delay) }, classroomIds)
    const later = await scheduled(-60_000)
    const sooner = await scheduled(-5 * 60_000, [second, first])
    const atTheMinute = await scheduled(0, [third])
    await scheduled(8 * HOUR)
    await posted({ published_at: shift(NOW, -HOUR) })
    await posted({ status: "draft", published_at: null, ends_at: null })

    const due = await messages.dueForPublication({ now: NOW })
    expect(pick(due, "id")).toEqual(pick([sooner, later, atTheMinute], "id"))
    expect(pick(due, "classroomIds")).toEqual([[first, second], [first], [third]])
    expect(pick(due, "status")).toEqual(["scheduled", "scheduled", "scheduled"])
    expect(await messages.dueForPublication({ now: shift(NOW, -HOUR) })).toEqual([])
  }),
)

test(
  "AV-07 — le thème et le dessin de l'équipe s'écrivent et se relisent ; ciel par défaut",
  inRollback(async () => {
    const { draft, stored } = await setup()
    const drawing = await create("message_illustrations", { shapes: jsonb([]) })
    const created = await messages.create({ message: draft({ theme: "mangue", illustration: null, illustrationId: drawing.id }) })
    expect(created).toMatchObject({ theme: "mangue", illustration: null, illustrationId: drawing.id })
    expect(await stored(created)).toEqual(created)
    const updated = await messages.update({ message: created.with({ theme: "nuit", illustration: "exam", illustrationId: null }) })
    expect(updated).toMatchObject({ theme: "nuit", illustration: "exam", illustrationId: null })
    expect((await messages.create({ message: draft() })).theme).toBe("ciel")
  }),
)

test(
  "AV-03 — liveOf rend les annonces en ligne de l'auteur, la plus ancienne d'abord puis par id, avec leurs classes",
  inRollback(async () => {
    const { first, second, posted, stored, live } = await setup()
    const newest = await posted({ published_at: shift(NOW, -DAY) })
    const oldest = await posted({ published_at: shift(NOW, -5 * DAY) }, [first, second])
    const tied = [await posted({ published_at: shift(NOW, -3 * DAY) }), await posted({ published_at: shift(NOW, -3 * DAY) })]
    await posted({ author_id: (await create("users", { role: "teacher" })).id })

    const found = await live()
    expect(pick(found, "id")).toEqual(pick([oldest, ...tied, newest], "id"))
    expect(found[0]?.classroomIds).toEqual([first, second])
    expect(found.at(-1)).toEqual(await stored(newest))
  }),
)

test(
  "liveOf avec une école ne rend que les annonces en ligne de cette école (ADR-0094)",
  inRollback(async () => {
    const { school, teacher, posted, live } = await setup()
    const here = await posted({ published_at: shift(NOW, -DAY) })
    const there = await posted({ published_at: shift(NOW, -2 * DAY), school_id: (await create("schools")).id }, [])
    expect(pick(await live(teacher.id, NOW, school.id), "id")).toEqual([here.id])
    expect(pick(await live(), "id")).toEqual([there.id, here.id])
  }),
)

test(
  "AV-04 — en ligne : publiée et non terminée (fin > maintenant), même publiée une minute plus tard par une autre horloge",
  inRollback(async () => {
    const { teacher, posted, live } = await setup()
    const kept = [await posted({ published_at: shift(NOW, -2 * DAY) }), await posted({ published_at: NOW })]
    await posted({ status: "draft", published_at: null, ends_at: null })
    await posted({ status: "scheduled", published_at: shift(NOW, HOUR) })
    await posted({ status: "archived", published_at: shift(NOW, -DAY) })
    await posted({ status: "withdrawn", published_at: shift(NOW, -DAY) })
    const ended = await posted({ published_at: shift(NOW, -31 * DAY) })
    const ending = await posted({ published_at: shift(NOW, -30 * DAY) })
    const justPublished = await posted({ published_at: shift(NOW, 60_000) })

    expect(pick(await live(), "id")).toEqual(pick([...kept, justPublished], "id"))
    expect(pick(await live(teacher.id, shift(NOW, -3 * DAY)), "id")).toEqual(pick([ended, ending, ...kept, justPublished], "id"))
    expect(await live((await create("users")).id)).toEqual([])
  }),
)

test(
  "F2 — publishScheduled n'écrit que l'état d'une annonce programmée dont l'heure est venue, et la rend",
  inRollback(async () => {
    const { first, second, posted, stored } = await setup()
    const due = await posted({ status: "scheduled", published_at: shift(NOW, -60_000), theme: "mangue" }, [first, second])
    const atTheMinute = await posted({ status: "scheduled", published_at: NOW })
    for (const row of [due, atTheMinute]) {
      const published = await messages.publishScheduled({ id: row.id, now: NOW })
      expect(published).toEqual(await stored(row))
      expect(published?.status).toBe("published")
      const after = (await rows("messages")).find(({ id }) => id === row.id)
      expect(after).toEqual({ ...row, status: "published", updated_at: after?.updated_at })
    }
    expect((await stored(due))?.classroomIds).toEqual([first, second])
  }),
)

test(
  "F2 — publishScheduled n'écrit rien sur une annonce à venir ou qui n'est plus programmée : null",
  inRollback(async () => {
    const { posted } = await setup()
    const others = [
      await posted({ status: "scheduled", published_at: shift(NOW, 60_000) }),
      await posted({ status: "draft", published_at: null, ends_at: null }),
      await posted({ published_at: shift(NOW, -DAY) }),
      await posted({ status: "archived", published_at: shift(NOW, -DAY) }),
      await posted({ status: "withdrawn", published_at: shift(NOW, -DAY) }),
    ]
    for (const id of [...pick(others, "id"), 0]) expect(await messages.publishScheduled({ id, now: NOW })).toBeNull()
    expect(await rows("messages")).toEqual(expect.arrayContaining(others))
  }),
)

test(
  "authorRole lit le rôle du compte de l'auteur",
  inRollback(async () => {
    const { draft } = await setup()
    for (const role of ["team", "school_admin", "teacher", "student"])
      expect(await messages.authorRole({ message: draft({ authorId: (await create("users", { role })).id }) })).toBe(role)
  }),
)

/** L'auteur et trois annonces en ligne, écrits pour de vrai. */
async function committed() {
  const author = await teamMember()
  const colleague = await teamMember()
  for (const days of [5, 3, 1])
    await create("messages", {
      author_id: author.id,
      audience: "all",
      status: "published",
      published_at: shift(NOW, -days * DAY),
      ends_at: shift(NOW, (30 - days) * DAY),
    })
  return { author, colleague }
}
const liveIds = async (authorId: number): Promise<(number | null)[]> => pick(await messages.liveOf({ authorId, now: NOW }), "id")

test("AV-05 — liveOf tient la ligne de l'auteur, et lui seul, sans bloquer une ligne qui le référence", async () => {
  const { author, colleague } = await committed()
  let release = (): void => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let read = (): void => {}
  const isRead = new Promise<void>((resolve) => {
    read = resolve
  })
  const holder = transaction(async () => {
    await messages.liveOf({ authorId: author.id, now: NOW })
    read()
    await gate
  })
  await isRead
  const tryLock = (id: number) => db().selectFrom("users").select("id").where("id", "=", id).forUpdate().noWait().execute()
  await expect(tryLock(author.id)).rejects.toThrow(/could not obtain lock/)
  await expect(tryLock(colleague.id)).resolves.toHaveLength(1)
  // FOR NO KEY UPDATE : une ligne qui référence l'auteur s'écrit pendant ce temps.
  await expect(create("message_dismissals", { user_id: author.id })).resolves.toMatchObject({ user_id: author.id })
  release()
  await holder
  await expect(tryLock(author.id)).resolves.toHaveLength(1)
})

test("AV-05 — deux parutions simultanées du même auteur se suivent : 3 en ligne, jamais 4", async () => {
  const { author } = await committed()
  const before = await liveIds(author.id)
  const publish = (title: string) => () =>
    transaction(async () => {
      const live = await messages.liveOf({ authorId: author.id, now: NOW })
      for (const message of live.slice(0, Math.max(live.length - (Message.LIVE_CAP - 1), 0)))
        await messages.update({ message: message.with({ status: "archived" }) })
      const dates = { publishedAt: NOW, endsAt: shift(NOW, Message.DURATION) }
      const content = { title, body: "Le texte.", audience: "all", illustration: "info", status: "published" } as const
      return messages.create({ message: new Message({ authorId: author.id, ...content, ...dates }) })
    })
  const created = await race(publish("Annonce 1"), publish("Annonce 2"))
  expect(await liveIds(author.id)).toEqual([before[2], ...pick(created, "id")])
})
