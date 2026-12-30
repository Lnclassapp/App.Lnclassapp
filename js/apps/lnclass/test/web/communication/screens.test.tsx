// @vitest-environment happy-dom
import { expect, it } from "vitest"
import type { InboxModel } from "#contracts/communication/inboxes.ts"
import type { ModerationModel, ModerationRow } from "#contracts/communication/moderations.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { Inbox } from "#web/screens/communication/inboxes/show.tsx"
import { Moderation } from "#web/screens/communication/moderations/index.tsx"
import { displayDates } from "#web/screens/communication/moderations/moderated-message.tsx"
import { card, mount, one, press, render, stubApi, texts } from "./support.tsx"

const fiches = card({ publicId: "f", title: "Nouvelles fiches", authorRole: "teacher", materials: "SVT" })
const official = card({ publicId: "d", title: "Devoirs communs", authorRole: "school_admin", official: true })
const inbox = (model: Partial<InboxModel> = {}) => (
  <Inbox model={{ cards: [fiches, official], page: 1, pages: 1, teacherAnnouncements: false, ...model }} />
)
const BACK = "#main nav:not(#announcement-tabs) a"

it("AN-10 — l'élève : retour à l'accueil, sans onglets, la croix sauf sur l'officielle", async () => {
  const root = await render(inbox())
  expect(texts(root, "h1")).toEqual(["Annonces"])
  expect(root.textContent).toContain("Les annonces de tes enseignants, de ta direction et de Lnclass.")
  expect(one(root, BACK).getAttribute("href")).toBe("/students")
  expect(root.querySelector("#announcement-tabs")).toBeNull()
  expect(texts(root, "ul#announcements.grid.gap-3 > li > article h3")).toEqual(["Nouvelles fiches", "Devoirs communs"])
  expect(root.querySelectorAll("article form")).toHaveLength(1)
  one(root, "#announcement_f form")
})

it("AN-05, AN-02 — les adultes : aucune croix ; retour pour l'enseignant, onglets pour la direction", async () => {
  const teacher = await render(inbox(), { role: "teacher" })
  expect(one(teacher, BACK).getAttribute("href")).toBe("/teachers")
  expect(teacher.textContent).toContain("Les annonces qui vous sont adressées.")
  expect(teacher.querySelector("#announcement-tabs, article form")).toBeNull()
  expect((await render(inbox({ teacherAnnouncements: true }), { role: "teacher" })).querySelectorAll("#announcement-tabs a")).toHaveLength(
    2,
  )
  const direction = await render(inbox({ cards: [] }), { role: "school_admin" })
  expect(direction.querySelectorAll("#announcement-tabs a")).toHaveLength(3)
  expect(direction.querySelector(BACK)).toBeNull()
  expect(direction.textContent).toContain("Les annonces de l'équipe Lnclass et de votre direction apparaîtront ici.")
})

it("AN-11 — rien à lire ; plusieurs pages : la suivante", async () => {
  const empty = await render(inbox({ cards: [] }))
  expect(empty.querySelector("ul#announcements")).toBeNull()
  expect(empty.textContent).toContain("Aucune annonce pour le moment.")
  one(await render(inbox({ pages: 2 })), "a[href='/announcements?page=2']")
})

it("AN-12 — masquer dans la liste : la carte devient « Masquée » sur place, puis « Réafficher » la rend", async () => {
  const carousel = { cards: [], anyReadable: true }
  stubApi({
    "POST /api/announcements/f/dismissal": { body: { card: { ...fiches, dismissed: true }, carousel } },
    "DELETE /api/announcements/f/dismissal": { body: { card: fiches, carousel } },
  })
  const root = await mount(inbox())
  await press(one(root, "#announcement_f form button"))
  expect([texts(root, "#announcement_f .ui-badge"), texts(root, "#announcement_f form button")]).toEqual([["Masquée"], ["Réafficher"]])
  await press(one(root, "#announcement_f form button"))
  expect(one(root, "#announcement_f form button").getAttribute("aria-label")).toBe("Masquer l'annonce « Nouvelles fiches »")
  expect(texts(root, "li h3")).toEqual(["Nouvelles fiches", "Devoirs communs"])
})

it("AN-13 — un refus se dit et ne change rien", async () => {
  const flash = { kind: "alert", message: "Cette annonce ne peut pas être masquée." }
  stubApi({ "POST /api/announcements/f/dismissal": { status: 403, body: { error: "forbidden", flash } } })
  const root = await mount(
    <>
      {inbox()}
      <Toasts flash={[]} />
    </>,
  )
  await press(one(root, "#announcement_f form button"))
  expect(texts(root, "#toasts [role=alert] p")).toContain(flash.message)
  expect(root.querySelector(".ui-badge")).toBeNull()
})

