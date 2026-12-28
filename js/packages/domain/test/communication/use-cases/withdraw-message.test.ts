import { beforeEach, expect, test } from "vitest"
import { WithdrawPolicy } from "../../../src/communication/policies/withdraw-policy.ts"
import { WithdrawMessage } from "../../../src/communication/use-cases/withdraw-message.ts"
import type { AuditLogPort } from "../../../src/identity/ports/audit-log-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, DAY, partial, unwrap, utc, World } from "../fakes.ts"

const NOW = utc(2026, 10, 4, 9, 30)

const setup = () => {
  const world = new World()
  const [lauriers, bouake] = [world.school(), world.school()]
  const b3 = world.classroom(lauriers)
  const kouassi = world.account("teacher", { schools: [lauriers], classrooms: [b3] })
  const kamate = world.account("school_admin", { schools: [lauriers] })
  const fatou = world.account("team")
  const toB3 = { audience: "classrooms", schoolId: lauriers.id, classroomIds: [b3.id] } as const
  return {
    world,
    lauriers,
    bouake,
    b3,
    kouassi,
    kamate,
    fatou,
    toB3,
    fiches: world.message(kouassi, { ...toB3, title: "Nouvelles fiches" }),
  }
}
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})

const withdraw = async (
  account: typeof s.fatou | null,
  { publicId }: { publicId: string } = s.fiches,
  auditLog: AuditLogPort = s.world.auditLog,
) => {
  const { repository: messages, transaction } = s.world
  const useCase = new WithdrawMessage({ messages, auditLog, transaction, policy: new WithdrawPolicy(), clock: fixedClock(NOW) })
  return useCase.call({ actor: await s.world.actorOf(account), publicId })
}
const journal = () => s.world.auditLog.of("message.withdrawn")

test("AN-16 : l'équipe retire « Nouvelles fiches » : retirée, datée, signée et journalisée à son nom", async () => {
  const withdrawn = { status: "withdrawn", withdrawnAt: NOW, withdrawnById: s.fatou.id }

  expect(unwrap(await withdraw(s.fatou))).toMatchObject(withdrawn)
  expect(s.world.reload(s.fiches)).toMatchObject(withdrawn)
  expect(journal()).toEqual([
    {
      action: "message.withdrawn",
      actorId: s.fatou.id,
      at: NOW,
      subjectType: "Message",
      subjectId: s.fiches.id,
      metadata: { author_id: s.kouassi.id },
    },
  ])
})

test("AN-16 : le retrait garde le reste de l'annonce : son texte, ses classes, sa date de fin", async () => {
  await withdraw(s.fatou)

  const { title, endsAt, classroomIds } = s.world.reload(s.fiches)
  expect([title, endsAt, classroomIds]).toEqual(["Nouvelles fiches", s.fiches.endsAt, [s.b3.id]])
})

test("AN-16 : l'équipe retire une annonce programmée d'une direction", async () => {
  const publishedAt = new Date(NOW.getTime() + 2 * DAY)
  const devoirs = s.world.message(s.kamate, { schoolId: s.lauriers.id, status: "scheduled", publishedAt })

  expect(codeOf(await withdraw(s.fatou, devoirs))).toBe("ok")
  expect(s.world.reload(devoirs).status).toBe("withdrawn")
})

test("AN-17 : la direction retire l'annonce d'un enseignant de son établissement, journalisée à son nom", async () => {
  expect(codeOf(await withdraw(s.kamate))).toBe("ok")
  expect(s.world.reload(s.fiches)).toMatchObject({ status: "withdrawn", withdrawnById: s.kamate.id })
  expect(journal().map(({ actorId }) => actorId)).toEqual([s.kamate.id])
})

test("AN-17 : une autre direction, l'auteur, un collègue, un élève et un visiteur reçoivent not_found ; rien n'est écrit", async () => {
  const refused = [
    s.world.account("school_admin", { schools: [s.bouake] }),
    s.kouassi,
    s.world.account("teacher", { schools: [s.lauriers] }),
    s.world.account("student"),
    null,
  ]

  for (const account of refused) expect(codeOf(await withdraw(account)), account?.role).toBe("not_found")
  expect(s.world.reload(s.fiches).status).toBe("published")
  expect(journal()).toEqual([])
})

test("AN-17 : la direction reçoit not_found pour une annonce de l'équipe et pour celle d'une autre direction", async () => {
  const rentree = s.world.message(s.fatou, { audience: "all" })
  const diallo = s.world.message(s.world.account("school_admin", { schools: [s.lauriers] }), { schoolId: s.lauriers.id })

  expect([codeOf(await withdraw(s.kamate, rentree)), codeOf(await withdraw(s.kamate, diallo))]).toEqual(["not_found", "not_found"])
  expect(s.world.statuses([rentree, diallo])).toEqual(["published", "published"])
})

test("AN-16 : déjà retirée ou archivée, l'annonce est figée : conflict, rien de plus n'est écrit", async () => {
  const archived = s.world.message(s.kouassi, { ...s.toB3, status: "archived" })
  await withdraw(s.fatou)

  expect(codeOf(await withdraw(s.kamate))).toBe("conflict")
  expect(codeOf(await withdraw(s.fatou, archived))).toBe("conflict")
  expect(s.world.reload(s.fiches).withdrawnById).toBe(s.fatou.id)
  expect(s.world.reload(archived).status).toBe("archived")
  expect(journal()).toHaveLength(1)
})

test("archivée par son auteur pendant que l'équipe la retirait : conflict, ni retirée ni journalisée", async () => {
  s.world.race = () => s.world.commitElsewhere(s.fiches.id, { status: "archived" })

  expect(codeOf(await withdraw(s.fatou))).toBe("conflict")
  expect(s.world.reload(s.fiches)).toMatchObject({ status: "archived", withdrawnById: null })
  expect(journal()).toEqual([])
})

test("une annonce inconnue : not_found", async () => {
  expect(codeOf(await withdraw(s.fatou, { publicId: "inconnue" }))).toBe("not_found")
})

test("le retrait et son journal s'écrivent ensemble : un journal en échec laisse l'annonce publiée", async () => {
  const broken = partial<AuditLogPort>({ record: () => Promise.reject(new Error("journal indisponible")) })

  await expect(withdraw(s.fatou, s.fiches, broken)).rejects.toThrow("journal indisponible")
  expect(s.world.reload(s.fiches)).toMatchObject({ status: "published", withdrawnAt: null, withdrawnById: null })
})
