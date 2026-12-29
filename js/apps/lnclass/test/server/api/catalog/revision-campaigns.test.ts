import { readdirSync } from "node:fs"
import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { RevisionShortPath } from "@lnclass/domain/catalog/entities/revision-short-path"
import { beforeAll, describe, expect, it, vi } from "vitest"
import type { PracticeRefused, PracticeReply } from "#contracts/catalog/practice-checks.ts"
import type { RevisionCampaignModel, RevisionPrintModel } from "#contracts/catalog/revision-campaigns.ts"
import groups from "#server/api/catalog/revision-campaign-groups.routes.ts"
import campaigns from "#server/api/catalog/revision-campaigns.routes.ts"
import { open } from "#server/http/guards.ts"
import { railsAction } from "#server/http/rails-routes.ts"
import { collectRoutes, loadRouteFiles } from "#server/http/routes.ts"
import { RevisionSheetQuery } from "#server/infrastructure/catalog/queries/revision-sheet-query.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { RevisionCampaignRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-repository.ts"
import { createCourse, createEssential } from "../../../catalog/queries/support.ts"
import { events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { ANSWER, addDestination, ask, correct, createCampaign, INVITE, NEW_INVITE, openSheet, PHONE } from "./campaign-support.ts"
import { EXPLANATION, practiceNotion, questions } from "./revision-support.ts"

withDatabase()
const niveaux = (router: Parameters<typeof campaigns>[0]) => void router.get("/api/niveaux", open(), (c) => c.json({ niveaux: true }))
beforeAll(() => testApp([campaigns, groups, niveaux]))

const fractions = async (given: { status?: string; course?: string } = {}) =>
  createEssential(await createCourse(given.course ? { status: given.course } : {}), {
    name: "Les fractions",
    ...(given.status && { status: given.status }),
  })
const contacts = () => db().selectFrom("revision_campaign_contacts").select("phone").execute()

describe("l'adresse courte", () => {
  it(
    "à la racine comme sous /r/, montre la notion sans compte ni redirection, jamais gardée en cache",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "revision-fractions" })
      for (const path of ["/api/revision-fractions", "/api/r/revision-fractions"]) {
        const { status, json, headers } = await visitor().get<RevisionCampaignModel>(path)
        expect([status, json.notionName, json.shortPath]).toEqual([200, "Les fractions", "revision-fractions"])
        expect(headers.get("Cache-Control")).toContain("no-store")
        expect(JSON.stringify(json)).not.toMatch(/"(id|essentialId)"/)
      }
    }),
  )

  it(
    "une campagne nommée comme une adresse propre à l'API s'ouvre sous /r/",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "shell" })
      expect((await visitor().get<RevisionCampaignModel>("/api/r/shell")).json.notionName).toBe("Les fractions")
    }),
  )

  it(
    "se lit en minuscules",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "r7" })
      expect((await visitor().get("/api/R7")).status).toBe(200)
    }),
  )

  it(
    "garde les paramètres de la publication sur la visite",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "r1" })
      await visitor().get("/api/r1?src=tiktok&utm_campaign=fractions_3e")
      const [visit, ...others] = await events("visit_landed")
      expect(others).toEqual([])
      expect(visit?.properties).toMatchObject({ source: "tiktok", campaign: "fractions_3e", page: "catalog/revision_campaigns#show" })
    }),
  )

  it(
    "inconnue, elle est introuvable ; une adresse de l'application gagne toujours",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "r1" })
      for (const path of ["/api/r/r999999", "/api/pas-une-campagne", "/api/r1.json"])
        expect((await visitor().get(path)).status, path).toBe(404)
      expect((await visitor().get("/api/niveaux")).json).toEqual({ niveaux: true })
    }),
  )

  it(
    "en préparation, fermée, ou de contenu retiré : introuvable partout, comme une adresse inconnue",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "r1", status: "draft" })
      await createCampaign(await fractions(), { short_path: "r2", status: "closed" })
      await createCampaign(await fractions({ status: "archived" }), { short_path: "r3" })
      await createCampaign(await fractions({ course: "archived" }), { short_path: "r4" })
      const unknown = await visitor().get("/api/pas-une-campagne")
      for (const path of ["r1", "r2", "r3", "r4"]) {
        const root = await visitor().get(`/api/${path}`)
        expect([root.status, root.text], path).toEqual([404, unknown.text])
        for (const address of [`/api/r/${path}`, `/api/r/${path}/groupe?from=sheet`])
          expect((await visitor().get(address)).status, address).toBe(404)
      }
    }),
  )

  it(
    "d'une notion supprimée avec sa leçon : introuvable, mais toujours réservée",
    inRollback(async () => {
      const notion = await fractions()
      const { id } = await createCampaign(notion, { short_path: "r1" })
      await db().deleteFrom("essentials").where("id", "=", notion.id).execute()
      const kept = await db().selectFrom("revision_campaigns").select("essential_id").where("id", "=", id).executeTakeFirst()
      expect(kept?.essential_id).toBeNull()
      expect((await visitor().get("/api/r1")).status).toBe(404)
      await expect(createCampaign(await fractions(), { short_path: "r1" })).rejects.toThrow(/short_path/)
    }),
  )

  it(
    "un élève connecté ouvre la même fiche, sans être mesuré",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "r1" })
      const { status, json } = await (await signInAs("student")).get<RevisionCampaignModel>("/api/r1")
      expect([status, json.notionName, json.revisionAttempt]).toEqual([200, "Les fractions", null])
    }),
  )
})

