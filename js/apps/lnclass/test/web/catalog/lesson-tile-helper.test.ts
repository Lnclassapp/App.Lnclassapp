import { globSync } from "node:fs"
import { basename } from "node:path"
import { expect, it } from "vitest"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { lessonNumber, lessonProgression } from "#web/screens/catalog/lesson-subtitle.ts"
import {
  LESSON_ICON_RULES,
  LESSON_ICONS,
  lessonIconKey,
  lessonIconTint,
  lessonShortTitle,
} from "#web/screens/catalog/lesson-tile-helper.ts"

const iconOf = (materialSlug: string, name: string) => lessonIconKey({ materialSlug, name })

it("chaque pictogramme sert à une règle", () => {
  const used = Object.values(LESSON_ICON_RULES).flatMap((rules) => rules.map(([key]) => key))
  expect([...new Set(used)].sort()).toEqual(Object.keys(LESSON_ICONS).sort())
})

it.each([
  ["mathematiques", "Vecteurs et points du plan", "vector"],
  ["mathematiques", "Équations et inéquations", "equals"],
  ["mathematiques", "Dérivabilité et étude de fonctions", "curve"],
  ["mathematiques", "Probabilité conditionnelle", "dice"],
  ["mathematiques", "Propriétés de Thalès dans un triangle", "geometry"],
  ["mathematiques", "Ensemble des nombres réels", "numbers"],
  ["physique-chimie", "Le circuit électrique", "bolt"],
  ["physique-chimie", "Les phases de la Lune", "light"],
  ["physique-chimie", "Les alcanes", "flask"],
  ["physique-chimie", "Mouvement du point", "motion"],
  ["svt", "L'absorption de l'eau par la plante verte", "leaf"],
  ["svt", "La division méiotique", "dna"],
  ["svt", "Le sang", "body"],
  ["svt", "Les grands ensembles environnementaux", "earth"],
  ["francais", "La dissertation littéraire", "pen"],
  ["francais", "Le dialogue oral", "speech"],
  ["francais", "Œuvre narrative", "book"],
  ["histoire-geographie", "Histoire : l'ONU", "hourglass"],
  ["histoire-geographie", "Le milieu physique en Côte d'Ivoire", "map"],
  ["edhc", "Les droits humains", "scales"],
  ["edhc", "Les organisations humanitaires", "scales"],
  ["edhc", "Les principes fondamentaux", "shield"],
  ["philosophie", "La connaissance de l'homme", "thought"],
  ["philosophie", "Le commentaire de texte philosophique", "pen"],
])("%s, « %s » → %s", (materialSlug, name, key) => {
  expect(iconOf(materialSlug, name)).toBe(key)
})

it("sans règle ou sans matière connue : l'image et la teinte de la matière", () => {
  expect(iconOf("mathematiques", "Zzz")).toBeNull()
  expect(iconOf("anglais", "Vecteurs")).toBeNull()
  expect(iconOf("constructor", "Vecteurs")).toBeNull()
  expect(lessonIconTint({ materialSlug: "mathematiques", name: "Zzz" })).toBe(subjectIllustration("mathematiques").tint)
  expect(lessonIconTint({ materialSlug: "svt", name: "La cellule" })).toBe("bg-tint-pink")
})

const files = globSync("leçons/*/*/*.json", { cwd: new URL("../../../../../../", import.meta.url) })
it.skipIf(files.length === 0)("les leçons du dépôt ont toutes un pictogramme", () => {
  const misses = files.filter((file) => {
    const [, slug = "", name = ""] = basename(file, ".json").split("__")
    return iconOf(slug, name.replaceAll("-", " ")) === null
  })
  expect(misses).toEqual([])
})

it("le titre court garde au moins 4 lettres", () => {
  const titles = ["Vecteurs et points du plan", "Équations et inéquations", "Calcul littéral", "Un et deux", "La cellule"]
  expect(titles.map(lessonShortTitle)).toEqual(["Vecteurs", "Équations", "Calcul littéral", "Un et deux", "La cellule"])
})

it("le numéro et la progression viennent du sous-titre", () => {
  const subtitles = ["Leçon 3 — progression DPFC 2026-2027", "Leçon 10 · Progression DPFC 2026-2027", "Progression DPFC", null]
  expect(subtitles.map(lessonNumber)).toEqual([3, 10, null, null])
  expect(lessonProgression("Leçon 3 — progression DPFC 2026-2027")).toBe("Progression DPFC 2026-2027")
  expect(lessonProgression("Leçon 3")).toBeNull()
})
