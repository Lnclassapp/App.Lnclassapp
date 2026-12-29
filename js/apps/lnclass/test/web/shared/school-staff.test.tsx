import type { ComponentProps } from "react"
import { expect, it } from "vitest"
import { SchoolStaff, type SchoolStaffRow } from "#web/screens/shared/school-staff.tsx"
import { ArchivedStaff } from "#web/screens/teams/schools/archived-staff.tsx"
import { part, render, tag, text } from "./render.tsx"

const kofi: SchoolStaffRow = {
  publicId: "kofi",
  name: "Kofi Yao",
  joinedVia: "invitation",
  joinedAt: "2026-10-01T09:00:00Z",
  position: "head",
  isViewer: true,
  removable: false,
}
const aya: SchoolStaffRow = {
  publicId: "aya",
  name: "Aya Kouassi",
  joinedVia: "code",
  joinedAt: "2026-09-04T09:00:00Z",
  position: "deputy",
  isViewer: false,
  removable: true,
}
const block = (given: Partial<ComponentProps<typeof SchoolStaff>> = {}) =>
  render(<SchoolStaff staff={[kofi, aya]} byCodeCount={1} codeCap={3} schoolType="private" removeUrl={(id) => `/staff/${id}`} {...given} />)

it("chaque compte avec son arrivée, la personne qui regarde, les places par le code et la fonction selon l'établissement", () => {
  const html = block()
  expect(part(html, "school_staff_places", "p")).toContain("1 / 3 comptes créés avec le code")
  expect(text(part(html, "school_staff_kofi", "div"))).toBe(
    "Kofi Yao (vous)Chef d'établissement · Depuis le 1er octobre 2026 · sur invitation",
  )
  expect(text(part(html, "school_staff_aya", "div"))).toBe("Aya KouassiDirecteur des études · Depuis le 4 septembre 2026 · avec le code")
  expect(part(block({ schoolType: "public" }), "school_staff_aya", "div")).toContain("Adjoint au chef d'établissement")
  expect(html).not.toContain("school_staff_newcomer")
})

it("« Changer la fonction » d'abord, un filet, puis le retrait ; un compte non retirable garde la première entrée", () => {
  const html = block({ positionUrl: (id) => `/position/${id}` })
  const actions = part(html, "staff-actions-aya", "div")
  expect(actions).toMatch(/href="\/position\/aya".*Changer la fonction.*<hr.*Retirer de la direction/)
  const own = part(html, "staff-actions-kofi", "div")
  expect(own).toContain('href="/position/kofi"')
  expect(own).not.toContain("<hr")
})

it("le menu et sa confirmation seulement sur les lignes retirables", () => {
  const html = block()
  expect(html).not.toContain("staff-actions-kofi")
  expect(html).toContain('id="staff-actions-aya"')
  expect(tag(html, 'id="remove-staff-aya-form"')).toContain('action="/staff/aya"')
  expect(html).toContain("Retirer Aya Kouassi de la direction ?")
})

it("sans adresse de retrait, aucun menu ; la note du nouvel arrivé ; le bloc vide", () => {
  const html = block({ removeUrl: null, newcomer: true })
  expect(html).not.toContain("staff-actions-")
  expect(part(html, "school_staff_newcomer", "p")).toContain("7 jours après votre arrivée")
  expect(block({ staff: [] })).toContain("Aucun compte direction")
})

it("les directions retirées se disent dans leur genre ; « Restaurer » seulement à qui le peut", () => {
  const removed = { archivedAt: "2026-11-05T09:00:00Z", deletionDueAt: "2026-12-01T09:00:00Z", archivedByName: "Awa Bamba" }
  const rows = [
    { publicId: "aya", name: "Aya Koné", gender: "female" as const, ...removed },
    { publicId: "kofi", name: "Kofi Yao", gender: "male" as const, ...removed },
  ]
  const html = render(<ArchivedStaff schoolPublicId="lycee" rows={rows} canRestore />)
  expect(text(part(html, "school_archived_staff_aya", "div"))).toBe(
    "Aya KonéRetirée le 5 novembre 2026 par Awa Bamba · Supprimée le 1er décembre 2026",
  )
  expect(part(html, "school_archived_staff_kofi", "div")).toContain(
    "Retiré le 5 novembre 2026 par Awa Bamba · Supprimé le 1er décembre 2026",
  )
  expect(html).toContain('action="/teams/schools/lycee/staff/aya/restoration"')
  expect(html).toContain('aria-label="Restaurer Kofi Yao"')
  expect(render(<ArchivedStaff schoolPublicId="lycee" rows={rows} canRestore={false} />)).not.toContain("Restaurer")
})
