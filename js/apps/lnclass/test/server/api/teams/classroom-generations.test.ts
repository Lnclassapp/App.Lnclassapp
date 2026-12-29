import { inRollback } from "@lnclass/db/testing"
import { afterEach, beforeEach, expect, it } from "vitest"
import classroomGenerations from "#server/api/teams/classroom-generations.routes.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { importReport, rows } from "../../../catalog/repositories/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(classroomGenerations)

const PATH = "/api/teams/schools/classroom-generations"
let sent: [string, object | undefined][] = []
beforeEach(() => {
  sent = []
  setQueue({
    async enqueue(name, payload) {
      sent.push([name, payload])
      return true
    },
  })
})
afterEach(() => setQueue(null))

it(
  "réservé à l'équipe, field compris ; rien n'est créé pour les autres",
  inRollback(async () => {
    await expectRights(`POST ${PATH}`, teamOnly(200))
    expect(await rows("import_reports")).toEqual([])
  }),
)

it(
  "le lancement crée le rapport, met la tâche en file et mène au rapport",
  inRollback(async () => {
    const member = await signInAs("team", { team_role: "field" })
    const reply = await member.post(PATH)
    const [report, ...others] = await rows("import_reports")
    expect(others).toEqual([])
    expect(report).toMatchObject({ kind: "classrooms", status: "queued", imported_by_id: member.user.id, checksum_sha256: null })
    expect(sent).toEqual([["classroom/generate_missing_classrooms", { reportId: report?.id }]])
    expect(reply).toMatchObject({
      status: 200,
      json: { redirect: `/teams/imports/${report?.public_id}`, flash: { kind: "notice", message: "Génération des classes lancée." } },
    })
  }),
)

it(
  "une génération tourne déjà : une information mène à son rapport, rien de plus en file",
  inRollback(async () => {
    const hourAgo = new Date(Date.now() - 3_600_000)
    await importReport({ kind: "classrooms", status: "completed", checksum_sha256: null, created_at: hourAgo, finished_at: hourAgo })
    const running = await importReport({
      kind: "classrooms",
      status: "importing",
      checksum_sha256: null,
      created_at: new Date(),
      updated_at: new Date(),
    })
    expect((await (await signInAs("team")).post(PATH)).json).toEqual({
      redirect: `/teams/imports/${running.public_id}`,
      flash: {
        kind: "info",
        title: "Génération déjà en cours",
        message: "Une seule génération des classes à la fois : voici l'avancement de celle qui tourne.",
      },
    })
    expect(sent).toEqual([])
    expect(await rows("import_reports")).toHaveLength(2)
  }),
)
