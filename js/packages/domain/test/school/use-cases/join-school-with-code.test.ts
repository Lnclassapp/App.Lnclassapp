import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteLink, type InviteLinkRepositoryPort } from "../../../src/identity/ports/invite-link-repository-port.ts"
import type { SessionRepositoryPort } from "../../../src/identity/ports/session-repository-port.ts"
import { SchoolInviteJoinInput } from "../../../src/school/dtos/school-invite-join-input.ts"
import { SchoolJoinInput } from "../../../src/school/dtos/school-join-input.ts"
import { Drena } from "../../../src/school/entities/drena.ts"
import { TeacherDeparture } from "../../../src/school/entities/teacher-departure.ts"
import { JoinSchoolWithCodePolicy } from "../../../src/school/policies/join-school-with-code-policy.ts"
import type { DrenaRepositoryPort } from "../../../src/school/ports/drena-repository-port.ts"
import type { JoinRequestRepositoryPort } from "../../../src/school/ports/join-request-repository-port.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../../../src/school/ports/teacher-departure-repository-port.ts"
import { JoinSchoolWithCode } from "../../../src/school/use-cases/join-school-with-code.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import {
  daysBefore,
  direction,
  FakeAuditLog,
  FakeEventLog,
  FakeTeacherMaterials,
  FakeTransaction,
  joinRequest,
  school,
  stub,
  teacher,
} from "../fakes.ts"

const NOW = new Date("2026-10-01T09:00:00Z")
const named = (id: number, status: string, drenaId = 1) =>
  school({ id, publicId: `sch-${id}`, drenaId, name: `Lycée ${id}`, status, schoolCode: `abc${id}x` })
const A = named(31, "active")
const B = named(32, "active")
const SCHOOLS = [A, B, named(33, "inactive"), named(34, "draft"), named(35, "active", 2)]
const DRENAS = [new Drena({ id: 1, publicId: "drena-1", name: "Abidjan 1" }), new Drena({ id: 2, publicId: "drena-2", name: "Bouaké 1" })]
const LINKS: Readonly<Record<string, InviteLink>> = {
  aaaaaaaaaaaa: new InviteLink({ schoolId: 32, schoolActive: true, channel: "direction", referrerId: null }),
  bbbbbbbbbbbb: new InviteLink({ schoolId: 31, schoolActive: true, channel: "colleague", referrerId: 9 }),
  cccccccccccc: new InviteLink({ schoolId: 33, schoolActive: false, channel: "team", referrerId: null }),
  dddddddddddd: new InviteLink({ schoolId: null, schoolActive: false, channel: "colleague", referrerId: 9 }),
}
const TEACHER = teacher({ userId: 50 })
const departure = (reinstatedAt: Date | null = null): TeacherDeparture =>
  new TeacherDeparture({
    id: 31,
    teacherId: 50,
    schoolId: 31,
    detachedById: 7,
    detachedAt: daysBefore(NOW, 1),
    reinstatedById: reinstatedAt && 7,
    reinstatedAt,
  })
const CLOSED = departure(new Date("2026-10-01T08:00:00Z"))

type Options = {
  drena?: string
  actor?: Actor | null
  departures?: TeacherDeparture[]
  /** Le statut de sa demande ; le dépôt ne rend que celle en attente. */
  request?: string
  refuseAttach?: string
  already?: number[]
  /** Ce que le dépôt décide sous le verrou, quand un autre onglet a changé ses établissements depuis la lecture. */
  posed?: boolean
}

