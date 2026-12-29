import { createHash } from "node:crypto"
import { beforeEach, expect, test } from "vitest"
import type { Message } from "../../../src/communication/entities/message.ts"
import { PublishPolicy } from "../../../src/communication/policies/publish-policy.ts"
import type { MessageRepositoryPort } from "../../../src/communication/ports/message-repository-port.ts"
import { PublishScheduledMessages } from "../../../src/communication/use-cases/publish-scheduled-messages.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { bytes, FakeLogger, FakeReporter, MINUTE, unwrap, utc, World } from "../fakes.ts"

const NOW = utc(2026, 10, 1, 10, 5)
const LIVE = ["published", "published", "published"]

const setup = () => {
  const world = new World()
  const school = world.school()
  const kamate = world.account("school_admin", { schools: [school] })
  const scheduled = (hour: number, minute = 0) =>
    world.message(kamate, { schoolId: school.id, status: "scheduled", publishedAt: utc(2026, 10, 1, hour, minute) })
  return {
    world,
    school,
    kamate,
    scheduled,
    morning: scheduled(10),
    evening: scheduled(18),
    reporter: new FakeReporter(),
    logger: new FakeLogger(),
  }
}
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})

const publish = async (messages: MessageRepositoryPort = s.world.repository, teacherFlag = true): Promise<number> => {
  const { users, teachings, auditLog, transaction, pushPass, eventLog, attachments } = s.world
  const { reporter, logger } = s
  const deps = { users, teachings, auditLog, transaction, pushPass, eventLog, attachments, reporter, logger }
  const useCase = new PublishScheduledMessages({
    ...deps,
    messages,
    policy: new PublishPolicy(),
    teacherFlag: () => teacherFlag,
    clock: fixedClock(NOW),
  })
  return unwrap(await useCase.call())
}
/** La liste des annonces dues, lue avant que l'une d'elles ne change. */
const stale = async (): Promise<MessageRepositoryPort> => {
  const { repository } = s.world
  const due = await repository.dueForPublication({ now: NOW })
  return { ...repository, dueForPublication: async () => due }
}
const threeLive = () => s.world.threeLive(s.kamate, { schoolId: s.school.id })
const twoLive = () => [25, 27].map((day) => s.world.message(s.kamate, { schoolId: s.school.id, publishedAt: utc(2026, 9, day, 8) }))
const published = () => s.world.auditLog.of("message.published")
/** L'annonce programmée à 9 h d'un enseignant à sa classe. */
const teacherAnnouncement = () => {
  const school = s.world.school()
  const classroom = s.world.classroom(school)
  const teacher = s.world.account("teacher", { schools: [school], classrooms: [classroom] })
  const audience = { audience: "classrooms", schoolId: school.id, classroomIds: [classroom.id] } as const
  const message = s.world.message(teacher, { ...audience, status: "scheduled", publishedAt: utc(2026, 10, 1, 9) })
  return { teacher, message }
}
const statusOf = (message: Message) => s.world.reload(message).status

test("EV-1 : publiée par le job, elle écrit announcement_published pour son auteur, une fois, avec son audio", async () => {
  s.world.commitElsewhere(s.morning.id, { audience: "teachers" })
  s.world.files.set(`${s.morning.id}:audio`, { contentType: "audio/mpeg", filename: "audio.mp3", io: bytes("ID3") })

  expect([await publish(), await publish()]).toEqual([1, 0])

  const digest = createHash("sha256").update(`announcement_published:${s.morning.id}:${s.kamate.id}`).digest("hex")
  expect(s.world.eventLog.events).toHaveLength(1)
  expect(s.world.eventLog.events[0]).toMatchObject({
    name: "announcement_published",
    userId: s.kamate.id,
    role: "school_admin",
    schoolId: s.school.id,
    dedupKey: `ann:${digest}`,
    properties: { audience: "teachers", has_audio: true },
  })
})

test("EV-2 : archivée parce que son auteur a perdu ses droits, elle n'écrit rien", async () => {
  s.kamate.isAnonymized = true

  expect(await publish()).toBe(0)
  expect(s.world.eventLog.events).toEqual([])
})

