// @vitest-environment happy-dom
import { expect, it, vi } from "vitest"
import type { SheetCard, TeacherLessonModel } from "#contracts/catalog/sheets.ts"
import type { ClassroomCourseModel } from "#contracts/classroom/classroom-courses.ts"
import { Show } from "#web/screens/classroom/classroom-courses/show.tsx"
import { mount, one, press, render, texts } from "../communication/support.tsx"
import { lesson as revisionLesson } from "./revision-support.ts"

const course = {
  name: "Génétique et évolution",
  subtitle: "Leçon 3 · Progression DPFC 2026-2027",
  levelName: "Tle",
  seriesName: "D",
  materialName: "SVT",
}
const sheet = (kind: SheetCard["kind"], number: number, title: string | null, attributes: Partial<SheetCard> = {}): SheetCard => ({
  domId: `${kind}-${number}`,
  kind,
  number,
  title,
  total: 2,
  ...attributes,
})
const lesson: TeacherLessonModel = {
  course,
  classroomName: "Tle D 1",
  hasRevision: true,
  gaps: null,
  prepare: { interros: [], devoirs: [], bare: [] },
}
const at = { classroomPublicId: "cls1", courseSlug: "genetique" }
const page = { role: "teacher" as const, path: "/classrooms/cls1/courses/genetique" }
const teacher = (attributes: Partial<TeacherLessonModel> = {}): ClassroomCourseModel => ({
  ...at,
  view: "teacher",
  lesson: { ...lesson, ...attributes },
})
const titles = (root: ParentNode, id: string) => texts(root, `#${id} li .text-pretty`)

it("l'enseignante : l'en-tête, la fiche et une ligne par feuille, vers la feuille dans sa classe", async () => {
  const interros = [sheet("notion", 1, "La méiose", { assigned: 1 }), sheet("lesson_wide", 2, null)]
  const devoirs = [
    sheet("subject", 1, "Sujet 1 · Brassage"),
    sheet("subject", 2, "Sujet 2"),
    sheet("subject", 3, "Un croisement"),
    sheet("subject", 4, "Sujet 4 — Mutations"),
  ]
  const root = await mount(<Show lesson={teacher({ prepare: { interros, devoirs, bare: [] } })} />, page)
  expect(one(root, "h1").textContent).toBe("Génétique et évolution")
  expect(one(root, "#inner_subtitle").textContent).toBe("Leçon 3 · SVT · Tle D 1")
  expect(one(root, "#inner_back").getAttribute("href")).toBe("/classrooms/cls1")
  expect(one(root, "#teacher_lesson_revise a").getAttribute("href")).toBe("/classrooms/cls1/courses/genetique?view=revision")
  expect(titles(root, "prepare-interros")).toEqual(["Interro 1 · La méiose", "Interro 2 · Toute la leçon"])
  expect(texts(root, "#prepare-interros .text-right")).toEqual(["1/2 assigné"])
  expect(titles(root, "prepare-devoirs")).toEqual(["Sujet 1 · Brassage", "Sujet 2", "Sujet 3 · Un croisement", "Sujet 4 · Mutations"])
  expect(one(root, "#notion-1 a").getAttribute("href")).toBe("/classrooms/cls1/courses/genetique/feuilles/notion-1")
  // La quatrième feuille attend « Voir plus ».
  expect(one(root, "li#subject-4").hidden).toBe(true)
  await press(one(root, "#prepare-devoirs button"))
  expect(one(root, "li#subject-4").hidden).toBe(false)
})

it("les élèves à revoir : deux noms, puis « et n autres », vers la première notion", async () => {
  const gaps = { pendingCount: 2, names: ["Awa Koné", "Koffi Yao"], liftedCount: 1, firstNotion: "la-meiose" }
  const row = one(await render(<Show lesson={teacher({ gaps })} />, page), "#teacher_lesson_class a")
  expect(row.getAttribute("href")).toBe("/classrooms/cls1/courses/genetique?view=revision#notion-gaps-la-meiose")
  expect(row.textContent).toContain("Awa Koné et Koffi Yao · ")
  const more = one(await render(<Show lesson={teacher({ gaps: { ...gaps, pendingCount: 5 } })} />, page), "#teacher_lesson_class a")
  expect(more.textContent).toMatch(/Awa Koné et Koffi Yao.*3 autres/)
})

it("une leçon vide : ni fiche, ni feuille, ni bascule ; la notion sans exercice garde son repère", async () => {
  const bare = [{ essentialSlug: "la-meiose", title: "La méiose" }]
  const root = await render(<Show lesson={teacher({ hasRevision: false, prepare: { interros: [], devoirs: [], bare } })} />, page)
  expect(root.querySelector("#teacher_lesson section, form")).toBeNull()
  expect(one(root, "#notion-la-meiose[tabindex='-1']").textContent).toBe("La méiose")
})

it("la fiche de la leçon, dans la classe", async () => {
  const revision = revisionLesson([{ slug: "la-meiose", name: "La méiose" }])
  const root = await render(<Show lesson={{ ...at, view: "revision", courseName: course.name, revision }} />, page)
  expect(one(root, "#inner_back").getAttribute("href")).toBe("/classrooms/cls1/courses/genetique")
  one(root, "section#fiche-de-revision section#notion-la-meiose")
})

it("l'équipe et la direction : le contexte, la fiche et les cases, sans bascule", async () => {
  const prepare = { interros: [sheet("notion", 1, "La méiose")], devoirs: [], bare: [] }
  const staff: ClassroomCourseModel = {
    ...at,
    view: "staff",
    classroomName: "Tle D 1",
    schoolName: "Lycée Classique",
    course: { ...course, materialCategory: "science" },
    revision: null,
    prepare,
  }
  for (const role of ["team", "school_admin"] as const) {
    const root = await render(<Show lesson={staff} />, { ...page, role })
    expect(one(root, "h1").textContent).toBe("Génétique et évolution")
    expect(root.textContent).toContain("Lycée Classique")
    expect(texts(root, ".rounded-card .ui-badge")).toEqual(["Tle D", "SVT"])
    expect(one(root, "a#notion-1.ps-card").getAttribute("href")).toBe("/classrooms/cls1/courses/genetique/feuilles/notion-1")
    expect(root.querySelector("[id^=assignment_]")).toBeNull()
  }
})

it("l'ancienne ancre #fiche-de-revision mène à la fiche, dans la classe", async () => {
  const replace = vi.spyOn(window.location, "replace").mockImplementation(() => {})
  sessionStorage.clear()
  window.location.hash = "#fiche-de-revision"
  await mount(<Show lesson={teacher()} />, page)
  expect(replace.mock.calls).toEqual([["/classrooms/cls1/courses/genetique?view=revision"]])
  window.location.hash = ""
  replace.mockRestore()
})
