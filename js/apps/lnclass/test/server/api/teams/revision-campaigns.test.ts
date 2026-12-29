import { randomUUID } from "node:crypto"
import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { beforeAll, describe, expect, it, vi } from "vitest"
import type { EditRevisionCampaignModel, NewRevisionCampaignModel, RevisionCampaignsModel } from "#contracts/teams/revision-campaigns.ts"
import { t } from "#i18n/server.ts"
import groups from "#server/api/catalog/revision-campaign-groups.routes.ts"
import guest from "#server/api/catalog/revision-campaigns.routes.ts"
import destinations from "#server/api/teams/revision-campaign-destinations.routes.ts"
import campaigns from "#server/api/teams/revision-campaigns.routes.ts"
import { createCourse, createEssential } from "../../../catalog/queries/support.ts"
import { expectRights, type SignedInClient, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { createCampaign, INVITE, NEW_INVITE } from "../catalog/campaign-support.ts"
import { invalid, teamOnly } from "./taxonomy-support.ts"

withDatabase()
beforeAll(() => testApp([campaigns, destinations, groups, guest]))

const LIST = "/api/teams/revision-campaigns"
type Path = `/${string}`
const edit = (publicId: string): string => `/teams/revision-campaigns/${publicId}/edit`
const reason = (field: string, kind: string): string =>
  t(`activemodel.errors.models.dtos/catalog/revision_campaign_input.attributes.${field}.${kind}`)
const refused = (field: string, kind: string) => invalid({ [field]: [reason(field, kind)] })
const saved = (publicId: string, message: string) => ({
  status: 200,
  json: { redirect: edit(publicId), flash: { kind: "notice", message: t(message) } },
})

let member: SignedInClient
let essential: Awaited<ReturnType<typeof createEssential>>
const inTeam = (scenario: () => Promise<void>) =>
  inRollback(async () => {
    member = await signInAs("team", { team_role: "content" })
    essential = await createEssential(await createCourse(), { name: "Les fractions" })
    await scenario()
  })
const prepare = (given: object = {}) => member.post(LIST, { notion: essential.slug, short_path: "", whatsapp_url: INVITE, ...given })
const rename = (id: string, short_path: string) => member.patch(`${LIST}/${id}`, { short_path })
const replaceGroup = (id: string, whatsapp_url: string) => member.patch(`${LIST}/${id}/whatsapp`, { whatsapp_url })
const stored = () => db().selectFrom("revision_campaigns").selectAll().orderBy("id").execute()
const kept = (id: number) => db().selectFrom("revision_campaigns").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const invites = async (id: number) => {
  const rows = await db()
    .selectFrom("revision_campaign_destinations")
    .select("url")
    .where("revision_campaign_id", "=", id)
    .orderBy("id")
    .execute()
  return rows.map(({ url }) => url)
}
const withdraw = (id: number) =>
  db().updateTable("essentials").set({ status: "archived", archived_at: new Date() }).where("id", "=", id).execute()

it(
  "CA-11 : hors de l'équipe, chaque adresse est refusée",
  inRollback(async () => {
    const notion = await createEssential(await createCourse())
    const campaign = await createCampaign(notion)
    const draft = await createCampaign(notion, { status: "draft" })
    const [open, prepared]: [Path, Path] = [`${LIST}/${campaign.public_id}`, `${LIST}/${draft.public_id}`]
    await expectRights(`GET ${LIST}`, teamOnly(200))
    await expectRights(`GET ${LIST}/new`, teamOnly(200))
    await expectRights(`POST ${LIST}`, teamOnly(200), {
      body: { notion: notion.slug, short_path: "", whatsapp_url: INVITE },
    })
    await expectRights(`GET ${open}/edit`, teamOnly(200))
    await expectRights(`PATCH ${prepared}`, teamOnly(200), { body: { short_path: "pris" } })
    await expectRights(`PATCH ${open}/close`, teamOnly(200))
    await expectRights(`PATCH ${prepared}/publish`, teamOnly(200))
    await expectRights(`PATCH ${open}/whatsapp`, teamOnly(200), { body: { whatsapp_url: NEW_INVITE } })
    expect((await stored()).map(({ status }) => status)).toEqual(["active", "draft"])
    expect(await invites(campaign.id)).toEqual([INVITE])
  }),
)

describe("la liste et la création", () => {
  it(
    "la liste montre l'adresse courte, la notion et l'état, la plus récente d'abord",
    inTeam(async () => {
      expect((await member.get<RevisionCampaignsModel>(LIST)).json).toEqual({ host: "localhost", campaigns: [] })
      const first = await createCampaign(essential, { short_path: "r1" })
      const second = await createCampaign(essential, { short_path: "r2", status: "draft" })
      const { json, text } = await member.get<RevisionCampaignsModel>(LIST)
      expect(json.campaigns.map(({ publicId, shortPath, status, notionName }) => [publicId, shortPath, status, notionName])).toEqual([
        [second.public_id, "r2", "draft", "Les fractions"],
        [first.public_id, "r1", "active", "Les fractions"],
      ])
      expect(text).not.toMatch(/"(id|essentialId|authorId)"/)
    }),
  )

  it(
    "la création propose l'adresse automatique suivante et les seules notions publiées",
    inTeam(async () => {
      await createCampaign(essential, { short_path: "r1" })
      const draft = await createEssential(await createCourse(), { name: "Brouillon", status: "draft" })
      const { json } = await member.get<NewRevisionCampaignModel>(`${LIST}/new`)
      const options = json.notionGroups.flatMap((group) => group.options)
      expect(json.nextShortPath).toBe("r2")
      expect(options).toContainEqual(["Les fractions", essential.slug])
      expect(options.map(([, slug]) => slug)).not.toContain(draft.slug)
    }),
  )

  it(
    "CA-07 : sans adresse, la campagne est préparée au prochain rN",
    inTeam(async () => {
      await createCampaign(await createEssential(await createCourse()), { short_path: "r4" })
      const reply = await prepare()
      const campaign = (await stored()).at(-1)
      expect(reply).toMatchObject(saved(campaign?.public_id ?? "", "teams.revision_campaigns.create.done"))
      expect(campaign).toMatchObject({
        essential_id: essential.id,
        short_path: "r5",
        status: "draft",
        published_at: null,
        author_id: member.user.id,
      })
      expect(await invites(campaign?.id ?? 0)).toEqual([INVITE])
    }),
  )

  it(
    "CA-07 : une adresse libre est mise en minuscules et gardée",
    inTeam(async () => {
      await prepare({ short_path: " Revision-Fractions " })
      expect((await stored()).map(({ short_path }) => short_path)).toEqual(["revision-fractions"])
    }),
  )

  it(
    "CA-07 : une adresse prise ou réservée est refusée, avec sa raison",
    inTeam(async () => {
      await createCampaign(essential, { short_path: "revision-fractions", status: "closed" })
      expect(await prepare({ short_path: "revision-fractions" })).toMatchObject(refused("short_path", "taken"))
      expect(await prepare({ short_path: "login" })).toMatchObject(refused("short_path", "reserved"))
      expect(await stored()).toHaveLength(1)
    }),
  )

  it(
    "une notion non publiée ou inconnue, une invitation mal formée ou absente sont refusées",
    inTeam(async () => {
      const draft = await createEssential(await createCourse(), { status: "draft" })
      for (const notion of [draft.slug, "inconnue"]) expect(await prepare({ notion })).toMatchObject(refused("notion", "unavailable"))
      const evil = "https://evil.example/chat.whatsapp.com/x"
      expect(await prepare({ whatsapp_url: evil })).toMatchObject(refused("whatsapp_url", "invalid"))
      expect(await prepare({ whatsapp_url: "" })).toMatchObject(refused("whatsapp_url", "blank"))
      expect(await stored()).toEqual([])
    }),
  )
})

describe("l'adresse et la publication", () => {
  it(
    "publier ouvre la campagne et fige son adresse ; la fermer la lui garde",
    inTeam(async () => {
      const { id, public_id } = await createCampaign(essential, { short_path: "r1", status: "draft" })
      expect(await rename(public_id, "revision-fractions")).toMatchObject(saved(public_id, "teams.revision_campaigns.update.done"))
      expect((await kept(id)).short_path).toBe("revision-fractions")

      const first = new Date("2026-12-01T09:00:00Z")
      const publish = () => member.patch(`${LIST}/${public_id}/publish`)
      vi.useFakeTimers({ toFake: ["Date"], now: first })
      try {
        expect(await publish()).toMatchObject(saved(public_id, "teams.revision_campaigns.publish.done"))
      } finally {
        vi.useRealTimers()
      }
      expect(await kept(id)).toMatchObject({ status: "active", published_at: first })

      const page = (await member.get<EditRevisionCampaignModel>(`${LIST}/${public_id}/edit`)).json
      expect(page).toMatchObject({ isPathEditable: false, url: "http://localhost/revision-fractions", host: "localhost" })

      const frozen = await rename(public_id, "autre")
      expect(frozen).toMatchObject({ status: 422, json: { errors: { short_path: [reason("short_path", "published")] }, refresh: true } })
      expect((await kept(id)).short_path).toBe("revision-fractions")

      expect(await member.patch(`${LIST}/${public_id}/close`)).toMatchObject(saved(public_id, "teams.revision_campaigns.close.done"))
      expect((await kept(id)).status).toBe("closed")
      await publish()
      expect(await kept(id)).toMatchObject({ status: "active", published_at: first })
    }),
  )

  it(
    "CA-07 : renommer vers une adresse prise ou réservée est refusé",
    inTeam(async () => {
      const other = await createCampaign(essential, { short_path: "revision-fractions" })
      const { id, public_id } = await createCampaign(essential, { short_path: "r1", status: "draft" })
      expect(await rename(public_id, "Revision-Fractions")).toMatchObject(refused("short_path", "taken"))
      expect(await rename(public_id, "teams")).toMatchObject(refused("short_path", "reserved"))
      expect([(await kept(id)).short_path, (await kept(other.id)).short_path]).toEqual(["r1", "revision-fractions"])
    }),
  )

  it(
    "renvoyer la même adresse garde le brouillon tel quel",
    inTeam(async () => {
      const { id, public_id } = await createCampaign(essential, { short_path: "r21", status: "draft" })
      expect(await rename(public_id, " R21 ")).toMatchObject(saved(public_id, "teams.revision_campaigns.update.done"))
      expect((await kept(id)).short_path).toBe("r21")
    }),
  )

  it.each(["closed", "draft"] as const)("une campagne %s dont la notion est retirée ne se publie pas", (status) =>
    inTeam(async () => {
      const { id, public_id } = await createCampaign(essential, { status })
      await withdraw(essential.id)
      expect((await member.patch(`${LIST}/${public_id}/publish`)).json).toEqual({
        redirect: edit(public_id),
        flash: { kind: "alert", message: t("teams.revision_campaigns.publish.unavailable") },
      })
      expect((await kept(id)).status).toBe(status)
    })(),
  )
})

it(
  "CA-06, CA-08 : remplacer l'invitation vaut dès le clic suivant ; une invitation mal formée garde le groupe",
  inTeam(async () => {
    const { id, public_id } = await createCampaign(essential, { short_path: "r1" })
    const group = async () => (await visitor().get("/api/r/r1/groupe")).json
    expect((await member.get<EditRevisionCampaignModel>(`${LIST}/${public_id}/edit`)).json.destinationUrl).toBe(INVITE)

    expect(await replaceGroup(public_id, "http://chat.whatsapp.com/abc")).toMatchObject(refused("whatsapp_url", "invalid"))
    expect(await group()).toEqual({ redirect: INVITE })

    expect(await replaceGroup(public_id, NEW_INVITE)).toMatchObject(saved(public_id, "teams.revision_campaign_destinations.update.done"))
    expect(await invites(id)).toEqual([INVITE, NEW_INVITE])
    expect(await group()).toEqual({ redirect: NEW_INVITE })

    await replaceGroup(public_id, NEW_INVITE)
    expect(await invites(id)).toHaveLength(2)
    expect(await replaceGroup(public_id, " ")).toMatchObject(refused("whatsapp_url", "blank"))
    expect((await visitor().get("/api/r1")).json).toMatchObject({ notionName: "Les fractions" })
  }),
)

it(
  "un brouillon garde son groupe quand l'invitation est refusée ; Rails y répond 500, faute d'une vue",
  inTeam(async () => {
    const { id, public_id } = await createCampaign(essential, { status: "draft" })
    expect(await replaceGroup(public_id, "http://chat.whatsapp.com/abc")).toMatchObject(refused("whatsapp_url", "invalid"))
    expect(await replaceGroup(public_id, " ")).toMatchObject(refused("whatsapp_url", "blank"))
    expect(await invites(id)).toEqual([INVITE])
  }),
)

it(
  "une campagne inconnue est introuvable pour chaque geste",
  inTeam(async () => {
    for (const id of [randomUUID(), "pas-un-identifiant"]) {
      const path = `${LIST}/${id}`
      const replies = [
        await member.get(`${path}/edit`),
        await rename(id, "r100"),
        await member.patch(`${path}/publish`),
        await member.patch(`${path}/close`),
        await replaceGroup(id, NEW_INVITE),
      ]
      expect(replies.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404])
    }
  }),
)
