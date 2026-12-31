import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import type { ProfileModel, StudentProfileModel, TeacherProfileModel } from "#contracts/identity/profiles.ts"
import { EMPTY_SHELL, type Role } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { EditProfileContact } from "#web/screens/identity/profile-contacts/edit.tsx"
import { EditProfileMaterials } from "#web/screens/identity/profile-materials/edit.tsx"
import { ProfileMaterials } from "#web/screens/identity/profile-materials/show.tsx"
import { EditProfileName } from "#web/screens/identity/profile-names/edit.tsx"
import { EditProfilePhoto } from "#web/screens/identity/profile-photos/edit.tsx"
import { EditProfilePin } from "#web/screens/identity/profile-pins/edit.tsx"
import { Profile } from "#web/screens/identity/profiles/show.tsx"
import { StudentSchool } from "#web/screens/school/student-schools/show.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const teacherSchools = [
  { publicId: "a", name: "Lycée Classique d'Abidjan", sigle: "LCA", current: true },
  { publicId: "b", name: "Collège Moderne", sigle: null, current: false },
]
const render = (role: Role, screen: ReactNode): string => {
  const user = { name: "Aya Koné", role, detail: null, avatarUrl: null, publicId: null, about: null }
  const shell = { ...EMPTY_SHELL, user, teacherSchools: role === "teacher" ? teacherSchools : [] }
  return renderToStaticMarkup(<ShellContext value={{ shell, theme: null, path: "/profile" }}>{screen}</ShellContext>).replaceAll(
    "&#x27;",
    "'",
  )
}
const words = (html: string): string =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
/** Le contenu d'un élément, de son identifiant à la dernière balise fermante avant `end`. */
const from = (html: string, id: string, end: string): string => {
  const start = html.indexOf(`id="${id}"`)
  expect(start, id).toBeGreaterThan(-1)
  return html.slice(start, html.indexOf(end, start))
}
const rows = (html: string): string[] => [...html.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map(([, row = ""]) => words(row))
const count = (html: string, text: string): number => html.split(text).length - 1

const account = { displayName: "Aya Koné", photoUrl: null, groupedContact: "07 01 02 03 04", registeredOn: "2026-09-01" }
const student: StudentProfileModel = {
  ...account,
  role: "student",
  publicId: "aya",
  classroomName: "3e B",
  schoolName: "Lycée Classique d'Abidjan",
  push: null,
}
const teacher: TeacherProfileModel = {
  ...account,
  role: "teacher",
  materialNames: ["SVT", "Mathématiques"],
  ambassadorOf: null,
  push: null,
}
const profile = (model: ProfileModel) => render(model.role, <Profile {...model} />)

it("élève : six lignes, trois à toucher ; Classe et Établissement au téléphone ; ni code, ni mode sombre, ni « vous »", () => {
  const html = profile(student)
  const card = from(html, "profile_information", "</section>")
  expect(rows(card)).toEqual([
    "Photo Aucune photo Ajouter",
    "Nom Aya Koné Modifier",
    "Numéro 07 01 02 03 04 Changer",
    "Classe 3e B",
    "Établissement Lycée Classique d'Abidjan",
    "Inscrit·e le 1 septembre 2026",
  ])
  expect(count(card, "<a ")).toBe(3)
  expect(count(card, '<li class="lg:hidden">')).toBe(2)
  for (const label of ["Ajouter photo, Aucune photo", "Modifier nom, Aya Koné", "Changer numéro, 07 01 02 03 04"])
    expect(card).toContain(`aria-label="${label}"`)
  const identity = words(from(html, "profile_identity", "</section>"))
  expect(identity).not.toMatch(/3e B|Classique/)
  expect(html).not.toContain('id="profile_security"')
  expect(words(from(html, "student_profile", "</section></div></main>"))).not.toMatch(/\b(vous|votre|vos)\b/i)
})

it("élève : sans classe, quatre lignes ; avec une photo, « Ta photo » ; « Notifications » selon l'état", () => {
  const card = (model: Partial<StudentProfileModel>) => rows(from(profile({ ...student, ...model }), "profile_information", "</section>"))
  expect(card({ classroomName: null, schoolName: null })).toHaveLength(4)
  expect(card({ photoUrl: "/account_photos/aya?v=1" })[0]).toBe("Photo Ta photo Changer")
  expect(profile({ ...student, photoUrl: "/account_photos/aya?v=1" })).toContain('src="/account_photos/aya?v=1"')
  const push = (state: "on" | "off") => card({ push: { vapidKey: "cle", state } }).at(-1)
  expect(push("on")).toMatch(/^Notifications Activées .*Couper$/)
  expect(push("off")).toMatch(/^Notifications Coupées Réactiver$/)
})

it("enseignant : cinq lignes, ses établissements, le badge « Ambassadeur » quand il est mérité", () => {
  const html = profile(teacher)
  const information = rows(from(html, "teacher_profile_information", "</section>"))
  expect(information).toHaveLength(5)
  expect(information[3]).toMatch(/SVT et Mathématiques$/)
  const schools = rows(from(html, "teacher_profile_schools", "</section>"))
  expect(schools).toHaveLength(3)
  expect(schools[0]).toMatch(/^LCA Lycée Classique d'Abidjan ./)
  expect(schools[1]).toBe("Collège Moderne")
  expect(schools[2]).toContain("2")
  expect(html).toContain('href="/profile/pin/edit"')
  expect(html).not.toContain('id="profile_ambassador"')
  expect(words(from(profile({ ...teacher, ambassadorOf: 3 }), "profile_ambassador", "</p>"))).toMatch(/Ambassadeur.*3/)
  expect(rows(from(profile({ ...teacher, materialNames: [] }), "teacher_profile_information", "</section>"))[3]).toMatch(/—$/)
})

it("enseignant : « Rappels d'exercice » selon l'état, au « vous » ; absent sans clé d'envoi", () => {
  expect(profile(teacher)).not.toContain('id="teacher_profile_push"')
  const row = (state: "none" | "on" | "off") => {
    const card = from(profile({ ...teacher, push: { vapidKey: "cle", state } }), "teacher_profile_push", "</section>")
    expect(words(card)).toContain("Rappels d'exercice À 10 h, 14 h et 19 h, si une classe a cours aujourd'hui sans exercice de votre part.")
    // Un bouton caché n'est pas un geste proposé.
    const buttons = [...card.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].filter(([, attributes = ""]) => !/ hidden/.test(attributes))
    return [words(card).match(/Pas encore activés|Activés|Coupés/)?.[0], buttons.map(([, , label = ""]) => words(label))]
  }
  expect(row("none")).toEqual(["Pas encore activés", ["Activer"]])
  expect(row("on")).toEqual(["Activés", ["Couper"]])
  expect(row("off")).toEqual(["Coupés", ["Activer"]])
})

it("direction et équipe : la même page, au « vous »", () => {
  const admin = profile({ ...account, role: "school_admin", schoolName: null })
  const team = profile({ ...account, role: "team", teamRole: "content" })
  for (const html of [admin, team]) {
    expect(html).toContain("Ce que Lnclass sait de vous, et ce que vous pouvez changer.")
    expect(html).toContain("Aucune photo : vos initiales s'affichent.")
    expect(html).toContain("Votre code secret protège votre compte")
    for (const path of ["photo", "name", "contact", "pin"]) expect(html).toContain(`href="/profile/${path}/edit"`)
  }
  expect(words(admin)).toContain("Établissement —")
  expect(words(team)).toContain("Second facteur : actif")
  expect(words(admin)).not.toContain("Second facteur : actif")
})

const WINDOWS = [
  ["profile-pin", <EditProfilePin key="pin" />],
  ["contact-change", <EditProfileContact key="contact" />],
  ["profile-photo", <EditProfilePhoto key="photo" displayName="Aya Koné" photoUrl={null} />],
  ["profile-name", <EditProfileName key="name" values={{ last_name: "Koné", first_name: "Aya" }} />],
] as const

it.each(WINDOWS)("fenêtre %s : une feuille au « tu » pour l'élève, une petite fenêtre centrée pour les autres", (name, screen) => {
  const dialog = (role: Role) => from(render(role, screen), `${name}-modal`, "</dialog>")
  const opening = (role: Role) => render(role, screen).match(new RegExp(`<dialog[^>]*id="${name}-modal"[^>]*>`))?.[0] ?? ""
  expect(opening("student")).toMatch(/dialog-phone-sheet.*sm:max-w-120|sm:max-w-120.*dialog-phone-sheet/)
  expect(count(dialog("student"), "sheet-handle")).toBe(1)
  expect(words(dialog("student"))).not.toMatch(/\b(vous|votre|vos)\b/i)
  expect(dialog("student")).toContain(`form="${name}-form"`)
  for (const role of ["teacher", "school_admin", "team"] as const) {
    expect(opening(role)).toContain("sm:max-w-sm")
    expect(opening(role)).not.toContain("dialog-phone-sheet")
    expect(dialog(role)).not.toContain("sheet-handle")
  }
})

it("photo : sans photo, rien à retirer ; avec une photo, elle est montrée et peut l'être", () => {
  const html = (photoUrl: string | null) => render("student", <EditProfilePhoto displayName="Aya Koné" photoUrl={photoUrl} />)
  expect(html(null)).not.toContain("Retirer")
  expect(html(null)).toMatch(/<input[^>]*type="file"[^>]*>/)
  expect(html(null)).not.toContain("capture")
  expect(html("/photo?v=1")).toContain("Retirer")
  expect(html("/photo?v=1")).toContain('src="/photo?v=1"')
})

const [svt, maths, pc] = [
  { slug: "svt", name: "Sciences de la Vie et de la Terre", shortname: "SVT" },
  { slug: "mathematiques", name: "Mathématiques", shortname: "" },
  { slug: "physique-chimie", name: "Physique-Chimie", shortname: "PC" },
]

it("matières : « Retirer » envoie les autres ; à trois, c'est complet ; la dernière reste", () => {
  const html = render("teacher", <ProfileMaterials materials={[svt, maths, pc]} />)
  expect(words(html)).toContain("3 sur 3")
  expect(count(html, 'name="profile_materials[screen]"')).toBe(3)
  const row = from(html, "teacher_material_svt", "</li>")
  expect(row).not.toContain('value="svt"')
  expect(row).toContain('value="mathematiques"')
  expect(row).toContain('value="physique-chimie"')
  expect(words(from(html, "teacher_material_mathematiques", "</li>"))).toContain("Mathématiques")
  expect(render("teacher", <ProfileMaterials materials={[svt]} />)).not.toContain("profile_materials[screen]")
})

it("matières : la fenêtre coche les siennes", () => {
  const html = render(
    "teacher",
    <EditProfileMaterials options={[maths, pc, svt]} schoolName="Lycée A" values={{ material_slugs: ["svt"] }} />,
  )
  expect(html.match(/<input[^>]*type="checkbox"[^>]*>/g)?.map((box) => box.includes("checked"))).toEqual([false, false, true])
  expect(html).toContain("Lycée A")
})

it("« Mon établissement » : quatre lignes, trois sans sigle", () => {
  const school = { name: "Collège Moderne", sigle: "CM1T", drenaName: "Agboville", schoolType: "private" }
  const lines = (sigle: string | null) => {
    const html = render("student", <StudentSchool {...school} sigle={sigle} />)
    return rows(from(html, "student_school", "</section>"))
  }
  expect(lines("CM1T")).toEqual(["Nom Collège Moderne", "Sigle CM1T", "DRENA Agboville", "Type Privé"])
  expect(lines(null)).toHaveLength(3)
})
