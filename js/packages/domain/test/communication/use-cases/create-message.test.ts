import { createHash } from "node:crypto"
import { beforeEach, expect, test } from "vitest"
import { MessageInput } from "../../../src/communication/dtos/message-input.ts"
import type { MessageStatus } from "../../../src/communication/entities/message.ts"
import { PublishPolicy } from "../../../src/communication/policies/publish-policy.ts"
import type { AttachmentStorePort } from "../../../src/communication/ports/attachment-store-port.ts"
import type { MessageRepositoryPort } from "../../../src/communication/ports/message-repository-port.ts"
import { CreateMessage } from "../../../src/communication/use-cases/create-message.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { bytes, codeOf, DAY, fixture, refusal, unwrap, upload, utc, World } from "../fakes.ts"

const NOW = utc(2026, 10, 1, 10)
const MP3 = fixture("audio/trame.mp3")

type Attributes = ConstructorParameters<typeof MessageInput>[0]
type Ports = { messages?: MessageRepositoryPort; attachments?: AttachmentStorePort }
type Account = ReturnType<World["account"]>

const setup = () => {
  const world = new World()
  const lauriers = world.school()
  const bouake = world.school()
  const [b3, c3, a3] = [world.classroom(lauriers), world.classroom(lauriers), world.classroom(lauriers)]
  const kouassi = world.account("teacher", { schools: [lauriers], classrooms: [b3, c3] })
  const kamate = world.account("school_admin", { schools: [lauriers] })
  const fatou = world.account("team")
  return { world, lauriers, bouake, b3, c3, a3, kouassi, kamate, fatou }
}
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})

const create = async (author: Account | null, attributes: Attributes = {}, ports: Ports = {}) => {
  const { schools, classrooms, teachings, auditLog, illustrations, transaction, pushPass, eventLog, attachments, repository } = s.world
  const deps = { schools, classrooms, teachings, auditLog, illustrations, transaction, pushPass, eventLog }
  const useCase = new CreateMessage({
    ...deps,
    messages: ports.messages ?? repository,
    attachments: ports.attachments ?? attachments,
    policy: new PublishPolicy(),
    clock: fixedClock(NOW),
  })
  const dto = new MessageInput({
    title: "Rentrée numérique",
    body: "Tout le monde en ligne lundi.",
    illustration: "info",
    commit: "publish",
    ...attributes,
  })
  return useCase.call({ actor: await s.world.actorOf(author), dto })
}
const written = async (author: Account | null, attributes: Attributes = {}) => {
  const { message } = unwrap(await create(author, attributes))
  return s.world.reload(message)
}
const published = () => s.world.auditLog.of("message.published")
const LIVE: MessageStatus[] = ["published", "published", "published"]

test("EV-1 : une annonce publiée écrit announcement_published pour son auteur, avec l'audio et une clé par annonce", async () => {
  const { id } = await written(s.kamate, { audience: "teachers", audio: upload(MP3) })

  const digest = createHash("sha256").update(`announcement_published:${id}:${s.kamate.id}`).digest("hex")
  expect(s.world.eventLog.events).toHaveLength(1)
  expect(s.world.eventLog.events[0]).toMatchObject({
    name: "announcement_published",
    userId: s.kamate.id,
    role: "school_admin",
    schoolId: s.lauriers.id,
    occurredAt: NOW,
    dedupKey: `ann:${digest}`,
    properties: { audience: "teachers", has_audio: true },
  })
})

test("EV-2 : sans audio, la propriété dit false ; l'équipe écrit sous son rôle", async () => {
  await written(s.fatou, { scope: "national", audience: "all" })

  expect(s.world.eventLog.events).toMatchObject([{ role: "team", properties: { audience: "all", has_audio: false } }])
})

test("EV-3 : un brouillon, une programmée et un refus n'écrivent rien", async () => {
  await written(s.kamate, { commit: "draft", audience: "teachers" })
  await written(s.kamate, { audience: "teachers", publishedAt: "2026-10-05T10:00" })
  expect(codeOf(await create(s.kouassi, { scope: "national", audience: "all" }))).toBe("forbidden")
  expect((await create(s.kamate, { title: "" })).ok).toBe(false)

  expect(s.world.eventLog.events).toEqual([])
})