const row = (attributes: Partial<ModerationRow> = {}): ModerationRow => ({
  card: fiches,
  schoolName: "Collège Les Lauriers",
  status: "published",
  at: "2026-10-03T08:00:00.000Z",
  lastDay: "2026-11-01" as ModerationRow["lastDay"],
  ...attributes,
})
const moderation = (model: Partial<ModerationModel> = {}) => <Moderation model={{ rows: [row()], q: "", page: 1, pages: 1, ...model }} />
const PATH = "/announcements/moderation"

it("les dates : publiée ou programmée, avec « 1ᵉʳ »", () => {
  expect(displayDates(row())).toBe("Publiée le 3 oct. · jusqu'au 1ᵉʳ nov.")
  expect(displayDates(row({ status: "scheduled", at: "2026-10-05T10:00:00.000Z" }))).toBe("Programmée le 5 oct. à 10:00")
})

it("AN-17 — la direction : ses onglets, pas de filtre ; chaque ligne, sa carte, son établissement et « Retirer »", async () => {
  const root = await render(moderation(), { role: "school_admin", path: PATH })
  expect(one(root, "#announcement-tabs a[aria-current=page]").textContent).toBe("Enseignants")
  expect(root.querySelector("#moderation-filter")).toBeNull()
  const line = one(root, "#moderated_announcements ul#moderated_announcements_list.grid.gap-3 > li#moderated_announcement_f")
  expect(one(line, "article + div.flex.items-center.justify-between.gap-3.pt-2 > p.text-sm.text-mute").textContent).toBe(
    "Collège Les Lauriers · Publiée le 3 oct. · jusqu'au 1ᵉʳ nov.",
  )
  expect(line.querySelector("article form")).toBeNull()
  expect(one(line, "button[aria-controls=withdraw-f]").textContent).toBe("Retirer")
  const dialog = one(line, "dialog#withdraw-f")
  expect(one(dialog, "h2").textContent).toBe("Retirer cette annonce ?")
  expect(dialog.textContent).toContain("Son auteur la verra « Retirée » et ne pourra pas la republier.")
  expect(one(dialog, "button[data-close]").textContent).toBe("Annuler")
  expect(one(dialog, "form").getAttribute("action")).toBe("/announcements/f/withdrawal")
  one(dialog, "form button[type=submit].ui-button-danger")
})

it("AN-16 — l'équipe : le filtre par établissement, gardé ; une annonce nationale", async () => {
  const root = await render(moderation({ q: "lyb", rows: [row({ schoolName: null })] }), { role: "team", path: PATH })
  expect(one(root, "#announcement-tabs a[aria-current=page]").textContent).toBe("Toutes")
  const form = one(root, `form#moderation-filter[method=get][action='${PATH}'][role=search]`)
  expect(form.getAttribute("aria-label")).toBe("Filtrer les annonces par établissement")
  const field = one<HTMLInputElement>(form, "input#q[type=search][name=q]")
  expect([field.getAttribute("value"), field.getAttribute("aria-describedby"), texts(form, "#q_hint")]).toEqual([
    "lyb",
    "q_hint",
    ["Nom ou sigle"],
  ])
  expect(one(form, "button[type=submit]").textContent).toBe("Filtrer")
  expect(root.querySelector("li p.text-mute")?.textContent).toMatch(/^Tout le pays · Publiée le 3 oct\./)
})

it("le squelette remplace la liste pendant un filtre ; chaque liste vide a son texte", async () => {
  const root = await render(moderation(), { role: "team", path: PATH })
  one(root, "#moderated_announcements.group > div.hidden.group-aria-busy\\:block [role=status][aria-busy=true]")
  one(root, "#moderated_announcements > div.group-aria-busy\\:hidden ul#moderated_announcements_list")
  const empty = async (role: "team" | "school_admin", q = "") =>
    texts(await render(moderation({ rows: [], q }), { role, path: PATH }), "#moderated_announcements p.font-display")
  expect(await empty("school_admin")).toEqual(["Vos enseignants n'ont aucune annonce en cours."])
  expect(await empty("team")).toEqual(["Aucune annonce en cours."])
  expect(await empty("team", "Abidjan")).toEqual(["Aucune annonce pour cet établissement."])
})

it("AN-16 — « Retirer » : la ligne quitte la liste sans relire la page, avec son message", async () => {
  const calls = stubApi({
    "POST /api/announcements/f/withdrawal": { body: { flash: { kind: "notice", message: "Annonce retirée." } } },
  })
  const root = await mount(
    <>
      {moderation({ rows: [row(), row({ card: official })] })}
      <Toasts flash={[]} />
    </>,
    { role: "team", path: PATH },
  )
  await press(one(root, "#withdraw-f form button"))
  expect([texts(root, "li h3"), calls]).toEqual([["Devoirs communs"], ["POST /api/announcements/f/withdrawal"]])
  expect(texts(root, "#toasts p")).toContain("Annonce retirée.")
})