test("un passage d'envoi quand une annonce parue prévient les élèves ; aucun sinon", async () => {
  await publish()
  expect(s.world.pushPass.requests).toBe(0)

  s.world.message(s.world.account("team"), { status: "scheduled", pushRequested: true, publishedAt: new Date(NOW.getTime() - MINUTE) })
  expect(await publish()).toBe(1)
  expect(s.world.pushPass.requests).toBe(1)
})

test("B-030 : un échec inattendu est signalé par l'id de l'annonce, et les suivantes paraissent", async () => {
  const { repository } = s.world
  const failure = new Error("disque plein")
  const failing: MessageRepositoryPort = {
    ...repository,
    findByPublicId: async (input) => {
      if (input.publicId === s.morning.publicId) throw failure
      return repository.findByPublicId(input)
    },
  }
  const later = s.scheduled(10, 2)

  expect(await publish(failing)).toBe(1)
  expect(s.world.statuses([s.morning, later])).toEqual(["scheduled", "published"])
  expect(s.reporter.reports).toEqual([{ error: failure, handled: true, context: { message_id: s.morning.id } }])
})

test("B-007 : l'enseignant qui enseigne encore dans la classe voit son annonce publiée", async () => {
  const { message } = teacherAnnouncement()

  expect(await publish()).toBe(2)
  expect(statusOf(message)).toBe("published")
})

test("B-007 : un enseignant qui n'enseigne plus dans la classe : archivée, ni publiée ni journalisée, une ligne au log", async () => {
  const { teacher, message } = teacherAnnouncement()
  s.world.stopTeaching(teacher)

  expect(await publish()).toBe(1)
  expect(s.logger.lines).toEqual([
    `[UseCases::Communication::PublishScheduledMessages] scheduled message archived, author no longer allowed: message_id=${message.id}`,
  ])
  expect(statusOf(message)).toBe("archived")
  expect(published().map((it) => it.subjectId)).toEqual([s.morning.id])
})

test("B-007 : un enseignant détaché de l'établissement : l'annonce est archivée", async () => {
  const { teacher, message } = teacherAnnouncement()
  teacher.schoolIds.length = 0

  expect([await publish(), statusOf(message)]).toEqual([1, "archived"])
})

test("B-007 : un auteur anonymisé : l'annonce est archivée", async () => {
  const { teacher, message } = teacherAnnouncement()
  teacher.isAnonymized = true

  expect([await publish(), statusOf(message)]).toEqual([1, "archived"])
})

test("B-007 : le drapeau des enseignants coupé : l'annonce d'un enseignant est archivée", async () => {
  const { message } = teacherAnnouncement()

  expect([await publish(s.world.repository, false), statusOf(message)]).toEqual([1, "archived"])
})

test("AN-07 : à 10 h 05, l'annonce de 10 h est publiée et journalisée ; celle de 18 h reste programmée", async () => {
  expect(await publish()).toBe(1)
  expect(s.world.reload(s.morning)).toMatchObject({ status: "published", publishedAt: utc(2026, 10, 1, 10) })
  expect(statusOf(s.evening)).toBe("scheduled")
  expect(s.world.auditLog.entries).toEqual([
    { action: "message.published", actorId: s.kamate.id, at: NOW, subjectType: "Message", subjectId: s.morning.id },
  ])
})

test("un second passage ne publie rien de plus", async () => {
  await publish()

  expect(await publish()).toBe(0)
  expect(published()).toHaveLength(1)
})

test("une annonce changée depuis la lecture de la liste est laissée telle quelle", async () => {
  const messages = await stale()
  s.world.commitElsewhere(s.morning.id, { status: "archived" })

  expect([await publish(messages), statusOf(s.morning), published()]).toEqual([0, "archived", []])
})

test("AV-03 : publiée par son auteur depuis la lecture de la liste : le job la laisse, n'archive et ne journalise rien", async () => {
  const live = twoLive()
  const messages = await stale()
  const publishedAt = new Date(NOW.getTime() - MINUTE)
  s.world.commitElsewhere(s.morning.id, { status: "published", publishedAt })

  expect(await publish(messages)).toBe(0)
  expect(s.world.reload(s.morning)).toMatchObject({ status: "published", publishedAt })
  expect(s.world.statuses(live)).toEqual(["published", "published"])
  expect(published()).toEqual([])
})

