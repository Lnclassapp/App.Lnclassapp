// @vitest-environment happy-dom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { SchoolRow, SchoolSearchModel, SchoolSearchReply } from "#contracts/school/school-searches.ts"
import { SchoolSearchField } from "#web/screens/school/school-searches/field.tsx"

vi.stubGlobal("__ASSETS_VERSION__", "test")
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

const row = (publicId: string, name = publicId): SchoolRow => ({ publicId, name, drenaName: "Tiassalé" })
const EMPTY: SchoolSearchModel = { chosen: null, result: null, term: null }
const CHOSEN: SchoolSearchModel = { ...EMPTY, chosen: row("sch_choisi", "Lycée choisi") }
const PAIX = "/api/schools/search?q=paix"
const json = (body: unknown, status = 200) => Response.json(body, { status })
const found = (rows: SchoolRow[], more = false) => json({ result: { rows, more } } satisfies SchoolSearchReply)

let root: Root
const [onPicked, onCleared, fetched, submitted] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()]
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    "fetch",
    fetched.mockImplementation(async () => found([row("sch_1"), row("sch_2")], true)),
  )
  document.body.innerHTML = "<main></main>"
  root = createRoot(document.querySelector("main") as HTMLElement)
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.useRealTimers()
  vi.resetAllMocks()
})

const show = (search: SchoolSearchModel) =>
  act(async () =>
    root.render(
      <form onSubmit={submitted}>
        <SchoolSearchField scope="teacher_registration" search={search} onPicked={onPicked} onCleared={onCleared} />
      </form>,
    ),
  )
const input = () => document.querySelector("#school_q") as HTMLInputElement
const results = () => document.querySelector("#school_results") as HTMLElement
const radios = () => [...results().querySelectorAll<HTMLInputElement>("input[type=radio]")]
const checked = () => radios().find((radio) => radio.checked)?.value ?? null
const urls = () => fetched.mock.calls.map(([url]) => url)
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const type = (value: string) =>
  act(async () => {
    // React ne voit la frappe que par le vrai setter du navigateur.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input(), value)
    input().dispatchEvent(new Event("input", { bubbles: true }))
  })
const enter = async () => {
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  await act(async () => input().dispatchEvent(event))
  return event.defaultPrevented
}
const click = (element: HTMLElement | null | undefined) => act(async () => element?.click())

it("cherche 300 ms après la dernière frappe, avec la saisie sans ses espaces", async () => {
  await show(EMPTY)
  await type("  ND paix")
  await wait(299)
  await type("  ND paix tiassalé ")
  await wait(299)
  expect(urls()).toEqual([])
  await wait(1)
  expect(urls()).toEqual([`/api/schools/search?q=${encodeURIComponent("ND paix tiassalé")}`])
  expect([results().querySelector("legend")?.textContent, checked()]).toEqual(["2 établissements trouvés.", null])
  expect(results().textContent).toContain("Plus de 20 établissements : ajoutez un mot pour affiner.")
})

it("sous 2 lettres ou chiffres (espaces et ponctuation ne comptent pas), la liste se vide sans demande", async () => {
  for (const value of ["", "a", " é ", "a-.'"]) {
    await show(CHOSEN)
    await type("paix")
    await wait(300)
    fetched.mockClear()
    await type(value)
    await wait(300)
    expect([urls(), results().childNodes.length], value).toEqual([[], 0])
  }
})

it("la même recherche repart ; une réponse en retard ne remplace pas la suivante", async () => {
  await show(EMPTY)
  const late = Promise.withResolvers<Response>()
  fetched.mockImplementationOnce(() => late.promise)
  await type("paix")
  await enter()
  expect(results().getAttribute("aria-busy")).toBe("true")
  await enter()
  expect(urls()).toEqual([PAIX, PAIX])
  await act(async () => late.resolve(found([row("sch_retard")])))
  expect(radios().map(({ value }) => value)).toEqual(["sch_1", "sch_2"])
  expect(results().hasAttribute("aria-busy")).toBe(false)
})

it("Entrée cherche tout de suite, sans envoyer le formulaire, et annule la recherche en attente", async () => {
  await show(EMPTY)
  await type("cocody")
  expect(await enter()).toBe(true)
  await wait(300)
  expect(urls()).toEqual(["/api/schools/search?q=cocody"])
  expect(submitted).not.toHaveBeenCalled()
})

it("une nouvelle frappe, ou Entrée, retire le choix fait et le dit une fois ; rien à retirer, rien de dit", async () => {
  await show(CHOSEN)
  expect(checked()).toBe("sch_choisi")
  await type("lyc")
  await type("lycé")
  expect([checked(), onCleared.mock.calls.length]).toEqual([null, 1])

  await click(radios()[0])
  await enter()
  expect([checked(), onCleared.mock.calls.length]).toEqual([null, 2])
})

it("un résultat coché replie la liste sur lui, retire « Plus de 20 » et le dit avec son identifiant", async () => {
  await show(EMPTY)
  await type("paix")
  await wait(300)
  await click(radios()[1])
  expect([radios().map(({ value }) => value), checked()]).toEqual([["sch_2"], "sch_2"])
  expect(results().textContent).not.toContain("Plus de 20")
  expect(onPicked.mock.calls).toEqual([["sch_2"]])
})

it("une liste qui n'arrive pas : l'état d'erreur, et « Réessayer » relance la même recherche", async () => {
  const failures: [() => Promise<Response>, string][] = [
    [async () => json(null, 500), "Vérifie ta connexion, puis réessaie."],
    [async () => Promise.reject(new TypeError("réseau")), "Vérifie ta connexion, puis réessaie."],
    [async () => json({ error: "rate_limited" }, 429), "Trop de recherches depuis cette connexion."],
  ]
  await show(EMPTY)
  for (const [failure, message] of failures) {
    fetched.mockClear()
    fetched.mockImplementationOnce(failure)
    await type("paix")
    await enter()
    expect(results().querySelector("[role=alert]")?.textContent).toContain(message)
    await click(results().querySelector("button"))
    expect([urls(), radios().length]).toEqual([[PAIX, PAIX], 2])
  }
})

it("un choix fait pendant une recherche qui échoue est retiré", async () => {
  await show(CHOSEN)
  const late = Promise.withResolvers<Response>()
  fetched.mockImplementationOnce(() => late.promise)
  await type("paix")
  await enter()
  await click(radios()[0])
  onCleared.mockClear()
  await act(async () => late.resolve(json(null, 500)))
  expect([radios().length, onCleared.mock.calls.length]).toEqual([0, 1])
})

it("la page quittée annule la recherche en attente", async () => {
  await show(EMPTY)
  await type("lycee")
  await act(async () => root.render(null))
  await wait(300)
  expect(urls()).toEqual([])
})
