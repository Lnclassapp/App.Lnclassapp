// @vitest-environment happy-dom
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router"
import { act } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { DepartedStudentsModel } from "#contracts/school-admin/departed-students.ts"
import type { StudentSearchModel } from "#contracts/school-admin/student-searches.ts"
import type { SchoolTeacherModel } from "#contracts/school-admin/teachers.ts"
import { FrameContext } from "#web/lib/frame.ts"
import { DepartedStudents } from "#web/screens/school-admin/departed-students/index.tsx"
import { DepartedTeachers } from "#web/screens/school-admin/departed-teachers/index.tsx"
import { StudentSearch } from "#web/screens/school-admin/student-searches/show.tsx"
import { Teachers } from "#web/screens/school-admin/teachers/index.tsx"
import { TeacherRemoval } from "#web/screens/school-admin/teachers/removal.tsx"
import { mount, one, press, render, stubApi, texts } from "../communication/support.tsx"

afterEach(() => vi.restoreAllMocks())

const SCHOOL = "Lycée Moderne de Bouaké"
const at = (path: string) => ({ role: "school_admin", path: `/school-admin${path}` }) as const
const badge = (name: string) => ({ name, category: "science" })
const href = (node: Element) => node.getAttribute("href")

describe("« Enseignants »", () => {
  const awa: SchoolTeacherModel = {
    ...{ publicId: "awa", name: "Awa Koné", materials: [badge("Physique-Chimie"), badge("SVT")] },
    classroomNames: ["2nde C 1", "Tle D 2"],
  }
  const yao: SchoolTeacherModel = { publicId: "yao", name: "Yao Brou", materials: [], classroomNames: [] }
  const page = (teachers: SchoolTeacherModel[], manageable = true, rankNote: string | null = null) =>
    render(<Teachers {...{ schoolName: SCHOOL, teachers, manageable, rankNote }} />, at("/teachers"))

  it("DS-06, EPM-22 : un badge par matière, les classes, « — » lu « non calculé », « Aucune classe »", async () => {
    const html = await page([yao, awa])
    expect(texts(html, "h1")).toEqual(["Enseignants"])
    expect(one(html, "main").textContent).toContain(`${SCHOOL} · 2 enseignants`)
    expect(texts(html, "aside nav a[aria-current=page]").map((text) => text.trim())).toEqual(["Enseignants"])
    expect(one(html, "#school_teachers caption.sr-only").textContent).toBe(`Enseignants de ${SCHOOL}`)
    expect(texts(html, "th[scope=col]")).toEqual(["Enseignant", "Matières", "Classes", "Actions"])
    expect(texts(html, "tbody th[scope=row]")).toEqual(["Yao Brou", "Awa Koné"])
    expect(texts(html, "#teacher_awa td div.flex-wrap > span")).toEqual(["Physique-Chimie", "SVT"])
    expect(texts(html, "#teacher_awa td")[1]).toBe("2nde C 1, Tle D 2")
    expect(one(html, "#teacher_yao td span[aria-hidden=true]").textContent).toBe("—")
    expect(texts(html, "#teacher_yao td").slice(0, 2)).toEqual(["—non calculé", "Aucune classe"])
  })

  it("GD-14 : chaque ligne a son menu vers sa confirmation ; ni fenêtre ni formulaire dans la liste", async () => {
    const html = await page([yao, awa])
    expect(one(html, "a[href='/school-admin/teachers/departed']").textContent).toContain("Enseignants retirés")
    for (const { publicId, name } of [yao, awa]) {
      expect(one(html, `#teacher_${publicId} button[aria-haspopup=menu]`).getAttribute("aria-label")).toBe(`Actions pour ${name}`)
      const item = one(html, `#teacher-actions-${publicId} [role=menuitem]`)
      expect([href(item), item.textContent]).toEqual([`/school-admin/teachers/${publicId}/removal`, "Retirer de l'établissement"])
    }
    expect(html.querySelector("#school_teachers dialog, #school_teachers form")).toBeNull()
  })

  it("GD-17, ED-33 : sans droit, les lignes restent, sans menu, avec la note ; sans enseignant, l'état vide sans tableau", async () => {
    const html = await page([awa], false, "Votre fonction (Éducateur) ne permet pas ces gestes.")
    expect(one(html, "#rank_note").textContent).toContain("Éducateur")
    expect(html.querySelector("#teacher_awa")).not.toBeNull()
    expect(html.querySelector("#school_teachers [role=menu], #school_teachers [aria-haspopup]")).toBeNull()
    const empty = await page([])
    expect(empty.querySelector("table, #rank_note")).toBeNull()
    expect(one(empty, "main").textContent).toContain("Aucun enseignant pour l'instant")
    expect(one(empty, "main").textContent).toContain(`${SCHOOL} · aucun enseignant`)
  })
})

