import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { DirectionSchoolModel } from "#contracts/school-admin/schools.ts"
import routes from "#server/api/school-admin/schools.routes.ts"
import { daysAgo, school, direction as staff } from "../../../school/queries/support.ts"
import { clientFor, testApp, withDatabase } from "../../../support/index.ts"
import { enrol, structure, update } from "../teams/structure-support.ts"
import { rankNoteOf } from "./people-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/school"
const read = async (client: { get: Awaited<ReturnType<typeof clientFor>>["get"] }) => (await client.get<DirectionSchoolModel>(PATH)).json

async function setup() {
  const base = await structure()
  const here = await base.schoolWith({ name: "Lycée Moderne de Bouaké", school_type: "private", school_code: "k7m4qz" })
  const open = (name: string) => base.open(name, "6eme", { school_id: here.id })
  return { ...base, here, open }
}
/** Kofi (10 jours) et Aya (2 jours), venus par le code ; un archivé et une direction d'ailleurs, jamais montrés. */
async function withStaff() {
  const base = await setup()
  const arrival = (days: number, attributes = {}) => ({ joined_via: "code", created_at: daysAgo(days), ...attributes })
  const kofi = await staff(base.here, arrival(10), { first_name: "Kofi", last_name: "Yao" })
  const aya = await staff(base.here, arrival(2), { first_name: "Aya", last_name: "Koné" })
  await staff(base.here, arrival(10, { archived_at: daysAgo(1) }), { last_name: "Archivé" })
  await staff(await school(), arrival(10), { last_name: "Ailleurs" })
  return { ...base, kofi, aya }
}
const rows = ({ staff }: DirectionSchoolModel) => staff.map(({ name, isViewer, removable }) => [name, isViewer, removable])

describe("GET /school-admin/school", () => {
  it(
    "GD-03, IE-07 : son lien d'invitation, ses classes par niveau ; ni le code, ni l'identifiant de l'établissement",
    inRollback(async () => {
      const { here, open } = await setup()
      await enrol(await open("6ème 1"))
      const last = await open("6ème 2")
      const admin = await direction(here)
      const { status, json, text } = await admin.get<DirectionSchoolModel>(PATH)
      expect(status).toBe(200)
      expect(json).toMatchObject({
        ...{ name: "Lycée Moderne de Bouaké", type: "private", status: "active", rankNote: null, structureManageable: true },
        ...{ link: `http://localhost/i/${here.direction_invite_token}`, byCodeCount: 0, codeCap: 3, newcomer: false },
      })
      expect(json.link).toMatch(/\/i\/[0-9a-f]{12}$/)
      expect(json.levelClassrooms.find(({ levelSlug }) => levelSlug === "6eme")).toMatchObject({
        ...{ label: "6ème", seriesSlug: null, count: 2, lastClassroom: { publicId: last.public_id, name: "6ème 2" }, open: true },
      })
      expect(text).not.toMatch(/k7m-?4qz/i)
      expect(text).not.toContain(here.public_id)
    }),
  )

  it(
    "GD-12, ID-16 : inactif : le lien se lit, aucun geste sur les classes ni sur la direction, aucune note",
    inRollback(async () => {
      const { here, open, kofi, aya } = await withStaff()
      await open("6ème 1")
      await update("schools", here, { status: "inactive" })
      for (const reader of [kofi, aya]) {
        const model = await read(await clientFor(reader))
        expect(model).toMatchObject({ status: "inactive", structureManageable: false, rankNote: null, newcomer: false })
        expect(model.link).toContain(here.direction_invite_token)
        expect(model.levelClassrooms.map(({ lastClassroom }) => lastClassroom).filter(Boolean)).toEqual([])
        expect(model.staff.map(({ removable }) => removable)).toEqual([false, false])
      }
    }),
  )

  it(
    "l'établissement de la direction, jamais un autre",
    inRollback(async () => {
      const { school: other } = await setup()
      const { json, text } = await (await direction(other)).get<DirectionSchoolModel>(PATH)
      expect(json.name).toBe("Lycée Classique d'Abidjan")
      expect(text).not.toContain("Bouaké")
    }),
  )

  it(
    "ID-11 : Kofi retire les autres, jamais lui-même ; places par le code ; ni archivé, ni direction d'ailleurs",
    inRollback(async () => {
      const { kofi } = await withStaff()
      const model = await read(await clientFor(kofi))
      expect(rows(model).sort()).toEqual([
        ["Aya Koné", false, true],
        ["Kofi Yao", true, false],
      ])
      expect([model.byCodeCount, model.codeCap, model.newcomer]).toEqual([2, 3, false])
    }),
  )

  it(
    "ID-13 : Aya (2 jours) ne retire encore personne, et sait pourquoi",
    inRollback(async () => {
      const { aya } = await withStaff()
      const model = await read(await clientFor(aya))
      expect(rows(model).sort()).toEqual([
        ["Aya Koné", true, false],
        ["Kofi Yao", false, false],
      ])
      expect(model.newcomer).toBe(true)
    }),
  )

  it(
    "ED-04, ED-33, ED-35 : chaque fonction est dite ; la vie scolaire n'a aucun geste et sait pourquoi, le lien lui reste",
    inRollback(async () => {
      const { here, open } = await setup()
      await open("6ème 1")
      const joined = { created_at: daysAgo(30) }
      const positions = ["head", "deputy", "educator", "secretary"] as const
      const users = new Map<string, Awaited<ReturnType<typeof staff>>>()
      for (const position of positions) users.set(position, await staff(here, { ...joined, position }, { last_name: position }))
      for (const position of positions) {
        const user = users.get(position)
        if (!user) throw new Error(position)
        const model = await read(await clientFor(user))
        const isSchoolLife = position === "educator" || position === "secretary"
        expect([model.structureManageable, model.rankNote], position).toEqual(isSchoolLife ? [false, rankNoteOf(position)] : [true, null])
        expect(model.link).toContain(here.direction_invite_token)
        expect(model.staff.map((row) => row.position).sort()).toEqual([...positions].sort())
        // La classe que « − » retirerait ne part qu'à qui voit le bouton ; le compte par niveau, à tous.
        const sixth = model.levelClassrooms.find(({ levelSlug }) => levelSlug === "6eme")
        expect([sixth?.count, sixth?.lastClassroom?.name ?? null], position).toEqual([1, isSchoolLife ? null : "6ème 1"])
        if (isSchoolLife) expect(model.staff.some(({ removable }) => removable)).toBe(false)
      }
    }),
  )

  it(
    "GD-02 : droits",
    inRollback(() => expectOwnSchoolOnly(`GET ${PATH}`)),
  )
})
