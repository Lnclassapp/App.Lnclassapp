import { createHash } from "node:crypto"
import { beforeEach, expect, test } from "vitest"
import { MessageInput } from "../../../src/communication/dtos/message-input.ts"
import type { Message } from "../../../src/communication/entities/message.ts"
import { ManageOwnPolicy } from "../../../src/communication/policies/manage-own-policy.ts"
import { PublishPolicy } from "../../../src/communication/policies/publish-policy.ts"
import { UpdateMessage } from "../../../src/communication/use-cases/update-message.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, DAY, fixture, MINUTE, refusal, unwrap, upload, utc, World } from "../fakes.ts"

const NOW = utc(2026, 10, 3, 9)
const MP3 = fixture("audio/trame.mp3")
const HOUR = 60 * MINUTE
const LIVE = ["published", "published", "published"]
const UNKNOWN_DRAWING = { code: "invalid", errors: { illustration: ["inclusion"] } }

type Attributes = ConstructorParameters<typeof MessageInput>[0]
type Account = ReturnType<World["account"]>
type Saved = Message & { id: number; publicId: string }

const setup = () => {
  const world = new World()
  const lauriers = world.school()
  const [b3, c3, a3] = [world.classroom(lauriers), world.classroom(lauriers), world.classroom(lauriers)]
  const kouassi = world.account("teacher", { schools: [lauriers], classrooms: [b3, c3] })
  const kamate = world.account("school_admin", { schools: [lauriers] })
  const toB3 = { audience: "classrooms", schoolId: lauriers.id, classroomIds: [b3.id] } as const
  const fiches = world.message(kouassi, {
    ...toB3,
    title: "Nouvelles fiches",
    publishedAt: utc(2026, 10, 1, 8),
    endsAt: utc(2026, 10, 31),
  })
  return { world, lauriers, b3, c3, a3, kouassi, kamate, toB3, fiches }
}
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})

const update = async (author: Account, message: { title: string; publicId: string } = s.fiches, attributes: Attributes = {}) => {
  const { schools, classrooms, teachings, auditLog, illustrations, transaction, pushPass, eventLog, attachments, repository } = s.world
  const useCase = new UpdateMessage({
    messages: repository,
    attachments,
    schools,
    classrooms,
    teachings,
    auditLog,
    illustrations,
    transaction,
    pushPass,
    eventLog,
    policy: new ManageOwnPolicy(),
    publishPolicy: new PublishPolicy(),
    clock: fixedClock(NOW),
  })
  const dto = new MessageInput({
    title: message.title,
    body: "Les fiches du chapitre 4 sont en ligne.",
    illustration: "sheets",
    classroomPublicIds: [s.b3.publicId],
    commit: "publish",
    ...attributes,
  })
  return useCase.call({ actor: await s.world.actorOf(author), publicId: message.publicId, dto })
}
const toStudents = { audience: "students", classroomPublicIds: [] }
const toTeachers = { audience: "teachers", classroomPublicIds: [] }
const national = { scope: "national", ...toStudents }

const draftOf = (author: Account, fields: Parameters<World["message"]>[1] = {}): Saved =>
  s.world.message(author, { status: "draft", publishedAt: null, endsAt: null, schoolId: s.lauriers.id, ...fields })
const threeLive = () => s.world.threeLive(s.kamate, { schoolId: s.lauriers.id })
const published = () => s.world.auditLog.of("message.published")

test("retirée pendant que son auteur l'enregistrait, l'annonce reste retirée : conflict, les rejets gardés", async () => {
  const rejection = { messageId: s.fiches.id, userId: 1 }
  s.world.dismissals.push(rejection)
  s.world.race = () => s.world.commitElsewhere(s.fiches.id, { status: "withdrawn", withdrawnAt: NOW, withdrawnById: 9 })

  expect(codeOf(await update(s.kouassi))).toBe("conflict")
  expect(s.world.reload(s.fiches)).toMatchObject({ status: "withdrawn", body: "Ils commencent lundi.", editedAt: null })
  expect(s.world.dismissals).toEqual([rejection])
})