describe("« Retirer <nom> de l'établissement ? »", () => {
  const screen = <TeacherRemoval publicId="awa" firstName="Awa" name="Awa Koné" />
  const DELETED = { "DELETE /api/school-admin/teachers/awa": { body: { flash: { kind: "notice", message: "Retirée." } } } }
  const outer = () =>
    createRouter({ routeTree: createRootRoute(), history: createMemoryHistory({ initialEntries: ["/school-admin/teachers"] }) })

  it("GD-14 : le titre, le texte et les boutons ; à son adresse, une page avec le retour à la liste ; aucun autre établissement", async () => {
    const html = await render(screen, at("/teachers/awa/removal"))
    expect(one(html, "dialog#remove-teacher-awa h2").textContent).toBe("Retirer Awa Koné de l'établissement ?")
    expect(one(html, "dialog p").textContent).toContain("Awa ne verra plus l'établissement ni ses classes.")
    expect(texts(html, "dialog button").map((text) => text.trim())).toEqual(expect.arrayContaining(["Annuler", "Retirer"]))
    expect(one(html, "button[type=submit][form=remove-teacher-awa-form]").textContent).toContain("Retirer")
    expect(one(html, "form#remove-teacher-awa-form").getAttribute("action")).toBe("/school-admin/teachers/awa")
    expect(href(one(html, "main a#back-to-teachers"))).toBe("/school-admin/teachers")
    expect(html.textContent).not.toMatch(/autre établissement|secondaire/i)
  })

  it("en page, le retrait fait mène à la liste : l'adresse de la confirmation n'existe plus", async () => {
    const calls = stubApi(DELETED)
    // Le routeur du test ne connaît aucun écran : la visite passe par le navigateur.
    const visited = vi.spyOn(window.location, "assign").mockImplementation(() => {})
    const html = await mount(screen, at("/teachers/awa/removal"))
    await press(one(html, "button[type=submit]"))
    await vi.waitFor(() => expect(visited).toHaveBeenCalledExactlyOnceWith("/school-admin/teachers"))
    expect(calls).toEqual(["DELETE /api/school-admin/teachers/awa"])
  })

  it("en fenêtre : ni retour ni page autour ; le retrait fait la referme", async () => {
    const calls = stubApi(DELETED)
    const close = vi.fn()
    const frame = { outer: outer(), close, go: vi.fn(), keeps: () => false }
    const html = await mount(<FrameContext value={frame}>{screen}</FrameContext>, at("/teachers"))
    expect(html.querySelector("nav, main, h1, #back-to-teachers")).toBeNull()
    await press(one(html, "button[type=submit]"))
    await vi.waitFor(() => expect(close).toHaveBeenCalled())
    await act(async () => {})
    expect(calls).toEqual(["DELETE /api/school-admin/teachers/awa"])
  })
})

describe("« Enseignants retirés »", () => {
  const row = (publicId: string, name: string, detachedAt: string, materials = [badge("Mathématiques")]) => ({
    ...{ publicId, name, detachedAt, materials },
  })
  const awa = row("awa", "Awa Koné", "2026-09-28T10:00:00.000Z")
  const page = (teachers: (typeof awa)[], manageable = true, rankNote: string | null = null) =>
    render(<DepartedTeachers {...{ schoolName: SCHOOL, teachers, manageable, rankNote }} />, at("/teachers/departed"))

  it("GD-19 : la date du retrait, « 1er » en début de mois ; « Réintégrer » par ligne, sans confirmation", async () => {
    const html = await page([awa, row("yao", "Yao Brou", "2026-10-01T08:00:00.000Z", [])])
    expect(one(html, "#departed_teacher_awa").textContent).toContain("Retiré le 28 septembre 2026")
    expect(one(html, "#departed_teacher_awa").textContent).toContain("Mathématiques")
    expect(one(html, "#departed_teacher_yao").textContent).toContain("Retiré le 1er octobre 2026")
    expect(one(html, "#departed_teacher_yao").textContent).toContain("—non calculé")
    expect(one(html, "form#reinstate-awa-form").getAttribute("action")).toBe("/school-admin/teachers/awa/reinstatement")
    expect(one(html, "#reinstate-awa-form button").getAttribute("aria-label")).toBe("Réintégrer Awa Koné")
    expect(html.querySelector("main dialog")).toBeNull()
    expect(href(one(html, "#back-to-teachers"))).toBe("/school-admin/teachers")
  })

  it("sans droit, la ligne reste sans bouton, avec la note ; sans départ, l'état vide", async () => {
    const html = await page([awa], false, "Votre fonction (Secrétaire) ne permet pas ces gestes.")
    expect(html.querySelector("#departed_teachers form")).toBeNull()
    expect(html.querySelector("#rank_note")).not.toBeNull()
    const empty = await page([])
    expect(one(empty, "#departed_teachers").textContent).toContain("Aucun enseignant retiré")
    expect(empty.querySelector("main ul")).toBeNull()
  })
})

