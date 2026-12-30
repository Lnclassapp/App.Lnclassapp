import { inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, it } from "vitest"
import type { HomepageModel } from "#contracts/homepage/homepage.ts"
import homepage from "#server/api/homepage/homepage.routes.ts"
import { configure, readConfig } from "#server/config.ts"
import { createCourse, createLevel, createMaterial } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(homepage)
afterEach(() => configure(null))
const read = async () => (await visitor().get<HomepageModel>("/api/")).json

describe("GET /", () => {
  it("la page est publique", () => inRollback(() => expectRights("GET /api/", { visitor: 200 }))())

  it("CC-22 : les matières qui ont un cours publié, dans l'ordre du programme", () =>
    inRollback(async () => {
      const level = await createLevel()
      await createCourse({ level, material: await createMaterial("SVT") })
      await createCourse({ level, material: await createMaterial("Mathématiques") })
      await createCourse({ level, material: await createMaterial("Philosophie", { category: "literature" }), status: "draft" })
      expect((await read()).materials).toEqual([
        { slug: "mathematiques", name: "Mathématiques", category: "science" },
        { slug: "svt", name: "SVT", category: "science" },
      ])
    })())

  it("CC-22 : aucune matière sans cours publié", () =>
    inRollback(async () => {
      await createCourse({ status: "draft" })
      expect((await read()).materials).toEqual([])
    })())

  it.each([
    ["true", true],
    ["false", false],
  ])("CA-A2 : « Espace établissement » suit le drapeau (%s)", (flag, shown) =>
    inRollback(async () => {
      configure(readConfig({ NODE_ENV: "test", SCHOOL_SPACE_ENABLED: flag }))
      expect((await read()).schoolSpace).toBe(shown)
    })(),
  )

  it("TR-02 : une personne connectée va sur son accueil", () =>
    inRollback(async () => {
      for (const [role, home] of [
        ["student", "/students"],
        ["teacher", "/teachers"],
      ] as const)
        expect(await (await signInAs(role)).get("/api/")).toMatchObject({ status: 200, json: { redirect: home } })
    })())

  it("TR-02 : l'équipe sans second facteur va le donner", () =>
    inRollback(async () => {
      const member = await signInAs("team", {}, { isVerified: false })
      expect((await member.get<{ redirect: string }>("/api/")).json.redirect).toMatch(/second/)
    })())
})