async function call(dto: SchoolJoinInput | SchoolInviteJoinInput, options: Options) {
  const { actor = TEACHER, departures = [], request, refuseAttach, already = [], posed } = options
  const attached: { schoolId: number; primary: boolean }[] = []
  const moves: unknown[] = []
  const asked: number[] = []
  const auditLog = new FakeAuditLog()
  const eventLog = new FakeEventLog()
  const teacherMaterials = new FakeTeacherMaterials()
  const useCase = new JoinSchoolWithCode({
    schools: stub<SchoolRepositoryPort>({
      findByPublicId: async ({ publicId }) => SCHOOLS.find((row) => row.publicId === publicId) ?? null,
      findById: async ({ id }) => SCHOOLS.find((row) => row.id === id) ?? null,
      schoolIdsFor: async () => already,
      // Le principal se décide ici, sous le verrou (ADR-0094 §4.5) : le premier établissement.
      async attachTeacherWithinCap(input) {
        if (refuseAttach) return failure("conflict", { base: [refuseAttach] })
        const primary = posed ?? already.length === 0
        attached.push({ ...input, primary })
        return success(primary)
      },
    }),
    drenas: stub<DrenaRepositoryPort>({ findByPublicId: async ({ publicId }) => DRENAS.find((row) => row.publicId === publicId) ?? null }),
    departures: stub<TeacherDepartureRepositoryPort>({
      openFor: async ({ teacherId, schoolId }) =>
        departures.find((row) => row.teacherId === teacherId && row.schoolId === schoolId && row.isOpen) ?? null,
    }),
    joinRequests: stub<JoinRequestRepositoryPort>({
      async pendingFor({ teacherId }) {
        asked.push(teacherId)
        return request === "pending" ? joinRequest({ teacherId }) : null
      },
    }),
    inviteLinks: stub<InviteLinkRepositoryPort>({ resolve: async ({ token }) => LINKS[token] ?? null }),
    sessions: stub<SessionRepositoryPort>({
      async setCurrentSchool({ id, schoolId }) {
        moves.push([id, schoolId])
        return 1
      },
    }),
    auditLog,
    policy: new JoinSchoolWithCodePolicy(),
    transaction: new FakeTransaction(),
    clock: fixedClock(NOW),
    teacherMaterials,
    eventLog,
  })
  const result = await useCase.call({ actor, dto, sessionId: 5 })
  return { result, attached, moves, asked, audited: auditLog.events, events: eventLog.events, materials: teacherMaterials.calls }
}
const join = (schoolPublicId: string, { drena = "drena-1", ...options }: Options = {}) =>
  call(new SchoolJoinInput({ drenaPublicId: drena, schoolPublicId }), { departures: [departure()], ...options })
const joinByLink = (token: string, options: Options = {}) => call(new SchoolInviteJoinInput({ token }), { already: [34], ...options })

test("IE-18 : B choisi dans sa DRENA : rattaché à B en école principale, journal teacher_joined", async () => {
  const { result, attached, moves, audited } = await join("sch-32")
  expect(result).toEqual(success(B))
  expect(attached).toEqual([{ teacherId: 50, schoolId: 32, primary: true, cap: 3, at: NOW }])
  expect(audited).toEqual([
    {
      action: "school.changed",
      actorId: 50,
      at: NOW,
      subjectType: "School",
      subjectId: 32,
      metadata: { change: "teacher_joined", via: "standard" },
    },
  ])
  // Le premier établissement est le principal : la session n'a rien à retenir.
  expect(moves).toEqual([])
})

test("school_joined : via code pour le choix dans la DRENA, via link pour un lien", async () => {
  expect((await join("sch-32")).events).toMatchObject([
    {
      name: "school_joined",
      userId: 50,
      role: "teacher",
      schoolId: 32,
      dedupKey: "school:50:32",
      occurredAt: NOW,
      properties: { via: "code" },
    },
  ])
  expect((await joinByLink("aaaaaaaaaaaa")).events).toMatchObject([{ name: "school_joined", properties: { via: "link" } }])
})

test("ME-02, EPM-20 : un second établissement est secondaire, sa session y passe, il reçoit les matières du courant", async () => {
  const { result, attached, moves, materials } = await join("sch-32", { actor: teacher({ userId: 50, schoolId: 34 }), already: [34] })
  expect(result).toEqual(success(B))
  expect(attached.map(({ primary }) => primary)).toEqual([false])
  expect(moves).toEqual([[5, 32]])
  expect(materials).toEqual([["inherit", 50, 32, 34, NOW]])
})

test("la session suit le principal posé sous le verrou : un autre onglet a rattaché, ou retiré, un établissement", async () => {
  expect((await join("sch-32", { already: [], posed: false })).moves).toEqual([[5, 32]])
  expect((await join("sch-32", { already: [34], posed: true })).moves).toEqual([])
})

test.each([
  ["de la direction", "aaaaaaaaaaaa", B, "direction"],
  ["d'un collègue", "bbbbbbbbbbbb", A, "colleague"],
])("ME-01 : par le lien %s : secondaire, la voie dans le journal", async (_title, token, target, via) => {
  const { result, attached, moves, audited } = await joinByLink(token)
  expect(result).toEqual(success(target))
  expect(attached).toMatchObject([{ schoolId: target.id, primary: false }])
  expect(audited).toMatchObject([{ metadata: { change: "teacher_joined", via } }])
  expect(moves).toEqual([[5, target.id]])
})

