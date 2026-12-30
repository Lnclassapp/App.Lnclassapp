// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { NotionGaps } from "#web/screens/classroom/classroom-courses/notion-gaps.tsx"
import { mount, one, press, render, texts } from "../communication/support.tsx"

const awa = { displayName: "Awa Bamba", openedOn: "2026-10-12", failedSessionsCount: 2 }
const koffi = { displayName: "Koffi Yao", resolvedOn: "2026-10-15" }

it("CA-1 — l'encadré d'une notion nomme les élèves à revoir puis ceux qui ont levé leur lacune", async () => {
  const root = await render(<NotionGaps essentialSlug="thales" detail={{ pending: [awa], lifted: [koffi] }} />)
  const box = one(root, "aside#notion-gaps-thales[aria-labelledby=notion-gaps-thales-title]")
  expect(texts(box, "h3#notion-gaps-thales-title, h4")).toEqual(["Dans votre classe", "À revoir (1)", "Lacune levée (1)"])
  expect(texts(box, "li")).toEqual([
    expect.stringMatching(/^Awa Bamba depuis le 12 oct\.? · 2 copies ratées$/),
    expect.stringMatching(/^Koffi Yao levée le 15 oct\.?$/),
  ])
})

it("une liste vide n'est pas rendue", async () => {
  const root = await render(<NotionGaps essentialSlug="thales" detail={{ pending: [], lifted: [koffi] }} />)
  expect(texts(root, "h4")).toEqual(["Lacune levée (1)"])
})

it("une longue liste se déplie avec « Voir plus »", async () => {
  const pending = Array.from({ length: 12 }, (_, index) => ({ ...awa, displayName: `Élève ${index + 1}` }))
  const root = await mount(<NotionGaps essentialSlug="thales" detail={{ pending, lifted: [] }} />)
  const visible = () => root.querySelectorAll("li:not([hidden])").length
  const folded = visible()
  expect(folded).toBeLessThan(12)
  while (root.querySelector("aside button")) await press(one(root, "aside button"))
  expect(visible()).toBe(12)
})
