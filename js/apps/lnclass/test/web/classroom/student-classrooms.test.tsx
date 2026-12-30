// @vitest-environment happy-dom
import { expect, it } from "vitest"
import type { StudentAssignedSheet, StudentClassroomModel, StudentTreatedExercise } from "#contracts/classroom/student-classrooms.ts"
import { StudentClassroom } from "#web/screens/classroom/student-classrooms/show.tsx"
import { one, press, texts } from "../communication/support.tsx"
import { mountFor, renderFor } from "./student-support.tsx"

const SCHOOL_URL = "https://exemple.test/ecole/abc"
const SIGNUP = "https://exemple.test/teacher-signup"
const sheet = (given: Partial<StudentAssignedSheet> = {}): StudentAssignedSheet => ({
  domId: "devoir-un",
  kind: "interros",
  number: 1,
  notion: "La méiose",
  assignedOn: "2026-12-07",
  dueOn: null,
  rendered: false,
  ...given,
})
const treated = (given: Partial<StudentTreatedExercise> = {}): StudentTreatedExercise => ({
  lastSessionPublicId: "ses1",
  title: "Refait",
  materialName: "SVT",
  materialSlug: "svt",
  exerciseType: "fixation",
  bestScorePercent: 80,
  medal: "gold",
  ...given,
})
const gap = { essentialName: "La méiose", essentialSlug: "la-meiose", courseSlug: "genetique", exercisePublicId: "ex1" }
const course = { slug: "genetique", name: "Génétique", materialName: "SVT", materialSlug: "svt", assignedCount: 1 }
const model = (given: Partial<StudentClassroomModel> = {}): StudentClassroomModel => ({
  classroomName: "Tle D 1",
  levelName: "Tle",
  seriesName: "D",
  schoolName: "Lycée Classique",
  schoolYear: "2026-2027",
  school: { url: SCHOOL_URL, qr: { size: 29, path: "M0 0h7v7H0z" } },
  teacherSignupUrl: null,
  assignedSheets: [],
  pendingGaps: [],
  courses: [],
  treatedExercises: [],
  ...given,
})
const show = (given: Partial<StudentClassroomModel> = {}) =>
  renderFor(<StudentClassroom model={model(given)} />, { path: "/students/classroom" })
const sections = (page: ParentNode) =>
  [...one(page, "#student_classroom").children].map(({ id }) => id).filter((id) => id.startsWith("student_classroom_"))
/** L'action principale visible : la fenêtre du QR, fermée, ne compte pas. */
const primary = (page: ParentNode) => [...page.querySelectorAll("#main .ui-button-primary")].filter((button) => !button.closest("dialog"))

it("« Ma classe » : un écran intérieur, le retour vers l'accueil, la classe en sous-titre", async () => {
  const page = await show()
  expect(one(page, "#main a#inner_back[aria-label]").getAttribute("href")).toBe("/students")
  expect([one(page, "h1").textContent, one(page, "#inner_subtitle").textContent]).toEqual([
    "Ma classe",
    "Tle D 1 · Tle · D · Lycée Classique · 2026-2027",
  ])
  expect(page.querySelector("header.h-bar, #main nav, [id*=join_code]")).toBeNull()
  for (const dialog of page.querySelectorAll("dialog")) dialog.remove()
  expect(one(page, "#student_classroom").textContent).not.toMatch(/élève|Copier|Code de la classe/)
})

it.each([
  ["sans série", { classroomName: "6e 2", levelName: "6ème", seriesName: null }, "6e 2 · 6ème · Lycée Classique · 2026-2027"],
  ["du nom de son niveau", { classroomName: "Tle · D" }, "Tle · D · Lycée Classique · 2026-2027"],
])("une classe %s ne se répète pas", async (_, given, subtitle) => {
  expect(one(await show(given), "#inner_subtitle").textContent).toBe(subtitle)
})

it("d'abord ce qui est à faire : les devoirs, les notions à revoir, les cours, les exercices traités", async () => {
  const full = { assignedSheets: [sheet()], pendingGaps: [gap], courses: [course], treatedExercises: [treated()] }
  const page = await show(full)
  expect(sections(page)).toEqual([
    "student_classroom_invite",
    "student_classroom_assigned",
    "student_classroom_gaps",
    "student_classroom_courses",
    "student_classroom_treated",
  ])
  expect(page.querySelectorAll("#student_classroom > section > div.rounded-card.bg-white")).toHaveLength(4)
  expect(primary(page)).toEqual([])
  for (const only of Object.entries(full)) expect(sections(await show(Object.fromEntries([only])))).toHaveLength(2)
})

it("CA-3 : sans enseignant, la carte et son partage WhatsApp, la seule action ; rien à montrer : « Entraîne-toi seul »", async () => {
  const page = await show({ teacherSignupUrl: SIGNUP })
  expect(sections(page)).toEqual(["student_classroom_invite", "student_classroom_no_teacher", "student_classroom_practice"])
  const [link] = primary(page)
  expect(primary(page)).toHaveLength(1)
  expect(link?.closest("section")?.id).toBe("student_classroom_no_teacher")
  expect([link?.textContent, link?.getAttribute("target"), link?.getAttribute("aria-label")]).toEqual([
    "Inviter mon enseignant",
    "_blank",
    "Inviter mon enseignant sur WhatsApp",
  ])
  const text = decodeURIComponent(link?.getAttribute("href") ?? "")
  expect(text).toContain("Je suis en Tle D 1 à Lycée Classique")
  expect(text).toContain(SIGNUP)
  const practice = one(page, "#student_classroom_practice")
  expect(one(practice, "a").getAttribute("href")).toBe("/courses")
  expect((await show({ levelName: " " })).querySelector("#student_classroom_practice a")).toBeNull()
})

