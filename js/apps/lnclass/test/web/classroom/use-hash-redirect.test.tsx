// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { useHashRedirect } from "#web/screens/classroom/use-hash-redirect.ts"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
const HASH = "fiche-de-revision"
const URL_VALUE = "/courses/maths/fiche"
const replaced: string[] = []
/** Le vrai stockage : une fois remplacé, `window.sessionStorage` rend le faux. */
const storage = window.sessionStorage

function Page({ url }: { url: string }) {
  useHashRedirect(HASH, url)
  return null
}
/** Une visite : la page se monte, puis s'en va. */
const visit = (url = URL_VALUE) => {
  const root = createRoot(document.createElement("div"))
  act(() => root.render(<Page url={url} />))
  act(() => root.unmount())
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 })
  sessionStorage.clear()
  replaced.length = 0
  window.location.hash = `#${HASH}`
  vi.spyOn(window.location, "replace").mockImplementation((url) => void replaced.push(String(url)))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test("remplace la visite une fois, même remontée aussitôt", () => {
  for (const wait of [0, 30, 30]) {
    vi.setSystemTime(Date.now() + wait)
    visit()
  }
  expect(replaced).toEqual([URL_VALUE])
})

test("redirige de nouveau une fois les 10 secondes passées, puis se protège encore", () => {
  visit()
  vi.setSystemTime(1_009_999)
  visit()
  expect(replaced).toEqual([URL_VALUE])
  vi.setSystemTime(1_010_000)
  visit()
  visit()
  expect(replaced).toEqual([URL_VALUE, URL_VALUE])
})

test("une horloge qui recule compte comme récente", () => {
  visit()
  vi.setSystemTime(500_000)
  visit()
  expect(replaced).toEqual([URL_VALUE])
})

test("une autre paire d'adresses redirige une fois", () => {
  visit()
  visit("/courses/physique/fiche")
  expect(replaced).toEqual([URL_VALUE, "/courses/physique/fiche"])
})

test("sans l'ancre, rien", () => {
  window.location.hash = "#autre"
  visit()
  expect(replaced).toEqual([])
})

test.each([
  ["sans marqueur", null],
  ["avec un vieux marqueur", "1"],
])("stockage refusé %s : jamais de redirection", (_, old) => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
  const setItem = () => {
    throw new Error("stockage refusé")
  }
  vi.stubGlobal("sessionStorage", { getItem: () => old, setItem })
  visit()
  visit()
  vi.stubGlobal("sessionStorage", storage)
  expect(replaced).toEqual([])
})
