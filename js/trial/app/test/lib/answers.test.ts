import { gradeCopy } from "@lnclass/grader"
import { describe, expect, it } from "vitest"
import { countAnswered, isAnswered, isCounted, readyMadeAnswers, shown, startingAnswers } from "../../src/lib/answers.ts"
import { isNumber, toggleSign } from "../../src/lib/number-input.ts"
import { isHtml, toHtml, withSlots } from "../../src/lib/rich-text.ts"
import { solutionLines } from "../../src/lib/solution.ts"
import { packOf } from "../support.ts"

const packs = [packOf(0), packOf(1), packOf(2)]
const questions = packs.flatMap((pack) => pack.questions)

describe("les réponses envoyées", () => {
  it("la copie toute faite est juste partout : le même noteur que le serveur le dit", () => {
    for (const pack of packs) expect(gradeCopy(pack.questions, readyMadeAnswers(pack)).percent).toBe(100)
  })

  it("une copie vide vaut 0", () => {
    for (const pack of packs) expect(gradeCopy(pack.questions, startingAnswers(pack)).percent).toBe(0)
  })

  it("compte comme répondues toutes les questions de la copie toute faite, et aucune de la copie vide sauf l'ordre", () => {
    for (const pack of packs) {
      const counted = pack.questions.filter(isCounted)
      expect(countAnswered(counted, readyMadeAnswers(pack))).toBe(counted.length)
      expect(countAnswered(counted, startingAnswers(pack))).toBe(counted.filter((one) => one.kind === "ordering").length)
    }
  })

  it("une réponse à moitié faite n'est pas répondue", () => {
    const of = (kind: string) => questions.find((one) => one.kind === kind) ?? expect.fail(`pas de question ${kind}`)
    expect(isAnswered(of("matching"), { display_order: ["1", "", "0"] })).toBe(false)
    expect(isAnswered(of("written"), { response_text: "   " })).toBe(false)
    expect(isAnswered(of("choice"), { display_order: [] })).toBe(false)
  })

  it("ce qui part est le rang affiché, pas le rang de la base", () => {
    const [question] = questions
    if (!question) throw new Error("aucune question")
    const turned = { ...question, display: [...question.display].reverse() }
    expect(shown(turned).map(({ index }) => index)).toEqual(turned.display.map((_, index) => index))
    expect(shown(turned).map(({ answer }) => answer)).toEqual(turned.display.map((rank) => turned.answers[rank]))
  })

  it("le corrigé a une ligne pour chaque question notée", () => {
    for (const question of questions.filter(isCounted)) expect(solutionLines(question)).not.toEqual([])
  })
})

describe("ce que l'élève tape", () => {
  it("lit les nombres comme le site", () => {
    for (const text of ["3", "-2,5", "−2.5", " 1 200 ", "12\u202f000"]) expect(isNumber(text)).toBe(true)
    for (const text of ["", "-", "3,", "2 cm", "1e3"]) expect(isNumber(text)).toBe(false)
  })
  it("± met et enlève le signe", () => {
    expect(["3", "-3", "−3", ""].map(toggleSign)).toEqual(["-3", "3", "3", "-"])
  })
  it("un signe < dans une réponse n'est pas du HTML", () => {
    expect(isHtml("a < b et b > c")).toBe(false)
    expect(toHtml("a < b & c")).toBe("a &lt; b &amp; c")
    expect(toHtml("<strong>a</strong>")).toBe("<strong>a</strong>")
    expect(toHtml("<img src=x onerror=alert(1)>")).toBe("&lt;img src=x onerror=alert(1)&gt;")
    expect(withSlots("a ___ b ___")).toBe('a <span data-slot="0"></span> b <span data-slot="1"></span>')
  })
})
