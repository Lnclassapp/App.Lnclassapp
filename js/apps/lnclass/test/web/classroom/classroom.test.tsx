import { describe, expect, it } from "vitest"
import type { ClassroomLinkModel } from "#contracts/classroom/classroom-links.ts"
import type { ClassroomAssignmentRow, ClassroomModel, ClassroomRoster, ClassroomStudentRow } from "#contracts/classroom/classrooms.ts"
import { Show } from "#web/screens/classroom/classrooms/show.tsx"
import { page, user } from "../public-support.tsx"

const link: ClassroomLinkModel = { publicId: "c1", name: "Tle D 1", joinUrl: "https://lnclass.test/c/jeton", joinCode: "K7M 4Q2" }
const work = (index: number, given: Partial<ClassroomAssignmentRow> = {}): ClassroomAssignmentRow => ({
  publicId: `a${index}`,
  exerciseTitle: `Devoir ${index}`,
  exerciseType: "fixation",
  materialName: "Mathématiques",
  materialSlug: "mathematiques",
  dueOn: "2020-01-10",
  counts: { done: 18, pending: 7 },
  ...given,
})
const student = (index: number, given: Partial<ClassroomStudentRow> = {}): ClassroomStudentRow => ({
  publicId: `s${index}`,
  displayName: `Élève ${index}`,
  photoUrl: null,
  lateCount: 0,
  assignedCount: 1,
  ...given,
})
const list = (length: number) => Array.from({ length }, (_, index) => student(index + 1))
const roster = (given: Partial<ClassroomRoster> = {}): ClassroomRoster => ({
  students: list(2),
  search: "",
  badge: null,
  state: null,
  lateTotal: 1,
  upToDateTotal: 1,
  notYetTotal: 2,
  newCount: 0,
  ...given,
})
const model = (given: Partial<ClassroomModel> = {}): ClassroomModel => ({
  publicId: "c1",
  name: "Tle D 1",
  backHref: "/teacher",
  schoolLabel: "LM2",
  schoolYear: "2026-2027",
  studentsCount: 2,
  sessionDays: [1, 3, 4],
  link,
  noMaterial: false,
  today: "2026-12-09",
  assignments: [work(1)],
  gaps: [{ essentialSlug: "derivee", essentialName: "La dérivée", courseSlug: "fonctions", pendingCount: 3 }],
  roster: roster(),
  ...given,
})
const render = (given: Partial<ClassroomModel> = {}, role: "teacher" | "team" = "teacher") =>
  page(<Show classroom={model(given)} />, { user: user(role) })
const SCREEN = "#classroom_screen"

describe("la page d'une classe", () => {
  it("l'en-tête dit le sigle, l'année et les jours ; un seul menu ⋮ : inscrire des élèves, puis les jours", async () => {
    const { texts, count, links } = await render()
    expect(texts(`${SCREEN} h1`)).toEqual(["Tle D 1"])
    expect(texts(SCREEN)[0]).toContain("LM2 · 2026-2027 · séances le lundi, mercredi et jeudi")
    expect(count("#classroom-menu")).toBe(1)
    expect(texts("#classroom-invite #classroom_code")[0]).toContain("K7M 4Q2")
    expect(links('a[href="/classrooms/c1/session_days/edit"]')).toHaveLength(1)
    expect(links("#classroom_link a[target=_blank]")).toContainEqual([expect.any(String), "/classrooms/c1/poster"])
    expect(count("#change-classroom-link form")).toBe(1)
  })

  it("sans jour renseigné, le sous-titre et le menu le rappellent à l'enseignant ; l'équipe ne les voit pas", async () => {
    expect((await render({ sessionDays: [] })).texts(SCREEN)[0]).toContain("2026-2027 · jours de séance à renseigner")
    const team = await render({ sessionDays: null }, "team")
    expect(team.count('a[href="/classrooms/c1/session_days/edit"]')).toBe(0)
    expect(team.html).not.toMatch(/séances? /)
  })

  it("sans lien ni jours, aucun menu", async () => {
    expect((await render({ link: null, sessionDays: null })).count("#classroom-menu")).toBe(0)
  })

  it("l'ordre de la page : devoirs, fiches à revoir, élèves", async () => {
    const { attributes, texts, links } = await render()
    const order = ["assigned_exercises", "classroom_gaps", "classroom_roster"]
    expect(attributes(`${SCREEN} section`, "id").filter((id) => id !== null && order.includes(id))).toEqual(order)
    expect(texts("#assigned_exercises h2")).toEqual(["Devoirs de mathématiques"])
    expect(texts("#assignment_a1")[0]).toMatch(/18\/25 faits$/)
    expect(texts("#assignment_a1")[0]).toContain("7 en retard")
    expect(links("#classroom_gaps a").map(([, href]) => href)).toEqual(["/classrooms/c1/courses/fonctions#notion-derivee"])
  })

  it("un sigle garde ses majuscules ; plusieurs matières : « Devoirs »", async () => {
    const svt = work(2, { materialName: "SVT", materialSlug: "svt" })
    expect((await render({ assignments: [svt] })).texts("#assigned_exercises h2")).toEqual(["Devoirs de SVT"])
    expect((await render({ assignments: [work(1), svt] })).texts("#assigned_exercises h2")).toEqual(["Devoirs"])
  })

  it("sans les comptes, la ligne n'a ni « faits », ni retard, ni lien vers le suivi", async () => {
    const { texts, count } = await render({ assignments: [work(1, { counts: null })] })
    expect(texts("#assignment_a1")[0]).not.toMatch(/faits|en retard/)
    expect(count("#assignment_a1 a")).toBe(0)
  })

  it("sans devoir ni fiche à revoir, leurs sections n'existent pas ; sans matière, une ligne mène au profil", async () => {
    const bare = await render({ assignments: [], gaps: [] })
    expect(bare.count("#assigned_exercises, #classroom_gaps")).toBe(0)
    const { links } = await render({ noMaterial: true, assignments: [] })
    expect(links("#assigned_exercises a").map(([, href]) => href)).toEqual(["/profile/materials"])
  })

  it("classe sans élève : l'inscription en tête, « Changer le lien » dans le seul menu ⋮, pas de liste", async () => {
    const { count, texts } = await render({ studentsCount: 0, roster: null, gaps: [], assignments: [] })
    expect(count(`${SCREEN} > #classroom_link`)).toBe(1)
    expect(count("#classroom-link-menu, #classroom-invite, #classroom_roster")).toBe(0)
    expect(texts("#classroom-menu")[0]).toContain("Changer le lien")
  })
})