test("AN-14, AV-02 : une annonce publiée et modifiée revient à ceux qui l'avaient masquée, marquée modifiée, sa fin gardée", async () => {
  s.world.dismissals.push({ messageId: s.fiches.id, userId: 1 }, { messageId: 999, userId: 1 })

  const { message, archived } = unwrap(await update(s.kouassi, s.fiches, { classroomPublicIds: [s.b3.publicId, s.c3.publicId] }))

  expect(message).toEqual(s.world.reload(s.fiches))
  expect(message).toMatchObject({
    status: "published",
    publishedAt: utc(2026, 10, 1, 8),
    editedAt: NOW,
    endsAt: utc(2026, 10, 31),
    body: "Les fiches du chapitre 4 sont en ligne.",
    classroomIds: [s.b3.id, s.c3.id],
  })
  expect(s.world.dismissals).toEqual([{ messageId: 999, userId: 1 }])
  expect(archived).toEqual([])
  // Une modification n'est pas une nouvelle publication.
  expect(published()).toEqual([])
})

test("une annonce publiée ne redevient pas un brouillon, et sa date de publication n'est pas redemandée", async () => {
  await update(s.kouassi, s.fiches, { commit: "draft", publishedAt: "2026-12-01T08:00" })

  expect(s.world.reload(s.fiches)).toMatchObject({ status: "published", publishedAt: utc(2026, 10, 1, 8), editedAt: NOW })
})

test("AN-15 : un autre enseignant, une direction du même établissement et l'équipe reçoivent not_found ; rien ne change", async () => {
  const colleague = s.world.account("teacher", { schools: [s.lauriers], classrooms: [s.b3] })

  for (const other of [colleague, s.kamate, s.world.account("team")]) expect(codeOf(await update(other))).toBe("not_found")
  expect(s.world.reload(s.fiches)).toEqual(s.fiches)
})

test("une annonce inconnue est not_found", async () => {
  expect(codeOf(await update(s.kouassi, { title: "", publicId: "inconnue" }))).toBe("not_found")
})

test("AN-19 : archivée ou retirée, l'annonce est figée : ni modifiée ni republiée", async () => {
  const archived = s.world.message(s.kamate, { status: "archived" })
  const withdrawn = s.world.message(s.kouassi, { ...s.toB3, status: "withdrawn" })

  expect(codeOf(await update(s.kamate, archived, toStudents))).toBe("conflict")
  expect(codeOf(await update(s.kouassi, withdrawn))).toBe("conflict")
  expect(s.world.statuses([archived, withdrawn])).toEqual(["archived", "withdrawn"])
})

test("une classe forgée à la modification est refusée, et rien ne change", async () => {
  expect(codeOf(await update(s.kouassi, s.fiches, { classroomPublicIds: [s.a3.publicId] }))).toBe("forbidden")
  expect(s.world.reload(s.fiches).classroomIds).toEqual([s.b3.id])
})

test("une modification invalide ne change rien", async () => {
  expect(refusal(await update(s.kouassi, s.fiches, { title: "", classroomPublicIds: [] }))).toEqual({
    code: "invalid",
    errors: { title: ["blank"], classroom_public_ids: ["no_classroom"] },
  })
  expect(s.world.reload(s.fiches).title).toBe("Nouvelles fiches")
})

test("un brouillon publié maintenant : paru à cet instant, journalisé une fois, sans marque de modification", async () => {
  const draft = draftOf(s.kamate)

  const { message } = unwrap(await update(s.kamate, draft, toTeachers))

  expect(message).toMatchObject({ status: "published", publishedAt: NOW, endsAt: new Date(NOW.getTime() + 30 * DAY), editedAt: null })
  expect(s.world.reload(draft)).toEqual(message)
  expect(published()).toMatchObject([{ actorId: s.kamate.id, subjectId: draft.id, at: NOW }])
})

test("EV-1 : un brouillon publié par son auteur écrit announcement_published une fois ; un second enregistrement, rien de plus", async () => {
  const draft = draftOf(s.kamate)

  unwrap(await update(s.kamate, draft, toTeachers))
  unwrap(await update(s.kamate, draft, toTeachers))

  const digest = createHash("sha256").update(`announcement_published:${draft.id}:${s.kamate.id}`).digest("hex")
  expect(s.world.eventLog.events).toMatchObject([
    {
      name: "announcement_published",
      userId: s.kamate.id,
      role: "school_admin",
      dedupKey: `ann:${digest}`,
      properties: { audience: "teachers", has_audio: false },
    },
  ])
  expect(s.world.eventLog.events).toHaveLength(1)
})

