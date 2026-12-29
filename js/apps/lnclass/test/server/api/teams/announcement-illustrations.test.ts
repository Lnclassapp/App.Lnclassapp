import { db } from "@lnclass/db"
import { Illustration } from "@lnclass/domain/communication/entities/illustration"
import { Message } from "@lnclass/domain/communication/entities/message"
import { beforeAll, expect } from "vitest"
import type { AnnouncementIllustrationsModel, EditAnnouncementIllustrationModel } from "#contracts/teams/announcement-illustrations.ts"
import retirements from "#server/api/teams/announcement-illustration-retirements.routes.ts"
import illustrations from "#server/api/teams/announcement-illustrations.routes.ts"
import { IllustrationRepository } from "#server/infrastructure/communication/repositories/illustration-repository.ts"
import { expectRights, signInAs, testApp, upload, withDatabase } from "../../../support/index.ts"
import * as s from "../communication/support.ts"

const PATH = "/teams/announcement-illustrations"
const API = `/api${PATH}` as const
withDatabase()
beforeAll(() => void testApp([illustrations, retirements]))

async function setting() {
  const fatou = await signInAs("team", { team_role: "content" })
  type File = Uint8Array | string | null
  const add = (name = "Bus scolaire", bytes: File = s.fixture("illustrations/inkscape_bus.svg")) =>
    fatou.post(API, upload({ name }, bytes === null ? {} : { file: { bytes, name: "dessin.svg", type: "image/svg+xml" } }))
  return { fatou, add, bus: () => s.illustration("Bus scolaire", fatou.user) }
}
const rows = () => db().selectFrom("message_illustrations").selectAll().orderBy("id").execute()
const back = (message: string) => ({ status: 200, json: { redirect: PATH, flash: { kind: "notice", message } } })
const refused = (field: string, message: string) => ({ status: 422, json: { errors: { [field]: [message] } } })

s.check("AV-11 — réservé à l'équipe : chaque page et chaque geste ; rien ne change", async () => {
  const { bus } = await setting()
  const { public_id } = await bus()
  const others = { visitor: 401, student: 403, teacher: 403, school_admin: 403 }
  const body = { name: "Car" }
  await expectRights(`GET ${API}`, { ...others, team: 200 })
  await expectRights(`POST ${API}`, others, { body })
  await expectRights(`GET ${API}/${public_id}/edit`, { ...others, team: 200 })
  await expectRights(`PATCH ${API}/${public_id}`, others, { body })
  await expectRights(`POST ${API}/${public_id}/retirement`, others)
  expect(await rows()).toMatchObject([{ name: "Bus scolaire", retired_at: null }])
})

s.check("la bibliothèque : chaque dessin, son nom, sa date, retiré ou non ; vide sans dessin de l'équipe", async () => {
  const { fatou } = await setting()
  const library = async () => (await fatou.get<AnnouncementIllustrationsModel>(API)).json.illustrations
  expect(await library()).toEqual([])
  const added = new Date("2026-10-05T09:00:00Z")
  const bus = await s.illustration("Bus scolaire", fatou.user, { created_at: added })
  await s.illustration("Cantine", fatou.user, { created_at: new Date("2026-11-01T08:00:00Z"), retired_at: new Date() })
  const found = await library()
  expect(found).toHaveLength(2)
  expect(found.find(({ name }) => name === "Cantine")).toMatchObject({ retired: true, addedAt: "2026-11-01T08:00:00.000Z" })
  expect(found.find(({ name }) => name === "Bus scolaire")).toEqual({
    publicId: bus.public_id,
    name: "Bus scolaire",
    viewBox: "0 0 64 64",
    shapes: [expect.objectContaining({ name: "rect" })],
    addedAt: added.toISOString(),
    retired: false,
  })
})

