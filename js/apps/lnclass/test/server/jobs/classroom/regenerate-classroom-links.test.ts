import { db, jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { afterEach, expect, it, vi } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import job from "#server/jobs/classroom/regenerate-classroom-links.job.ts"
import { createClassroom, joinClassroom, lastSchoolYear, schoolYear } from "../../../catalog/queries/support.ts"
import { importReport, row, rows, testDatabase } from "../../../catalog/repositories/support.ts"

testDatabase()
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})

const LAUNCH = new Date(Math.floor(Date.now() / 1000) * 1000 - 60_000)
type Id = { id: number }
const reload = ({ id }: Id) => db().selectFrom("classrooms").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const changes = async () => (await rows("audit_events")).filter(({ action }) => action === "school.changed")

async function world() {
  const school = await create("schools")
  const author = await create("users", { role: "team", team_role: "admin" })
  const classroom = (name: string, given = {}) =>
    createClassroom({ school_id: school.id, name, created_at: new Date(LAUNCH.getTime() - 86_400_000), ...given })
  const report = (year: string | null = schoolYear, given = {}) =>
    importReport({
      kind: "classroom_links",
      checksum_sha256: null,
      imported_by_id: author.id,
      created_at: LAUNCH,
      details: jsonb({ selection: { school: school.public_id, school_year: year }, expected_count: 2 }),
      ...given,
    })
  return { school, author, classroom, report }
}

it("une seule à la fois ; le verrou d'une tâche tuée tombe avec la limite d'un rapport", () => {
  expect(job).toMatchObject({
    name: "classroom/regenerate_classroom_links",
    exclusive: true,
    expireInSeconds: StartImport.STALE_AFTER,
  })
})

it(
  "RM-17, RM-18 : les classes actives de l'établissement changent de lien ; l'ancien est mort, les élèves restent",
  inRollback(async () => {
    const { classroom, report } = await world()
    const active = await classroom("6e 1")
    const pupil = await create("users")
    await joinClassroom(active, pupil)
    const others = [
      await classroom("6e 2", { status: "archived", archived_at: new Date() }),
      await classroom("6e 1", { school_id: (await create("schools")).id }),
    ]
    const { id } = await report()
    await job.perform({ reportId: id })

    expect(await row("import_reports", id)).toMatchObject({
      status: "completed",
      total_count: 1,
      imported_count: 1,
      skipped_count: 0,
      error_count: 0,
    })
    const { link_token, link_token_rotated_at } = await reload(active)
    expect(link_token).toMatch(/^[0-9a-f]{12}$/)
    expect(link_token).not.toBe(active.link_token)
    expect(link_token_rotated_at?.getTime()).toBeGreaterThanOrEqual(LAUNCH.getTime())
    for (const other of others) expect((await reload(other)).link_token).toBe(other.link_token)
    expect(await rows("classroom_students")).toMatchObject([{ classroom_id: active.id, student_id: pupil.id, left_at: null }])
  }),
)

it(
  "RM-19 : toutes les années, la classe active de l'an dernier change aussi",
  inRollback(async () => {
    const { classroom, report } = await world()
    const both = [await classroom("6e 1"), await classroom("6e 1", { school_year: lastSchoolYear })]
    await job.perform({ reportId: (await report(null)).id })
    for (const one of both) expect((await reload(one)).link_token).not.toBe(one.link_token)
  }),
)

it(
  "RM-21, RM-23 : un fait par classe, aucun jeton gardé ; rejoué, rien ne change",
  inRollback(async () => {
    const { school, classroom, report } = await world()
    const both = [await classroom("6e 1"), await classroom("6e 2")]
    const { id, public_id } = await report()
    await job.perform({ reportId: id })
    const tokens = [await reload(both[0] as Id), await reload(both[1] as Id)].map(({ link_token }) => link_token)
    const facts = await changes()
    expect(facts.map(({ subject_id }) => subject_id)).toEqual([school.id, school.id])
    const metadata = facts.map((fact) => fact.metadata as Record<string, unknown>)
    expect(metadata.map(({ classroom_public_id }) => classroom_public_id).sort()).toEqual(both.map((one) => one.public_id).sort())
    expect(metadata.every(({ report_public_id }) => report_public_id === public_id)).toBe(true)
    const stored = JSON.stringify([await row("import_reports", id), metadata])
    for (const token of [...tokens, ...both.map(({ link_token }) => link_token)]) expect(stored).not.toContain(token)

    await job.perform({ reportId: id })
    expect((await reload(both[0] as Id)).link_token).toBe(tokens[0])
    expect(await changes()).toHaveLength(2)
  }),
)

it(
  "une panne inattendue met le rapport en échec, puis remonte à la file",
  inRollback(async () => {
    const { classroom, report } = await world()
    await classroom("6e 1")
    const { id } = await report()
    vi.spyOn(ClassroomRepository.prototype, "linkRegenerationBatch").mockRejectedValue(new Error("x"))
    await expect(job.perform({ reportId: id })).rejects.toThrow("x")
    expect((await row("import_reports", id)).status).toBe("failed")
  }),
)

it(
  "B-043 : un rapport déjà pris laisse une trace, son numéro et le code",
  inRollback(async () => {
    const lines: unknown[] = []
    captureLogs((line) => lines.push(JSON.parse(line)))
    const { id } = await (await world()).report(schoolYear, { status: "completed" })
    await job.perform({ reportId: id })
    expect(lines).toMatchObject([{ event: "use_case_failed", job: job.name, reportId: id, reason: "conflict" }])
  }),
)

it(
  "le droit retiré avant le passage : le rapport échoue avec sa raison, aucun lien ne change",
  inRollback(async () => {
    const { author, classroom, report } = await world()
    const active = await classroom("6e 1")
    const { id } = await report()
    await db().updateTable("users").set({ team_role: "content" }).where("id", "=", author.id).execute()
    captureLogs(() => {})
    await job.perform({ reportId: id })
    expect(await row("import_reports", id)).toMatchObject({ status: "failed", import_errors: [{ code: "forbidden" }] })
    expect((await reload(active)).link_token).toBe(active.link_token)
    expect(await changes()).toEqual([])
  }),
)

it(
  "RM-21 : une tâche morte reprend ; le lien changé depuis le lancement reste, l'autre change",
  inRollback(async () => {
    const { classroom, report } = await world()
    const done = await classroom("6e 1", { link_token_rotated_at: new Date(LAUNCH.getTime() + 5_000) })
    const waiting = await classroom("6e 2")
    const { id } = await report(schoolYear, {
      status: "importing",
      started_at: new Date(LAUNCH.getTime() + 1_000),
      processed_count: 1,
    })
    await job.perform({ reportId: id })
    expect(await row("import_reports", id)).toMatchObject({
      status: "completed",
      total_count: 2,
      imported_count: 1,
      skipped_count: 1,
      error_count: 0,
    })
    expect((await reload(done)).link_token).toBe(done.link_token)
    expect((await reload(waiting)).link_token).not.toBe(waiting.link_token)
    expect((await changes()).map(({ metadata }) => metadata)).toMatchObject([{ classroom_public_id: waiting.public_id }])
  }),
)