test("EV-2 : l'audio joint par le même enregistrement est dit ; une annonce en ligne modifiée, un brouillon gardé et un refus n'écrivent rien", async () => {
  await update(s.kamate, draftOf(s.kamate), { ...toTeachers, audio: upload(MP3) })
  expect(s.world.eventLog.events).toMatchObject([{ properties: { audience: "teachers", has_audio: true } }])

  unwrap(await update(s.kouassi))
  unwrap(await update(s.kamate, draftOf(s.kamate), { ...toTeachers, commit: "draft" }))
  expect(codeOf(await update(s.kamate))).toBe("not_found")
  expect(s.world.eventLog.events).toHaveLength(1)
})

test("une annonce programmée est reprogrammée, ou gardée en brouillon", async () => {
  const scheduled = s.world.message(s.kamate, { status: "scheduled", publishedAt: utc(2026, 10, 10, 8) })

  await update(s.kamate, scheduled, { ...toStudents, publishedAt: "2026-10-12T07:30" })
  expect(s.world.reload(scheduled)).toMatchObject({
    status: "scheduled",
    publishedAt: utc(2026, 10, 12, 7, 30),
    endsAt: utc(2026, 11, 11, 7, 30),
  })

  await update(s.kamate, scheduled, { ...toStudents, commit: "draft", publishedAt: "" })
  expect(s.world.reload(scheduled)).toMatchObject({ status: "draft", publishedAt: null, endsAt: null })
  expect(published()).toEqual([])
})

test("l'image est remplacée ou retirée, l'audio ajouté, dans la même modification", async () => {
  const { files } = s.world
  const [image, audio] = [`${s.fiches.id}:image`, `${s.fiches.id}:audio`]
  files.set(image, { contentType: "image/png", filename: "image.png", io: fixture("photos/photo.png") })

  await update(s.kouassi, s.fiches, { image: upload(fixture("photos/photo.jpg")), audio: upload(MP3), removeAudio: "1" })
  expect([files.get(image)?.contentType, files.get(audio)?.contentType]).toEqual(["image/jpeg", "audio/mpeg"])

  await update(s.kouassi, s.fiches, { removeImage: "1" })
  expect([files.has(image), files.has(audio)]).toEqual([false, true])
})

test("AV-03 : un brouillon publié par son auteur archive la plus ancienne en ligne, que le résultat nomme", async () => {
  const live = threeLive()
  const draft = draftOf(s.kamate, { title: "Sortie au musée" })

  const { archived } = unwrap(await update(s.kamate, draft, toStudents))

  expect(s.world.statuses(live)).toEqual(["archived", "published", "published"])
  expect(archived.map((it) => [it.publicId, it.status])).toEqual([[live[0]?.publicId, "archived"]])
  expect(s.world.reload(draft).status).toBe("published")
  expect(s.world.messages.filter((it) => it.authorId === s.kamate.id && it.status === "published")).toHaveLength(3)
})

test("ME : le brouillon d'un enseignant publié dans A n'archive aucune de ses trois annonces en ligne dans B", async () => {
  const saintMichel = s.world.school()
  const b2 = s.world.classroom(saintMichel)
  s.kouassi.schoolIds.push(saintMichel.id)
  s.world.teach(s.kouassi, b2)
  const inB = s.world.threeLive(s.kouassi, { audience: "classrooms", schoolId: saintMichel.id, classroomIds: [b2.id] })
  const draft = draftOf(s.kouassi, { ...s.toB3, title: "Sortie au musée" })

  const { archived } = unwrap(await update(s.kouassi, draft))

  expect([s.world.reload(draft).status, archived]).toEqual(["published", []])
  expect(s.world.statuses(inB)).toEqual(LIVE)
})

test("AV-03 : une programmée que son auteur publie maintenant archive la plus ancienne en ligne", async () => {
  const live = threeLive()
  const scheduled = s.world.message(s.kamate, { schoolId: s.lauriers.id, status: "scheduled", publishedAt: utc(2026, 10, 10, 8) })

  const { archived } = unwrap(await update(s.kamate, scheduled, { ...toStudents, publishedAt: "" }))

  expect(archived.map((it) => it.publicId)).toEqual([live[0]?.publicId])
  expect(s.world.reload(scheduled).status).toBe("published")
})

