import { describe, expect, it } from "vitest"
import { Source } from "../../src/analytics/entities/source.ts"
import { stripEdgeSpaces } from "../../src/assessment/entities/text.ts"
import { summarizeLines } from "../../src/crm/entities/briefing-prompt.ts"
import { WhatsappDraftPrompt } from "../../src/crm/entities/whatsapp-draft-prompt.ts"
import { squish, strip } from "../../src/shared/natural-key.ts"
import { withoutTags } from "../../src/shared/plain-text.ts"
import { typedDate } from "../../src/shared/typed-date.ts"

const LONG = 100_000
const spaced = `a${" ".repeat(LONG)}b`
const opened = "<".repeat(LONG)
const READS: Readonly<Record<string, () => unknown>> = {
  strip: () => strip(spaced),
  squish: () => squish(spaced),
  stripEdgeSpaces: () => stripEdgeSpaces(spaced),
  "une source d'arrivée": () => Source.normalize(spaced),
  "une date saisie": () => typedDate(spaced),
  "une date faite de t": () => typedDate(`a${"t".repeat(LONG)}b`),
  "les balises d'un article": () => withoutTags(opened, " "),
  "un résumé d'appel": () => summarizeLines(opened, { lines: 3, line: 100 }),
  "un brouillon WhatsApp": () => WhatsappDraftPrompt.compose(opened),
}

describe("un texte forgé de 100 000 blancs ou « < » ne bloque pas le serveur", () => {
  for (const [name, read] of Object.entries(READS))
    it(name, () => {
      const started = performance.now()
      read()
      // Quelques millisecondes ; une recherche quadratique y passe des dizaines de secondes.
      expect(performance.now() - started).toBeLessThan(1500)
    })
})

it("les bords sont retirés, et le milieu gardé", () => {
  expect(strip(` \0\t a \n b \r\n\v\f `)).toBe("a \n b")
  expect(strip(" \t ")).toBe("")
  expect(stripEdgeSpaces("\u00a0 a \u00a0 b \u202f")).toBe("a \u00a0 b")
  expect(Source.normalize(" TikTok\n")).toBe("tiktok")
  expect(Source.normalize("\u00a0")).toBe("unknown")
})

it("les balises sont retirées comme par gsub, un « < » jamais fermé reste", () => {
  expect(withoutTags("<p>a<br>b</p>", " ")).toBe(" a b ")
  expect(withoutTags("a < b <<i>c> d < e", "")).toBe("a c> d < e")
  expect(withoutTags("rien", "")).toBe("rien")
})

it("une date saisie se lit avec son heure, l'année longue vaut `beyond`", () => {
  expect(typedDate("2026-12-19T10:00")).toBe("2026-12-19")
  expect(typedDate(" 19/12/2026  10:00:30.5Z ")).toBe("2026-12-19")
  expect(typedDate("2026-12-19t t10:00+0100")).toBe("2026-12-19")
  expect(typedDate("2026-02-30")).toBeNull()
  expect(typedDate("12027-02-28")).toBeNull()
  expect(typedDate("12027-02-28", "9999-12-31")).toBe("9999-12-31")
})
