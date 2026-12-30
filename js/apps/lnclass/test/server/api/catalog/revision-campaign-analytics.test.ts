import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { RevisionCampaignModel } from "#contracts/catalog/revision-campaigns.ts"
import groups from "#server/api/catalog/revision-campaign-groups.routes.ts"
import campaigns from "#server/api/catalog/revision-campaigns.routes.ts"
import type { Pages } from "#server/http/pages.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { createCourse, createEssential, revisionSheet } from "../../../catalog/queries/support.ts"
import { events, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { addDestination, ask, correct, createCampaign, NEW_INVITE, openSheet, PHONE } from "./campaign-support.ts"
import { EXPLANATION, practiceNotion, questions, type Raw, rawPractice } from "./revision-support.ts"

withDatabase()
const MINUTE = 60_000
const PREFETCH = { headers: { "Sec-Purpose": "prefetch" } }
const ROBOT = { headers: { "User-Agent": "Googlebot/2.1" } }
/** Le rendu d'une page : il appelle l'API de son écran, comme le chargeur de l'adresse. */
const render: Pages = async (request, { apiFetch }) => {
  const { pathname, search } = new URL(request.url)
  const { status, headers } = await apiFetch(`/api${pathname}${search}`)
  const cookies = headers.getSetCookie().map((cookie) => ["Set-Cookie", cookie] as [string, string])
  return new Response("<p></p>", { status, headers: [["Content-Type", "text/html"], ...cookies] })
}
beforeEach(() => testApp([campaigns, groups], { pages: render }))
afterEach(() => void vi.useRealTimers())
const travel = (duration: number): void => void vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + duration })

const all = () => db().selectFrom("analytics_events").selectAll().orderBy("id").execute()
const names = async () => (await all()).map(({ name }) => name).filter((name) => name !== "visit_landed")
const property = async (name: string, key: string) =>
  (await events(name)).map(({ properties }) => (properties as Record<string, unknown>)[key])
const group = (client: ReturnType<typeof visitor>, from?: string) => client.get(`/api/r/r1/groupe${from ? `?from=${from}` : ""}`)
const print = (client: ReturnType<typeof visitor>, options?: Parameters<typeof client.get>[1]) => client.get("/api/r/r1/imprimer", options)
const given = async (...asked: Raw[]) => {
  const notion = await practiceNotion(await createCourse(), asked.length > 0 ? asked : [questions.numeric])
  return { notion, campaign: await createCampaign(notion, { short_path: "r1" }) }
}

