import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PedagogyReportModel, PedagogyReportReply } from "#contracts/teams/crm/pedagogy-reports.ts"
import reports from "#server/api/teams/crm/pedagogy-reports.routes.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { allGenerations, completeGeneration, failGeneration, pendingGeneration } from "../../../../crm/generation-support.ts"
import {
  assignment,
  classroom,
  daysAgo,
  done,
  exerciseWith,
  gap,
  publishedEssential,
  pupil,
  TODAY,
  update,
} from "../../../../crm/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { modelOf, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp(reports)

let enqueued: { name: string; payload: unknown }[]
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] })
  enqueued = []
  setQueue({
    enqueue: async (name, payload) => {
      enqueued.push({ name, payload })
      return true
    },
  })
})
afterEach(() => {
  setQueue(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const pageOf = (publicId: string) => `/api/teams/pedagogy-reports/${publicId}` as const

async function world({ active = true } = {}) {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const school = await create("schools", { name: "Lycée Classique d'Abidjan", drena_id: drena.id })
  const field = await signInAs("team", { team_role: "field" })
  const group = await classroom(school)
  const path = `/api/teams/schools/${school.public_id}/pedagogy-reports` as const
  if (active) await addActivity(group)
  const ask = async () => (await field.post<PedagogyReportReply>(path)).json
  return {
    school,
    field,
    group,
    path,
    ask,
    /** Demande un rapport ; son identifiant. */
    request: async () => {
      const reply = await ask()
      if ("noActivity" in reply) throw new Error("école sans activité")
      return reply.generation.publicId
    },
    page: (publicId: string) => modelOf<PedagogyReportModel>(field, pageOf(publicId)),
  }
}

/** Deux élèves, un devoir rendu par un seul (80 %), une lacune chez l'autre, née d'une copie à 40 %. */
async function addActivity({ id, level_id }: Awaited<ReturnType<typeof classroom>>) {
  const material = await create("materials", { name: "Mathématiques", category: "science" })
  const course = await create("courses", { status: "published", level_id, name: "Maths Tle", material_id: material.id })
  const [first, second] = [
    await pupil(id, { first_name: "Zébulon", last_name: "Quentarin" }),
    await pupil(id, { first_name: "Zébulon", last_name: "Quentarin" }),
  ]
  const essential = await publishedEssential({ course_id: course.id })
  await update("essentials", essential.id, { name: "Les fractions" })
  const exercise = await exerciseWith({ essential_id: essential.id })
  const given = await assignment(id, exercise.id, { assigned_at: daysAgo(2) })
  await done(first.id, exercise.id, 80, { started_at: daysAgo(1), completed_at: daysAgo(1), classroom_assignment_id: given.id })
  await gap(second.id, essential.id)
}

describe("demander un rapport", () => {
  it(
    "CA-29 : une école active : la synthèse part en file, la page imprimable s'ouvre",
    inRollback(async () => {
      const { school, ask } = await world()
      const reply = await ask()
      const [row] = await allGenerations()
      const publicId = row?.public_id
      expect(row).toMatchObject({ kind: "pedagogy_report", status: "pending", school_id: school.id })
      expect(enqueued).toEqual([{ name: "crm/pedagogy_report", payload: { publicId } }])
      expect(reply).toEqual({
        redirect: `/teams/pedagogy-reports/${publicId}`,
        generation: {
          publicId,
          kind: "pedagogy_report",
          status: "pending",
          errorCode: null,
          retryHref: `/teams/schools/${school.public_id}/pedagogy-reports`,
          ready: null,
        },
      })
    }),
  )

  it(
    "CA-30 : une école sans activité le dit, sans rien créer ni demander",
    inRollback(async () => {
      const { group, ask } = await world({ active: false })
      await pupil(group.id)
      expect(await ask()).toEqual({ noActivity: true })
      expect(enqueued).toEqual([])
      expect(await allGenerations()).toEqual([])
    }),
  )

  it(
    "les mêmes chiffres rouvrent le même rapport ; après un échec, « Réessayer » en prépare un autre",
    inRollback(async () => {
      const { request, ask } = await world()
      const first = await request()
      await completeGeneration(first, "Synthèse")
      enqueued = []
      expect(await ask()).toMatchObject({ redirect: `/teams/pedagogy-reports/${first}`, generation: { ready: { lines: ["Synthèse"] } } })
      expect(enqueued).toEqual([])

      await db().deleteFrom("crm_generations").execute()
      const failed = await request()
      await failGeneration(failed)
      const renewed = await ask()
      expect(renewed).toMatchObject({ generation: { status: "pending" } })
      expect(renewed).not.toMatchObject({ generation: { publicId: failed } })
    }),
  )

  it(
    "admin et field seuls ; une école inconnue : 404 ; rien n'est demandé pour les autres",
    inRollback(async () => {
      const { field, path } = await world()
      const content = await signInAs("team", { team_role: "content" })
      expect((await content.post(path)).status).toBe(403)
      expect((await field.post("/api/teams/schools/unknown-public/pedagogy-reports")).status).toBe(404)
      expect(enqueued).toEqual([])
      await expectRights(`POST ${path}`, teamOnly(200))
      expect(enqueued).toHaveLength(1)
    }),
  )

  it(
    "deux demandes en même temps : 409 et quoi faire ; tout autre échec : 503",
    inRollback(async () => {
      const { field, path } = await world()
      vi.spyOn(GenerationRepository.prototype, "createPending").mockResolvedValueOnce(failure("conflict"))
      expect(await field.post(path)).toMatchObject({
        status: 409,
        json: { errors: { base: ["Une préparation est déjà en cours, réessayez dans un instant."] } },
      })
      setQueue({ enqueue: async () => false })
      vi.spyOn(GenerationRepository.prototype, "markFailed").mockResolvedValue(failure("not_found"))
      expect(await field.post(path)).toMatchObject({
        status: 503,
        json: { errors: { base: ["L'assistant est indisponible pour le moment. Réessayez dans un instant."] } },
      })
    }),
  )
})

describe("la page du rapport", () => {
  it(
    "CA-29 : les quatre chiffres, la réussite par matière, les notions et la synthèse, sans aucun nom d'élève",
    inRollback(async () => {
      const { school, field, request } = await world()
      const publicId = await request()
      await completeGeneration(publicId, "<b>Bon</b> début\nLes fractions inquiètent")
      const reply = await field.get(pageOf(publicId))
      expect(reply.json).toEqual({
        schoolPublicId: school.public_id,
        schoolName: "Lycée Classique d'Abidjan",
        drenaName: "Abidjan 1",
        preparedOn: TODAY,
        generation: expect.objectContaining({
          publicId,
          status: "done",
          ready: { lines: ["<b>Bon</b> début", "Les fractions inquiètent"] },
        }) as object,
        report: {
          figures: { activeStudentsCount: 2, assignmentsCount: 1, submissionRate: 50, averagePercent: 60 },
          subjects: [{ name: "Mathématiques", category: "science", averagePercent: 60, sessionsCount: 2 }],
          gaps: [{ name: "Les fractions", courseName: "Maths Tle", studentsCount: 1 }],
        },
      })
      expect(reply.text).not.toContain("Zébulon")
    }),
  )

  it(
    "en attente ou en échec, les chiffres restent ; l'échec garde de quoi relancer l'école",
    inRollback(async () => {
      const { school, request, page } = await world()
      const publicId = await request()
      const figures = { figures: { activeStudentsCount: 2 } }
      expect(await page(publicId)).toMatchObject({ generation: { status: "pending", ready: null }, report: figures })
      await failGeneration(publicId)
      expect(await page(publicId)).toMatchObject({
        generation: { status: "failed", errorCode: "timeout", retryHref: `/teams/schools/${school.public_id}/pedagogy-reports` },
        report: figures,
      })
    }),
  )

  it(
    "CA-30 : une école qui a perdu son activité n'a plus de chiffres ; l'activité d'une autre école ne compte pas",
    inRollback(async () => {
      const { school, field, page } = await world({ active: false })
      await addActivity(await classroom(await create("schools")))
      const publicId = await pendingGeneration(school.id, "pedagogy_report", { requestedById: field.user.id })
      expect(await page(publicId)).toMatchObject({ schoolName: "Lycée Classique d'Abidjan", report: null })
    }),
  )

  it(
    "404 : un identifiant inconnu, une génération d'un autre type, une école introuvable",
    inRollback(async () => {
      const { school, field, request } = await world()
      expect((await field.get(pageOf("unknown-public"))).status).toBe(404)
      expect((await field.get(pageOf(await pendingGeneration(school.id, "briefing")))).status).toBe(404)
      const publicId = await request()
      expect((await field.get(pageOf(publicId))).status).toBe(200)
      vi.spyOn(SchoolRepository.prototype, "findById").mockResolvedValue(null)
      expect((await field.get(pageOf(publicId))).status).toBe(404)
    }),
  )

  it(
    "admin et field seuls",
    inRollback(async () => {
      const { request } = await world()
      const publicId = await request()
      await expectRights(`GET ${pageOf(publicId)}`, teamOnly(200))
      expect((await (await signInAs("team", { team_role: "content" })).get(pageOf(publicId))).status).toBe(403)
    }),
  )
})
