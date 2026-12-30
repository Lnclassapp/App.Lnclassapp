import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { SchoolHolidayInput } from "../../../src/school/dtos/school-holiday-input.ts"
import { SchoolHoliday } from "../../../src/school/entities/school-holiday.ts"
import { ManageSchoolHolidaysPolicy } from "../../../src/school/policies/manage-school-holidays-policy.ts"
import type { SchoolHolidayRepository } from "../../../src/school/ports/school-holiday-repository.ts"
import { AddSchoolHoliday } from "../../../src/school/use-cases/add-school-holiday.ts"
import { RemoveSchoolHoliday } from "../../../src/school/use-cases/remove-school-holiday.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, stub, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-12-09T12:00:00Z")
const NOEL = { startsOn: "2026-12-21", endsOn: "2027-01-03", label: "Noël 2026" }
const HOLIDAY = new SchoolHoliday({ id: 41, publicId: "pub41", ...NOEL })

function setup({ refuse = false, stored = [] }: { refuse?: boolean; stored?: SchoolHoliday[] } = {}) {
  const holidays = stub<SchoolHolidayRepository>({
    async add({ holiday: { startsOn, endsOn, label } }) {
      if (refuse) return failure("conflict")
      const saved = new SchoolHoliday({ id: 41, publicId: "pub41", startsOn, endsOn, label })
      stored.push(saved)
      return success(saved)
    },
    async remove({ publicId }) {
      const index = stored.findIndex((holiday) => holiday.publicId === publicId)
      const [removed] = index < 0 ? [] : stored.splice(index, 1)
      return removed ? success(removed) : failure("not_found")
    },
  })
  const auditLog = new FakeAuditLog()
  const deps = { holidays, auditLog, transaction: new FakeTransaction(), policy: new ManageSchoolHolidaysPolicy(), clock: fixedClock(NOW) }
  const add = (input: Partial<Record<keyof typeof NOEL, string | null>> = {}, actor: Actor | null = team()) =>
    new AddSchoolHoliday(deps).call({ actor, dto: new SchoolHolidayInput({ ...NOEL, ...input }) })
  const remove = (publicId: string, actor: Actor = team()) => new RemoveSchoolHoliday(deps).call({ actor, publicId })
  return { add, remove, stored, auditLog }
}

test("l'équipe ajoute une période : enregistrée, journalisée", async () => {
  const { add, stored, auditLog } = setup()
  expect(await add()).toEqual(success(HOLIDAY))
  expect(stored).toHaveLength(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "SchoolHoliday",
      subjectId: 41,
      metadata: { change: "holiday.added", label: "Noël 2026", starts_on: "2026-12-21", ends_on: "2027-01-03" },
    },
  ])
})

test.each([
  ["une fin avant le début", { endsOn: "2026-12-20" }, { ends_on: ["before_start"] }],
  ["un libellé et une date absents", { label: "  ", endsOn: null }, { ends_on: ["blank"], label: ["blank"] }],
])("%s : invalide avec la raison, rien n'est écrit", async (_title, input, errors) => {
  const { add, stored, auditLog } = setup()
  expect(await add(input)).toEqual(failure("invalid", errors))
  expect([stored, auditLog.events]).toEqual([[], []])
})

test("un refus du dépôt est rendu tel quel, sans journal", async () => {
  const { add, auditLog } = setup({ refuse: true })
  expect(await add()).toEqual(failure("conflict"))
  expect(auditLog.events).toEqual([])
})

test("une période d'un seul jour est admise", async () => {
  expect((await setup().add({ startsOn: "2026-12-25", endsOn: "2026-12-25" })).ok).toBe(true)
})

test.each([
  ["un enseignant", teacher()],
  ["un visiteur", null],
])("%s est refusé, rien n'est écrit", async (_title, actor) => {
  const { add, stored } = setup()
  expect(await add({}, actor)).toMatchObject({ ok: false, code: "forbidden" })
  expect(stored).toEqual([])
})

test("l'équipe retire une période : journalisée", async () => {
  const { remove, stored, auditLog } = setup({ stored: [HOLIDAY] })
  expect((await remove("pub41")).ok).toBe(true)
  expect(stored).toEqual([])
  expect(auditLog.events).toMatchObject([{ metadata: { change: "holiday.removed" } }])
})

test("retirer une période inconnue : introuvable ; hors de l'équipe : refusé", async () => {
  const { remove, auditLog } = setup()
  expect(await remove("nope")).toMatchObject({ code: "not_found" })
  expect(await remove("nope", teacher())).toMatchObject({ code: "forbidden" })
  expect(auditLog.events).toEqual([])
})
