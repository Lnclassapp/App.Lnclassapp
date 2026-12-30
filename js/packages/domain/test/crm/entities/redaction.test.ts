import { describe, expect, it } from "vitest"
import { Redaction } from "../../../src/crm/entities/redaction.ts"

describe("Redaction", () => {
  it.each([
    "0701020304",
    "07 01 02 03 04",
    "07.01.02.03.04",
    "+225 05 01 02 03 04",
    "225 0101020304",
    "+2250501020304",
    "00225 07.01.02.03.04",
    "225  0701020304",
  ])("un numéro ivoirien est masqué : %s", (number) => {
    expect(Redaction.call(`Rappeler au ${number} demain`)).toBe("Rappeler au [numéro] demain")
  })

  it.each(["Classe de 120 élèves, budget 0201020304", "07010203045", "07  01020304"])("les autres chiffres restent : %s", (text) => {
    expect(Redaction.call(text)).toBe(text)
  })

  // Sorties relevées sur l'entité de Rails.
  it.each<[string, string[], string]>([
    ["Awa Koné a dit que KONÉ rappellera", ["Awa Koné"], "[contact] a dit que [contact] rappellera"],
    ["0701020304x", [], "[numéro]x"],
    ["Jean-Pierre et jean  pierre", ["Jean Pierre"], "[contact]-[contact] et [contact]"],
    ["École élan", ["Élan"], "École [contact]"],
    ["Awa", ["Aw A"], "Awa"],
    ["aKoné, Koné2", ["Koné"], "aKoné, [contact]2"],
    ["ali et Alice", ["Ali B."], "[contact] et Alice"],
    ["ali b. là", ["Ali B."], "[contact] là"],
    ["x\u00a0Awa Koné", ["Awa\u00a0Koné"], "x\u00a0[contact]"],
  ])("les noms des contacts sont masqués, entiers ou par partie, sans tenir compte de la casse : %s", (text, names, expected) => {
    expect(Redaction.call(text, { names })).toBe(expected)
  })

  it.each([null, "", "  "])("un texte vide reste absent : %j", (text) => {
    expect(Redaction.call(text, { names: ["Awa", null] })).toBeNull()
  })
})