it(
  "le lien du groupe mène à l'invitation active du moment, jamais gardée en cache",
  inRollback(async () => {
    const campaign = await createCampaign(await fractions(), { short_path: "r1" })
    const first = await visitor().get("/api/r/r1/groupe?from=result")
    expect(first).toMatchObject({ status: 200, json: { redirect: INVITE } })
    expect(first.headers.get("Cache-Control")).toContain("no-store")
    await addDestination(campaign, NEW_INVITE, { id: campaign.author_id })
    expect((await visitor().get("/api/r/r1/groupe?from=print")).json).toEqual({ redirect: NEW_INVITE })
  }),
)

describe("les chemins réservés", () => {
  const first = (path: string): string => path.replace(/^\/api/, "").split("/")[1] ?? ""

  it("couvrent le premier segment de chaque adresse, et chaque dossier public", async () => {
    // `/api/shell` n'existe pas en Rails : la page lit sa fiche sous `/api/r/`, il ne masque donc aucune adresse courte.
    const segments = collectRoutes(await loadRouteFiles())
      .map(({ path }) => first(path))
      .filter((segment) => segment !== "shell")
    const folders = readdirSync(new URL("../../../../../../../public", import.meta.url), { withFileTypes: true })
    const taken = [...segments, ...folders.filter((entry) => entry.isDirectory()).map(({ name }) => name)]
    expect(segments.length).toBeGreaterThan(100)
    expect(new Set(taken.filter((path) => RevisionShortPath.FORMAT.test(path) && !RevisionShortPath.RESERVED.has(path)))).toEqual(new Set())
  })

  it("l'adresse courte est la dernière de l'application", async () => {
    const reads = collectRoutes(await loadRouteFiles()).filter(({ method, path }) => method === "GET" && path.split("/").length === 3)
    expect(reads.at(-1)?.path).toBe("/api/:short_path")
    expect(railsAction("GET", "/r/r1")).toBe("catalog/revision_campaigns#show")
    expect(railsAction("GET", "/r/r1/groupe")).toBe("catalog/revision_campaign_groups#show")
  })

  it.each(["login", "LOGIN", "classroom-codes", "teams", "r"])("%s n'est jamais une adresse courte", (path) => {
    expect(RevisionShortPath.ROUTE.test(path)).toBe(false)
  })
})