describe("« Anciens élèves »", () => {
  const former = { displayName: "Awa Koné", classroomName: "3ème 4", levelName: "3ème", schoolYear: "2025-2026" }
  const model: DepartedStudentsModel = {
    ...{ schoolName: SCHOOL, search: "", truncated: false },
    students: [
      { ...former, submittedCount: 1, medals: { silver: 1 } },
      { ...former, displayName: "Zoé Yao", submittedCount: 0, medals: {} },
    ],
  }
  const page = (given: Partial<DepartedStudentsModel> = {}) => render(<DepartedStudents {...model} {...given} />, at("/students/departed"))

  it("leur dernière classe, les devoirs rendus et les médailles, jamais une note", async () => {
    const html = await page()
    expect(texts(html, "tbody th[scope=row]")).toEqual(["Awa Koné", "Zoé Yao"])
    expect(one(html, "#departed_students p[aria-live=polite]").textContent).toBe("2 anciens élèves")
    const row = one(html, "#departed_student_0")
    expect(one(row, "td span.block").textContent).toBe("3ème · 2025-2026")
    expect(texts(row, "td")[1]).toBe("1")
    expect(row.textContent).toMatch(/1\s+Argent/)
    expect(one(html, "#departed_student_1").textContent).toContain("Pas encore")
    expect(one(html, "#departed_students_list").textContent).not.toMatch(/%|score/i)
  })

  it("la recherche garde ses mots et s'efface ; tronquée, elle le dit ; personne n'est encore parti", async () => {
    const none = await page({ search: "personne", students: [] })
    expect(one<HTMLInputElement>(none, "input[type=search][name=q]").getAttribute("value")).toBe("personne")
    expect(one(none, "#departed_students_list").textContent).toContain("Aucun ancien élève ne correspond")
    expect(href(one(none, "#departed_students_list a"))).toBe("/school-admin/students/departed")
    expect(one(await page({ truncated: true }), "p[aria-live=polite]").textContent).toContain("Les 2 départs les plus récents.")
    const empty = one(await page({ students: [] }), "#departed_students_list")
    expect(empty.textContent).toContain("Un élève qui quitte l'établissement")
  })
})

describe("« Chercher un élève »", () => {
  const found = (displayName: string, classroomPublicId: string, classroomName: string, levelName: string) => ({
    ...{ displayName, classroomPublicId, classroomName, levelName },
  })
  const model: StudentSearchModel = {
    ...{ search: "kouas", searchable: true, truncated: false },
    students: [found("Aya Kouassi", "sixieme", "6ème 3", "6ème"), found("Brou Kouassi", "terminale", "Tle D1", "Tle")],
  }
  const page = (given: Partial<StudentSearchModel> = {}) => render(<StudentSearch {...model} {...given} />, at("/students/search"))
  const results = async (given: Partial<StudentSearchModel>) => one(await page(given), "#student_search_results")

  it("chaque résultat mène à sa classe filtrée sur son nom ; le champ garde la recherche", async () => {
    const html = await page()
    expect(one<HTMLInputElement>(html, "input[name=q]").getAttribute("value")).toBe("kouas")
    expect(one(html, "#student_search_results p[aria-live=polite]").textContent).toBe("2 élèves trouvés.")
    const links = [...html.querySelectorAll("#student_search_list a")]
    expect(links.map((link) => [href(link), link.getAttribute("aria-label")])).toEqual([
      ["/school-admin/classrooms/sixieme?q=Aya+Kouassi", "Aya Kouassi, 6ème 3"],
      ["/school-admin/classrooms/terminale?q=Brou+Kouassi", "Brou Kouassi, Tle D1"],
    ])
    expect(links[1]?.textContent).toBe("Brou KouassiTle D1 · Tle")
    expect(html.querySelector("#student_search_truncated")).toBeNull()
  })

  it("rien saisi, trop court, personne, tronqué", async () => {
    expect((await results({ search: "", searchable: false, students: [] })).textContent).toBe("")
    expect((await results({ search: "ko", searchable: false, students: [] })).textContent).toBe("3 lettres au moins.")
    const none = await results({ search: "zzz", students: [] })
    expect(none.textContent).toContain("Aucun élève ne porte ce nom dans vos classes.")
    expect(href(one(none, "a"))).toBe("/school-admin/students/search")
    const truncated = await results({ truncated: true })
    expect(one(truncated, "#student_search_truncated").textContent).toBe("Affinez votre recherche : 2 premiers résultats.")
  })
})
