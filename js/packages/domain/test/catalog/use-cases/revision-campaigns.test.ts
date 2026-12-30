import { beforeEach, describe, expect, it } from "vitest"
import { RevisionCampaignInput } from "../../../src/catalog/dtos/revision-campaign-input.ts"
import { RevisionCampaign } from "../../../src/catalog/entities/revision-campaign.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import type { RevisionCampaignRepositoryPort } from "../../../src/catalog/ports/revision-campaign-repository-port.ts"
import { ChangeRevisionCampaignStatus } from "../../../src/catalog/use-cases/change-revision-campaign-status.ts"
import { CreateRevisionCampaign } from "../../../src/catalog/use-cases/create-revision-campaign.ts"
import { ReplaceRevisionCampaignDestination } from "../../../src/catalog/use-cases/replace-revision-campaign-destination.ts"
import { ResolveRevisionCampaign } from "../../../src/catalog/use-cases/resolve-revision-campaign.ts"
import { UpdateRevisionCampaignPath } from "../../../src/catalog/use-cases/update-revision-campaign-path.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { stub, student, team } from "../../school/fakes.ts"
import { codeOf, NOW, okValue, outcome } from "../fakes.ts"

const INVITE = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv"
const OTHER_INVITE = "https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJiHgFe"
type Fields = Partial<ConstructorParameters<typeof RevisionCampaign>[0]>
const campaign = (fields: Fields = {}) =>
  new RevisionCampaign({
    id: 1,
    publicId: "campagne000001",
    shortPath: "r1",
    status: "draft",
    publishedAt: null,
    essentialId: 2,
    notionName: "Thalès",
    courseName: "Géométrie",
    levelName: "3ème",
    available: true,
    destinationId: "DestinationAB1",
    destinationUrl: INVITE,
    ...fields,
  })

