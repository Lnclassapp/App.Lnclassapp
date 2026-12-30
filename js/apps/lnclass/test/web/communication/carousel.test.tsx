// @vitest-environment happy-dom
import { act } from "react"
import { expect, it } from "vitest"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { Carousel, type CarouselProps } from "#web/screens/communication/messages/carousel.tsx"
import { card, mount, one, press, render, stubApi, texts } from "./support.tsx"

const SECTION = "section#student_home_announcements"
const official = card({ publicId: "d", title: "Devoirs communs", authorRole: "school_admin", official: true })
const fiches = card({ publicId: "f", title: "Nouvelles fiches", authorRole: "teacher", materials: "SVT" })
const rentree = card({ publicId: "r", title: "Rentrée" })
const ALL = [official, fiches, rentree]
const band = (cards: typeof ALL, props: Partial<CarouselProps> = {}) => <Carousel carousel={{ cards, anyReadable: true }} {...props} />

it("AN-10 — une section titrée pour les lecteurs d'écran, une carte par élément, dans l'ordre reçu", async () => {
  const section = one(await render(band(ALL), { role: null }), `${SECTION}.min-w-0.rounded-card.bg-mist.p-2\\.5`)
  expect(section.getAttribute("aria-labelledby")).toBe("student_home_announcements_title")
  const title = one(section, "h2#student_home_announcements_title.sr-only[tabindex='-1']")
  expect([title.textContent, title.className]).toEqual(["Annonces", "sr-only"])
  expect(section.querySelectorAll("ul.scrollbar-none.flex.snap-x > li.shrink-0.basis-11\\/12.snap-start")).toHaveLength(3)
  expect(section.querySelectorAll("ul.lg\\:-mx-1\\.5.lg\\:gap-0 > li.sm\\:basis-1\\/2.lg\\:px-1\\.5")).toHaveLength(3)
  expect(texts(section, "li article h3")).toEqual(["Devoirs communs", "Nouvelles fiches", "Rentrée"])
})

it("AN-13 — la croix partout sauf sur l'officielle ; nulle part pour la direction", async () => {
  const root = await render(band(ALL), { role: null })
  expect([...root.querySelectorAll("form")].map((form) => form.getAttribute("action"))).toEqual([
    "/announcements/f/dismissal",
    "/announcements/r/dismissal",
  ])
  expect((await render(band(ALL, { dismissible: false }), { role: "school_admin" })).querySelector("form")).toBeNull()
})

it("des points cachés, un par carte, le premier allumé ; aucun sur l'accueil élève ; jamais de lien", async () => {
  const root = await render(band([fiches, rentree]), { role: null })
  const pager = one(root, "div.hidden.justify-center[aria-hidden=true]")
  expect([...pager.children].map((dot) => dot.className)).toEqual(["h-1.5 w-4 rounded-full bg-brand", "h-1.5 w-1.5 rounded-full bg-line"])
  const student = await render(band([fiches, rentree], { student: true }))
  expect(one(student, SECTION).className).toBe("min-w-0 bg-mist py-3 lg:bg-transparent lg:p-0")
  expect(student.querySelector(".h-1\\.5")).toBeNull()
  for (const page of [root, student]) expect(page.querySelector("a")).toBeNull()
})

it("AN-12 — toutes masquées : la section reste, pour les seuls lecteurs d'écran chez l'élève", async () => {
  const adult = await render(band([]), { role: null })
  expect(one(adult, SECTION).querySelector("ul, a, p, div")).toBeNull()
  const section = one(await render(band([], { student: true })), `${SECTION}.sr-only`)
  expect([texts(section, "p"), section.querySelector("ul")]).toEqual([["Tu as masqué toutes les annonces."], null])
})

it("l'enseignant lit le titre « Annonces » dès l'ordinateur, tant qu'il reste une carte", async () => {
  const title = async (cards: typeof ALL) => one(await render(band(cards, { student: true }), { role: "teacher" }), "h2").className
  expect(await title([rentree])).toContain("lg:not-sr-only")
  expect(await title([])).toBe("sr-only")
})

it("masquer : la bande perd la carte, le titre prend le focus, « Annuler » la rend sans relire la page", async () => {
  const reply = (cards: typeof ALL, dismissed: boolean): DismissalReply => ({
    card: { ...fiches, dismissed },
    carousel: { cards, anyReadable: true },
  })
  const calls = stubApi({
    "POST /api/announcements/f/dismissal": {
      body: {
        ...reply([official, rentree], true),
        flash: { kind: "info", title: "Annonce masquée", message: "Elle n'apparaît plus sur ton accueil." },
      } satisfies DismissalReply,
    },
    "DELETE /api/announcements/f/dismissal": { body: reply(ALL, false) },
  })
  const root = await mount(
    <>
      {band(ALL, { student: true })}
      <Toasts flash={[]} />
    </>,
  )
  await press(one(root, "#announcement_f form button"))
  expect(texts(root, "li h3")).toEqual(["Devoirs communs", "Rentrée"])
  expect(document.activeElement?.id).toBe("student_home_announcements_title")
  expect(texts(root, "#toasts p")).toEqual(["Annonce masquée", "Elle n'apparaît plus sur ton accueil."])

  const undo = [...root.querySelectorAll<HTMLElement>("#toasts button")].find((button) => button.textContent === "Annuler")
  if (!undo) throw new Error("« Annuler » absent")
  await press(undo)
  expect([texts(root, "li h3"), texts(root, "#toasts p")]).toEqual([["Devoirs communs", "Nouvelles fiches", "Rentrée"], []])
  expect(calls).toEqual(["POST /api/announcements/f/dismissal", "DELETE /api/announcements/f/dismissal"])
})

it("les points n'apparaissent que si la bande défile, et suivent le défilement", async () => {
  const root = await mount(band(ALL), { role: null })
  const track = one(root, "ul")
  const pager = one(root, "div[aria-hidden=true].justify-center")
  const lefts = [-300, -10, 280]
  const size = (scrollWidth: number, scrollLeft: number) => {
    for (const [name, value] of Object.entries({ scrollWidth, scrollLeft, clientWidth: 300 }))
      Object.defineProperty(track, name, { value, configurable: true })
  }
  for (const [index, item] of [...track.children].entries()) item.getBoundingClientRect = () => new DOMRect(lefts[index], 0, 280, 100)
  const active = () => [...pager.children].findIndex((dot) => dot.classList.contains("bg-brand"))

  size(900, 290)
  act(() => void window.dispatchEvent(new Event("resize")))
  act(() => void track.dispatchEvent(new Event("scroll")))
  expect([pager.classList.contains("flex"), active()]).toEqual([true, 1])
  size(900, 600)
  act(() => void track.dispatchEvent(new Event("scroll")))
  expect(active()).toBe(2)
  size(301, 0)
  act(() => void window.dispatchEvent(new Event("resize")))
  expect(pager.classList.contains("hidden")).toBe(true)
})
