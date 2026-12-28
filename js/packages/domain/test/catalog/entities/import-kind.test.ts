import { describe, expect, it } from "vitest"
import { ImportDefinition, ImportKind } from "../../../src/catalog/entities/import-kind.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"

const MEGABYTE = 1024 * 1024
const team = new Actor({ userId: 1, role: "team" })
const field = new Actor({ userId: 1, role: "team", teamRole: "field" })
const teacher = new Actor({ userId: 2, role: "teacher" })
const others = ImportKind.KINDS.filter((kind) => kind !== "course_tree")

describe("les types d'import", () => {
  it("trois types fermés (ADR-0066) ; exercices seuls, notions et fiche en blocs sont retirés (ADR-0113, ADR-0116)", () => {
    expect(ImportKind.KINDS).toEqual(["schools", "course_tree", "drenas"])
    for (const kind of ["exercises", "essentials", "course_sheet"]) expect(ImportKind.isValid(kind), kind).toBe(false)
    for (const kind of ["drenas", "schools"]) expect(ImportKind.isValid(kind), kind).toBe(true)
    for (const kind of ["exercises", "regions"]) expect(() => ImportKind.fetch(kind), kind).toThrow(RangeError)
  })

  it("format, version, racines, cible, plafond et policy", () => {
    const summary = (kind: string) => {
      const { format, version, rootsKey, targetKey, targetRequired, maxRoots, policy } = ImportKind.fetch(kind)
      return [format, version, rootsKey, targetKey, targetRequired, maxRoots, policy.constructor]
    }
    expect(summary("drenas")).toEqual(["lnclass.drenas", 1, "drenas", null, false, 500, ManageSchoolPolicy])
    expect(summary("schools")).toEqual(["lnclass.schools", 1, "schools", "drena", false, 5_000, ManageSchoolPolicy])
    expect(summary("course_tree")).toEqual(["lnclass.course-tree", 3, "courses", null, false, 500, ManageContentPolicy])
    expect([ImportKind.MAX_BYTES, ImportKind.MAX_ERRORS, ImportKind.BATCH_SIZE]).toEqual([20 * MEGABYTE, 1_000, 100])
  })

  it("les cours complets ne lisent que le format 3 (ADR-0116), les autres que le format 1", () => {
    const courseTree = ImportKind.fetch("course_tree")
    expect(courseTree.legacyVersions).toEqual([])
    expect([3, 2, 1, 0].map((version) => courseTree.accepts(version))).toEqual([true, false, false, false])
    expect([1, 2].map((version) => ImportKind.fetch("schools").accepts(version))).toEqual([true, false])
    expect(others.map((kind) => ImportKind.fetch(kind).version)).toEqual([1, 1])
  })

  it("50 fichiers et 50 Mo pour les cours complets, 1 fichier de 20 Mo ailleurs (ADR-0068)", () => {
    const limits = (kind: string) => {
      const { maxFiles, maxTotalBytes, hasMultipleFiles } = ImportKind.fetch(kind)
      return [maxFiles, maxTotalBytes, hasMultipleFiles]
    }
    expect(limits("course_tree")).toEqual([50, 50 * MEGABYTE, true])
    for (const kind of others) expect(limits(kind), kind).toEqual([1, 20 * MEGABYTE, false])
  })

  it("un type à cible n'accepte qu'un fichier", () => {
    expect(() => new ImportDefinition({ ...ImportKind.fetch("schools"), maxFiles: 2 })).toThrow("cible")
    expect(new ImportDefinition({ ...ImportKind.fetch("course_tree"), maxFiles: 2 }).maxFiles).toBe(2)
  })

  it("chaque type applique sa policy", () => {
    expect(ImportKind.fetch("course_tree").authorize({ actor: team }).ok).toBe(true)
    expect(ImportKind.fetch("schools").authorize({ actor: teacher })).toMatchObject({ code: "forbidden" })
  })
})

describe("les types de rapport", () => {
  const read = (kind: string, actor: Actor) => {
    const result = ImportKind.authorizeReport({ kind, actor })
    return result.ok ? "ok" : result.code
  }

  it("la création des classes manquantes est un rapport, pas un import (ADR-0056)", () => {
    expect(ImportKind.CLASSROOM_GENERATION).toBe("classrooms")
    expect(ImportKind.isValid("classrooms")).toBe(false)
    expect(ImportKind.REPORT_KINDS).toEqual(["schools", "course_tree", "drenas", "classrooms", "school_codes", "classroom_links"])
    expect([read("classrooms", field), read("classrooms", teacher)]).toEqual(["ok", "forbidden"])
    expect(() => read("regions", field)).toThrow(RangeError)
  })

  it("les anciens rapports d'exercices seuls restent lisibles par l'équipe de contenu", () => {
    expect([read("exercises", field), read("exercises", teacher)]).toEqual(["ok", "forbidden"])
    expect(ImportKind.REPORT_KINDS).not.toContain("exercises")
  })

  it("les régénérations en masse sont des rapports sans fichier, lus par toute l'équipe (ADR-0096)", () => {
    expect(ImportKind.CODE_REGENERATIONS).toEqual(["school_codes", "classroom_links"])
    expect(ImportKind.WITHOUT_FILE).toEqual(["classrooms", "school_codes", "classroom_links"])
    const content = new Actor({ userId: 1, role: "team", teamRole: "content" })
    for (const kind of ImportKind.CODE_REGENERATIONS)
      expect([ImportKind.isValid(kind), read(kind, content), read(kind, teacher)], kind).toEqual([false, "ok", "forbidden"])
  })
})