describe("campagnes de révision", () => {
  let current: RevisionCampaign
  let reads: number
  let writes: unknown[]
  const policy = new ManageContentPolicy()
  const clock = fixedClock(NOW)

  beforeEach(() => {
    current = campaign()
    reads = 0
    writes = []
  })

  const campaigns = stub<RevisionCampaignRepositoryPort>({
    find: async ({ publicId }) => {
      reads += 1
      return publicId === current.publicId ? current : null
    },
    findByShortPath: async ({ shortPath }) => {
      reads += 1
      return shortPath === current.shortPath ? current : null
    },
    publishableNotionId: async ({ slug }) => {
      reads += 1
      return slug === "thales" ? 2 : null
    },
    autoShortPaths: async () => ["r1", "r3"],
    create: async (input) => {
      writes.push(input)
      return success(campaign(input))
    },
    updateShortPath: async (input) => {
      writes.push(input)
      return success(campaign(input))
    },
    changeStatus: async (input) => {
      writes.push(input)
      return campaign({ status: input.status })
    },
    addDestination: async (input) => {
      writes.push(input)
      return campaign({ destinationUrl: input.invite })
    },
  })
  type Team = { actor?: Actor; publicId?: string }
  const known = { actor: team("content"), publicId: "campagne000001" }
  const create = (fields: ConstructorParameters<typeof RevisionCampaignInput>[0], actor = team("content")) =>
    new CreateRevisionCampaign({ campaigns, policy, clock }).call({ actor, dto: new RevisionCampaignInput(fields) })
  const change = (status: string, input: Team = {}) =>
    new ChangeRevisionCampaignStatus({ campaigns, policy, clock }).call({ ...known, ...input, status })
  const replace = (whatsappUrl: string | null, input: Team = {}) =>
    new ReplaceRevisionCampaignDestination({ campaigns, policy, clock }).call({ ...known, ...input, whatsappUrl })
  const move = (shortPath: string | null, input: Team = {}) =>
    new UpdateRevisionCampaignPath({ campaigns, policy }).call({ ...known, ...input, shortPath })
  const resolve = (shortPath: string) => new ResolveRevisionCampaign({ campaigns }).call({ shortPath })

  it("un élève est refusé sur chaque geste de l'équipe, avant toute lecture", async () => {
    const actor = student()
    const results = [
      await create({ notion: "thales", whatsappUrl: INVITE }, actor),
      await move("r2", { actor }),
      await change("active", { actor }),
      await replace(INVITE, { actor }),
    ]

    expect(results.map(codeOf)).toEqual(Array(4).fill("forbidden"))
    expect([reads, writes]).toEqual([0, []])
  })

  it("une campagne inconnue est introuvable pour l'équipe", async () => {
    const input = { publicId: "inconnue000000" }
    const results = [await move("r2", input), await change("closed", input), await replace(INVITE, input)]

    expect(results.map(codeOf)).toEqual(Array(3).fill("not_found"))
  })

  it.each(["draft", "archived"])("l'état « %s » n'est pas une transition : erreur de programmation", async (status) => {
    await expect(change(status)).rejects.toThrow(`état inconnu : ${status}`)
  })

  it("renommer un brouillon à sa propre adresse ne change rien ; une adresse publiée ne bouge plus", async () => {
    expect(okValue(await move(" R1 ")).shortPath).toBe("r1")
    current = campaign({ publishedAt: NOW })
    expect(outcome(await move("r2"))).toEqual(["conflict", { short_path: ["published"] }])
    expect(writes).toEqual([])
  })

  it("une adresse mal formée, inconnue, fermée ou sans groupe est introuvable ; ouverte, elle rend la campagne", async () => {
    for (const path of ["pas une adresse !", "r404", "r1"]) expect(codeOf(await resolve(path)), path).toBe("not_found")
    expect(reads, "une adresse mal formée n'est pas cherchée").toBe(2)

    current = campaign({ status: "active", destinationUrl: null })
    expect(codeOf(await resolve("r1"))).toBe("not_found")
    current = campaign({ status: "active", available: false })
    expect(codeOf(await resolve("r1"))).toBe("not_found")
    current = campaign({ status: "active" })
    expect(okValue(await resolve("R1"))).toBe(current)
  })

  it("créer : la notion doit être publiée, l'invitation valide ; sans adresse, la suite rN", async () => {
    expect(outcome(await create({ notion: "inconnue", whatsappUrl: "" }))).toEqual([
      "invalid",
      { whatsapp_url: ["blank"], notion: ["unavailable"] },
    ])
    expect(writes).toEqual([])

    await create({ notion: "thales", whatsappUrl: INVITE })
    expect(writes).toEqual([{ essentialId: 2, shortPath: "r4", invite: INVITE, authorId: 7, at: NOW }])
  })

  it("ouvrir : la première ouverture date la publication, les suivantes la gardent ; une notion dépubliée est refusée", async () => {
    await change("active")
    current = campaign({ publishedAt: new Date("2026-09-01T00:00:00Z") })
    await change("active")
    expect(writes).toEqual([
      { id: 1, status: "active", publishedAt: NOW },
      { id: 1, status: "active", publishedAt: null },
    ])

    current = campaign({ available: false })
    expect(outcome(await change("active"))).toEqual(["conflict", { base: ["unavailable"] }])
    expect(outcome(await change("closed"))).toBe("ok")
  })

  it("changer de groupe : le même ne s'écrit pas, un autre s'ajoute, une saisie qui n'est pas une invitation est refusée", async () => {
    expect(outcome(await replace(INVITE))).toBe("ok")
    expect(writes).toEqual([])
    expect(okValue(await replace(OTHER_INVITE)).destinationUrl).toBe(OTHER_INVITE)
    expect(writes).toEqual([{ id: 1, invite: OTHER_INVITE, authorId: 7, at: NOW }])
    expect(outcome(await replace(" "))).toEqual(["invalid", { whatsapp_url: ["blank"] }])
    expect(outcome(await replace("https://exemple.org/x"))).toEqual(["invalid", { whatsapp_url: ["invalid"] }])
  })
})