test("EV-4 : une audience hors de la liste fermée n'est jamais écrite, et la publication réussit", async () => {
  const { repository } = s.world
  const forged: MessageRepositoryPort = {
    ...repository,
    create: async (input) => (await repository.create(input)).with(JSON.parse('{"audience":"Jean 0700000000"}')),
  }

  expect((await create(s.kamate, { audience: "teachers" }, { messages: forged })).ok).toBe(true)
  expect(s.world.eventLog.events).toEqual([])
})

test("EV-5 : un journal en échec n'arrête pas la publication", async () => {
  s.world.eventLog.failNext = true

  expect((await written(s.kamate, { audience: "teachers" })).status).toBe("published")
  expect(s.world.eventLog.events).toEqual([])
})

test.each([
  ["PN-D1", "all", "1", true],
  ["PN-D1", "students", "1", true],
  ["PN-D2 (sans la case)", "all", null, false],
  ["PN-D3 (forgée)", "teachers", "1", false],
  ["PN-D3 (forgée)", "school_admins", "1", false],
])("%s : l'équipe, audience %s, case %s → prévenir les élèves : %s", async (_case, audience, pushRequested, expected) => {
  expect((await written(s.fatou, { scope: "national", audience, pushRequested })).pushRequested).toBe(expected)
})

test("une annonce publiée qui prévient les élèves demande un passage d'envoi ; sans la case, un brouillon ou un refus : aucun", async () => {
  const warned = { scope: "national", audience: "students", pushRequested: "1" }
  await written(s.fatou, warned)
  expect(s.world.pushPass.requests).toBe(1)

  await create(s.fatou, { scope: "national", audience: "students" })
  await create(s.fatou, { ...warned, commit: "draft" })
  await create(null, warned)
  expect(s.world.pushPass.requests).toBe(1)
})

test("PN-D4 : une direction ou un enseignant qui forge la case obtient false", async () => {
  const direction = await written(s.kamate, { audience: "students", pushRequested: "1" })
  const teacher = await written(s.kouassi, { audience: "classrooms", classroomPublicIds: [s.b3.publicId], pushRequested: "1" })

  expect([direction.pushRequested, teacher.pushRequested]).toEqual([false, false])
})

test("AN-01 : l'équipe publie tout de suite une annonce nationale pour tous, au journal avec son autrice", async () => {
  const { message, archived } = unwrap(await create(s.fatou, { scope: "national", audience: "all" }))

  expect(archived).toEqual([])
  expect(message).toEqual(s.world.reload(message))
  expect(message).toMatchObject({
    status: "published",
    audience: "all",
    schoolId: null,
    authorId: s.fatou.id,
    publishedAt: NOW,
    endsAt: new Date(NOW.getTime() + 30 * DAY),
    theme: "ciel",
    illustration: "info",
    illustrationId: null,
  })
  expect(s.world.auditLog.entries).toEqual([
    { action: "message.published", actorId: s.fatou.id, at: NOW, subjectType: "Message", subjectId: message.id },
  ])
})

test("AN-02 : l'équipe publie pour un établissement, choisi par son public_id, à ses élèves", async () => {
  const sent = { scope: "school", schoolPublicId: s.lauriers.publicId, audience: "students" }

  expect(await written(s.fatou, sent)).toMatchObject({ schoolId: s.lauriers.id, audience: "students" })
})

test("l'équipe est refusée pour un établissement inconnu ou absent, et pour des classes", async () => {
  for (const forged of [
    { scope: "school", schoolPublicId: "inconnu", audience: "students" },
    { scope: "school", audience: "students" },
    { audience: "classrooms", classroomPublicIds: [s.b3.publicId] },
  ])
    expect(codeOf(await create(s.fatou, forged))).toBe("forbidden")
  expect(s.world.messages).toEqual([])
})

test("le formulaire national de l'équipe n'envoie pas de portée : nationale par défaut", async () => {
  expect((await written(s.fatou, { audience: "teachers" })).schoolId).toBeNull()
})