describe("le parcours mesuré", () => {
  it(
    "compte une arrivée, et une seule fois les envois et les impressions répétés",
    inRollback(async () => {
      const { campaign } = await given()
      const guest = visitor()
      const { digest, attempt } = await openSheet(guest, "r1", "?src=tiktok&utm_campaign=fractions&utm_content=video-1")
      expect((await guest.post("/api/r/r1/commencer", { revision_attempt: attempt })).status).toBe(204)
      expect(await events("notion_practice_started")).toHaveLength(1)
      for (let count = 0; count < 2; count++) expect((await correct(guest, { digest, revision_attempt: attempt })).status).toBe(200)
      for (let count = 0; count < 2; count++) {
        await ask(guest)
        expect((await print(guest)).status).toBe(200)
      }
      expect((await group(guest, "result")).status).toBe(200)

      const facts = await all()
      expect(facts.map(({ name }) => name).sort()).toEqual([
        "notion_practice_completed",
        "notion_practice_started",
        "revision_contact_submitted",
        "revision_pdf_requested",
        "revision_sheet_opened",
        "visit_landed",
        "whatsapp_group_clicked",
      ])
      expect(new Set(facts.map(({ visitor_id }) => visitor_id)).size).toBe(1)
      for (const { name, properties } of facts)
        expect(properties, name).toMatchObject({
          source: "tiktok",
          campaign: "fractions",
          publication: "video-1",
          campaign_id: campaign.public_id,
          notion_id: campaign.essential_id,
        })
      expect(await property("whatsapp_group_clicked", "placement")).toEqual(["result"])
      expect(await property("whatsapp_group_clicked", "destination_id")).toEqual([campaign.destination.public_id])
      expect(JSON.stringify(facts)).not.toContain(PHONE)
    }),
  )

  it.each(["/r1", "/r/r1"])("%s rendu par le serveur ne compte qu'une visite, avec son parcours", (path) =>
    inRollback(async () => {
      await given()
      const guest = visitor()
      for (let count = 0; count < 2; count++) expect((await guest.get(`${path}?src=tiktok`)).status).toBe(200)
      const visits = await events("visit_landed")
      expect(visits).toHaveLength(1)
      expect(visits[0]?.dedup_key).toMatch(/^visit:r:[\da-f]{32}$/)
      expect(await events("revision_sheet_opened")).toHaveLength(1)
      const { digest } = await openSheet(guest)
      await correct(guest, { digest })
      await ask(guest)
      expect((await guest.get("/r/r1/imprimer")).status).toBe(200)
      expect(await events("visit_landed")).toHaveLength(1)
      expect(await events("revision_pdf_requested")).toHaveLength(1)
    })(),
  )

  it(
    "au-delà de 60 visites par minute, la fiche s'ouvre sans parcours",
    inRollback(async () => {
      await given()
      for (let count = 1; count <= 60; count++) await visitor().get("/api/r1")
      expect(await openSheet(visitor())).toMatchObject({ status: 200, attempt: null })
      expect(await events("revision_sheet_opened")).toHaveLength(60)
    }),
  )

  it(
    "la demande d'un onglet plus ancien et son impression gardent la source de cet onglet",
    inRollback(async () => {
      await given()
      const guest = visitor()
      const { digest, attempt } = await openSheet(guest, "r1", "?src=tiktok")
      await openSheet(guest, "r1", "?src=facebook")
      const { json } = await correct(guest, { digest, revision_attempt: attempt })
      await ask(guest, { revision_contact: json.revisionContact })
      expect((await print(guest)).status).toBe(200)
      for (const name of ["notion_practice_completed", "revision_contact_submitted", "revision_pdf_requested"])
        expect(await property(name, "source"), name).toEqual(["tiktok"])
    }),
  )

  it.each(["Sec-Purpose", "X-Sec-Purpose", "Purpose"])("une page préchargée (%s) n'ouvre pas de parcours", (header) =>
    inRollback(async () => {
      await given()
      const guest = visitor()
      expect(await openSheet(guest, "r1", "", { headers: { [header]: "prefetch" } })).toMatchObject({ status: 200, attempt: null })
      expect(guest.cookies.has("lnc_origin")).toBe(false)
      expect(await all()).toEqual([])
    })(),
  )

  it(
    "une fiche imprimable préchargée n'est pas comptée",
    inRollback(async () => {
      await given()
      const guest = visitor()
      await correct(guest, { digest: (await openSheet(guest)).digest })
      await ask(guest)
      expect((await print(guest, PREFETCH)).status).toBe(200)
      expect(await events("revision_pdf_requested")).toEqual([])
    }),
  )

  it.each([undefined, "ailleurs"])("un clic depuis « %s » est d'emplacement inconnu", (from) =>
    inRollback(async () => {
      await given()
      const guest = visitor()
      await openSheet(guest)
      await group(guest, from)
      expect(await property("whatsapp_group_clicked", "placement")).toEqual(["unknown"])
    })(),
  )

  it(
    "deux heures plus tard, un clic ouvre un nouveau parcours",
    inRollback(async () => {
      await given()
      const guest = visitor()
      await openSheet(guest, "r1", "?src=tiktok")
      travel(120 * MINUTE)
      await group(guest, "sheet")
      expect(await property("whatsapp_group_clicked", "source")).toEqual(["direct"])
    }),
  )

  it(
    "un retour après la fenêtre de visite est un autre parcours",
    inRollback(async () => {
      await given()
      const guest = visitor()
      await openSheet(guest)
      travel(90 * MINUTE)
      await openSheet(guest)
      expect(new Set(await property("revision_sheet_opened", "journey_id")).size).toBe(2)
    }),
  )

  it(
    "un essai corrigé en ouvre un autre ; chaque groupe a ses clics",
    inRollback(async () => {
      const { campaign } = await given()
      const guest = visitor()
      const opened = await openSheet(guest)
      let { attempt } = opened
      for (let count = 0; count < 2; count++)
        attempt = (await correct(guest, { digest: opened.digest, revision_attempt: attempt })).json.revisionAttempt ?? null
      expect(await events("notion_practice_completed")).toHaveLength(2)

      await group(guest, "sheet")
      const { public_id } = await addDestination(campaign, NEW_INVITE, { id: campaign.author_id })
      expect((await group(guest, "sheet")).json).toEqual({ redirect: NEW_INVITE })
      expect(await property("whatsapp_group_clicked", "placement")).toEqual(["sheet", "sheet"])
      expect(await property("whatsapp_group_clicked", "destination_id")).toEqual([campaign.destination.public_id, public_id])
    }),
  )

  it(
    "une réponse rédigée suffit à terminer un essai, une réponse vide non",
    inRollback(async () => {
      await given(questions.written)
      const guest = visitor()
      const { digest, attempt } = await openSheet(guest)
      await correct(guest, { digest, revision_attempt: attempt, answers: { "0": { text: " " } } })
      expect(await names()).toEqual(["revision_sheet_opened"])
      await correct(guest, { digest, revision_attempt: attempt, answers: { "0": { text: "Les termes restent additionnés." } } })
      expect(await names()).toEqual(["revision_sheet_opened", "notion_practice_started", "notion_practice_completed"])
    }),
  )
})

