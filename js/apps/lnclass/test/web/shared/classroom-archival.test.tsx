import { expect, it } from "vitest"
import type { ClassroomCardModel } from "#contracts/teams/classroom-archivals.ts"
import { ArchivesToggle } from "#web/screens/shared/archives-toggle.tsx"
import { ClassroomArchiveMenu } from "#web/screens/shared/classroom-archive-menu.tsx"
import { LevelArchiveMenu } from "#web/screens/shared/level-archive-menu.tsx"
import { ClassroomGroup } from "#web/screens/teams/schools/classroom-group.tsx"
import { part, render, tag, text } from "./render.tsx"

const paths = { archivePath: "/archive", restorePath: "/restore", editPath: "/edit" }
const menu = (archived: boolean) =>
  render(<ClassroomArchiveMenu name="6ème 1" publicId="abc" archived={archived} studentsCount={12} teachersCount={1} {...paths} />)

it("une classe active se modifie puis s'archive, avec une confirmation qui chiffre l'impact", () => {
  const html = menu(false)
  const items = html.match(/role="menuitem"/g)
  expect(items).toHaveLength(2)
  expect(text(html)).toMatch(/Modifier la classe.*Archiver la classe/)
  expect(tag(html, 'href="/edit"')).toContain('role="menuitem"')
  expect(html).toContain("12 élèves et 1 enseignant ne la verront plus")
  expect(html).toContain("Rien n'est supprimé")
  expect(tag(html, 'id="archive-classroom-abc-form"')).toContain('action="/archive"')
})

it("une classe archivée se restaure sans confirmation, et ne se modifie pas", () => {
  const html = menu(true)
  expect(html).toContain("Restaurer la classe")
  expect(html).not.toContain("Archiver la classe")
  expect(tag(html, 'href="/restore"')).not.toBe("")
  expect(html).not.toContain('href="/edit"')
  expect(html).not.toContain("<form")
})

it("le menu d'un niveau chiffre classes, élèves et enseignants, et envoie le slug", () => {
  const html = render(
    <LevelArchiveMenu name="6ème" slug="6eme" classroomsCount={5} studentsCount={142} teachersCount={4} archivePath="/archive-level" />,
  )
  expect(html).toContain("Archiver les 5 classes de 6ème ?")
  expect(html).toContain("142 élèves et 4 enseignants ne les verront plus")
  expect(tag(html, 'id="archive-level-6eme-form"')).toContain('action="/archive-level"')
  expect(tag(html, 'name="level"')).toContain('value="6eme"')
})

it("le bouton des archives dit combien sont masquées, se retourne, et disparaît à zéro", () => {
  const toggle = (hiddenCount: number, shown: boolean) =>
    render(<ArchivesToggle hiddenCount={hiddenCount} shown={shown} showPath="/?archives=1" hidePath="/" />)
  expect(toggle(3, false)).toContain("Afficher les archives (3)")
  expect(toggle(3, true)).toContain("Masquer les archives")
  expect(tag(toggle(3, true), "aria-expanded")).toContain('aria-expanded="true"')
  expect(toggle(0, false)).toBe("")
})

const card = (publicId: string, name: string, given: Partial<ClassroomCardModel> = {}): ClassroomCardModel => ({
  publicId,
  name,
  status: "active",
  studentsCount: 0,
  teacherNames: [],
  joinUrl: `https://exemple.test/c/${publicId}`,
  ...given,
})
const archived = card("a1", "6ème 1", { status: "archived", studentsCount: 3, joinUrl: null })
const level = { name: "6ème", slug: "6eme", classrooms: [], archived: [], hiddenCount: 0, studentsCount: 0, teachersCount: 0 }
const group = (given: Partial<typeof level> & { classrooms?: ClassroomCardModel[]; archived?: ClassroomCardModel[] }, archivesShown = false) =>
  render(<ClassroomGroup level={{ ...level, ...given }} schoolPublicId="lycee" archivesShown={archivesShown} />)

it("la fiche : l'archivée récente en fin de niveau, sans lien, avec « Restaurer » ; l'active garde son lien et son menu", () => {
  const html = group({ classrooms: [card("a2", "6ème 2", { teacherNames: ["Awa Koné", "Kofi Yao"] })], archived: [archived] })
  expect(html.indexOf('id="classroom_a2"')).toBeLessThan(html.indexOf('id="classroom_a1"'))
  expect(text(part(html, "level_6eme", "ul"))).toMatch(/6ème1 classe1 archivée/)
  const removed = html.slice(html.indexOf('id="classroom_a1"'))
  expect(removed).toContain("Archivée")
  expect(removed).not.toContain('href="/classrooms/a1"')
  expect(removed).not.toContain("Copier le lien")
  expect(removed).toContain('href="/teams/schools/lycee/classroom-archivals/a1/restore"')
  expect(removed).toMatch(/<dd class="[^"]*text-mute">3<\/dd>/)
  expect(html).toContain('href="/classrooms/a2"')
  expect(html).toContain("Awa Koné, Kofi Yao")
  expect(html).toContain('action="/teams/schools/lycee/classroom-archivals/a2/archive"')
  expect(html).toContain('href="/teams/schools/lycee/classroom-settings/a2/edit"')
  expect(html).toContain('action="/teams/schools/lycee/level-archivals"')
  expect(html).not.toMatch(/archives=1|Aucune classe/)
})

it("les archives de plus de 7 jours sont comptées et masquées derrière le bouton de leur niveau", () => {
  const hidden = group({ hiddenCount: 2 })
  expect(tag(hidden, 'href="/teams/schools/lycee\\?archives=1#level_6eme"')).toContain('aria-expanded="false"')
  expect(hidden).toContain("Afficher les archives (2)")
  expect(hidden).toContain("2 archivées")
  expect(hidden).toContain("Aucune classe")
  expect(hidden).not.toContain("level-menu-6eme")

  const shown = group({ archived: [archived] }, true)
  expect(tag(shown, 'href="/teams/schools/lycee#level_6eme"')).toContain('aria-expanded="true"')
  expect(shown).toContain("Masquer les archives")
  expect(shown).not.toContain("Aucune classe")
})

it("sans archive, ni bouton ni état vide", () => {
  const html = group({ classrooms: [card("a2", "6ème 2")] })
  expect(html).not.toMatch(/archives=1|Masquer les archives|Aucune classe</)
})