test("AN-03 : la direction publie pour son établissement, sans envoyer ni portée ni établissement", async () => {
  expect(await written(s.kamate, { audience: "students", title: "Devoirs communs" })).toMatchObject({
    schoolId: s.lauriers.id,
    audience: "students",
    title: "Devoirs communs",
  })
})

test("AN-04 : la direction qui vise Bouaké, la portée nationale ou « Tous » ne crée rien", async () => {
  for (const forged of [
    { schoolPublicId: s.bouake.publicId, audience: "students" },
    { scope: "national", audience: "students" },
    { audience: "all" },
  ])
    expect(codeOf(await create(s.kamate, forged))).toBe("forbidden")
  expect([s.world.messages, published()]).toEqual([[], []])
})

test("AN-05 : l'enseignant publie pour deux de ses classes, dans son établissement", async () => {
  const message = await written(s.kouassi, { title: "Nouvelles fiches", classroomPublicIds: ["", s.c3.publicId, s.b3.publicId] })

  expect(message).toMatchObject({ audience: "classrooms", schoolId: s.lauriers.id, classroomIds: [s.b3.id, s.c3.id] })
})

test("AN-06 : l'enseignant qui vise une classe où il n'enseigne pas ne crée rien", async () => {
  expect(codeOf(await create(s.kouassi, { classroomPublicIds: [s.b3.publicId, s.a3.publicId] }))).toBe("forbidden")
  expect(s.world.messages).toEqual([])
})

test("AN-06 : l'enseignant qui ne vise aucune classe ne crée rien, et doit en choisir une", async () => {
  expect(refusal(await create(s.kouassi, { classroomPublicIds: [""], title: "a".repeat(61) }))).toEqual({
    code: "invalid",
    errors: { title: [{ code: "too_long", count: 60 }], classroom_public_ids: ["no_classroom"] },
  })
  expect(s.world.messages).toEqual([])
})

test("l'enseignant est refusé pour une classe archivée, d'un autre établissement ou inconnue, et pour une autre audience", async () => {
  const archived = s.world.classroom(s.lauriers, "archived")
  const elsewhere = s.world.classroom(s.bouake)
  s.world.teach(s.kouassi, archived)
  s.world.teach(s.kouassi, elsewhere)

  for (const publicId of [archived.publicId, elsewhere.publicId, "inconnue"])
    expect(codeOf(await create(s.kouassi, { classroomPublicIds: [publicId] }))).toBe("forbidden")
  expect(codeOf(await create(s.kouassi, { audience: "students", classroomPublicIds: [s.b3.publicId] }))).toBe("forbidden")
  expect(s.world.messages).toEqual([])
})

test("sans audience, une direction ou l'équipe est refusée : seul l'enseignant en a une par défaut, ses classes", async () => {
  expect(codeOf(await create(s.kamate))).toBe("forbidden")
  expect(codeOf(await create(s.fatou, { scope: "national" }))).toBe("forbidden")
  expect(s.world.messages).toEqual([])
})

test("un élève et un visiteur n'écrivent rien", async () => {
  expect(codeOf(await create(s.world.account("student"), { audience: "students" }))).toBe("forbidden")
  expect(codeOf(await create(null, { audience: "students" }))).toBe("forbidden")
  expect(s.world.messages).toEqual([])
})

test("une saisie invalide n'écrit rien et ne journalise rien", async () => {
  expect(refusal(await create(s.fatou, { audience: "all", body: "", image: upload(bytes("%PDF-1.7")) }))).toEqual({
    code: "invalid",
    errors: { body: ["blank"], image: ["unsupported"] },
  })
  expect([s.world.messages, published(), s.world.files.size]).toEqual([[], [], 0])
})

test("AV-02 : une date à venir programme l'annonce, close 30 jours après, sans journaliser de publication", async () => {
  expect(await written(s.kamate, { audience: "teachers", publishedAt: "2026-10-05T10:00" })).toMatchObject({
    status: "scheduled",
    publishedAt: utc(2026, 10, 5, 10),
    endsAt: utc(2026, 11, 4, 10),
  })
  expect(published()).toEqual([])
})

