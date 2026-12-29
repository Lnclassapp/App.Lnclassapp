import { describe, expect, it, vi } from "vitest"
import { simpleFormat } from "#i18n/format.ts"
import { hasTranslation, l, t, tList } from "#i18n/server.ts"
import { errorMessage } from "#server/http/errors.ts"

describe("t", () => {
  it("les textes de Rails et ceux de rails-i18n", () => {
    expect(tList("date.month_names").length).toBeGreaterThanOrEqual(12)
    expect(l("2026-01-05", "%B")).toBe("janvier")
    expect(errorMessage("name", "blank")).toBe("doit être rempli(e)")
    expect(errorMessage("name", { code: "too_long", count: 40 })).toContain("40")
  })

  it("une clé absente lève en local, et s'affiche en production", () => {
    expect(() => t("amorcage.absent_key")).toThrow("amorcage.absent_key")
    expect(t("amorcage.absent_key", { default: "Défaut" })).toBe("Défaut")
    vi.stubEnv("NODE_ENV", "production")
    expect(t("amorcage.absent_key")).toBe("Translation missing: fr.amorcage.absent_key")
    vi.unstubAllEnvs()
    expect(hasTranslation("amorcage.absent_key")).toBe(false)
  })

  it("le pluriel français : 0 et 1,5 au singulier", () => {
    const days = (count: number) => t("datetime.distance_in_words.x_days", { count })
    expect([0, 1, 1.5, 2, 12].map(days)).toEqual(["0 jour", "1 jour", "1.5 jour", "2 jours", "12 jours"])
  })

  it("une valeur manquante lève, au lieu de laisser « %{…} » à l'écran", () => {
    expect(t("errors.locked.until", { time: "8 h 15" })).toBe("Trop de tentatives. Réessayez à 8 h 15.")
    expect(() => t("errors.locked.until", { other: 1 })).toThrow("time")
  })

  it("une branche ou une liste n'est pas un texte", () => {
    expect(() => t("date.month_names")).toThrow("texte attendu")
    expect(() => tList("errors.locked.until")).toThrow("liste attendue")
  })
})

describe("l", () => {
  const AT = new Date("2026-03-05T08:07:09.000Z")
  // Chaque valeur vient de I18n.l du vrai Rails.
  it.each(
    Object.entries({
      "%d": "05",
      "%-d": "5",
      "%e": " 5",
      "%A": "jeudi",
      "%a": "jeu",
      "%B": "mars",
      "%b": "mars",
      "%H": "08",
      "%-H": "8",
      "%I": "08",
      "%M": "07",
      "%S": "09",
      "%y": "26",
      "%Y": "2026",
      "%p": "AM",
      "%P": "am",
      "%Z": "GMT",
      "%z": "+0000",
      "%j": "064",
      "%u": "4",
      "%w": "4",
      "%^a": "JEU",
      "%l": " 8",
      "%k": " 8",
      "%%": "%",
      "%s": "1772698029",
      "%L": "000",
    }),
  )("%s → %j", (format, expected) => expect(l(AT, format)).toBe(expected))

  it("une date sans heure, un format inconnu, une date invalide", () => {
    expect(l("2026-12-01", "%-d %B %Y")).toBe("1 décembre 2026")
    expect(() => l(AT, "%Q")).toThrow("%Q")
    expect(() => l(AT, "absent_format")).toThrow("absent_format")
    expect(() => l("2026-13-01")).toThrow("date invalide")
  })
})

describe("simpleFormat", () => {
  it("retours à la ligne en fin de texte ou au milieu : même HTML que simple_format", () => {
    expect(simpleFormat("a\n\n\nb\r\n\r\n")).toBe("<p>a</p>\n\n<p>b</p>")
    expect(simpleFormat("\n\na\nb\n")).toBe("<p></p>\n\n<p>a\n<br />b</p>")
  })

  it("100 000 retours à la ligne ne bloquent pas le serveur", () => {
    const start = performance.now()
    expect(simpleFormat(`a${"\n".repeat(100_000)}b`)).toBe("<p>a</p>\n\n<p>b</p>")
    expect(performance.now() - start).toBeLessThan(500)
  })
})