test("AV-04 : modifier une annonce en ligne, reprogrammer ou garder un brouillon n'archive rien", async () => {
  const live = threeLive()
  const scheduled = s.world.message(s.kamate, { schoolId: s.lauriers.id, status: "scheduled", publishedAt: utc(2026, 10, 10, 8) })
  const draft = draftOf(s.kamate)
  const [last = draft] = live.slice(-1)

  for (const [message, kept] of [
    [last, {}],
    [scheduled, { publishedAt: "2026-10-12T07:30" }],
    [draft, { commit: "draft" }],
  ] as const)
    expect(unwrap(await update(s.kamate, message, { ...toStudents, ...kept })).archived).toEqual([])
  expect(s.world.statuses([...live, scheduled, draft])).toEqual([...LIVE, "scheduled", "draft"])
})

test("AV-03 : un brouillon archivé pendant que son auteur le publiait : conflict, et aucune annonce en ligne n'est archivée", async () => {
  const live = threeLive()
  const draft = draftOf(s.kamate)
  s.world.race = () => s.world.commitElsewhere(draft.id, { status: "archived" })

  expect(codeOf(await update(s.kamate, draft, toStudents))).toBe("conflict")
  expect(s.world.calls).toContainEqual(["archived", true])
  expect(s.world.statuses(live)).toEqual(LIVE)
  expect(published()).toEqual([])
})

/** Un second « Publier », ou le passage du job : l'annonce est parue une minute plus tôt, depuis la lecture. */
const publishedMeanwhile = ({ id }: Saved) => {
  const publishedAt = new Date(NOW.getTime() - MINUTE)
  const endsAt = new Date(publishedAt.getTime() + 30 * DAY)
  s.world.race = () => s.world.commitElsewhere(id, { status: "published", publishedAt, endsAt })
  return { publishedAt, endsAt }
}

test("AV-03 : parue par une autre requête depuis sa lecture, « Publier » modifie l'annonce en ligne, rien d'archivé", async () => {
  const live = [25, 27].map((day) => s.world.message(s.kamate, { schoolId: s.lauriers.id, publishedAt: utc(2026, 9, day, 8) }))
  const draft = draftOf(s.kamate)
  const dates = publishedMeanwhile(draft)

  const { message, archived } = unwrap(await update(s.kamate, draft, { ...toStudents, title: "Sortie au musée" }))

  expect([archived, message.editedAt]).toEqual([[], NOW])
  expect(s.world.reload(draft)).toMatchObject({ status: "published", title: "Sortie au musée", editedAt: NOW, ...dates })
  expect(s.world.statuses(live)).toEqual(["published", "published"])
  expect(published()).toEqual([])
})

test("paru par une autre requête depuis sa lecture, un brouillon enregistré reste publié", async () => {
  const draft = draftOf(s.kamate)
  const { publishedAt } = publishedMeanwhile(draft)

  unwrap(await update(s.kamate, draft, { ...toStudents, commit: "draft", publishedAt: "2026-12-01T08:00" }))

  expect(s.world.reload(draft)).toMatchObject({ status: "published", publishedAt, editedAt: NOW })
})

test("AV-05 : dans la transaction : l'auteur verrouillé, le brouillon relu, la plus ancienne archivée, le brouillon écrit", async () => {
  threeLive()

  await update(s.kamate, draftOf(s.kamate), toStudents)

  expect(s.world.calls).toEqual([
    ["read", false],
    ["lock", true],
    ["read", true],
    ["archived", true],
    ["published", true],
  ])
})

test("AV-07 : le thème change ; un thème inconnu est refusé, et rien ne change", async () => {
  await update(s.kouassi, s.fiches, { theme: "nuit" })
  expect(s.world.reload(s.fiches).theme).toBe("nuit")

  expect(refusal(await update(s.kouassi, s.fiches, { theme: "rose", body: "Piraté." })).errors).toEqual({ theme: ["inclusion"] })
  expect(s.world.reload(s.fiches)).toMatchObject({ theme: "nuit", body: "Les fiches du chapitre 4 sont en ligne." })
})

test("AV-08 : un dessin de l'équipe remplace l'illustration de base, et l'inverse", async () => {
  const bus = s.world.drawing()

  await update(s.kouassi, s.fiches, { illustration: bus.publicId })
  expect(s.world.reload(s.fiches)).toMatchObject({ illustration: null, illustrationId: bus.id })

  await update(s.kouassi, s.fiches, { illustration: "exam" })
  expect(s.world.reload(s.fiches)).toMatchObject({ illustration: "exam", illustrationId: null })
})

