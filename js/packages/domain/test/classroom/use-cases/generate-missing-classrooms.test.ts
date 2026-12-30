import { beforeEach, expect, it } from "vitest"
import { ClassroomPlan } from "../../../src/classroom/entities/classroom-plan.ts"
import type { ClassroomRepositoryPort, GeneratedClassroomRow } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { GenerateMissingClassrooms } from "../../../src/classroom/use-cases/generate-missing-classrooms.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { Inserted, SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  codeOf,
  EMPTY_LOOKUP,
  FakeAuditLog,
  FakeClassroomPlan,
  FakeReports,
  FakeTransaction,
  Refused,
  referential,
  refused,
  stub,
  taxonomyOf,
  unwrap,
  YEAR,
} from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "field" })
const candidate = (id: number, name: string, fields: Partial<Inserted> = {}): Inserted => ({
  id,
  publicId: `ecole${id}`,
  drenaId: 1,
  name,
  schoolType: "public",
  cycle: "both",
  ...fields,
})
const LYCEE = candidate(1, "Lycée Moderne")
const COLLEGE = candidate(2, "Collège Saint Paul", { schoolType: "private", cycle: "first" })
const GROUPE = candidate(3, "Groupe Scolaire Espoir", { schoolType: "mixed" })
const FIVE = [1, 2, 3, 4, 5].map((id) => candidate(id, `Lycée ${id}`))
const ZERO = { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0 }