const NEUTRAL = { base: ["invite_invalid"] }
test.each([
  ["inconnu", "eeeeeeeeeeee", [], NEUTRAL],
  ["d'un établissement inactif", "cccccccccccc", [], NEUTRAL],
  ["sans établissement", "dddddddddddd", [], NEUTRAL],
  ["de l'établissement qui l'a retiré", "bbbbbbbbbbbb", [departure()], NEUTRAL],
  ["qui n'est pas un jeton", "pas-un-jeton", [], { token: ["blank"] }],
])("ME-03, ME-16 : un lien %s : neutre, rien n'est écrit", async (_title, token, departures, errors) => {
  const { result, attached, audited, events } = await joinByLink(token, { departures })
  expect(result).toEqual(failure("invalid", errors))
  expect([attached, audited, events]).toEqual([[], [], []])
})

test("ME-04 : au plafond, la raison est dite, rien n'est écrit", async () => {
  const { result, attached, audited } = await join("sch-32", { already: [31, 33, 34] })
  expect(result).toEqual(failure("forbidden", { base: ["schools_limit"] }))
  expect([attached, audited]).toEqual([[], []])
})

test.each([
  ["ME-05 : par un lien", "already_attached", joinByLink("aaaaaaaaaaaa", { refuseAttach: "already_attached" })],
  ["ME-05 : par un lien", "schools_limit", joinByLink("aaaaaaaaaaaa", { refuseAttach: "schools_limit" })],
  ["par la DRENA", "already_attached", join("sch-32", { refuseAttach: "already_attached" })],
])("%s, refusé par la base (%s) : conflict, rien n'est écrit", async (_title, reason, joining) => {
  const { result, audited, moves, events, materials } = await joining
  expect(result).toEqual(failure("conflict", { base: [reason] }))
  expect([audited, moves, events, materials]).toEqual([[], [], [], []])
})

test.each([
  ["qui l'a retiré", "sch-31", "drena-1"],
  ["inconnu", "sch-99", "drena-1"],
  ["inactif", "sch-33", "drena-1"],
  ["en brouillon", "sch-34", "drena-1"],
  ["d'une autre DRENA", "sch-35", "drena-1"],
  ["hors de la DRENA choisie", "sch-32", "drena-2"],
  ["d'une DRENA inconnue", "sch-32", "drena-inconnue"],
])("IE-18 : un établissement %s : la même erreur neutre, rien n'est écrit", async (_title, publicId, drena) => {
  const { result, attached, audited, events, materials } = await join(publicId, { drena })
  expect(result).toEqual(failure("invalid", { school_public_id: ["inclusion"] }))
  expect([attached, audited, events, materials]).toEqual([[], [], [], []])
})

test("IE-18 : le même établissement avec sa vraie DRENA est rejoint", async () => {
  expect((await join("sch-35", { drena: "drena-2" })).result.ok).toBe(true)
})

test("GD-27 : réintégré puis retiré de nouveau, A est refusé ; un départ clos n'empêche pas", async () => {
  expect((await join("sch-31", { departures: [CLOSED, departure()] })).result).toMatchObject({ code: "invalid" })
  expect((await join("sch-31", { departures: [CLOSED] })).result.ok).toBe(true)
})

test("GD-26 : une demande en attente : forbidden, sans chercher l'établissement", async () => {
  const { result, asked, attached } = await join("sch-32", { request: "pending" })
  expect(result).toMatchObject({ code: "forbidden" })
  expect(asked).toEqual([50])
  expect(attached).toEqual([])
})

test.each(["rejected", "approved"])("une demande %s n'empêche pas", async (request) => {
  expect((await join("sch-32", { request })).result.ok).toBe(true)
})

test.each([
  ["une direction", direction({ userId: 8, schoolId: 32 })],
  ["un visiteur", null],
])("%s : forbidden, sans rien lire", async (_title, actor) => {
  const { result, asked, attached } = await join("sch-32", { actor })
  expect(result).toMatchObject({ code: "forbidden" })
  expect([asked, attached]).toEqual([[], []])
})

test("un choix manquant : invalid avec le motif du DTO", async () => {
  const { result, attached } = await join("")
  expect(result).toEqual(failure("invalid", { school_public_id: ["blank"] }))
  expect(attached).toEqual([])
})
