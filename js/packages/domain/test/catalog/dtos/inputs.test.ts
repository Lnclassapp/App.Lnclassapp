import { describe, expect, it } from "vitest"
import { CourseInput } from "../../../src/catalog/dtos/course-input.ts"
import { LevelInput } from "../../../src/catalog/dtos/level-input.ts"
import { MaterialInput } from "../../../src/catalog/dtos/material-input.ts"
import { RevisionCampaignInput } from "../../../src/catalog/dtos/revision-campaign-input.ts"
import { SeriesInput } from "../../../src/catalog/dtos/series-input.ts"
import { Course } from "../../../src/catalog/entities/course.ts"
import { Material } from "../../../src/catalog/entities/material.ts"
import type { Errors } from "../../../src/shared/errors.ts"

type Fields = Record<string, string | null>
const errorsOf = (input: { errors: Errors }) => input.errors.toRecord()
const tooLong = (count: number) => [{ code: "too_long", count }]

describe("CourseInput", () => {
  const input = (changes: Fields = {}) =>
    new CourseInput({
      ...{ name: "Génétique et évolution", subtitle: "Du gène à l'espèce", levelSlug: "tle", seriesSlug: "d", materialSlug: "svt" },
      content: "<div><strong>ADN</strong></div>",
      ...changes,
    })

  it("un cours complet est valide ; le nom garde sa casse, espaces resserrés", () => {
    const course = input({ name: "  les atouts   de la Côte d'Ivoire ", subtitle: "  Un   sous-titre " })
    expect(course.isValid).toBe(true)
    expect([course.name, course.subtitle]).toEqual(["les atouts de la Côte d'Ivoire", "Un sous-titre"])
    expect([course.levelSlug, course.seriesSlug, course.materialSlug]).toEqual(["tle", "d", "svt"])
  })

  it("le contenu est le HTML de l'éditeur, gardé tel quel", () => {
    expect(input().content).toBe("<div><strong>ADN</strong></div>")
    expect(input({ content: null }).content).toBe("")
  })

  it("série et sous-titre sont facultatifs : vides, ils valent null", () => {
    const course = input({ seriesSlug: " ", subtitle: "" })
    expect([course.isValid, course.seriesSlug, course.subtitle]).toEqual([true, null, null])
    expect(input({ seriesSlug: null, subtitle: null }).subtitle).toBeNull()
  })

  it("nom, niveau et matière sont obligatoires", () => {
    const course = input({ name: "  ", levelSlug: "", materialSlug: null })
    expect(errorsOf(course)).toEqual({ name: ["blank"], level_slug: ["blank"], material_slug: ["blank"] })
    expect(course.levelSlug).toBeNull()
  })

  it("nom et sous-titre suivent les bornes de l'entité", () => {
    expect(input({ name: "a".repeat(Course.NAME_MAX), subtitle: "b".repeat(Course.SUBTITLE_MAX) }).isValid).toBe(true)
    expect(errorsOf(input({ name: "a".repeat(201) }))).toEqual({ name: tooLong(200) })
    expect(errorsOf(input({ subtitle: "b".repeat(151) }))).toEqual({ subtitle: tooLong(150) })
  })
})

describe("LevelInput", () => {
  const input = (changes: Fields = {}) => new LevelInput({ name: "Tle", position: "1", cycle: "second", ...changes })

  it("un niveau complet est valide, son nom resserré", () => {
    const level = input({ name: "  6ème  ", cycle: "first" })
    expect([level.isValid, level.name]).toEqual([true, "6ème"])
    expect(level.levelAttributes).toEqual({ name: "6ème", position: 1, cycle: "first" })
  })

  it("nom, position et cycle sont obligatoires", () => {
    const level = input({ name: null, position: "", cycle: null })
    expect(errorsOf(level)).toEqual({ name: ["blank"], position: ["not_a_number"], cycle: ["inclusion"] })
    expect(level.name).toBeNull()
  })

  it("20 caractères au plus, l'un des deux cycles", () => {
    expect(input({ name: "a".repeat(20) }).isValid).toBe(true)
    expect(errorsOf(input({ name: "a".repeat(21) }))).toEqual({ name: tooLong(20) })
    expect(errorsOf(input({ cycle: "both" }))).toEqual({ cycle: ["inclusion"] })
  })

  it.each<[string, unknown]>([
    // Un texte ne devient jamais zéro.
    ["sept", "not_a_number"],
    ["5.", "not_a_number"],
    ["1.5", "not_an_integer"],
    ["1000", { code: "less_than_or_equal_to", count: 999 }],
  ])("refuse la position %j", (position, error) => expect(errorsOf(input({ position }))).toEqual({ position: [error] }))

  // Le signe est laissé à l'entité, qui porte la règle métier.
  it.each(["999", "-1"])("accepte la position %j", (position) => expect(input({ position }).isValid).toBe(true))
})