test("un brouillon s'enregistre sans fin ni publication", async () => {
  const draft = await written(s.kouassi, { commit: "draft", classroomPublicIds: [s.b3.publicId], body: "À relire." })

  expect(draft).toMatchObject({ status: "draft", publishedAt: null, endsAt: null })
  expect(published()).toEqual([])
})

test("AN-18 : l'image et l'audio sont rangés avec le type lu dans leur contenu", async () => {
  const { id } = await written(s.kamate, { audience: "students", image: upload(fixture("photos/photo.png")), audio: upload(MP3) })

  expect(s.world.files.get(`${id}:image`)).toMatchObject({ contentType: "image/png", filename: "image.png" })
  expect(s.world.files.get(`${id}:audio`)).toEqual({ contentType: "audio/mpeg", filename: "audio.mp3", io: MP3 })
})

test("AN-18 : un audio de 12 Mo est refusé, et rien n'est écrit", async () => {
  const heavy = upload(new Uint8Array(12 * 1024 * 1024))

  expect(refusal(await create(s.kamate, { audience: "students", audio: heavy })).errors).toEqual({
    audio: [{ code: "too_large", count: 1 }],
  })
  expect(s.world.messages).toEqual([])
})

test("AV-03 : une 4e annonce publiée archive la plus ancienne en ligne, que le résultat nomme ; les autres auteurs sont intouchés", async () => {
  const live = s.world.threeLive(s.kamate, { schoolId: s.lauriers.id })
  const others = [
    s.world.message(s.world.account("school_admin", { schools: [s.lauriers] }), { schoolId: s.lauriers.id }),
    s.world.message(s.kouassi, { audience: "classrooms", schoolId: s.lauriers.id, classroomIds: [s.b3.id] }),
    s.world.message(s.fatou, { audience: "all" }),
  ]

  const { message, archived } = unwrap(await create(s.kamate, { audience: "students", title: "Sortie au musée" }))

  expect(s.world.statuses(live)).toEqual(["archived", "published", "published"])
  expect(archived).toMatchObject([{ publicId: live[0]?.publicId, status: "archived", title: "Du 25 septembre" }])
  expect(archived).toHaveLength(1)
  expect(s.world.messages.filter((it) => it.authorId === s.kamate.id && it.status === "published")).toHaveLength(3)
  expect(s.world.statuses(others)).toEqual(LIVE)
  // L'archivage n'est pas journalisé.
  expect(s.world.auditLog.entries).toMatchObject([{ action: "message.published", actorId: s.kamate.id, subjectId: message.id }])
})

test("trois annonces en ligne d'un enseignant dans un autre établissement : le plafond se compte par établissement", async () => {
  s.kouassi.schoolIds.push(s.bouake.id)
  const elsewhere = s.world.classroom(s.bouake)
  s.world.teach(s.kouassi, elsewhere)
  const there = s.world.threeLive(s.kouassi, { audience: "classrooms", schoolId: s.bouake.id, classroomIds: [elsewhere.id] })
  const here = { audience: "classrooms", schoolId: s.lauriers.id, classroomIds: [s.b3.id] } as const
  const mine = s.world.message(s.kouassi, { ...here, publishedAt: utc(2026, 9, 20, 8) })
  for (let times = 0; times < 2; times += 1) s.world.message(s.kouassi, { ...here, publishedAt: utc(2026, 9, 21, 8) })

  const { archived } = unwrap(await create(s.kouassi, { audience: "classrooms", classroomPublicIds: [s.b3.publicId] }))

  expect(s.world.statuses(there)).toEqual(LIVE)
  expect(archived.map((it) => it.publicId)).toEqual([mine.publicId])
})

test("AV-03 : une publication dont le fichier ne peut être rangé n'écrit rien : la plus ancienne reste en ligne", async () => {
  const live = s.world.threeLive(s.kamate, { schoolId: s.lauriers.id })
  const down: AttachmentStorePort = {
    ...s.world.attachments,
    attach: async () => {
      throw new Error("le stockage ne répond pas")
    },
  }

  await expect(create(s.kamate, { audience: "students", audio: upload(MP3) }, { attachments: down })).rejects.toThrow("ne répond pas")
  expect(s.world.calls).toContainEqual(["archived", true])
  expect(s.world.statuses(live)).toEqual(LIVE)
  expect([s.world.messages.length, published()]).toEqual([3, []])
})

