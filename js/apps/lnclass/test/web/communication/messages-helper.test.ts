import { expect, it } from "vitest"
import { announcementExcerpt, announcementSignature } from "#web/screens/communication/messages-helper.ts"

type Signed = Parameters<typeof announcementSignature>[0]
const signature = (card: Partial<Signed>) =>
  announcementSignature({ authorRole: "teacher", gender: "male", lastName: "Kouassi", materials: null, ...card })

it("AN-01 — l'équipe signe « Lnclass »", () => expect(signature({ authorRole: "team", lastName: "Traoré" })).toBe("Lnclass"))

it("AN-05, EPM-21 — l'enseignant : civilité, nom, matières", () => {
  expect(signature({ materials: "SVT" })).toBe("M. Kouassi · SVT")
  expect(signature({ gender: "female", lastName: "Bamba", materials: "Français" })).toBe("Mme Bamba · Français")
  expect(signature({ materials: "PC, SVT" })).toBe("M. Kouassi · PC, SVT")
  expect(signature({})).toBe("M. Kouassi")
})

it("AN-03 — la direction : « Mme Kamaté · Direction »", () =>
  expect(signature({ authorRole: "school_admin", gender: "female", lastName: "Kamaté" })).toBe("Mme Kamaté · Direction"))

it("un auteur anonymisé garde sa seule fonction", () => {
  const gone = { lastName: null, gender: null }
  expect(signature({ ...gone, materials: "PC, SVT" })).toBe("PC, SVT")
  expect(signature({ ...gone, authorRole: "school_admin" })).toBe("Direction")
  expect(signature(gone)).toBe("")
})

it("l'extrait : dix mots puis « … » ; dix ou moins, le texte tel quel ; une espace insécable ne coupe pas", () => {
  expect(announcementExcerpt("Un deux\ntrois  quatre cinq six sept huit neuf dix onze")).toBe(
    "Un deux trois quatre cinq six sept huit neuf dix…",
  )
  expect(announcementExcerpt("Un  deux trois quatre cinq six sept huit neuf dix")).toBe("Un  deux trois quatre cinq six sept huit neuf dix")
  expect(announcementExcerpt("Un deux trois quatre cinq six sept huit neuf dix\u00a0!")).toBe(
    "Un deux trois quatre cinq six sept huit neuf dix\u00a0!",
  )
})