s.check("AV-08, AV-09 — un dessin ajouté est reconstruit : rien du fichier d'origine ne reste", async () => {
  const { fatou, add } = await setting()
  expect(await add()).toMatchObject(back("Illustration ajoutée."))
  const [stored, ...others] = await rows()
  expect(others).toEqual([])
  expect(stored).toMatchObject({ name: "Bus scolaire", view_box: "0 0 64 64", created_by_id: fatou.user.id, retired_at: null })
  const [available] = await new IllustrationRepository().available()
  expect(available?.publicId).toBe(stored?.public_id)
  expect(available?.shapes.length).toBeGreaterThan(0)
  expect(available?.shapes.every((shape) => Illustration.isValidShape(shape, { depth: 1 }))).toBe(true)
  expect(JSON.stringify(stored?.shapes)).not.toMatch(/inkscape|sodipodi|metadata|style|#1a1a1a|ÉCOLE/i)
  const served = (await fatou.get<AnnouncementIllustrationsModel>(API)).json.illustrations[0]
  expect(served?.shapes).toEqual(available?.shapes)
})

const REASONS = {
  unsafe: "Ce dessin n'est pas accepté : il contient autre chose que des formes.",
  not_svg: "Ce fichier n'est pas un dessin SVG.",
  empty: "Ce dessin est vide.",
  heavy: "Ce fichier est trop lourd (50 Ko au plus).",
}
const TRAPS: Record<keyof typeof REASONS, string[]> = {
  unsafe: [
    ...["script", "onload", "foreign_object", "href", "xlink_href", "url_value", "doctype", "billion_laughs", "xxe"],
    ...["entity_reference", "style_element", "use", "image", "too_many_shapes"],
  ],
  not_svg: ["not_svg_root", "utf7"],
  empty: ["empty_inkscape", "no_view_box"],
  heavy: ["too_heavy"],
}

s.check("AV-09 — un SVG piégé, ou une image PNG, est refusé avec sa raison ; rien n'est enregistré", async () => {
  const { add } = await setting()
  for (const [reason, files] of Object.entries(TRAPS))
    for (const file of files)
      expect(await add("Bus scolaire", s.fixture(`illustrations/${file}.svg`)), file).toMatchObject(
        refused("file", REASONS[reason as keyof typeof REASONS]),
      )
  expect(await add("Bus scolaire", s.fixture("photos/photo.png"))).toMatchObject(refused("file", REASONS.not_svg))
  expect(await rows()).toEqual([])
})

s.check("50 illustrations actives au plus : la 51ᵉ est refusée ; une retirée ne compte pas", async () => {
  const { fatou, add } = await setting()
  for (let index = 0; index < 49; index += 1) await s.illustration(`Dessin ${index}`, fatou.user)
  await s.illustration("Cantine", fatou.user, { retired_at: new Date() })
  expect(await add()).toMatchObject(back("Illustration ajoutée."))
  expect(await add("Car scolaire")).toMatchObject(
    refused("file", "La bibliothèque compte déjà 50 illustrations : retirez-en une avant d'en ajouter."),
  )
  expect(await rows()).toHaveLength(51)
})

s.check("sans fichier, ou un texte à sa place ; sans nom ; sans rien : requête mal formée", async () => {
  const { fatou, add } = await setting()
  const missing = refused("file", "Choisissez un dessin SVG.")
  expect(await add("Bus scolaire", null)).toMatchObject(missing)
  expect(await fatou.post(API, upload({ name: "Bus scolaire", file: "pas un fichier" }))).toMatchObject(missing)
  expect(await add(" ")).toMatchObject(refused("name", "Saisissez un nom."))
  expect((await fatou.post(API, {})).status).toBe(400)
  expect(await rows()).toEqual([])
})

s.check("renommer : le nom actuel et son dessin, puis le nouveau nom ; un nom vide est refusé", async () => {
  const { fatou, bus } = await setting()
  const { public_id } = await bus()
  const model = (await fatou.get<EditAnnouncementIllustrationModel>(`${API}/${public_id}/edit`)).json
  expect(model).toEqual({ publicId: public_id, name: "Bus scolaire", viewBox: "0 0 64 64", shapes: [expect.anything()] })
  const rename = (body: object) => fatou.patch(`${API}/${public_id}`, body)
  expect(await rename({ name: "Car scolaire" })).toMatchObject(back("Illustration renommée."))
  expect(await rename({ name: "" })).toMatchObject(refused("name", "Saisissez un nom."))
  expect((await rename({})).status).toBe(400)
  expect(await rows()).toMatchObject([{ name: "Car scolaire" }])
})

s.check("AV-10 — retirée, elle sort du choix ; l'annonce qui la porte la garde", async () => {
  const { fatou, bus } = await setting()
  const { id, public_id } = await bus()
  const message = await s.message(fatou.user, { illustration: null, illustration_id: id, theme: "mangue" })
  expect(await fatou.post(`${API}/${public_id}/retirement`)).toMatchObject(back("Illustration retirée."))
  const library = new IllustrationRepository()
  expect(await library.available()).toEqual([])
  expect((await library.findAllByIds({ ids: [id] })).get(id)?.isRetired).toBe(true)
  const kept = await db().selectFrom("messages").select("illustration_id").where("id", "=", message.id).executeTakeFirstOrThrow()
  expect(kept.illustration_id).toBe(id)
})

s.check("AV-10 — les 8 de base et une inconnue ne se renomment ni ne se retirent : 404", async () => {
  const { fatou } = await setting()
  for (const publicId of [...Message.ILLUSTRATIONS, "inconnue"]) {
    const address = `${API}/${publicId}`
    const replies = [
      await fatou.get(`${address}/edit`),
      await fatou.patch(address, { name: "Car" }),
      await fatou.post(`${address}/retirement`),
    ]
    expect(
      replies.map(({ status }) => status),
      publicId,
    ).toEqual([404, 404, 404])
  }
})
