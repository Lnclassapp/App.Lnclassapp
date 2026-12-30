import { db, jsonb, sql, transaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Illustration, type Shape } from "@lnclass/domain/communication/entities/illustration"
import { expect, test } from "vitest"
import { IllustrationRepository } from "#server/infrastructure/communication/repositories/illustration-repository.ts"
import { DAY, pick, race, rows, shift, teamMember, testDatabase } from "./support.ts"

testDatabase()
const illustrations = new IllustrationRepository()
const NOW = new Date("2026-10-05T10:00:00Z")
const RECT: Shape = { name: "rect", attributes: { x: "8", y: "8", width: "48", height: "48", rx: "6" }, children: [] }
const PATH: Shape = { name: "path", attributes: { d: "M4 4h56v56H4z", "fill-rule": "evenodd" }, children: [] }
const GROUP: Shape = { name: "g", attributes: { transform: "translate(2,2)" }, children: [PATH] }

const drawing = async (publicId: string | null = null) =>
  new Illustration({ publicId, name: "Bus scolaire", viewBox: "0 0 64 64", shapes: [RECT, GROUP], createdById: (await teamMember()).id })
const stored = (name: string, attributes: { created_at?: Date; retired_at?: Date } = {}) =>
  create("message_illustrations", { name, view_box: "0 0 32 32", shapes: jsonb([{ ...PATH, children: [] }]), ...attributes })
const read = (row: { public_id: string }) => illustrations.findByPublicId({ publicId: row.public_id })

test(
  "AV-08 — create écrit le dessin et le rend avec son id et un public_id opaque ; ses formes gardent leur format",
  inRollback(async () => {
    const illustration = await drawing()
    const created = await illustrations.create({ illustration })
    expect(created).toEqual(new Illustration({ ...illustration, id: created.id, publicId: created.publicId }))
    expect(created.id).toEqual(expect.any(Number))
    expect(created.publicId).toHaveLength(14)
    expect(await illustrations.findByPublicId({ publicId: created.publicId ?? "" })).toEqual(created)
    expect(created.shapes.every((shape) => Illustration.isValidShape(shape, { depth: 1 }))).toBe(true)
    expect((await illustrations.create({ illustration: await drawing("abcdefghijkmno") })).publicId).toBe("abcdefghijkmno")
  }),
)

test(
  "findByPublicId lit toutes les colonnes ; null pour un dessin inconnu",
  inRollback(async () => {
    const row = await stored("Cantine", { retired_at: NOW })
    expect(await read(row)).toEqual(
      new Illustration({
        id: row.id,
        publicId: row.public_id,
        name: "Cantine",
        viewBox: "0 0 32 32",
        shapes: [PATH],
        createdById: row.created_by_id,
        retiredAt: NOW,
      }),
    )
    expect(await illustrations.findByPublicId({ publicId: "inconnue" })).toBeNull()
  }),
)

test(
  "AV-10 — available : les dessins encore offerts, le plus ancien d'abord puis par id ; aucun au départ",
  inRollback(async () => {
    expect(await illustrations.available()).toEqual([])
    const later = await stored("Cantine", { created_at: shift(NOW, -DAY) })
    const sooner = await stored("Bus", { created_at: shift(NOW, -3 * DAY) })
    const tied = [
      await stored("Sortie 1", { created_at: shift(NOW, -2 * DAY) }),
      await stored("Sortie 2", { created_at: shift(NOW, -2 * DAY) }),
    ]
    await stored("Ancienne", { created_at: shift(NOW, -4 * DAY), retired_at: NOW })
    const available = await illustrations.available()
    expect(pick(available, "id")).toEqual(pick([sooner, ...tied, later], "id"))
    expect(available.at(-1)).toEqual(await read(later))
  }),
)

test(
  "AV-10 — findAllByIds rend chaque dessin par son id, retiré compris",
  inRollback(async () => {
    const [offered, retired] = [await stored("Bus"), await stored("Cantine", { retired_at: NOW })]
    const found = await illustrations.findAllByIds({ ids: [offered.id, retired.id, 0, offered.id] })
    expect(found).toEqual(
      new Map([
        [offered.id, await read(offered)],
        [retired.id, await read(retired)],
      ]),
    )
    expect(await illustrations.findAllByIds({ ids: [] })).toEqual(new Map())
  }),
)

test(
  "rename n'écrit que le nom ; retire date le retrait une seule fois et ne supprime rien ; null pour un id inconnu",
  inRollback(async () => {
    const row = await stored("Bus")
    const renamed = await illustrations.rename({ id: row.id, name: "Bus scolaire" })
    expect(renamed).toMatchObject({ name: "Bus scolaire", viewBox: "0 0 32 32", shapes: [PATH] })
    expect(await read(row)).toEqual(renamed)
    expect(await illustrations.rename({ id: 0, name: "Bus" })).toBeNull()

    const retired = await illustrations.retire({ id: row.id, at: NOW })
    expect(retired).toMatchObject({ retiredAt: NOW, isRetired: true })
    expect((await illustrations.retire({ id: row.id, at: shift(NOW, DAY) }))?.retiredAt).toEqual(NOW)
    expect(await rows("message_illustrations")).toHaveLength(1)
    expect(await illustrations.retire({ id: 0, at: NOW })).toBeNull()
  }),
)

test("F3 — lockLibrary tient la bibliothèque jusqu'à la fin de la transaction, sans bloquer la lecture", async () => {
  await stored("Bus scolaire")
  const order: string[] = []
  await race(
    async () => {
      expect(await illustrations.lockLibrary()).toBe(true)
      order.push("première")
    },
    async () => {
      // Une autre connexion lit, mais n'obtient pas le verrou.
      expect(pick(await illustrations.available(), "name")).toEqual(["Bus scolaire"])
      const { rows } = await sql`SELECT pg_try_advisory_xact_lock(hashtext('message_illustrations')) AS free`.execute(db())
      expect(rows).toEqual([{ free: false }])
      await transaction(() => illustrations.lockLibrary())
      order.push("seconde")
    },
  )
  expect(order).toEqual(["première", "seconde"])
})
