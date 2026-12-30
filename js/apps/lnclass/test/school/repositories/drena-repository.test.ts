import { db, isUniqueViolation } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Drena } from "@lnclass/domain/school/entities/drena"
import type { Result } from "@lnclass/domain/shared/result"
import { describe, expect, it } from "vitest"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { AT, withDatabase } from "../../identity/repositories/support.ts"

const repository = new DrenaRepository()
const add = (name: string) => repository.create({ drena: new Drena({ name }) })
const unwrap = (result: Result<Drena>): Drena => {
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const row = (id: number) => db().selectFrom("drenas").selectAll().where("id", "=", id).executeTakeFirst()

withDatabase()

describe("DrenaRepository", () => {
  it(
    "liste les DRENA en entités, triées par nom",
    inRollback(async () => {
      await create("drenas", { name: "Yamoussoukro" })
      await create("drenas", { name: "Abidjan 1" })
      const drenas = await repository.all()
      expect(drenas.map((drena) => drena.name)).toEqual(["Abidjan 1", "Yamoussoukro"])
      expect(drenas[0]).toBeInstanceOf(Drena)
    }),
  )

  it(
    "retrouve une DRENA par publicId ou par slug, null sinon",
    inRollback(async () => {
      const record = await create("drenas", { name: "Abidjan 2", slug: "drena-abidjan-2" })
      expect((await repository.findByPublicId({ publicId: record.public_id }))?.id).toBe(record.id)
      expect((await repository.findBySlug({ slug: "drena-abidjan-2" }))?.id).toBe(record.id)
      expect(await repository.findBySlug({ slug: "inconnue" })).toBeNull()
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
    }),
  )

  it(
    "DR-01 : crée une DRENA avec son slug dérivé du nom, préfixé drena- ; pris, il reçoit un suffixe libre",
    inRollback(async () => {
      const drena = unwrap(await add("Bouaké 1"))
      expect(drena.slug).toBe("drena-bouake-1")
      expect(drena.publicId).toHaveLength(14)
      expect(await row(drena.id)).toMatchObject({ name: "Bouaké 1", slug: "drena-bouake-1" })
      expect(unwrap(await add("Bouake 1")).slug).toBe("drena-bouake-1-2")
      expect(unwrap(await add("Bouaké-1")).slug).toBe("drena-bouake-1-3")
    }),
  )

  it(
    "un nom déjà pris donne conflict, sans casser la transaction en cours",
    inRollback(async () => {
      await create("drenas", { name: "Man" })
      expect(await add("Man")).toMatchObject({ code: "conflict", errors: { name: ["taken"] } })
      expect(await db().selectFrom("drenas").select("id").where("name", "=", "Man").execute()).toHaveLength(1)
    }),
  )

  it(
    "renomme une DRENA sans toucher à son slug ; vers un nom pris, conflict",
    inRollback(async () => {
      await create("drenas", { name: "Korhogo" })
      const drena = unwrap(await add("Daloa"))
      drena.name = "Daloa Ouest"
      expect(unwrap(await repository.update({ drena })).name).toBe("Daloa Ouest")
      expect(await row(drena.id)).toMatchObject({ name: "Daloa Ouest", slug: "drena-daloa" })
      drena.name = "Korhogo"
      expect(await repository.update({ drena })).toMatchObject({ code: "conflict", errors: { name: ["taken"] } })
    }),
  )

  it(
    "supprime une DRENA sans établissement, refuse sinon",
    inRollback(async () => {
      const [empty, used] = [await create("drenas"), await create("drenas")]
      await create("schools", { drena_id: used.id })
      expect((await repository.delete({ id: empty.id })).ok).toBe(true)
      expect(await row(empty.id)).toBeUndefined()
      expect(await repository.delete({ id: used.id })).toMatchObject({ code: "conflict", errors: { base: ["has_schools"] } })
      expect(await row(used.id)).toBeDefined()
    }),
  )

  it(
    "indexe les identifiants par slug pour les imports",
    inRollback(async () => {
      const { id } = await create("drenas", { name: "San Pedro", slug: "drena-san-pedro" })
      expect(await repository.idsBySlug()).toEqual(new Map([["drena-san-pedro", id]]))
    }),
  )
})

describe("DrenaRepository : import (ADR-0066)", () => {
  const line = (name: string, slug: string) => ({ publicId: `P${slug}`.slice(0, 14).padEnd(14, "1"), name, slug })

  it(
    "les noms pris sont ceux de la base, tels qu'écrits ; aucun sans DRENA",
    inRollback(async () => {
      expect(await repository.takenNames()).toEqual(new Set())
      await create("drenas", { name: "Bouake 1" })
      await create("drenas", { name: "Man" })
      expect(await repository.takenNames()).toEqual(new Set(["Bouake 1", "Man"]))
    }),
  )

  it(
    "insère toutes les lignes d'un lot avec leurs slug, publicId et horodatage ; un lot vide n'écrit rien",
    inRollback(async () => {
      const rows = [line("Bouaké 1", "drena-bouake-1"), line("San-Pédro", "drena-san-pedro")]
      expect(await repository.insertMany({ rows, at: AT })).toBe(2)
      const written = await db().selectFrom("drenas").select(["public_id", "name", "slug", "created_at"]).orderBy("id").execute()
      expect(written).toEqual(rows.map(({ publicId, ...given }) => ({ public_id: publicId, ...given, created_at: AT })))
      expect(await repository.insertMany({ rows: [], at: AT })).toBe(0)
    }),
  )

  it(
    "une violation d'unicité lève : le moteur annule le lot",
    inRollback(async () => {
      await create("drenas", { name: "Man" })
      await expect(repository.insertMany({ rows: [line("Man", "drena-man-bis")], at: AT })).rejects.toSatisfy(isUniqueViolation)
    }),
  )
})