test.each([
  ["archivée", { status: "archived" }],
  ["déjà publiée", { status: "published", publishedAt: new Date(NOW.getTime() - MINUTE) }],
  ["reportée à plus tard", { publishedAt: utc(2026, 10, 1, 18) }],
] as const)("%s depuis la lecture de la liste : relue sous le verrou, puis aucune écriture n'est tentée", async (_case, change) => {
  const live = threeLive()
  const messages = await stale()
  s.world.commitElsewhere(s.morning.id, change)
  const before = s.world.reload(s.morning)

  expect(await publish(messages)).toBe(0)
  expect(s.world.calls).toEqual([
    ["lock", true],
    ["read", true],
  ])
  expect(s.world.reload(s.morning)).toEqual(before)
  expect(s.world.statuses(live)).toEqual(LIVE)
})

test("déjà publiée, elle reste en ligne même si son auteur a perdu ses droits depuis", async () => {
  const messages = await stale()
  s.world.commitElsewhere(s.morning.id, { status: "published", publishedAt: new Date(NOW.getTime() - MINUTE) })
  s.kamate.isAnonymized = true

  expect([await publish(messages), statusOf(s.morning)]).toEqual([0, "published"])
})

test("AV-04 : à sa parution par le job, une programmée archive la plus ancienne en ligne de son auteur", async () => {
  const live = threeLive()
  const colleague = s.world.threeLive(s.world.account("school_admin", { schools: [s.world.school()] }))

  expect(await publish()).toBe(1)
  expect(s.world.statuses(live)).toEqual(["archived", "published", "published"])
  expect(s.world.statuses(colleague)).toEqual(LIVE)
  expect(statusOf(s.morning)).toBe("published")
  expect(published()).toMatchObject([{ actorId: s.kamate.id, subjectId: s.morning.id }])
})

test("AV-04 : deux programmées du même auteur dues ensemble archivent ses deux plus anciennes", async () => {
  const live = threeLive()
  s.world.commitElsewhere(s.evening.id, { publishedAt: utc(2026, 10, 1, 10, 1) })

  expect(await publish()).toBe(2)
  expect(s.world.statuses(live)).toEqual(["archived", "archived", "published"])
  expect(s.world.messages.filter(({ status }) => status === "published")).toHaveLength(3)
})

test("AV-04 : avec 2 en ligne, la parution par le job n'archive rien", async () => {
  const live = twoLive()

  expect(await publish()).toBe(1)
  expect(s.world.statuses(live)).toEqual(["published", "published"])
})

test("ME : programmée dans A et publiée par le job, l'annonce d'un enseignant n'archive aucune de ses trois en ligne dans B", async () => {
  const [a, b] = [s.world.school(), s.world.school()]
  const [a1, b1] = [s.world.classroom(a), s.world.classroom(b)]
  const kone = s.world.account("teacher", { schools: [a, b], classrooms: [a1, b1] })
  const inB = s.world.threeLive(kone, { audience: "classrooms", schoolId: b.id, classroomIds: [b1.id] })
  const toA = { audience: "classrooms", schoolId: a.id, classroomIds: [a1.id] } as const
  const inA = s.world.message(kone, { ...toA, status: "scheduled", publishedAt: utc(2026, 10, 1, 9) })

  await publish()

  expect(statusOf(inA)).toBe("published")
  expect(s.world.statuses(inB)).toEqual(LIVE)
})

test("AV-05 : dans la transaction de chaque parution : l'auteur verrouillé, l'annonce relue, la plus ancienne archivée, son statut", async () => {
  threeLive()

  await publish()

  expect(s.world.calls).toEqual([
    ["lock", true],
    ["read", true],
    ["archived", true],
    ["publish", true],
  ])
})

test("AV-03 : archivée entre sa relecture et son écriture : elle le reste, non journalisée, et aucune en ligne n'est archivée", async () => {
  const live = threeLive()
  s.world.race = () => s.world.commitElsewhere(s.morning.id, { status: "archived" })

  expect(await publish()).toBe(0)
  expect(s.world.calls.map(([name]) => name)).toEqual(["lock", "read", "archived", "publish"])
  expect(statusOf(s.morning)).toBe("archived")
  expect(s.world.statuses(live)).toEqual(LIVE)
  expect(published()).toEqual([])
  // Figée n'est pas une panne : rien n'est signalé.
  expect(s.reporter.reports).toEqual([])
})
