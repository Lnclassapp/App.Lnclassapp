import { describe, expect, it } from "vitest"
import { ActivationCode } from "../../../src/billing/entities/activation-code.ts"

describe("ActivationCode", () => {
  it("l'alphabet compte 31 signes sans 0, O, 1, I ni L", () => {
    expect(ActivationCode.ALPHABET).toHaveLength(31)
    expect(new Set(ActivationCode.ALPHABET).size).toBe(31)
    expect(ActivationCode.ALPHABET).not.toMatch(/[0O1IL]/)
  })

  it("génère 12 signes de l'alphabet, différents d'un tirage à l'autre", () => {
    const codes = Array.from({ length: 50 }, ActivationCode.generate)
    for (const code of codes) expect(code).toMatch(new RegExp(`^[${ActivationCode.ALPHABET}]{12}$`))
    expect(new Set(codes).size).toBe(50)
  })

  it("normalise les minuscules, espaces et tirets", () => {
    expect(ActivationCode.normalize(" k7qh-m3xp 9tra ")).toBe("K7QHM3XP9TRA")
    expect(ActivationCode.normalize(null)).toBe("")
  })

  it("affiche par groupes de quatre", () => {
    expect(ActivationCode.format("K7QHM3XP9TRA")).toBe("K7QH-M3XP-9TRA")
  })

  it.each([
    ["K7QHM3XP9TRA", true],
    ["K7QHM3XP9TR0", false],
    ["K7QH", false],
  ])("reconnaît un code bien formé : %s", (code, expected) => {
    expect(ActivationCode.isWellFormed(code)).toBe(expected)
  })
})