describe("sans mesure", () => {
  it(
    "un début d'un autre visiteur, d'une autre campagne, illisible ou sans jeton est accepté sans être compté",
    inRollback(async () => {
      const { notion } = await given()
      await createCampaign(notion, { short_path: "r2" })
      const guest = visitor()
      const { attempt } = await openSheet(guest)
      const begin = (client: typeof guest, path: string, body: object = {}) => client.post(`/api/r/${path}/commencer`, body)
      const replies = [
        await begin(visitor(), "r1", { revision_attempt: attempt }),
        await begin(guest, "r2", { revision_attempt: attempt }),
        await begin(guest, "r1", { revision_attempt: "expired" }),
        await begin(guest, "r1"),
      ]
      expect(replies.map(({ status }) => status)).toEqual([204, 204, 204, 204])
      travel(61 * MINUTE)
      await begin(guest, "r1", { revision_attempt: attempt })
      expect(await events("notion_practice_started")).toEqual([])
    }),
  )

  it(
    "au-delà de 60 débuts par minute : 429",
    inRollback(async () => {
      await given()
      const guest = visitor()
      for (let count = 1; count <= 60; count++) expect((await guest.post("/api/r/r1/commencer")).status).toBe(204)
      expect((await guest.post("/api/r/r1/commencer")).status).toBe(429)
    }),
  )

  it(
    "sans cookie d'origine, la fiche imprimable reste donnée",
    inRollback(async () => {
      await given()
      const guest = visitor()
      await correct(guest, { digest: (await openSheet(guest)).digest })
      guest.cookies.delete("lnc_origin")
      expect((await ask(guest)).status).toBe(200)
      expect(await events("revision_contact_submitted")).toEqual([])
    }),
  )

  it.each([
    ["page préchargée", PREFETCH, undefined],
    ["robot", ROBOT, ROBOT],
  ])("%s : lire, corriger, demander et imprimer ne laissent aucune mesure", (_title, first, then) =>
    inRollback(async () => {
      await given()
      const guest = visitor()
      const { digest } = await openSheet(guest, "r1", "", first)
      await correct(guest, { digest })
      await ask(guest, {}, then)
      expect((await print(guest, then)).status).toBe(200)
      expect(await all()).toEqual([])
    })(),
  )

  it(
    "une fiche retirée après la demande ne s'imprime pas",
    inRollback(async () => {
      const { notion } = await given()
      const guest = visitor()
      await correct(guest, { digest: (await openSheet(guest)).digest })
      await ask(guest)
      await db().updateTable("essentials").set({ sheet: "{}" }).where("id", "=", notion.id).execute()
      expect((await print(guest)).status).toBe(404)
    }),
  )

  it(
    "un jeton falsifié, d'une autre campagne ou orphelin n'est pas compté",
    inRollback(async () => {
      await given()
      await createCampaign(await practiceNotion(await createCourse(), [questions.numeric]), { short_path: "r2" })
      const guest = visitor()
      const { digest, attempt } = await openSheet(guest)
      await correct(guest, { digest, revision_attempt: "falsifie" })
      await correct(guest, { digest, revision_attempt: (await openSheet(guest, "r2")).attempt })
      guest.cookies.delete("lnc_origin")
      const { status, json } = await correct(guest, { digest, revision_attempt: attempt })
      expect([status, json.revisionAttempt, json.revisionContact]).toEqual([200, null, null])
      expect((await ask(guest)).status).toBe(200)
      expect(new Set(await names())).toEqual(new Set(["revision_sheet_opened"]))
    }),
  )
})