test("AV-10 : un dessin retiré choisi par un formulaire forgé est refusé sous « Illustration » ; rien ne change", async () => {
  const { publicId } = s.world.drawing({ retiredAt: new Date(NOW.getTime() - DAY) })

  expect(refusal(await update(s.kouassi, s.fiches, { illustration: publicId, body: "Piraté." }))).toEqual(UNKNOWN_DRAWING)
  expect(s.world.reload(s.fiches)).toEqual(s.fiches)
})

test("AV-10 : une annonce modifiée garde son dessin retiré depuis ; en choisir un autre retiré est refusé", async () => {
  const bus = s.world.drawing()
  const cantine = s.world.drawing({ name: "Cantine", retiredAt: new Date(NOW.getTime() - DAY) })
  s.world.commitElsewhere(s.fiches.id, { illustration: null, illustrationId: bus.id })
  const draft = draftOf(s.kouassi, { ...s.toB3, illustration: null, illustrationId: bus.id })
  s.world.retire(bus.id, new Date(NOW.getTime() - HOUR))

  unwrap(await update(s.kouassi, s.fiches, { illustration: bus.publicId, body: "Gardée." }))
  expect(s.world.reload(s.fiches)).toMatchObject({ illustration: null, illustrationId: bus.id, body: "Gardée." })
  unwrap(await update(s.kouassi, draft, { illustration: bus.publicId }))
  expect(s.world.reload(draft)).toMatchObject({ status: "published", illustrationId: bus.id })

  expect(refusal(await update(s.kouassi, s.fiches, { illustration: cantine.publicId, body: "Piraté." }))).toEqual(UNKNOWN_DRAWING)
  expect(s.world.reload(s.fiches)).toMatchObject({ illustrationId: bus.id, body: "Gardée." })
})

test("AV-10 : une annonce au dessin retiré ne choisit ni un inconnu, ni le sien une fois qu'elle l'a quitté", async () => {
  const bus = s.world.drawing()
  s.world.commitElsewhere(s.fiches.id, { illustration: null, illustrationId: bus.id })
  s.world.retire(bus.id, new Date(NOW.getTime() - HOUR))

  expect(refusal(await update(s.kouassi, s.fiches, { illustration: "Bq7xK2mN9pR4sT" }))).toEqual(UNKNOWN_DRAWING)
  unwrap(await update(s.kouassi, s.fiches, { illustration: "exam" }))
  expect(refusal(await update(s.kouassi, s.fiches, { illustration: bus.publicId }))).toEqual(UNKNOWN_DRAWING)
  expect(s.world.reload(s.fiches)).toMatchObject({ illustration: "exam", illustrationId: null })
})

test("PN-D5 : une annonce en ligne garde sa case d'envoi : la modifier ne la coche ni ne la décoche", async () => {
  const team = s.world.account("team")
  const silent = s.world.message(team, { title: "Sans notification", pushRequested: false })
  const warned = s.world.message(team, { title: "Avec notification", pushRequested: true })

  unwrap(await update(team, silent, { ...national, pushRequested: "1" }))
  unwrap(await update(team, warned, { ...national, pushRequested: "0" }))

  expect([silent, warned].map((it) => s.world.reload(it).pushRequested)).toEqual([false, true])
  // Modifier une annonce en ligne ne la renvoie pas.
  expect(s.world.pushPass.requests).toBe(0)
})

test("PN-D5 : un brouillon de l'équipe publié par sa modification prend la case de la saisie", async () => {
  const team = s.world.account("team")
  const draft = draftOf(team, { schoolId: null })

  unwrap(await update(team, draft, { ...national, pushRequested: "1" }))

  expect(s.world.reload(draft)).toMatchObject({ status: "published", pushRequested: true })
  expect(s.world.pushPass.requests).toBe(1)
})

test("PN-D5 : un brouillon paru par une autre requête depuis sa lecture garde la case de sa parution", async () => {
  const team = s.world.account("team")
  const draft = draftOf(team, { schoolId: null })
  publishedMeanwhile(draft)

  unwrap(await update(team, draft, { ...national, pushRequested: "1" }))

  expect(s.world.reload(draft)).toMatchObject({ status: "published", pushRequested: false })
})
