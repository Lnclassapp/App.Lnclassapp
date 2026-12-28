import { describe, expect, it } from "vitest"
import { NotionPractice } from "../../../src/catalog/entities/notion-practice.ts"
import { NotionSheet } from "../../../src/catalog/entities/notion-sheet.ts"
import { RevisionPreview } from "../../../src/catalog/entities/revision-preview.ts"
import { type Json, times } from "./fixtures.ts"

/** UDR-0139 §3.2 : 50 mots de texte, coupe après le premier bloc qui atteint le seuil ; une formule vaut un mot, une figure aucun. */
const words = (count: number) => times(count, () => "mot").join(" ")
const paragraph = (count: number): Json => ({ type: "paragraph", text: words(count) })
const section = (title: string, ...blocks: Json[]) => ({ title, blocks })
const preview = (...blocks: Json[]) => RevisionPreview.forSheet([{ sections: [section("Titre", ...blocks)] }])

describe("countWords", () => {
  it.each<[string, string | null, number]>([
    ["rien", null, 0],
    ["de la ponctuation", "  — ... ", 0],
    ["une suite de lettres ou de chiffres", "Le petit triangle AMN", 4],
    ["une formule, un mot", "$\\frac{AM}{AB} + 2$ vaut $0,5$ ", 3],
    ["une marque de glossaire, son mot", "Deux droites [[secantes|sécantes]] croisent", 4],
    ["du gras et de l'italique", "un **deux** *trois*", 3],
    ["une marque à plusieurs mots, chacun d'eux", "Un [[angle_droit|angle droit]] ici", 4],
    ["un dollar échappé, un prix", "Il coûte 5 \\$ ici", 4],
    ["un prix, une formule, un prix", "1 \\$ puis $x$ et 2 \\$", 5],
  ])("%s", (_, text, count) => expect(RevisionPreview.countWords(text)).toBe(count))
})

describe("forSheet", () => {
  it("lit tous les types de blocs, et refuse un type inconnu", () => {
    for (const type of ["paragraph", "box", "simple", "steps", "table", "figure", "media", "exercise", "practice", "writing"])
      expect(() => preview({ type }), type).not.toThrow()
    expect(() => preview({ type: "inconnu" })).toThrow()
  })

  it("coupe après le premier bloc qui atteint 50 mots, montré en entier", () => {
    const sheet = preview(paragraph(30), paragraph(25), paragraph(10), paragraph(10))
    expect(sheet.isCut).toBe(true)
    expect([0, 1, 2, 3].map((block) => sheet.isRest(0, 0, block))).toEqual([false, false, true, true])
    expect(sheet.total).toBe(76)
  })

  it("50 mots tout juste terminent la partie visible", () => {
    const sheet = preview(paragraph(49), paragraph(5))
    expect([0, 1].map((block) => sheet.isRest(0, 0, block))).toEqual([false, true])
  })

  it("un seul bloc très long est montré en entier : rien ne le suit", () => {
    const sheet = preview(paragraph(600))
    expect([sheet.isCut, sheet.isRest(0, 0, 0)]).toEqual([false, false])
  })

  it("jusqu'à 50 mots en tout, aucune coupe", () => {
    const sheet = preview(paragraph(30), paragraph(10))
    expect([sheet.isCut, sheet.isRest(0, 0, 1)]).toEqual([false, false])
    const exact = preview(paragraph(30), paragraph(19))
    expect([exact.total, exact.isCut]).toEqual([50, false])
  })

  it("figures, médias et exercices ne comptent aucun mot, et se cachent après la coupe", () => {
    const figure = { type: "media", kind: "thales_figure" }
    const exercise = { type: "exercise", title: `Un exercice avec des mots ${words(40)}` }
    const sheet = preview(paragraph(30), figure, exercise, paragraph(25), figure)
    expect(sheet.total).toBe(56)
    expect([1, 3, 4].map((block) => sheet.isRest(0, 0, block))).toEqual([false, false, true])
  })

  it("encadrés, étapes, tableaux et explications simples comptent leur texte", () => {
    const sheet = preview(
      { type: "box", label: "Propriété", paragraphs: [words(20), words(10)] },
      { type: "steps", label: "Méthode", items: [words(10), words(10)] },
      { type: "table", caption: "Cap", headers: ["A", "B"], rows: [[words(2), words(3)]] },
      { type: "simple", text: words(5) },
    )
    expect(sheet.total).toBe(1 + 31 + 21 + 8 + 5)
  })

  it("les titres de la page et de la section comptent avec le bloc qui les suit", () => {
    const header = { title: words(20), intro: words(30) }
    const sheet = RevisionPreview.forSheet([{ header, sections: [section("Titre", paragraph(10), paragraph(5))] }])
    expect(sheet.total).toBe(20 + 30 + 1 + 10 + 5)
    expect([0, 1].map((block) => sheet.isRest(0, 0, block))).toEqual([false, true])
  })

  it("une page ou une section entière après la coupe est cachée d'un bloc", () => {
    const sheet = RevisionPreview.forSheet([
      { sections: [section("S1", paragraph(30), paragraph(25)), section("S2", paragraph(10))] },
      { sections: [section("Titre", paragraph(10))] },
    ])
    expect([sheet.isRest(0), sheet.isRest(0, 0)]).toEqual([false, false])
    expect([sheet.isRest(0, 1), sheet.isRest(1), sheet.isRest(1, 0, 0)]).toEqual([true, true, true])
  })
})

