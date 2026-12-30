import { expect, test } from "vitest"
import type { AssignmentRepositoryPort } from "../../../src/classroom/ports/assignment-repository-port.ts"
import type { TeachingRepositoryPort } from "../../../src/classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { LeaveSchoolPolicy } from "../../../src/school/policies/leave-school-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { LeaveSchool } from "../../../src/school/use-cases/leave-school.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, school, stub, student, teacher } from "../fakes.ts"

const NOW = new Date("2026-10-16T09:00:00Z")
const [A, B, C] = [31, 32, 33].map((id) => school({ id, publicId: `s${id}` })) as [
  ReturnType<typeof school>,
  ReturnType<typeof school>,
  ReturnType<typeof school>,
]
type Attachment = { readonly schoolId: number; readonly primary: boolean }
type State = {
  attachments: Attachment[]
  classrooms: { id: number; schoolId: number }[]
  assignments: { schoolId: number; status: string }[]
}

type Options = { schoolIds?: number[]; staleIds?: number[] | null; staleReads?: number }

/**
 * staleIds : ce que la policy lit alors qu'un autre appareil a déjà quitté un établissement. staleReads : combien de lectures le voient ;
 * à 1, la lecture faite sous le verrou est fraîche.
 */
function setup({ schoolIds = [31, 32], staleIds = null, staleReads = Number.POSITIVE_INFINITY }: Options = {}) {
  const state: State = {
    attachments: schoolIds.map((schoolId) => ({ schoolId, primary: schoolId === 31 })),
    classrooms: [
      { id: 1, schoolId: 31 },
      { id: 2, schoolId: 32 },
      { id: 3, schoolId: 32 },
    ],
    assignments: [31, 32, 32].map((schoolId) => ({ schoolId, status: "active" })),
  }
  const auditLog = new FakeAuditLog()
  const detached: number[] = []
  let reads = 0
  const transaction = new FakeTransaction(() => {
    const before = structuredClone(state)
    return () => Object.assign(state, before)
  })
  const useCase = new LeaveSchool({
    schools: stub<SchoolRepositoryPort>({
      findByPublicId: async ({ publicId }) => [A, B, C].find((row) => row.publicId === publicId) ?? null,
      async schoolIdsFor() {
        reads += 1
        return staleIds !== null && reads <= staleReads ? staleIds : state.attachments.map(({ schoolId }) => schoolId)
      },
      lockTeacher: async () => undefined,
      async detachTeacher({ schoolId }) {
        detached.push(schoolId)
        const left = state.attachments.filter((row) => row.schoolId !== schoolId)
        const removed = state.attachments.length - left.length
        state.attachments = left
        return removed
      },
      async promotePrimary() {
        const [oldest] = state.attachments
        if (oldest === undefined) return null
        const primary = state.attachments.find((row) => row.primary) ?? oldest
        state.attachments = state.attachments.map((row) => ({ ...row, primary: row.schoolId === primary.schoolId }))
        return primary.schoolId
      },
    }),
    teachings: stub<TeachingRepositoryPort>({
      async withdrawAllInSchool({ schoolId }) {
        const left = state.classrooms.filter((row) => row.schoolId !== schoolId)
        const removed = state.classrooms.length - left.length
        state.classrooms = left
        return removed
      },
    }),
    assignments: stub<AssignmentRepositoryPort>({
      async archiveAllByTeacherInSchool({ schoolId }) {
        const targets = state.assignments.filter((row) => row.schoolId === schoolId && row.status === "active")
        for (const row of targets) row.status = "archived"
        return targets.length
      },
    }),
    auditLog,
    policy: new LeaveSchoolPolicy(),
    transaction,
    clock: fixedClock(NOW),
  })
  const leave = (schoolPublicId: string | null, actor: Actor | null = teacher({ schoolId: 31 })) => useCase.call({ actor, schoolPublicId })
  return { leave, state, auditLog, detached, transaction }
}

test("ME-13 : quitter B retire ses classes et archive ses devoirs de B seulement ; journal", async () => {
  const { leave, state, auditLog } = setup()
  expect(await leave("s32")).toEqual(success({ school: B, classroomsCount: 2, assignmentsArchived: 2 }))
  expect(state.attachments).toEqual([{ schoolId: 31, primary: true }])
  expect(state.classrooms).toEqual([{ id: 1, schoolId: 31 }])
  expect(state.assignments.map(({ status }) => status)).toEqual(["active", "archived", "archived"])
  expect(auditLog.events).toEqual([
    {
      action: "teacher.left",
      actorId: 7,
      at: NOW,
      subjectType: "User",
      subjectId: 7,
      metadata: { school_id: 32, classrooms_count: 2, assignments_archived: 2 },
    },
  ])
})

test("ME-14 : quitter le principal rend principal le plus ancien des restants", async () => {
  const { leave, state } = setup({ schoolIds: [31, 32, 33] })
  expect((await leave("s31")).ok).toBe(true)
  expect(state.attachments).toEqual([
    { schoolId: 32, primary: true },
    { schoolId: 33, primary: false },
  ])
})

test("ME-15 : le dernier établissement ne se quitte pas, rien n'est écrit", async () => {
  const { leave, state, transaction } = setup({ schoolIds: [31] })
  expect(await leave("s31")).toEqual(failure("forbidden", { base: ["last_school"] }))
  expect(transaction.calls).toBe(0)
  expect(state.attachments).toEqual([{ schoolId: 31, primary: true }])
  expect(state.assignments[0]?.status).toBe("active")
})

test.each([
  ["un établissement où il n'est pas", "s33", undefined, "not_found"],
  ["un établissement inconnu", null, undefined, "not_found"],
  ["un élève", "s31", student(), "forbidden"],
  ["un visiteur", "s31", null, "forbidden"],
])("%s : refusé avant toute transaction, rien n'est écrit", async (_title, publicId, actor, code) => {
  const { leave, state, auditLog, transaction } = setup()
  expect(await leave(publicId, actor)).toMatchObject({ ok: false, code })
  expect(state.attachments).toHaveLength(2)
  expect(auditLog.events).toEqual([])
  expect(transaction.calls).toBe(0)
})

/** Deux appareils au même moment : la policy a lu trois établissements, l'autre appareil en a déjà quitté un. */
test("un départ doublé par un autre appareil est annulé : ligne déjà partie, ou plus aucun établissement après", async () => {
  const gone = setup({ schoolIds: [31, 32], staleIds: [31, 32, 33] })
  expect(await gone.leave("s33")).toMatchObject({ code: "not_found" })

  const last = setup({ schoolIds: [32], staleIds: [31, 32, 33] })
  expect(await last.leave("s32")).toEqual(failure("forbidden", { base: ["last_school"] }))
  expect(last.state.attachments).toEqual([{ schoolId: 32, primary: false }])
  expect(last.state.assignments.map(({ status }) => status)).toEqual(["active", "active", "active"])
  expect([gone.auditLog.events, last.auditLog.events]).toEqual([[], []])
})

test.each([
  ["il ne lui reste que celui-ci", [32], "s32", failure("forbidden", { base: ["last_school"] })],
  ["il n'y est plus rattaché", [31, 32], "s33", failure("not_found")],
])(
  "sous le verrou, la règle est rejouée sur une lecture fraîche : %s, aucun retrait n'est tenté",
  async (_title, schoolIds, publicId, refusal) => {
    const { leave, detached, transaction } = setup({ schoolIds, staleIds: [31, 32, 33], staleReads: 1 })
    expect(await leave(publicId)).toEqual(refusal)
    expect([transaction.calls, detached]).toEqual([1, []])
  },
)
