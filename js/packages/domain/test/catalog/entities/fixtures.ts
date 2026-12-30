import { Level } from "../../../src/catalog/entities/level.ts"
import { Material } from "../../../src/catalog/entities/material.ts"
import { Series } from "../../../src/catalog/entities/series.ts"
import { TaxonomyLookup } from "../../../src/catalog/entities/taxonomy-lookup.ts"

export type Json = Record<string, unknown>

const LEVELS = ["6ème", "5ème", "4ème", "3ème", "2nde", "1ère", "Tle"]
const SERIES = ["a", "a1", "a2", "c", "d"]
const PAIRS = { "2nde": ["a", "c"], "1ere": ["a1", "a2", "c", "d"], tle: ["a1", "a2", "c", "d"] }

/** Le référentiel de développement (ADR-0034) : niveaux 1 à 7, séries 101 à 105, matière 201. */
export const taxonomy = (): TaxonomyLookup => {
  const levels = LEVELS.map((name, position) => {
    const slug = name.toLowerCase().replace("è", "e")
    return new Level({ id: position + 1, name, slug, position, cycle: position < 4 ? "first" : "second" })
  })
  const series = SERIES.map((slug, index) => new Series({ id: index + 101, name: slug.toUpperCase(), slug }))
  const materials = [new Material({ id: 201, name: "Physique-Chimie", slug: "physique-chimie", shortname: "PC", category: "science" })]
  const pairs = Object.entries(PAIRS).flatMap(([level, slugs]) =>
    slugs.map((slug) => [levels.find((item) => item.slug === level)?.id ?? 0, SERIES.indexOf(slug) + 101] as const),
  )
  return new TaxonomyLookup({ levels, series, materials, pairs })
}

export const FIGURE_DESCRIPTION =
  "Un triangle ABC rectangle en A, avec le point D mobile sur le côté AB : la droite parallèle à BC passant par D coupe le côté AC en E. " +
  "On lit les longueurs AD, AB, AE et AC, et leurs rapports."

export const rawFigure = (changes: Json = {}): Json => ({
  key: "triangle-thales",
  kind: "geometry",
  description: FIGURE_DESCRIPTION,
  params: {
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 8, y: 0, label: "B" },
      { id: "C", x: 0, y: 6 },
      { id: "D", x: 4, y: 0, draggable: true },
    ],
    segments: [
      ["A", "B"],
      ["B", "C"],
      ["C", "A"],
    ],
  },
  controls: [],
  ...changes,
})

/** Une notion v3 valide, sans son exercice. */
export const rawNotion = (changes: Json = {}): Json => ({
  name: "Racine carrée",
  remember: "Pour $a \\geq 0$ et $b \\geq 0$ : $\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$.",
  method: [
    "Décomposer le nombre en un carré parfait et un entier.",
    "Séparer la racine en deux racines.",
    "Calculer la racine du carré parfait.",
  ],
  example: {
    statement: "Simplifier $\\sqrt{72}$.",
    steps: [
      "$72 = 36 \\times 2$ et 36 est un carré parfait.",
      "$\\sqrt{72} = \\sqrt{36} \\times \\sqrt{2}$.",
      "$\\sqrt{72} = 6\\sqrt{2}$.",
    ],
  },
  pitfall: "$\\sqrt{a + b} \\neq \\sqrt{a} + \\sqrt{b}$ : la racine ne se distribue pas sur une somme.",
  figure: null,
  ...changes,
})

export const times = <Item>(count: number, build: (index: number) => Item): Item[] =>
  Array.from({ length: count }, (_, index) => build(index))
export const without = (hash: Json, ...keys: string[]): Json =>
  Object.fromEntries(Object.entries(hash).filter(([key]) => !keys.includes(key)))
