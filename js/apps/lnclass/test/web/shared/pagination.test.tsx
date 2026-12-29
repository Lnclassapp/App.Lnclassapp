// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { Pagination } from "#web/components/pagination.tsx"
import { render } from "../communication/support.tsx"

const nav = async (page: number, path: string) =>
  [...(await render(<Pagination page={page} pages={3} />, { path })).querySelectorAll("nav > a, nav > button")].map((element) => ({
    tag: element.localName,
    href: element.getAttribute("href"),
    rel: element.getAttribute("rel"),
    disabled: element.hasAttribute("disabled"),
  }))

it("comme en Rails, un sens sans page est un bouton désactivé, et l'adresse range ses filtres par nom", async () => {
  const button = { tag: "button", href: null, rel: null, disabled: true }
  expect(await nav(1, "/liste?period=30d")).toEqual([button, { tag: "a", href: "/liste?page=2&period=30d", rel: "next", disabled: false }])
  expect(await nav(3, "/liste?page=3&campaign=a")).toEqual([
    { tag: "a", href: "/liste?campaign=a&page=2", rel: "prev", disabled: false },
    button,
  ])
})

it("rien pour une seule page", async () => {
  expect((await render(<Pagination page={1} pages={1} />)).querySelector("nav")).toBeNull()
})
