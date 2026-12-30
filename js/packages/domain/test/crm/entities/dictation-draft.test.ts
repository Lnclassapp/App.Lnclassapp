import { describe, expect, it } from "vitest"
import { DictationDraft } from "../../../src/crm/entities/dictation-draft.ts"
import { DictationPrompt } from "../../../src/crm/entities/dictation-prompt.ts"

const ANSWER = {
  kind: "call",
  outcome: "positive",
  contact_name: "Mme Kouassi",
  next_step: "Envoyer la plaquette",
  note: "Directrice intéressée.",
  follow_up_in_days: 3,
}
const parse = (answer: object) => DictationDraft.parse(JSON.stringify(answer))
const fallback = (note: string) => ({
  kind: null,
  outcome: null,
  contactName: null,
  nextStep: null,
  note,
  followUpInDays: null,
  structured: false,
})

describe("DictationDraft", () => {
  it("une réponse conforme est structurée, entourée ou non d'un bloc de code", () => {
    const expected = {
      kind: "call",
      outcome: "positive",
      contactName: "Mme Kouassi",
      nextStep: "Envoyer la plaquette",
      note: "Directrice intéressée.",
      followUpInDays: 3,
      structured: true,
    }
    const json = JSON.stringify(ANSWER)
    for (const text of [json, `\`\`\`json\n${json}\n\`\`\``, ` \`\`\`JSON\n${json}\`\`\` `])
      expect(DictationDraft.parse(text)).toEqual(expected)
  })

  it("les champs facultatifs peuvent être nuls ou absents", () => {
    const { kind, outcome, note } = ANSWER
    for (const answer of [
      { ...ANSWER, contact_name: null, next_step: null, follow_up_in_days: null },
      { kind, outcome, note },
    ])
      expect(parse(answer)).toMatchObject({ structured: true, contactName: null, nextStep: null, followUpInDays: null })
  })

  it("CA-27 : un texte libre devient la note", () => {
    const text = "J'ai appelé la directrice, elle veut une démo la semaine prochaine."
    expect(DictationDraft.parse(text)).toEqual(fallback(text))
  })

  it.each<[string, object]>([
    ["clé inconnue", { extra: "x" }],
    ["type hors liste", { kind: "email" }],
    ["type absent", { kind: null }],
    ["issue hors liste", { outcome: "great" }],
    ["0 jour", { follow_up_in_days: 0 }],
    ["91 jours", { follow_up_in_days: 91 }],
    ["jours en texte", { follow_up_in_days: "3" }],
    ["note en nombre", { note: 12 }],
    ["note trop longue", { note: "x".repeat(2001) }],
    ["suite trop longue", { next_step: "x".repeat(201) }],
    ["nom trop long", { contact_name: "x".repeat(81) }],
  ])("le schéma est fermé : %s", (_title, change) => {
    expect(parse({ ...ANSWER, ...change })).toMatchObject({ structured: false, kind: null })
  })

  // JSON.parse de Ruby lit 3.0 comme un décimal, et refuse une clé répétée.
  it.each([
    ["un nombre décimal", '{"kind":"call","outcome":"positive","note":"x","follow_up_in_days":3.0}'],
    ["une clé répétée", '{"kind":"call","kind":"visit","outcome":"positive","note":"x"}'],
  ])("%s est hors schéma, comme en Ruby", (_title, text) => {
    expect(DictationDraft.parse(text).structured).toBe(false)
  })

  it.each(["[1,2]", "42", "NaN", '{"a":1,}', "null", ""])("tout ce qui n'est pas un objet retombe sur le texte : %j", (text) => {
    expect(DictationDraft.parse(text)).toEqual(fallback(text))
  })

  it("la note de repli est sans balise ni caractère de contrôle, coupée à 2 000 caractères", () => {
    expect(DictationDraft.parse("a<b\n>c\u0085\u0007\td").note).toBe("ac\td")
    const { note } = DictationDraft.parse(`<b>Bonjour</b> <script>alert(1)</script>${"a".repeat(3000)}`)
    expect(note).toBe(`Bonjour alert(1)${"a".repeat(1984)}`)
  })

  it.each<[object, string]>([
    [{ transcription: "Texte dicté", foo: 1 }, "Texte dicté"],
    [{ transcription: false, note: "Note gardée", foo: 1 }, "Note gardée"],
    [{ note: "Note seule", foo: 1 }, "Note seule"],
    [{ foo: 1 }, '{"foo":1}'],
    [{ transcription: 12 }, '{"transcription":12}'],
  ])("hors schéma, le champ de texte fait la note, sinon le texte brut : %j", (answer, note) => {
    expect(parse(answer).note).toBe(note)
  })

  it("le contenu gardé se relit à l'identique, structuré ou non", () => {
    for (const draft of [parse(ANSWER), DictationDraft.parse("texte libre")])
      expect(DictationDraft.fromContent(draft.toContent())).toEqual(draft)
    expect(DictationDraft.fromContent("n'importe quoi")).toEqual(fallback("n'importe quoi"))
    expect(DictationDraft.fromContent(null)).toEqual(fallback(""))
  })

  it("le contenu gardé a la forme de Rails", () => {
    expect(parse({ ...ANSWER, contact_name: null, next_step: "é/", note: "n\n" }).toContent()).toBe(
      '{"kind":"call","outcome":"positive","contact_name":null,"next_step":"é/","note":"n\\n","follow_up_in_days":3,"structured":true}',
    )
  })

  it("la consigne demande le schéma fermé et donne la date du jour, sans identité", () => {
    const [system, user] = DictationPrompt.messages({ today: "2026-11-05" })
    expect([system?.role, user?.role]).toEqual(["system", "user"])
    expect(user?.content).toBe(
      "Date du jour : 2026-11-05. Écoute l'enregistrement joint et réponds par l'objet JSON demandé, sans autre texte.",
    )
    for (const key of DictationDraft.KEYS) expect(system?.content).toContain(`"${key}"`)
  })
})