describe("au-delà de la limite d'essais", () => {
  it(
    "sans corrigé précédent, l'essai est gardé et rien n'est montré",
    inRollback(async () => {
      await given()
      const guest = visitor()
      const { attempt } = await openSheet(guest)
      for (let count = 1; count <= 30; count++) expect((await correct(guest, { digest: "ancienne" })).status).toBe(409)
      const { status, json } = await correct(guest, { digest: "ancienne", revision_attempt: attempt })
      expect([status, json.check, json.revisionAttempt, json.revisionContact]).toEqual([429, null, attempt, null])
    }),
  )

  it(
    "le corrigé se relit avec sa demande de fiche, et disparaît quand l'entraînement change",
    inRollback(async () => {
      const { notion } = await given()
      const guest = visitor()
      const { digest, attempt } = await openSheet(guest)
      const body = { digest, revision_attempt: attempt }
      await correct(guest, body)
      for (let count = 1; count <= 29; count++) await correct(guest, { digest: "ancienne" })
      const limited = await correct(guest, body)
      expect(limited.status).toBe(429)
      expect(limited.json.revisionContact).toEqual(expect.any(String))
      expect((await ask(guest, { revision_contact: limited.json.revisionContact, phone: "" })).status).toBe(422)

      const changed = { ...questions.numeric, answers: [{ content: "5,3", blank: 0 }] }
      const sheet = JSON.stringify(revisionSheet({ practice: rawPractice(changed) }))
      await db().updateTable("essentials").set({ sheet }).where("id", "=", notion.id).execute()
      const { status, text, json } = await correct(guest, body)
      expect([status, json.check, json.revisionContact]).toEqual([429, null, null])
      expect(text).not.toContain(EXPLANATION)

      const gone = vi.spyOn(EssentialRepository.prototype, "practiceFor").mockResolvedValue(null)
      expect((await correct(guest, body)).status).toBe(404)
      gone.mockRestore()
    }),
  )

  it(
    "trop de demandes de fiche : introuvable sans corrigé, 429 avec",
    inRollback(async () => {
      await given()
      const guest = visitor()
      const { digest, attempt } = await openSheet(guest)
      const { json } = await correct(guest, { digest, revision_attempt: attempt })
      for (let count = 1; count <= 5; count++) await ask(guest)
      expect((await ask(guest, { phone: ["x"], revision_contact: json.revisionContact })).status).toBe(429)
      expect((await ask(visitor())).status).toBe(404)
    }),
  )
})

it(
  "une notion sans entraînement se lit, avec son jeton",
  inRollback(async () => {
    await createCampaign(await createEssential(await createCourse(), { sheet: revisionSheet() }), { short_path: "r1" })
    const { json } = await visitor().get<RevisionCampaignModel>("/api/r1")
    expect([json.sheet?.notions[0]?.practice, json.revisionAttempt]).toEqual([null, expect.any(String)])
  }),
)