describe("la liste des élèves", () => {
  const CURRENT = '#classroom_roster_badges a[aria-current="true"]'

  it("une puce par filtre, avec son compte ; « Tous » est la puce courante par défaut", async () => {
    const { texts, attributes } = await render()
    expect(texts(CURRENT)).toEqual(["Tous 2"])
    expect(attributes("#classroom_roster_badges a", "id").map((id) => id?.replace("classroom_roster_badge_", ""))).toEqual([
      "all",
      "late",
      "up_to_date",
      "none",
      "bronze",
      "silver",
      "gold",
      "diamond",
    ])
  })

  it("sans exercice assigné, ni « en retard » ni « à jour »", async () => {
    const { count } = await render({
      roster: roster({ lateTotal: null, upToDateTotal: null, students: [student(1, { assignedCount: 0 })] }),
    })
    expect(count("#classroom_roster_badge_late, #classroom_roster_badge_up_to_date")).toBe(0)
  })

  it("le filtre garde la recherche, la recherche garde le filtre", async () => {
    const { texts, attributes, count } = await render({ roster: roster({ badge: "gold", search: "koffi", students: list(1) }) })
    expect(texts(CURRENT)).toEqual(["Or"])
    expect(attributes("#classroom_roster_badge_silver", "href")).toEqual(["/classrooms/c1?badge=silver&q=koffi#classroom_roster"])
    expect(attributes('#classroom_roster form input[name="q"]', "value")).toEqual(["koffi"])
    expect(count('#classroom_roster form input[type="hidden"][name="badge"][value="gold"]')).toBe(1)
  })

  it("onze élèves : trois visibles, « Voir plus (8) » ; les nouveaux dans le titre", async () => {
    const { count, texts } = await render({ studentsCount: 11, roster: roster({ students: list(11), newCount: 2 }) })
    expect(count("#classroom_roster_group li:not([hidden])")).toBe(3)
    expect(count("#classroom_roster_group li[hidden]")).toBe(8)
    expect(texts("#classroom_roster_group")[0]).toContain("Voir plus (8)")
    expect(texts("#classroom_roster_title")[0]).toMatch(/11.* · 2 nouveaux/)
  })

  it("la ligne d'un élève : son nom, son retard, son état, le lien de sa fiche", async () => {
    const { texts, links } = await render({
      roster: roster({ students: [student(1, { lateCount: 2 }), student(2), student(3, { assignedCount: 0 })] }),
    })
    expect(texts("#student_s1")[0]).toMatch(/Élève 1.*2.*En retard/)
    expect(texts("#student_s2")[0]).toMatch(/À jour$/)
    expect(texts("#student_s3")[0]).not.toMatch(/jour|retard/)
    expect(links("#student_s1 a").map(([, href]) => href)).toEqual(["/classrooms/c1/students/s1"])
  })

  it("personne : un filtre vide le dit ; une recherche vaine propose de l'effacer", async () => {
    const filtered = await render({ roster: roster({ badge: "gold", students: [] }) })
    const searched = await render({ roster: roster({ search: "zzz", students: [] }) })
    expect(filtered.count("#classroom_roster_group")).toBe(0)
    expect(filtered.texts("#classroom_roster_count")).not.toEqual(searched.texts("#classroom_roster_count"))
    expect(searched.links('#classroom_roster_list a[href="/classrooms/c1"]')).toContainEqual(["Effacer la recherche", "/classrooms/c1"])
  })
})
