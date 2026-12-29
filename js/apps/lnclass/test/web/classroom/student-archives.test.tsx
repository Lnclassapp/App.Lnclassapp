// @vitest-environment happy-dom
import { expect, it } from "vitest"
import type { ArchivedClassroom, ArchivedResult, StudentArchiveModel } from "#contracts/classroom/student-archives.ts"
import { StudentArchive } from "#web/screens/classroom/student-archives/show.tsx"
import { one, press, texts } from "../communication/support.tsx"
import { mountFor, renderFor } from "./student-support.tsx"

const result = (completedOn: string, given: Partial<ArchivedResult> = {}): ArchivedResult => ({
  exerciseTitle: "Fractions",
  materialName: "Mathématiques",
  materialSlug: "mathematiques",
  scorePercent: 75,
  completedOn,
  medal: "silver",
  ...given,
})
const classroom = (given: Partial<ArchivedClassroom> = {}): ArchivedClassroom => ({
  name: "2nde C",
  levelName: "2nde",
  schoolName: "Lycée Moderne de Bouaké",
  schoolYear: "2026-2027",
  joinedOn: "2026-10-12",
  leftOn: null,
  isCurrent: true,
  ...given,
})
const screen = ({ results = [], classrooms = [], completedCount = results.length }: Partial<StudentArchiveModel>) => (
  <StudentArchive model={{ today: "2026-10-16", completedCount, results, classrooms }} />
)
const show = (given: Partial<StudentArchiveModel>) => renderFor(screen(given), { path: "/students/archive" })
const RESULTS = "#student_archive_results"

it("un écran intérieur ; une ligne dit l'exercice, sa matière, son jour, sa note et sa médaille, sans lien", async () => {
  const page = await show({ results: [result("2026-03-12"), result("2026-03-08", { scorePercent: 0, medal: null })] })
  expect(one(page, "h1").textContent).toBe("Mon historique")
  expect(one(page, "#main a#inner_back").getAttribute("href")).toBe("/students")
  expect(page.querySelector(`header.h-bar, #main nav, ${RESULTS} a`)).toBeNull()
  expect(texts(page, `${RESULTS} li p`).slice(0, 2)).toEqual(["Fractions", "Mathématiques · 12 mars"])
  const [medal, blank] = texts(page, "[data-medal]")
  expect(medal).toMatch(/15\/20.*Argent/)
  expect(blank).toBe("À refaire")
  expect(one(page, RESULTS).textContent).not.toMatch(/%|sur 20/)
  expect(page.querySelector(`${RESULTS} [class*=error], ${RESULTS} [class*=danger]`)).toBeNull()
})

it("CA-3 : un titre par mois, le plus récent d'abord", async () => {
  const page = await show({ results: ["2026-10-14", "2026-10-02", "2026-09-28", "2026-03-12"].map((day) => result(day)) })
  expect(texts(page, `${RESULTS} section h3`)).toEqual(["Octobre 2026", "Septembre 2026", "Mars 2026"])
  expect([...page.querySelectorAll(`${RESULTS} section`)].map((month) => month.querySelectorAll("li").length)).toEqual([2, 1, 1])
  expect(page.querySelectorAll(`${RESULTS} li img[alt='']`)).toHaveLength(4)
})

it.each([
  [0, "Aucun exercice terminé pour l'instant"],
  [1, "1 exercice terminé"],
  [1234, "1 234 exercices terminés"],
])("la carte bleue compte tout, même au-delà de la liste : %i", async (completedCount, text) => {
  const page = await show({ completedCount })
  expect(one(page, "#student_archive_summary").textContent?.replaceAll(/\s+/g, " ")).toContain(text)
  // Une liste vide est masquée, titre compris.
  expect(page.querySelector(`${RESULTS}, #student_archive_classrooms`)).toBeNull()
})

it("UDR-0103 : « Actuelle » et depuis quand ; la classe quittée dit sa période, l'année si ce n'est pas la nôtre", async () => {
  const old = classroom({
    name: "3ème 4",
    levelName: "3ème",
    schoolYear: "2025-2026",
    joinedOn: "2025-09-15",
    leftOn: "2026-10-12",
    isCurrent: false,
  })
  const page = await show({ classrooms: [classroom(), old] })
  const rows = [...page.querySelectorAll("#student_archive_classrooms li")].map((row) => [
    texts(row, "p"),
    texts(row, "span.tabular-nums"),
    row.textContent?.includes("Actuelle"),
  ])
  expect(rows).toEqual([
    [["2nde C", "2nde · Lycée Moderne de Bouaké · 2026-2027"], ["depuis le 12 oct."], true],
    [["3ème 4", "3ème · Lycée Moderne de Bouaké · 2025-2026"], ["du 15 sept. 2025 au 12 oct."], false],
  ])
})

it("trois lignes, puis « Voir plus » dix par dix, sur toute la liste", async () => {
  const page = await mountFor(screen({ results: Array.from({ length: 15 }, () => result("2026-10-14")) }))
  const visible = () => page.querySelectorAll(`${RESULTS} li:not([hidden])`).length
  expect(visible()).toBe(3)
  await press(one(page, `${RESULTS} button`))
  expect(visible()).toBe(13)
  await press(one(page, `${RESULTS} button`))
  expect([visible(), page.querySelector(`${RESULTS} button`)]).toEqual([15, null])
})
