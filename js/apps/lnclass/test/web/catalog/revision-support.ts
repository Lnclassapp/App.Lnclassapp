import { Figure } from "@lnclass/domain/catalog/entities/figure"
import { NotionSheet } from "@lnclass/domain/catalog/entities/notion-sheet"
import { RevisionPreview } from "@lnclass/domain/catalog/entities/revision-preview"
import { CheckPractice } from "@lnclass/domain/catalog/use-cases/check-practice"
import type { RevisionLessonModel } from "#contracts/catalog/revision-sheets.ts"
import { revisionModel } from "#server/api/catalog/revision-model.ts"
import { type Raw, rawPractice } from "../../server/api/catalog/practice-questions.ts"

export const FIGURE_DESCRIPTION = "Un triangle ABC rectangle en A : la droite parallèle à BC passant par D coupe le côté AC en E."
const FIGURE = Figure.fromRaw({
  key: "triangle-thales",
  kind: "geometry",
  description: FIGURE_DESCRIPTION,
  params: {
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 8, y: 0, label: "B" },
      { id: "C", x: 0, y: 6 },
    ],
    segments: [
      ["A", "B"],
      ["B", "C"],
      ["C", "A"],
    ],
  },
  controls: [],
})

export const words = (count: number): string => Array.from({ length: count }, () => "mot").join(" ")

export type NotionInput = { slug: string; name: string; status?: string; figure?: boolean; sheet?: Raw; practice?: Raw[] }
type Options = Parameters<typeof revisionModel>[1]

/** Le modèle que reçoit l'écran, de la fiche écrite dans la leçon à `revisionModel`. */
export function lesson(notions: NotionInput[], options?: Options): RevisionLessonModel {
  const read = notions.map(({ slug, name, status = "published", figure = false, sheet: given, practice }) => {
    const raw = NotionSheet.fromRaw({
      remember: "Pour $a \\geq 0$ et $b \\geq 0$ : $\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$.",
      method: [
        "Décomposer le nombre en un carré parfait et un entier.",
        "Séparer la racine en deux racines.",
        "Calculer la racine du carré parfait.",
      ],
      example: {
        statement: "Simplifier $\\sqrt{72}$.",
        steps: ["$72 = 36 \\times 2$.", "$\\sqrt{36} \\times \\sqrt{2}$.", "$6\\sqrt{2}$."],
      },
      pitfall: "La racine ne se distribue pas sur une somme.",
      figure: figure ? "triangle-thales" : null,
      practice: practice && rawPractice(...practice),
      ...given,
    })
    const sheet = raw.practice ? new NotionSheet({ ...raw, practice: CheckPractice.shown(raw.practice) }) : raw
    return { slug, name, status, sheet, figure: figure ? FIGURE : null, practice: sheet.practice, anchor: `notion-${slug}` }
  })
  const preview = RevisionPreview.forNotions(read.map(({ sheet }) => sheet))
  const sheet = {
    courseSlug: "racines-carrees",
    name: "Racines carrées",
    subtitle: "Calculer et simplifier",
    material: "Mathématiques",
    level: "3ème",
    theme: "teal",
    notions: read,
  }
  const model = revisionModel({ sheet, cut: preview.isCut ? preview : null }, options)
  if (!model) throw new Error("fiche attendue")
  return model
}