test("AV-04 : 2 en ligne, 1 programmée, 1 brouillon, 1 archivée, 1 retirée et 1 terminée : publier n'archive rien", async () => {
  const schoolId = s.lauriers.id
  const all = [
    s.world.message(s.kamate, { schoolId, publishedAt: utc(2026, 9, 25, 8) }),
    s.world.message(s.kamate, { schoolId, publishedAt: utc(2026, 9, 27, 8) }),
    s.world.message(s.kamate, { schoolId, status: "scheduled", publishedAt: utc(2026, 10, 2, 8) }),
    s.world.message(s.kamate, { schoolId, status: "draft", publishedAt: null }),
    s.world.message(s.kamate, { schoolId, status: "archived" }),
    s.world.message(s.kamate, { schoolId, status: "withdrawn" }),
    s.world.message(s.kamate, { schoolId, publishedAt: utc(2026, 8, 1, 8), endsAt: utc(2026, 8, 31, 8) }),
  ]
  const before = s.world.statuses(all)

  expect(unwrap(await create(s.kamate, { audience: "students" })).archived).toEqual([])
  expect(s.world.statuses(all)).toEqual(before)
})

test("AV-03 : un brouillon ou une programmée n'est pas une parution : rien n'est archivé", async () => {
  const live = s.world.threeLive(s.kamate, { schoolId: s.lauriers.id })

  for (const kept of [{ commit: "draft" }, { publishedAt: "2026-10-05T10:00" }])
    expect(unwrap(await create(s.kamate, { audience: "students", ...kept })).archived).toEqual([])
  expect(s.world.statuses(live)).toEqual(LIVE)
})

test("AV-03 : une publication refusée n'archive rien", async () => {
  const live = s.world.threeLive(s.kamate, { schoolId: s.lauriers.id })

  expect(codeOf(await create(s.kamate, { audience: "students", title: "" }))).toBe("invalid")
  expect(codeOf(await create(s.kamate, { audience: "all" }))).toBe("forbidden")
  expect(s.world.statuses(live)).toEqual(LIVE)
})

test("AV-05 : dans la transaction de la parution : l'auteur verrouillé, la plus ancienne archivée, puis la création", async () => {
  s.world.threeLive(s.kamate, { schoolId: s.lauriers.id })

  await create(s.kamate, { audience: "students" })

  expect(s.world.calls).toEqual([
    ["lock", true],
    ["archived", true],
    ["create", true],
  ])
})

test("AV-07 : le thème choisi est écrit ; un thème inconnu est refusé, et rien n'est écrit", async () => {
  expect((await written(s.kamate, { audience: "students", theme: "mangue" })).theme).toBe("mangue")
  expect(refusal(await create(s.kamate, { audience: "students", theme: "rose" })).errors).toEqual({ theme: ["inclusion"] })
  expect(s.world.messages).toHaveLength(1)
})

test("AV-08 : un dessin de l'équipe, choisi par son public_id, est écrit comme illustration", async () => {
  const bus = s.world.drawing()

  expect(await written(s.kamate, { audience: "students", illustration: bus.publicId })).toMatchObject({
    illustration: null,
    illustrationId: bus.id,
  })
})

test("AV-10 : un dessin retiré ou un public_id inconnu est refusé sous « Illustration », et rien n'est écrit", async () => {
  const retired = s.world.drawing({ retiredAt: new Date(NOW.getTime() - DAY) })

  for (const illustration of [retired.publicId, "Bq7xK2mN9pR4sT"])
    expect(refusal(await create(s.kamate, { audience: "students", illustration, title: "" }))).toEqual({
      code: "invalid",
      errors: { title: ["blank"], illustration: ["inclusion"] },
    })
  expect(s.world.messages).toEqual([])
})