describe("s'entraîner sans compte", () => {
  const withPractice = async () => {
    const course = await createCourse()
    const notion = await practiceNotion(course, [questions.numeric])
    return { course, notion, campaign: await createCampaign(notion, { short_path: "r1" }) }
  }
  const changeAnswer = async (notion: { id: number }) => {
    const changed = { ...questions.numeric, answers: [{ content: "5,3", blank: 0 }] }
    const { sheet } = await practiceNotion(await createCourse(), [changed])
    await db()
      .updateTable("essentials")
      .set({ sheet: JSON.stringify(sheet) })
      .where("id", "=", notion.id)
      .execute()
  }
  const expected = (reply: PracticeReply) => reply.check?.questions[0]?.expected

  it(
    "CA-01, CA-03 : la seule notion de la campagne, puis son corrigé après une réponse, sans copie scolaire",
    inRollback(async () => {
      const { course } = await withPractice()
      await practiceNotion(course, [questions.numeric], { name: "Une autre notion" })
      const guest = visitor()
      const page = await guest.get<RevisionCampaignModel>("/api/r1")
      expect(page.json.sheet?.notions).toHaveLength(1)
      expect(page.text).toContain("AN (cm)")
      for (const hidden of ["Une autre notion", EXPLANATION]) expect(page.text).not.toContain(hidden)

      const { status, json, text } = await correct(guest, { digest: (await openSheet(guest)).digest })
      expect([status, json.state, json.check?.questions[0]?.verdicts]).toEqual([200, "checked", ["correct"]])
      expect(text).toContain(EXPLANATION)
      expect(await db().selectFrom("exercise_sessions").select("id").execute()).toEqual([])
    }),
  )

  it(
    "CA-02 : une campagne fermée ne corrige plus la fiche déjà ouverte",
    inRollback(async () => {
      const { campaign } = await withPractice()
      const guest = visitor()
      const { digest } = await openSheet(guest)
      await db().updateTable("revision_campaigns").set({ status: "closed" }).where("id", "=", campaign.id).execute()
      expect((await correct(guest, { digest })).status).toBe(404)
    }),
  )

  it(
    "CA-04 : un entraînement modifié est un conflit, sa solution reste cachée",
    inRollback(async () => {
      const { notion } = await withPractice()
      const guest = visitor()
      const { digest } = await openSheet(guest)
      await changeAnswer(notion)
      const { status, json, text } = await correct(guest, { digest })
      expect([status, json.state, json.check, json.revisionAttempt]).toEqual([409, "changed", null, null])
      expect(text).not.toContain(EXPLANATION)
    }),
  )

  it(
    "CA-05 : la fiche imprimable suit le corrigé et un numéro valable, noté une seule fois",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      expect((await guest.get("/api/r/r1/imprimer")).status).toBe(404)
      expect((await ask(guest)).status).toBe(404)

      await correct(guest, { digest: (await openSheet(guest)).digest })
      expect(await ask(guest, { phone: "07" })).toMatchObject({
        status: 422,
        json: { errors: { phone: ["Saisis un numéro ivoirien valide."] } },
      })
      expect((await guest.get("/api/r/r1/imprimer")).status).toBe(404)
      expect((await ask(guest, { phone: "+225 07 01 02 03 04" })).status).toBe(200)
      expect((await ask(guest)).status).toBe(200)
      expect(await contacts()).toEqual([{ phone: PHONE }])

      const { status, json } = await guest.get<RevisionPrintModel>("/api/r/r1/imprimer")
      expect([status, json.groupUrl]).toEqual([200, "http://localhost/r/r1/groupe?from=print"])
      expect(json.sheet.notions[0]?.practice).toBeNull()
    }),
  )

  it(
    "CA-05 : un corrigé de plus de 30 minutes ne donne plus la fiche",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      await correct(guest, { digest: (await openSheet(guest)).digest })
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31 * 60_000 })
      try {
        expect((await ask(guest)).status).toBe(404)
      } finally {
        vi.useRealTimers()
      }
    }),
  )

  it(
    "CA-12 : le corrigé débloqué se relit après la limite d'essais",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      const { digest } = await openSheet(guest)
      for (let count = 1; count <= 30; count++) expect((await correct(guest, { digest })).status).toBe(200)
      const { status, json, text } = await correct(guest, { digest, answers: {} })
      expect([status, json.state, expected(json)]).toEqual([429, "rate_limited", ["4,8 cm"]])
      expect((json as PracticeRefused).errors.base).toEqual(["Trop de tentatives. Patientez un instant, puis réessayez."])
      expect(text).toContain(EXPLANATION)
    }),
  )

  it(
    "CA-12 : cinq demandes de fiche par heure",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      await correct(guest, { digest: (await openSheet(guest)).digest })
      for (let count = 1; count <= 5; count++) expect((await ask(guest)).status).toBe(200)
      const refused = await ask(guest, { phone: "0701020305" })
      expect([refused.status, refused.json.errors?.phone]).toEqual([429, ["Trop de tentatives. Patientez un instant, puis réessayez."]])
      expect(await contacts()).toEqual([{ phone: PHONE }])
    }),
  )

  it(
    "la limite des demandes ne montre rien à qui n'a pas de corrigé",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      for (let count = 1; count <= 6; count++) expect((await ask(guest)).status).toBe(404)
    }),
  )

  it(
    "un numéro qui n'est pas un texte court est refusé",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      await correct(guest, { digest: (await openSheet(guest)).digest })
      for (const phone of [[PHONE], `${PHONE}${" ".repeat(20)}`]) {
        const { status, json } = await ask(guest, { phone })
        expect([status, json.errors?.phone]).toEqual([422, ["Saisis un numéro ivoirien valide."]])
      }
      expect(await contacts()).toEqual([])
    }),
  )

  it(
    "un entraînement disparu après la lecture de la campagne ne se corrige pas",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      const { digest } = await openSheet(guest)
      const gone = vi.spyOn(EssentialRepository.prototype, "practiceFor").mockResolvedValue(null)
      expect((await correct(guest, { digest })).status).toBe(404)
      gone.mockRestore()
    }),
  )

  it(
    "une fiche retirée après le corrigé ne s'imprime plus et ne se corrige plus",
    inRollback(async () => {
      await withPractice()
      const guest = visitor()
      const { digest } = await openSheet(guest)
      await correct(guest, { digest })
      await ask(guest)
      const gone = vi.spyOn(RevisionSheetQuery.prototype, "call").mockResolvedValue(RevisionSheetQuery.EMPTY)
      expect((await guest.get("/api/r/r1/imprimer")).status).toBe(404)
      expect((await correct(guest, { digest })).status).toBe(404)
      gone.mockRestore()
    }),
  )

  it(
    "un brouillon retiré entre deux lectures n'est pas montré",
    inRollback(async () => {
      const { notion, campaign } = await withPractice()
      const snapshot = await new RevisionCampaignRepository().find({ publicId: campaign.public_id })
      await db().updateTable("essentials").set({ status: "draft", published_at: null }).where("id", "=", notion.id).execute()
      const stale = vi.spyOn(RevisionCampaignRepository.prototype, "findByShortPath").mockResolvedValue(snapshot)
      expect((await visitor().get("/api/r/r1")).status).toBe(404)
      stale.mockRestore()
    }),
  )

  it(
    "une notion sans entraînement ne se corrige pas, même au-delà de la limite",
    inRollback(async () => {
      await createCampaign(await fractions(), { short_path: "r2" })
      const guest = visitor()
      for (let count = 1; count <= 31; count++) expect((await correct(guest, { digest: "x", answers: ANSWER }, "r2")).status).toBe(404)
    }),
  )
})
