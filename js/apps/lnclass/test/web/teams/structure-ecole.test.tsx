import { expect, it } from "vitest"
import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import { LevelClassrooms, type LevelClassroomsRow } from "#web/screens/shared/level-classrooms.tsx"
import { EditClassroomSettings } from "#web/screens/teams/classroom-settings/edit.tsx"
import { EditStaffPosition } from "#web/screens/teams/school-staff-positions/edit.tsx"
import { StaffInvitationLink } from "#web/screens/teams/staff-invitations/created.tsx"
import { NewStaffInvitation } from "#web/screens/teams/staff-invitations/new.tsx"
import { part, render, tag } from "../shared/render.tsx"

const url = "/teams/schools/lycee/classroom-settings/abc"
const settings = {
  name: "Tle D 3",
  prefix: "Tle D",
  suffix: "3",
  suffixMax: 9,
  freeName: false,
  maxStudents: 80,
  maxStudentsLimit: 150,
  headcount: 2,
}
const edit = (model: ClassroomSettingsModel) => render(<EditClassroomSettings url={url} {...model} />)

it("« Modifier la classe » : préfixe fixe, suffixe et plafond préremplis, l'effectif dans l'aide", () => {
  const html = edit({ archived: false, settings })
  expect(part(html, "classroom-settings-modal", "h2")).toContain("Modifier la classe Tle D 3")
  expect(part(html, "classroom-settings-prefix", "span")).toContain("Tle D")
  const suffix = tag(html, 'id="classroom_settings_suffix"')
  expect(suffix).toContain('value="3"')
  expect(suffix).toContain('maxLength="9"')
  const max = tag(html, 'id="classroom_settings_max_students"')
  for (const attribute of ['value="80"', 'min="2"', 'max="150"']) expect(max).toContain(attribute)
  expect(part(html, "classroom_settings_max_students_hint", "p")).toContain("La classe compte 2 élèves. Entre 2 et 150.")
  expect(tag(html, 'id="classroom-settings-form"')).toContain(`action="${url}"`)
})

it("un nom libre : suffixe vide, l'aide dit qu'il sera remplacé ; une classe archivée n'a pas de formulaire", () => {
  const free = edit({ archived: false, settings: { ...settings, name: "Bilingue", suffix: "", freeName: true } })
  expect(tag(free, 'id="classroom_settings_suffix"')).toContain('value=""')
  expect(part(free, "classroom_settings_suffix_hint", "p")).toContain("Le nom actuel, « Bilingue », sera remplacé.")
  const archived = edit({ archived: true })
  expect(archived).toContain("Cette classe est archivée : restaurez-la pour la modifier.")
  expect(archived).not.toContain("classroom-settings-form")
})

it("« Fonction de » : quatre fonctions, l'actuelle cochée, et le retour à la fiche en page entière", () => {
  const html = render(
    <EditStaffPosition schoolPublicId="lycee" schoolType="public" publicId="awa" displayName="Awa Koné" position="secretary" />,
  )
  expect(part(html, "staff-position-modal", "h2")).toContain("Fonction de Awa Koné")
  expect(tag(html, 'id="staff-position-form"')).toContain('action="/teams/schools/lycee/staff/awa/position"')
  expect(html.match(/<input[^>]*name="staff_position\[position\]"/g)).toHaveLength(4)
  expect(tag(html, 'value="secretary"')).toContain("checked")
  expect(tag(html, 'value="head"')).not.toContain("checked")
  expect(tag(html, 'id="back-to-school"')).toContain('href="/teams/schools/lycee"')
})

it("« Inviter la direction » : numéro et fonction obligatoires, aucune cochée d'avance, l'adjoint du public", () => {
  const html = render(<NewStaffInvitation schoolPublicId="lycee" schoolName="Lycée Moderne de Bouaké" schoolType="public" />)
  expect(part(html, "staff-invitation-modal", "h2")).toContain("Inviter la direction")
  expect(html).toContain("La personne invitée verra les enseignants et le travail des élèves de Lycée Moderne de Bouaké.")
  expect(tag(html, 'id="staff-invitation-form"')).toContain('action="/teams/schools/lycee/staff-invitations"')
  const contact = tag(html, 'name="invitation\\[contact\\]"')
  expect(contact).toContain('type="tel"')
  expect(contact).toContain("required")
  const radios = html.match(/<input[^>]*name="invitation\[position\]"[^>]*>/g) ?? []
  expect(radios.map((radio) => [radio.includes("required"), radio.includes("checked")])).toEqual(Array(4).fill([true, false]))
  expect(html).toContain("Adjoint au chef d'établissement")
  expect(tag(html, 'form="staff-invitation-form"')).toContain('type="submit"')
})

it("le lien d'invitation : en lecture seule, à copier, annoncé pour ce numéro", () => {
  const link = "https://exemple.test/invitations/jeton"
  const html = render(<StaffInvitationLink url={link} contact="07 99 00 00 09" schoolName="Lycée Moderne de Bouaké" />)
  expect(html).toContain("Invitation pour le 07 99 00 00 09, direction de Lycée Moderne de Bouaké.")
  const field = tag(html, 'id="invitation-link"')
  expect(field).toContain(`value="${link}"`)
  expect(field).toContain("readOnly")
  expect(html).toContain(`aria-label="Copier le lien d'invitation"`)
})

it("« Classes par niveau » : « + » envoie le niveau et la série, « − » seulement s'il reste une classe", () => {
  const row = (given: Partial<LevelClassroomsRow>): LevelClassroomsRow => ({ ...base, ...given })
  const html = render(<LevelClassrooms {...classrooms([row({}), row({ key: "tle-d", label: "Tle D", count: 0, lastClassroom: null })])} />)
  expect(html).toContain('aria-label="6ème : 4 classes"')
  expect(html).toContain('aria-label="Tle D : 0 classe"')
  expect(html).toContain("Retirer la classe « 6ème 4 » ?")
})
const base: LevelClassroomsRow = {} as never
const classrooms = (rows: LevelClassroomsRow[]) => ({ rows })
