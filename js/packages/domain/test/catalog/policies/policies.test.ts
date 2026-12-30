import { describe, expect, it } from "vitest"
import { LevelAudience } from "../../../src/catalog/entities/level-audience.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { ManageTaxonomyPolicy } from "../../../src/catalog/policies/manage-taxonomy-policy.ts"
import { ReadOwnLevelPolicy } from "../../../src/catalog/policies/read-own-level-policy.ts"
import { ReadOwnMaterialPolicy } from "../../../src/catalog/policies/read-own-material-policy.ts"
import { ReadPublishedPolicy } from "../../../src/catalog/policies/read-published-policy.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import type { Result } from "../../../src/shared/result.ts"

const actor = (role: string) =>
  new Actor({ userId: 1, role, teamRole: role === "team" ? "content" : null, schoolId: role === "team" ? null : 5 })
const verdict = (result: Result) => (result.ok ? "ok" : result.code)

describe.each([
  ["ManageContentPolicy", new ManageContentPolicy()],
  ["ManageTaxonomyPolicy", new ManageTaxonomyPolicy()],
])("%s", (_, policy) => {
  it("autorise l'équipe", () => expect(verdict(policy.call({ actor: actor("team") }))).toBe("ok"))

  it("refuse élève, enseignant, direction et anonyme", () => {
    for (const role of ["student", "teacher", "school_admin"]) expect(verdict(policy.call({ actor: actor(role) })), role).toBe("forbidden")
    expect(verdict(policy.call({ actor: null }))).toBe("forbidden")
  })
})

describe("ReadOwnLevelPolicy", () => {
  const audience = new LevelAudience({ pairs: [[7, 40]] })
  const read = (reader: Actor | null, levelId: number, seriesId: number | null, own: LevelAudience | null = audience) =>
    verdict(new ReadOwnLevelPolicy().call({ actor: reader, audience: own, courseLevel: { levelId, seriesId } }))

  it("un élève lit un cours de son niveau ; un autre niveau répond not_found", () => {
    const student = actor("student")
    expect([read(student, 7, 40), read(student, 7, null), read(student, 5, null)]).toEqual(["ok", "ok", "not_found"])
    expect(read(student, 7, 40, null)).toBe("not_found")
  })

  it("enseignant, direction et équipe lisent tous les niveaux ; sans acteur, interdit", () => {
    for (const role of ["teacher", "school_admin", "team"]) expect(read(actor(role), 5, null), role).toBe("ok")
    expect(read(null, 7, 40)).toBe("forbidden")
  })
})

describe("ReadOwnMaterialPolicy", () => {
  const read = (reader: Actor | null, ownMaterialSlugs: string[], materialSlug: string | null) =>
    verdict(new ReadOwnMaterialPolicy().call({ actor: reader, ownMaterialSlugs, materialSlug }))

  it.each<[string, string[], string | null, string]>([
    ["l'une de ses matières", ["maths", "pc"], "maths", "ok"],
    ["une autre matière", ["maths"], "svt", "not_found"],
    ["rien s'il n'a pas de matière", [], "maths", "not_found"],
    ["pas une leçon sans matière", ["maths"], null, "not_found"],
  ])("un enseignant lit %s", (_, own, slug, expected) => expect(read(actor("teacher"), own, slug)).toBe(expected))

  it("direction, équipe et élève ne sont pas concernés ; un visiteur est refusé", () => {
    for (const role of ["school_admin", "team", "student"]) expect(read(actor(role), [], "svt"), role).toBe("ok")
    expect(read(null, [], "maths")).toBe("forbidden")
  })
})

describe("ReadPublishedPolicy", () => {
  const read = (reader: Actor | null, isReadableChainPublished: boolean) =>
    verdict(new ReadPublishedPolicy().call({ actor: reader, content: { isReadableChainPublished } }))

  it.each([
    ["student", "not_found"],
    ["teacher", "not_found"],
    ["school_admin", "not_found"],
    ["team", "ok"],
  ])("%s : lit un contenu publié ; un brouillon : %s", (role, draft) =>
    expect([read(actor(role), true), read(actor(role), false)]).toEqual(["ok", draft]),
  )

  it("l'anonyme est refusé", () => expect(read(null, true)).toBe("forbidden"))
})