it("forTexts : la leçon et ses notions se coupent en fin de paragraphe, titres compris", () => {
  const sheet = RevisionPreview.forTexts([
    { title: null, blocks: [words(30), words(10)] },
    { title: "La notion", blocks: [words(10), words(5)] },
    { title: "Autre", blocks: [words(5)] },
  ])
  expect(sheet.isCut).toBe(true)
  // 2 + 40 + 10 atteint 50 au premier paragraphe de la notion.
  expect([sheet.isRest(0, 1), sheet.isRest(1, 0), sheet.isRest(1, 1), sheet.isRest(2)]).toEqual([false, false, true, true])
})

it("sans bloc, aucune coupe", () => {
  expect(RevisionPreview.forSheet([]).isCut).toBe(false)
  expect(RevisionPreview.forTexts([]).isCut).toBe(false)
})

describe("forNotions", () => {
  const { REMEMBER, METHOD, FIGURE, EXAMPLE, PRACTICE, PITFALL } = RevisionPreview
  const practice = new NotionPractice({ statement: "Calcule.", questions: [], digest: "0123456789abcdef" })
  const notion = (changes: Partial<ConstructorParameters<typeof NotionSheet>[0]> = {}) =>
    new NotionSheet({
      remember: "un",
      methodSteps: ["a", "b"],
      exampleStatement: "x",
      exampleSteps: ["c", "d"],
      pitfall: "p",
      figureKey: null,
      practice: null,
      ...changes,
    })

  it("compte les blocs du gabarit, une formule pour un mot, une figure pour aucun", () => {
    const sheet = notion({
      remember: "Pour $a$ et $b$ positifs",
      methodSteps: [words(2), words(3)],
      exampleStatement: words(4),
      exampleSteps: [words(1), words(1)],
      pitfall: words(5),
      figureKey: "f",
    })
    expect(RevisionPreview.forNotions([sheet]).total).toBe(5 + 5 + 4 + 2 + 5)
  })

  it("coupe après le bloc qui atteint 50 mots ; le reste se lit par notion et bloc", () => {
    const long = notion({ remember: words(30), methodSteps: [words(15), words(15)], figureKey: "f" })
    const sheet = RevisionPreview.forNotions([long, notion({ remember: words(10) })])
    expect(sheet.isCut).toBe(true)
    expect([REMEMBER, METHOD].map((block) => sheet.isRest(0, block))).toEqual([false, false])
    expect([FIGURE, EXAMPLE, PITFALL].map((block) => sheet.isRest(0, block))).toEqual([true, true, true])
    expect(sheet.isRest(1)).toBe(true)
  })

  it("CA-10 : l'entraînement est entre l'exemple et le piège, et ne compte aucun mot", () => {
    expect([REMEMBER, METHOD, FIGURE, EXAMPLE, PRACTICE, PITFALL]).toEqual([0, 1, 2, 3, 4, 5])
    const sheet = notion({
      remember: words(3),
      methodSteps: [words(1), words(1)],
      exampleStatement: words(1),
      exampleSteps: [words(1), words(1)],
      pitfall: words(2),
      practice,
    })
    expect(RevisionPreview.forNotions([sheet]).total).toBe(3 + 2 + 3 + 2)
  })

  it("CA-10 : une coupe avant l'entraînement le cache entier, une coupe après le garde entier", () => {
    const rest = (changes: Parameters<typeof notion>[0], ...blocks: number[]) => {
      const sheet = RevisionPreview.forNotions([notion({ ...changes, practice }), notion({ remember: words(5) })])
      return [sheet.isCut, ...blocks.map((block) => sheet.isRest(0, block))]
    }
    expect(rest({ remember: words(160) }, PRACTICE, PITFALL)).toEqual([true, true, true])
    expect(rest({ exampleStatement: words(160) }, EXAMPLE, PRACTICE)).toEqual([true, false, true])
    expect(rest({ pitfall: words(160) }, PRACTICE, PITFALL)).toEqual([true, false, false])
  })

  it("CA-2 : une notion sans entraînement n'en a pas la clé, et une clé inconnue reste visible", () =>
    expect(RevisionPreview.forNotions([notion({ remember: words(160) }), notion()]).isRest(0, PRACTICE)).toBe(false))

  it("une leçon courte n'a aucune coupe", () => expect(RevisionPreview.forNotions([notion(), notion()]).isCut).toBe(false))
})