it("CA-13, CA-14 : une ligne par feuille ; « devoirs » porte sa date, « interros » sa notion ; l'échéance, ou « rendue »", async () => {
  const assignedSheets = [
    sheet({ dueOn: "2026-12-11" }),
    sheet({ domId: "devoir-deux", kind: "devoirs", number: 2 }),
    sheet({ domId: "devoir-trois", notion: null, rendered: true, dueOn: "2026-12-11" }),
    sheet({ domId: "devoir-quatre" }),
  ]
  const page = await show({ assignedSheets })
  const rows = [...page.querySelectorAll("#student_classroom_assigned li")]
  expect(rows.map((row) => [row.id, row.querySelector("a")?.getAttribute("href")])).toEqual(
    assignedSheets.map(({ domId }) => [domId, `/students/classroom/devoirs/${domId}`]),
  )
  const [interros, devoirs, rendered, folded] = rows.map(({ textContent }) => textContent ?? "")
  expect(interros).toMatch(/^La méiosePrépare interros n°1 · .*11 déc/)
  expect(devoirs).toBe("DEVOIR DU 7 décembre 2026Prépare devoirs n°2")
  expect(rendered).toMatch(/^DEVOIR DU 7 décembre 2026Prépare interros n°1 · /)
  expect(rendered).not.toContain("11 déc")
  expect(folded).toBe("La méiosePrépare interros n°1")
  expect(rows.map((row) => row.hasAttribute("hidden"))).toEqual([false, false, false, true])
})

it("CA-E3, CA-4 : une notion mène à l'exercice à refaire, sinon à la leçon ; un cours à sa page", async () => {
  const page = await show({ pendingGaps: [gap, { ...gap, essentialSlug: "adn", exercisePublicId: null }], courses: [course] })
  expect([...page.querySelectorAll("#student_classroom_gaps li a")].map((link) => link.getAttribute("href"))).toEqual([
    "/courses/genetique/feuilles/notion-la-meiose#sheet-exercise-ex1",
    "/courses/genetique#notion-adn",
  ])
  const row = one(page, "#student_classroom_courses li#course_genetique a[href='/courses/genetique']")
  expect(row.textContent).toMatch(/^GénétiqueSVT · 1 /)
})

it("CA-6 : un exercice traité mène à sa dernière copie, avec sa note et sa médaille ; trois lignes, puis « Voir plus »", async () => {
  const rows = [treated(), treated({ medal: null, bestScorePercent: 0 }), treated(), treated()]
  const page = await mountFor(
    <StudentClassroom model={model({ treatedExercises: rows.map((row, index) => ({ ...row, lastSessionPublicId: `ses${index}` })) })} />,
  )
  const section = one(page, "#student_classroom_treated")
  const [first, blank, , last] = section.querySelectorAll<HTMLElement>("li")
  expect(first?.querySelector("a")?.getAttribute("href")).toBe("/sessions/ses0/result")
  expect(first?.textContent).toMatch(/^RefaitSVT · .*16\/20.*Or/)
  expect(blank?.textContent).toContain("À refaire")
  expect(blank?.textContent).not.toContain("0/20")
  expect(section.textContent).not.toContain("%")
  expect(section.querySelector("[class*=red], [class*=error], [class*=danger]")).toBeNull()
  expect(last?.hidden).toBe(true)
  await press(one(section, "button"))
  expect(last?.hidden).toBe(false)
})

it("CA-1, CA-3 : « Inviter des camarades » ouvre le QR de l'établissement ; le partage n'envoie que son adresse", async () => {
  const page = await show()
  const button = one(page, "ul#student_classroom_invite.rounded-card.bg-white button#student_school_qr_button[type=button]")
  expect(["aria-haspopup", "aria-controls"].map((name) => button.getAttribute(name))).toEqual(["dialog", "student_school_qr_dialog"])
  expect(button.getAttribute("aria-label")).toContain("Lycée Classique")
  expect(texts(button, "span.block")).toEqual(["Inviter des camarades", "Tle D 1"])
  const dialog = one(page, "dialog#student_school_qr_dialog.dialog-phone-full:not([open])[aria-describedby=student_school_qr_dialog_hint]")
  expect(one(dialog, "#student_school_qr_large[role=img] svg path").getAttribute("d")).toBe("M0 0h7v7H0z")
  one(dialog, "#student_school_qr_dialog_hint")
  const share = one(dialog, "a#student_school_qr_whatsapp[target=_blank]")
  const text = decodeURIComponent(share.getAttribute("href") ?? "")
  expect(text.startsWith("https://wa.me/?text=")).toBe(true)
  expect(text).toContain(SCHOOL_URL)
})
