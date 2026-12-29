import { describe, expect, it } from "vitest"
import { clean, normalize, strip, stripEdges } from "../src/text.ts"

const LONG = 100_000

describe("les espaces d'une réponse", () => {
  it("strip retire les espaces ASCII et les nuls des deux bouts, et eux seuls", () => {
    expect(strip("\0 \t\n\v\f\r a  b \r\n\0")).toBe("a  b")
    expect(strip("\u00a0a\u00a0")).toBe("\u00a0a\u00a0")
    expect(["", " ", " \0 "].map(strip)).toEqual(["", "", ""])
  })

  it("stripEdges retire tous les espaces d'Unicode des deux bouts, sauf U+FEFF", () => {
    expect(stripEdges("\u3000\u00a0 a \u2003b\u202f\u0085 ")).toBe("a \u2003b")
    expect(stripEdges("\ufeffa\ufeff")).toBe("\ufeffa\ufeff")
  })

  // Une recherche quadratique y passerait plusieurs secondes.
  it.each([
    ["strip", strip, " "],
    ["strip, retours à la ligne", strip, "\n"],
    ["clean", clean, " "],
    ["stripEdges", stripEdges, "\u00a0"],
    ["normalize", normalize, "\u00a0"],
  ] as const)("%s : 100 000 espaces entre deux lettres ne bloquent pas le serveur", (_name, rule, space) => {
    const answer = `a${space.repeat(LONG)}b`
    const started = performance.now()
    const result = rule(answer)
    expect(performance.now() - started).toBeLessThan(500)
    expect(result).toBe(rule === normalize ? "a b" : answer)
  })
})
