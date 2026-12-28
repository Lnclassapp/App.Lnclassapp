import { describe, expect, it } from "vitest"
import { AutomaticLoadStage } from "../../../src/catalog/entities/automatic-load-stage.ts"
import { V3ProgrammeLevels } from "../../../src/catalog/entities/v3-programme-levels.ts"

const stage = (name: string | null, prEnvironment = false) => AutomaticLoadStage.for({ name, prEnvironment })
const FOLDERS = [...V3ProgrammeLevels.DIRECTORIES]
const OTHER_FOLDERS = ["3eme", "dossier-inconnu"]
const modes = (from: AutomaticLoadStage, folders: string[], subjects: boolean) => [
  ...new Set(folders.map((levelDirectory) => from.modeFor({ levelDirectory, subjects }))),
]

describe("le nom de l'environnement", () => {
  it.each<[string | null, boolean, "load" | "skip"]>([
    ["Develop", false, "load"],
    ["develop", false, "load"],
    ["DEVELOP", false, "load"],
    [" Staging ", false, "load"],
    ["staging", false, "load"],
    ["production", false, "skip"],
    ["Production", false, "skip"],
    ["PRODUCTION", false, "skip"],
    // Un environnement de PR ne charge jamais, même sous un nom connu.
    ["Develop", true, "skip"],
    ["pr-1234", true, "skip"],
    // Sans nom (poste local, CI) : rien, et sans avertir.
    [null, false, "skip"],
    ["", false, "skip"],
    ["  ", false, "skip"],
  ])("%j (PR : %s) : %s", (name, prEnvironment, kind) => {
    const { isLoad, isSkip, isUnknown } = stage(name, prEnvironment)
    expect([isLoad, isSkip, isUnknown]).toEqual([kind === "load", kind === "skip", false])
  })

  it("tout autre nom est inconnu et garde son nom", () => {
    const { isLoad, isSkip, isUnknown, name } = stage(" Recette ")
    expect([isLoad, isSkip, isUnknown, name]).toEqual([false, false, true, "Recette"])
    expect(stage("Develop").name).toBeNull()
  })

  it("seul Develop remplace les leçons entières, seul Staging crée les absentes", () => {
    for (const name of ["Develop", " develop ", "DEVELOP"]) expect(stage(name).wholeLessons, name).toBe(true)
    for (const name of ["Staging", "production", "Recette", null]) expect(stage(name).wholeLessons, String(name)).toBe(false)
    expect(stage("Develop", true).wholeLessons).toBe(false)
    expect(stage("Staging").createMissing).toBe(true)
    for (const name of ["Develop", "production", "Recette", null]) expect(stage(name).createMissing, String(name)).toBe(false)
  })
})

describe("modeFor", () => {
  it("hors Develop, une leçon avec sujets ne remplace que ses exercices, quel que soit le dossier", () => {
    for (const name of ["Staging", " staging ", "STAGING"])
      expect(modes(stage(name), ["tle-c", ...OTHER_FOLDERS], true), name).toEqual(["exercises"])
  })

  it("sur Develop, tout fichier v3 est remplacé entier, 3ème comprise, avec ou sans sujets", () => {
    for (const name of ["Develop", "develop", " DEVELOP "])
      for (const subjects of [true, false]) expect(modes(stage(name), [...FOLDERS, ...OTHER_FOLDERS], subjects), name).toEqual(["lesson"])
  })

  it("sur Staging, une leçon du programme sans sujets n'est que créée ; les autres dossiers ne se chargent pas", () => {
    expect(modes(stage(" staging "), FOLDERS, false)).toEqual(["create_only"])
    expect(modes(stage("Staging"), OTHER_FOLDERS, false)).toEqual([null])
  })

  it("production, PR et nom inconnu ne chargent rien", () => {
    for (const from of [stage("production"), stage("Develop", true), stage("pr-12", true), stage("Recette"), stage(null)])
      for (const subjects of [true, false]) expect(modes(from, ["tle-c", "3eme"], subjects)).toEqual([null])
  })
})
