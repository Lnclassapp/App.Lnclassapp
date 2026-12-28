import { describe, expect, it } from "vitest"
import { PedagogyReportPrompt, type PedagogyReportPromptFields } from "../../../src/crm/entities/pedagogy-report-prompt.ts"

const build = (fields: Partial<PedagogyReportPromptFields> = {}) =>
  new PedagogyReportPrompt({
    schoolId: 7,
    activeStudentsCount: 12,
    assignmentsCount: 4,
    submissionRate: 62,
    averagePercent: 71,
    subjects: [{ name: "Mathématiques", category: "science", averagePercent: 64, sessionsCount: 30 }],
    gaps: [{ name: "Les fractions", courseName: "Maths 6e", studentsCount: 9 }],
    ...fields,
  })
const factsOf = (built: PedagogyReportPrompt) => built.messages[1]?.content ?? ""

describe("PedagogyReportPrompt", () => {
  it.each([
    [12, 4, true],
    [0, 4, true],
    [12, 0, true],
    [0, 0, false],
  ])("l'activité, c'est au moins un élève actif ou un devoir : %d, %d", (activeStudentsCount, assignmentsCount, expected) => {
    expect(build({ activeStudentsCount, assignmentsCount }).isActivity).toBe(expected)
  })

  it("les messages portent les chiffres, rien qui nomme l'école ; un taux inconnu n'est pas zéro", () => {
    expect(build().messages.map(({ role }) => role)).toEqual(["system", "user"])
    expect(factsOf(build({ averagePercent: null }))).toBe(
      [
        "Période : 30 derniers jours",
        "Élèves actifs : 12",
        "Devoirs donnés : 4",
        "Taux de rendu des devoirs : 62 %",
        "Réussite moyenne : non disponible",
        "Réussite par matière :",
        "- Mathématiques : 64 % (30 exercices terminés)",
        "Lacunes les plus fréquentes (nombre d'élèves concernés) :",
        "- Les fractions (Maths 6e) : 9 élèves",
      ].join("\n"),
    )
    expect(factsOf(build({ submissionRate: null }))).toContain("Taux de rendu des devoirs : non disponible")
    expect(factsOf(build({ submissionRate: 0 }))).toContain("Taux de rendu des devoirs : 0 %")
  })

  it("sans matière ni lacune, on écrit « aucune »", () => {
    expect(factsOf(build({ subjects: [], gaps: [] })).match(/- aucune/g)).toHaveLength(2)
  })

  it("même empreinte que Rails, stable, et qui change avec un chiffre", () => {
    expect(build({ averagePercent: null }).fingerprint).toBe("a3b79a89ba5f326585b3ef8383fcde4aa9974e0dc850ab44a5dab0d16ba7066b")
    const { fingerprint } = build()
    expect(build().fingerprint).toBe(fingerprint)
    for (const change of [{ activeStudentsCount: 13 }, { gaps: [] }]) expect(build(change).fingerprint).not.toBe(fingerprint)
  })

  it("la synthèse tient en six lignes de 400 caractères, sans balise ni puce", () => {
    expect(PedagogyReportPrompt.summarize("<b>Un</b>\n- Deux\n\n3) Trois\n* Quatre\nCinq\nSix\nSept")).toBe(
      "Un\nDeux\nTrois\nQuatre\nCinq\nSix",
    )
    expect(PedagogyReportPrompt.summarize("a".repeat(900))).toBe("a".repeat(400))
    for (const empty of ["  \n <br> ", null]) expect(PedagogyReportPrompt.summarize(empty)).toBeNull()
  })
})