describe("MaterialInput", () => {
  const input = (changes: Fields = {}) =>
    new MaterialInput({ name: " Sciences  de la Vie ", shortname: " SVT ", category: "science", ...changes })

  it("une saisie complète est valide ; espaces resserrés, casse gardée", () => {
    const { isValid, name, shortname, category } = input()
    expect([isValid, name, shortname, category]).toEqual([true, "Sciences de la Vie", "SVT", "science"])
  })

  it("la catégorie est l'une de celles de la matière", () => {
    for (const category of [null, "", "sport"]) expect(errorsOf(input({ category })), String(category)).toEqual({ category: ["inclusion"] })
    for (const category of Material.CATEGORIES) expect(input({ category }).isValid, category).toBe(true)
  })

  it("nom de 40 caractères au plus, abrégé de 10, tous deux obligatoires", () => {
    expect(input({ name: "a".repeat(40), shortname: "b".repeat(10) }).isValid).toBe(true)
    expect(errorsOf(input({ name: "a".repeat(41), shortname: "b".repeat(11) }))).toEqual({ name: tooLong(40), shortname: tooLong(10) })
    expect(errorsOf(input({ name: null, shortname: "   " }))).toEqual({ name: ["blank"], shortname: ["blank"] })
  })
})

describe("SeriesInput", () => {
  it("resserre les espaces sans changer la casse", () => {
    const series = new SeriesInput({ name: "  A1   bis " })
    expect([series.isValid, series.name]).toEqual([true, "A1 bis"])
  })

  it("exige un nom : absent, il vaut une chaîne vide", () => {
    const series = new SeriesInput({ name: null })
    expect([series.name, errorsOf(series)]).toEqual(["", { name: ["blank"] }])
    expect(new SeriesInput({ name: "   " }).isValid).toBe(false)
  })

  it("10 caractères au plus, comme la colonne et l'entité", () => {
    expect(new SeriesInput({ name: "a".repeat(10) }).isValid).toBe(true)
    expect(errorsOf(new SeriesInput({ name: "a".repeat(11) }))).toEqual({ name: tooLong(10) })
  })
})

describe("RevisionCampaignInput", () => {
  const INVITE = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQr1234"
  const input = (changes: Fields = {}) => new RevisionCampaignInput({ notion: "x", whatsappUrl: INVITE, ...changes })

  it("invitation absente : blank ; adresse étrangère : invalid ; groupe : acceptée", () => {
    expect(errorsOf(input({ whatsappUrl: null }))).toEqual({ whatsapp_url: ["blank"] })
    expect(errorsOf(input({ whatsappUrl: "https://wa.me/2250700000000" }))).toEqual({ whatsapp_url: ["invalid"] })
    expect([input().isValid, input().invite]).toEqual([true, INVITE])
  })

  it("adresse courte vide : la prochaine sera donnée ; réservée ou mal formée : refusée", () => {
    expect(input({ shortPath: " " }).isValid).toBe(true)
    expect(errorsOf(input({ shortPath: "/Login" }))).toEqual({ short_path: ["reserved"] })
    expect(errorsOf(input({ shortPath: "r_1" }))).toEqual({ short_path: ["invalid"] })
  })
})
