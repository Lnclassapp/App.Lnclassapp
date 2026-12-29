// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { AnnouncementTabs, type AnnouncementTabsProps } from "#web/screens/communication/shared/tabs.tsx"
import { one, render } from "./support.tsx"

const tabs = async (props: AnnouncementTabsProps) => {
  const root = await render(<AnnouncementTabs {...props} />)
  const links = [...root.querySelectorAll("nav#announcement-tabs[aria-label=Annonces] a")]
  return links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])
}
const RECEIVED = ["Reçues", "/announcements"]
const MINE = ["Mes annonces", "/announcements/mine"]

it("l'enseignant : Reçues puis Mes annonces ; hors pilote, aucun onglet, comme l'élève", async () => {
  expect(await tabs({ role: "teacher", current: "received", teacherAnnouncements: true })).toEqual([
    [...RECEIVED, "page"],
    [...MINE, null],
  ])
  for (const role of ["teacher", "student"] as const)
    expect((await render(<AnnouncementTabs role={role} current="received" />)).innerHTML).not.toMatch(/<(nav|a)\b/)
})

it("la modération s'appelle « Enseignants » pour la direction, « Toutes » pour l'équipe", async () => {
  expect(await tabs({ role: "school_admin", current: "moderation" })).toEqual([
    [...RECEIVED, null],
    [...MINE, null],
    ["Enseignants", "/announcements/moderation", "page"],
  ])
  expect(await tabs({ role: "team", current: "mine" })).toEqual([
    [...MINE, "page"],
    ["Toutes", "/announcements/moderation", null],
  ])
})

it("chaque onglet : 48 px, focus visible, sans retour à la ligne ; le courant seul est souligné", async () => {
  const root = await render(<AnnouncementTabs {...{ role: "team", current: "mine" }} />)
  one(root, "nav.scrollbar-none.mb-5.flex.gap-1.overflow-x-auto.border-b.border-line")
  const target = "a.inline-flex.min-h-tap.items-center.border-b-2.px-4.text-sm.font-medium.whitespace-nowrap.focus-visible\\:outline-brand"
  expect(root.querySelectorAll(target)).toHaveLength(2)
  one(root, "a[aria-current=page].border-brand.text-ink")
  one(root, "a:not([aria-current]).border-transparent.text-mute")
})
