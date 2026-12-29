// @vitest-environment happy-dom
import { expect, it } from "vitest"
import type { TeamIllustration } from "#contracts/teams/announcement-illustrations.ts"
import { EditAnnouncementIllustration } from "#web/screens/teams/announcement-illustrations/edit.tsx"
import { AnnouncementIllustrations } from "#web/screens/teams/announcement-illustrations/index.tsx"
import { mount, one, press, render, stubApi, texts } from "../communication/support.tsx"

const PATH = "/teams/announcement-illustrations"
const TEAM = { role: "team", path: PATH } as const
const bus: TeamIllustration = {
  publicId: "bus",
  name: "Bus scolaire",
  viewBox: "0 0 64 64",
  shapes: [{ name: "rect", attributes: { x: "8", y: "8", width: "48", height: "48" }, children: [] }],
  addedAt: "2026-10-05T09:00:00.000Z",
  retired: false,
}
const canteen: TeamIllustration = { ...bus, publicId: "canteen", name: "Cantine", addedAt: "2026-11-01T08:00:00.000Z", retired: true }
const library = (...illustrations: TeamIllustration[]) => <AnnouncementIllustrations model={{ illustrations }} />

it("l'ajout, l'état vide, puis les huit de Lnclass, sans action", async () => {
  const root = await render(library(), TEAM)
  expect(texts(root, "h1")).toEqual(["Illustrations d'annonce"])
  expect(root.textContent).toContain("Les auteurs les choisissent pour leurs annonces.")
  expect(one(root, "#main nav a[href='/teams/referential']").textContent).toContain("Référentiel")
  const form = one(root, "form#illustration-form")
  expect(form.getAttribute("action")).toBe(PATH)
  one(form, "input#illustration_name[name='illustration[name]'][maxlength='30'][required]")
  expect(one(form, "#illustration_name_hint").textContent).toBe("30 caractères au plus. Les auteurs le lisent dans le choix.")
  expect(one(form, "input#illustration_file[type=file]").getAttribute("accept")).toBe("image/svg+xml,.svg")
  expect(one(form, "#illustration_file_hint").textContent).toBe(
    "SVG d'une seule couleur, 50 Ko au plus. Il prend la couleur du thème de l'annonce.",
  )
  expect(one(root, "button[type=submit][form=illustration-form]").textContent).toBe("Ajouter")
  const team = one(root, "section#team_illustrations[aria-labelledby=team_illustrations_title]")
  expect(one(team, "h2").textContent).toBe("Ajoutées par l'équipe")
  expect(team.textContent).toContain("Aucune illustration ajoutée pour l'instant.")
  const base = one(root, "section#base_illustrations")
  expect(one(base, "h2").textContent).toBe("Fournies par Lnclass")
  expect(base.querySelectorAll("li svg.size-12")).toHaveLength(8)
  expect(texts(base, "li")).toContain("Félicitations")
  expect(base.querySelector("[role=menu], form")).toBeNull()
})

it("chaque dessin de l'équipe : trois aperçus, un seul au téléphone, son nom, sa date ; le menu s'il est actif", async () => {
  const root = await render(library(bus, canteen), TEAM)
  const row = one(root, "li#illustration_bus")
  const previews = [...row.querySelectorAll("[data-announcement-theme]")]
  expect(previews.map((preview) => [preview.getAttribute("data-announcement-theme"), preview.classList.contains("hidden")])).toEqual([
    ["ciel", false],
    ["mangue", true],
    ["nuit", true],
  ])
  expect(row.querySelectorAll("[data-announcement-theme] > svg.size-12.fill-brand-strong[viewBox='0 0 64 64'] rect")).toHaveLength(3)
  expect(texts(row, "p.truncate")).toEqual(["Bus scolaire"])
  expect(row.textContent).toContain("Ajoutée le 5 oct.")
  expect(one(row, `a[role=menuitem][href='${PATH}/bus/edit']`).textContent).toBe("Renommer")
  expect(row.querySelector(".ui-badge")).toBeNull()
  const retired = one(root, "li#illustration_canteen")
  expect(retired.textContent).toContain("Ajoutée le 1ᵉʳ nov.")
  expect(texts(retired, ".ui-badge")).toEqual(["Retirée"])
  expect(retired.querySelector("[role=menuitem], dialog")).toBeNull()
})

it("AV-10 — retirer passe par une confirmation", async () => {
  const calls = stubApi({ [`POST /api${PATH}/bus/retirement`]: { body: { redirect: PATH } } })
  const root = await mount(library(bus), TEAM)
  const dialog = one(root, "dialog#retire-illustration-bus")
  expect(one(dialog, "h2").textContent).toBe("Retirer cette illustration ?")
  expect(dialog.textContent).toContain("Elle ne sera plus proposée. Les annonces qui l'utilisent la gardent jusqu'à leur fin.")
  expect(one(dialog, "button[data-close]").textContent).toBe("Annuler")
  const submit = one(dialog, "button[type=submit]")
  expect(submit.textContent).toBe("Retirer")
  await press(submit)
  expect(calls).toContain(`POST /api${PATH}/bus/retirement`)
})

it("AV-09 — un ajout refusé dit pourquoi, garde le nom, vide le fichier et laisse la liste", async () => {
  stubApi({ [`POST /api${PATH}`]: { status: 422, body: { errors: { file: ["Ce dessin est vide."] } } } })
  const root = await mount(library(bus), TEAM)
  const before = one(root, "#illustration_file")
  one<HTMLInputElement>(root, "#illustration_name").value = "Cantine"
  await press(one(root, "button[form=illustration-form]"))
  expect(one(root, "#illustration_file_error").textContent).toContain("Ce dessin est vide.")
  expect(one<HTMLInputElement>(root, "#illustration_name").value).toBe("Cantine")
  expect(one(root, "#illustration_file")).not.toBe(before)
  one(root, "li#illustration_bus")
})

it("un dessin trop lourd (413) dit pourquoi en tête du formulaire", async () => {
  const errors = { base: ["Le fichier est trop volumineux."] }
  stubApi({ [`POST /api${PATH}`]: { status: 413, body: { error: "too_large", errors } } })
  const root = await mount(library(), TEAM)
  one<HTMLInputElement>(root, "#illustration_name").value = "Cantine"
  await press(one(root, "button[form=illustration-form]"))
  expect(texts(root, "#illustration-form [role=alert]")).toEqual(["Le fichier est trop volumineux."])
})

it("renommer : le nom actuel, trois aperçus, pas de fichier", async () => {
  const root = await render(<EditAnnouncementIllustration model={bus} />, { ...TEAM, path: `${PATH}/bus/edit` })
  expect(texts(root, "h1")).toEqual(["Renommer l'illustration"])
  expect(one(root, `#main nav a[href='${PATH}']`).textContent).toContain("Illustrations d'annonce")
  expect(root.querySelectorAll("[data-announcement-theme]:not(.hidden) svg.fill-brand-strong")).toHaveLength(3)
  const form = one(root, "form#illustration-form")
  expect(form.getAttribute("action")).toBe(`${PATH}/bus`)
  expect(one<HTMLInputElement>(form, "input#illustration_name[maxlength='30'][required]").value).toBe("Bus scolaire")
  expect(form.querySelector("[type=file]")).toBeNull()
  one(root, "button[type=submit][form=illustration-form]")
})