let reports: FakeReports
let rows: GeneratedClassroomRow[]
let inserts: number
let queries: unknown[][]
let auditLog: FakeAuditLog
let transaction: FakeTransaction
beforeEach(() => {
  reports = new FakeReports("classrooms")
  rows = []
  inserts = 0
  queries = []
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

type Options = {
  schools?: readonly Inserted[]
  actor?: Actor | null
  referential?: ReturnType<typeof referential>
  batchSize?: number
  refuse?: number
  broken?: boolean
}
function generate(options: Options = {}, base = options.referential ?? referential()) {
  const { schools = [LYCEE, COLLEGE, GROUPE], batchSize = 200 } = options
  const plan = new FakeClassroomPlan(base.plan)
  const result = new GenerateMissingClassrooms({
    reports: reports.port,
    schools: stub<SchoolRepositoryPort>({
      async withoutClassrooms({ schoolYear, afterId, limit }) {
        queries.push([schoolYear, afterId, limit])
        const equipped = new Set(rows.filter((row) => row.schoolYear === schoolYear).map((row) => row.schoolId))
        return schools.filter(({ id }) => id > afterId && !equipped.has(id)).slice(0, limit)
      },
    }),
    classrooms: stub<ClassroomRepositoryPort>({
      async insertGenerated(input) {
        if (options.broken) throw new Error("base indisponible")
        inserts += 1
        if (input.rows.some(({ schoolId }) => schoolId === options.refuse)) throw new Refused()
        rows.push(...input.rows)
        return input.rows.length
      },
    }),
    taxonomy: taxonomyOf(base.lookup),
    classroomPlan: plan,
    users: stub<UserRepositoryPort>({ actorFor: async () => (options.actor === undefined ? TEAM : options.actor) }),
    auditLog,
    transaction,
    policy: new ManageSchoolPolicy(),
    clock: fixedClock(NOW),
    batchSize,
  }).call({ reportId: 1 })
  return { result, plan }
}
const classroomsIn = (school: Inserted) => rows.filter(({ schoolId }) => schoolId === school.id)
const sizes = () => [LYCEE, COLLEGE, GROUPE].map((school) => classroomsIn(school).length)

it("chaque candidat reçoit les classes du barème de l'import, pour l'année scolaire en cours", async () => {
  expect(unwrap(await generate().result).status).toBe("completed")
  expect(reports.finished).toMatchObject({
    counts: { totalCount: 3, importedCount: 3, skippedCount: 0, errorCount: 0 },
    details: { classrooms_created: 77 + 12 + 38 },
  })
  expect(sizes()).toEqual([77, 12, 38])
  expect(new Set(rows.map(({ schoolYear }) => schoolYear))).toEqual(new Set([YEAR]))
  expect(classroomsIn(LYCEE).map(({ name }) => name)).toContain("Tle D 6")
  expect(classroomsIn(COLLEGE).every(({ seriesId, levelId }) => seriesId === null && levelId <= 4)).toBe(true)
  expect(new Set(rows.map(({ publicId }) => publicId.length))).toEqual(new Set([14]))
  expect(reports.advances).toEqual([0, 3])
  expect(auditLog.events).toEqual([
    {
      action: "import.run",
      actorId: 7,
      at: NOW,
      subjectType: "ImportReport",
      subjectId: 1,
      metadata: { kind: "classrooms", status: "completed", total_count: 3, imported_count: 3, skipped_count: 0, error_count: 0 },
    },
  ])
})

it("IL-22 : les lignes portent un identifiant public unique et aucun code de classe", async () => {
  await generate().result
  expect(rows.some((row) => "joinCode" in row)).toBe(false)
  expect(new Set(rows.map(({ publicId }) => publicId)).size).toBe(rows.length)
})

it("les candidats sont lus et écrits par lot, une transaction chacun, après le dernier id vu", async () => {
  await generate({ schools: FIVE, batchSize: 2 }).result
  expect(queries).toEqual([0, 2, 4, 5].map((afterId) => [YEAR, afterId, 2]))
  expect(transaction.attempts).toBe(3)
  expect(reports.advances).toEqual([0, 2, 4, 5])
  expect(rows).toHaveLength(5 * 77)
})

it("un second passage ne trouve plus personne : rien n'est écrit, le rapport finit à zéro (idempotent)", async () => {
  await generate().result
  const written = rows.length
  reports = new FakeReports("classrooms")
  await generate().result
  expect(rows).toHaveLength(written)
  expect(reports.finished).toMatchObject({ counts: ZERO, details: { classrooms_created: 0 } })
})

it("un niveau sans série est sauté et compté, comme à l'import", async () => {
  await generate({ schools: [LYCEE], referential: referential({ unlinked: ["1ere/a1", "1ere/a2", "1ere/c", "1ere/d"] }) }).result
  expect(classroomsIn(LYCEE)).toHaveLength(77 - 24)
  expect(reports.finished?.details).toEqual({ classrooms_created: 53, skipped_levels: 1 })
  expect(reports.finished?.counts.importedCount).toBe(1)
})

it("référentiel vide : les candidats n'ont rien à générer, comptés, jamais écrits", async () => {
  await generate({ referential: { lookup: EMPTY_LOOKUP, plan: new ClassroomPlan({ entries: [] }) } }).result
  expect(reports.finished).toMatchObject({
    counts: { totalCount: 3, importedCount: 0, skippedCount: 3, errorCount: 0 },
    details: { classrooms_created: 0 },
  })
  expect(Object.keys(reports.finished?.details ?? {})).toEqual(["classrooms_created"])
  expect([inserts, transaction.attempts]).toEqual([0, 0])
})

it("le barème est lu une fois, au démarrage, et ce sont ses nombres qui sont générés", async () => {
  const { lookup, plan } = referential()
  const isPublicSixth = ({ levelId, schoolType }: { levelId: number; schoolType: string }) => levelId === 1 && schoolType === "public"
  const entries = plan.entries.map((entry) => (isPublicSixth(entry) ? { ...entry, count: 6 } : entry))
  const run = generate({ schools: FIVE, batchSize: 2, referential: { lookup, plan: new ClassroomPlan({ entries }) } })
  await run.result
  expect(run.plan.reads).toBe(1)
  expect(rows).toHaveLength(5 * 79)
  for (const school of FIVE) expect(classroomsIn(school).filter(({ levelId }) => levelId === 1)).toHaveLength(6)
})

it("une ligne non définie du barème ne donne aucune classe et est comptée sautée", async () => {
  const { lookup, plan } = referential()
  const d = lookup.findSeries("d")?.id
  const entries = plan.entries.filter(({ seriesId, schoolType }) => !(seriesId === d && schoolType === "public"))
  await generate({ schools: [LYCEE], referential: { lookup, plan: new ClassroomPlan({ entries }) } }).result
  expect(classroomsIn(LYCEE)).toHaveLength(77 - 6 - 6)
  expect(reports.finished?.details).toEqual({ classrooms_created: 65, skipped_series: 2 })
})

it("un lot refusé est rejoué établissement par établissement : le refusé est en erreur, nommé, les autres dotés", async () => {
  unwrap(await generate({ refuse: COLLEGE.id }).result)
  expect(reports.finished).toMatchObject({
    counts: { totalCount: 3, importedCount: 2, skippedCount: 0, errorCount: 1 },
    details: { classrooms_created: 115 },
    errors: [{ path: "Collège Saint Paul", code: "write_failed" }],
  })
  expect(reports.finished?.errors).toHaveLength(1)
  expect(sizes()).toEqual([77, 0, 38])
  expect(transaction.attempts).toBe(4)
})

it("un auteur qui a perdu le droit fait échouer le rapport, rien n'est écrit ni journalisé", async () => {
  expect(codeOf(await generate({ actor: actor({ userId: 7, role: "teacher", schoolId: 1 }) }).result)).toBe("forbidden")
  expect(reports.report.status).toBe("failed")
  expect(rows).toEqual([])
  expect(auditLog.events).toEqual([])
  reports = new FakeReports("classrooms")
  expect(codeOf(await generate({ actor: null }).result)).toBe("forbidden")
})

it("un rapport déjà pris donne conflict et n'écrit rien", async () => {
  reports = new FakeReports("classrooms", { status: "importing" })
  expect(await generate().result).toEqual(refused("conflict", { base: ["already_claimed"] }))
  expect(rows).toEqual([])
})

it("un échec imprévu passe le rapport en échec, puis remonte à la tâche", async () => {
  await expect(generate({ broken: true }).result).rejects.toThrow("base indisponible")
  expect(reports.report.status).toBe("failed")
  expect(reports.finished?.counts).toEqual(ZERO)
})
