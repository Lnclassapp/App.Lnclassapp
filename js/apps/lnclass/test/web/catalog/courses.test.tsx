// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest"
import type {
  CourseModel,
  CoursesModel,
  LessonCardRow,
  StaffCoursesModel,
  StudentCoursesModel,
  StudentLessonRow,
  StudentMaterialModel,
  TeacherCoursesModel,
  TeacherLessonRow,
} from "#contracts/catalog/courses.ts"
import type { PrepareModel, SheetCard } from "#contracts/catalog/sheets.ts"
import { CourseSheet } from "#web/screens/catalog/courses/fiche.tsx"
import { CoursesIndex } from "#web/screens/catalog/courses/index.tsx"
import { CourseShow } from "#web/screens/catalog/courses/show.tsx"
import { withCoursesView, withCourseView } from "#web/screens/catalog/courses/views.ts"
import { mount, one, press, render, stubApi, texts } from "../communication/support.tsx"
import { lesson as revisionLesson } from "./revision-support.ts"

const entries = (menu: ParentNode) =>
  [...menu.querySelectorAll("[role=menuitem]")].map((item) => [item.textContent, item.getAttribute("href")])

/** Tout ce qui est observé est à l'écran. */
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly #seen: IntersectionObserverCallback
      constructor(seen: IntersectionObserverCallback) {
        this.#seen = seen
      }
      observe() {
        this.#seen([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
      }
      disconnect() {}
    },
  )
})

const NAMES: Record<string, string> = {
  svt: "SVT",
  philosophie: "Philosophie",
  mathematiques: "Mathématiques",
  "physique-chimie": "Physique-Chimie",
}
const row = (slug: string, materialSlug = "svt", attributes: Partial<StudentLessonRow> = {}): StudentLessonRow => ({
  slug,
  name: `Leçon ${slug}`,
  subtitle: null,
  materialSlug,
  materialName: NAMES[materialSlug] ?? materialSlug,
  progress: "new",
  ...attributes,
})
const pageOf = <Row,>(rows: Row[], attributes: { page?: number; pages?: number; total?: number } = {}) => ({
  rows,
  page: 1,
  pages: 1,
  total: rows.length,
  ...attributes,
})
const href = (root: ParentNode, selector: string) => one(root, selector).getAttribute("href")
const idsOf = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map(({ id }) => id)
const show = (courses: CoursesModel, role: "student" | "teacher" | "team" | "school_admin" = "student") =>
  withCoursesView(courses).then((model) => render(<CoursesIndex courses={model} />, { role, path: "/courses" }))

const genetics = row("genetique", "svt", { name: "Génétique et évolution", subtitle: "Leçon 3 · Progression DPFC 2026-2027" })
const thought = row("pensee", "philosophie", { subtitle: "Du gène à l'espèce", progress: "started" })
const cell = row("cellule", "svt", { progress: "done" })
const card = (lesson: StudentLessonRow, essentials: LessonCardRow["essentials"] = []): LessonCardRow => ({ ...lesson, essentials })
const student = (attributes: Partial<StudentCoursesModel> = {}): StudentCoursesModel => ({
  view: "student",
  filters: {},
  title: null,
  hasClassroom: true,
  lessons: { ...pageOf([genetics, cell, thought]), counts: { svt: 2, philosophie: 1 } },
  materials: [
    { slug: "svt", name: "SVT" },
    { slug: "philosophie", name: "Philosophie" },
  ],
  cards: { ...pageOf([card(genetics), card(cell)]), material: "svt" },
  ...attributes,
})
const nothing = { ...pageOf<StudentLessonRow>([]), counts: {} }

describe("le Cours de l'élève au téléphone", () => {
  it("un groupe par matière ; son titre ouvre la matière, chaque ligne ouvre la leçon", async () => {
    const root = await show(student())
    expect(texts(root, "h1")).toEqual(["Cours", "Cours"])
    one(root, "#courses_groups[data-bleed-keep]")
    expect(idsOf(root, "#courses_groups > section")).toEqual(["courses_group_svt", "courses_group_philosophie"])
    expect(root.querySelectorAll("#courses_groups > section > ul.divide-y")).toHaveLength(2)
    const svt = one(root, "section[aria-labelledby=courses_group_svt_title] h2#courses_group_svt_title a")
    expect(svt.getAttribute("href")).toBe("/courses?material=svt")
    expect(svt.getAttribute("aria-label")).toBe("SVT, 2 fiches de cours, voir la matière")
    expect(svt.title).toBe("")
    expect(texts(svt, "span")).toEqual(["", "SVT", "2 fiches de cours"])
    expect(one(svt, "img").getAttribute("src")).toContain("subjects/svt")
    const philo = one(root, "#courses_group_philosophie_title a")
    expect([philo.title, one(philo, "span.truncate").textContent]).toEqual(["Philosophie", "Philo"])
    expect(philo.getAttribute("aria-label")).toBe("Philosophie, 1 fiche de cours, voir la matière")
    const line = one(root, "#course_genetique a.min-h-tap[href='/courses/genetique']")
    expect([one(line, "span.block").textContent, ...texts(line, "p")]).toEqual(["Génétique et évolution", "Leçon 3"])
    expect(texts(root, "#courses_group_philosophie li p")).toEqual(["Du gène à l'espèceEn cours"])
    expect(root.textContent).not.toContain("Ouvrir la fiche de cours")
    expect(root.querySelector("a[href^='/teams'], select, #courses_reset, #courses_material_title")).toBeNull()
  })

  it("la coche, lue « Terminée », et le nombre avec la progression une seule fois", async () => {
    const root = await show(student())
    expect(one(root, "#course_cellule p .sr-only").textContent).toBe("Terminée")
    expect(root.querySelectorAll("#courses_groups svg.text-success")).toHaveLength(1)
    expect(one(root, "#courses_total").textContent).toBe("3 fiches de cours · Progression DPFC 2026-2027")
    expect(one(root, "#courses_total").getAttribute("aria-live")).toBe("polite")
    expect(one(root, "details summary").textContent).toContain("Quelles fiches de cours ?")
    expect(one(root, "details").textContent).toContain("Tu vois seulement les fiches de cours de ton niveau.")
    one(root, "form#courses-filters.flex[role=search][aria-label='Filtrer les fiches de cours'] input#q[type=search][name=q]")
  })

  it("la page suivante, lue à l'écran, ne répète pas le titre du groupe ouvert", async () => {
    const maths = (slug: string) => row(slug, "mathematiques")
    const counts = { mathematiques: 3, "physique-chimie": 1 }
    const second = "/courses?after_material=mathematiques&page=2&q=le"
    const more = { ...pageOf([maths("b"), maths("c"), row("d", "physique-chimie")], { page: 2, pages: 2, total: 4 }), counts }
    const model = student({
      filters: { q: "le" },
      lessons: { ...pageOf([maths("a")], { pages: 2, total: 4 }), counts },
      cards: null,
    })
    const served = await show(model)
    expect(one(served, "#courses_page_2 a").textContent).toBe("Afficher plus de fiches de cours")
    expect(href(served, "#courses_page_2 a")).toBe(second)
    const calls = stubApi({ [`GET /api${second}&frame=courses`]: { body: more } })
    const root = await mount(<CoursesIndex courses={model} />, { path: "/courses?q=le" })
    await vi.waitFor(() => one(root, "#courses_groups_page_2"))
    expect(calls).toHaveLength(1)
    expect(root.querySelectorAll("#courses_groups_page_2 > div:first-child li")).toHaveLength(2)
    expect(idsOf(root, "h2[id^=courses_group_]")).toEqual(["courses_group_mathematiques_title", "courses_group_physique-chimie_title"])
    expect(root.querySelector("#courses_page_3")).toBeNull()
  })

  it.each([
    ["une recherche sans résultat", { filters: { q: "zzz" } }, "Aucune fiche de cours ne correspond", "Essaye un autre mot.", "/courses"],
    ["un catalogue vide", {}, "Aucune fiche de cours pour l'instant", "Les fiches de cours publiées apparaîtront ici.", null],
    ["sans classe", { hasClassroom: false, cards: null }, "Rejoins ta classe pour voir tes fiches de cours", "dès que tu seras", null],
  ])("%s", async (_, attributes, title, description, clear) => {
    const root = await show(student({ lessons: nothing, ...attributes }))
    const empty = one(root, "#courses_empty")
    expect(empty.textContent).toContain(title)
    expect(empty.textContent).toContain(description)
    expect(empty.querySelector("a")?.getAttribute("href") ?? null).toBe(clear)
    expect(root.querySelector("#courses_reset")?.getAttribute("href") ?? null).toBe(clear)
  })

  it("une matière connue qui n'est pas la sienne : son titre, gardé par la recherche", async () => {
    const philo = { slug: "philosophie", name: "Philosophie" }
    const root = await show(student({ title: philo, filters: { material: "philosophie", q: "zzz" }, lessons: nothing }))
    expect(one(root, "#courses_material_title h1").textContent).toBe("Philosophie")
    expect(one<HTMLInputElement>(root, "#courses-filters input[type=hidden][name=material]").value).toBe("philosophie")
    expect(href(root, "#courses_empty a")).toBe("/courses?material=philosophie")
  })
})

describe("les leçons de l'élève sur ordinateur", () => {
  const essentials = [1, 2, 3, 4, 5].map((n) => ({ slug: `fiche-${n}`, name: `Fiche ${n}`, review: n === 2 }))
  const cards = (rows: LessonCardRow[], attributes = {}) => ({ ...pageOf(rows, attributes), material: "svt" })

  it("une pastille par matière ; le nom entier est lu et en infobulle", async () => {
    const root = await show(student())
    const pills = one(root, "nav#lesson_materials[aria-label=Matières]")
    expect([...pills.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "/courses?material=svt",
      "/courses?material=philosophie",
    ])
    expect(one(pills, "a[aria-current=page]").id).toBe("lesson_material_svt")
    expect(pills.querySelector("#lesson_material_svt[title], #lesson_material_svt .sr-only")).toBeNull()
    const philo = one(pills, "#lesson_material_philosophie[title=Philosophie]")
    expect([one(philo, "span[aria-hidden=true]:not(:first-child)").textContent, one(philo, ".sr-only").textContent]).toEqual([
      "Philo",
      "Philosophie",
    ])
    expect(one(root, "#lessons_total").textContent).toBe("2 fiches de cours · Progression DPFC 2026-2027")
    one(root, "form#lessons-filters input#lesson_q[name=q]")
    expect(one<HTMLInputElement>(root, "#lessons-filters input[type=hidden][name=material]").value).toBe("svt")
  })

  it("une carte montre 3 notions, puis « Voir les 5 fiches » ; « À revoir » sur sa lacune", async () => {
    const root = await mount(<CoursesIndex courses={student({ cards: cards([card(genetics, essentials)]) })} />, { path: "/courses" })
    const lesson = one(root, "li#lesson_genetique")
    expect(one(lesson, "p.uppercase").textContent).toBe("Leçon 3")
    expect(href(lesson, "h2 a")).toBe("/courses/genetique")
    expect(idsOf(lesson, "li:not([hidden])")).toEqual(["lesson_essential_fiche-1", "lesson_essential_fiche-2", "lesson_essential_fiche-3"])
    expect(href(lesson, "#lesson_essential_fiche-1 a")).toBe("/courses/genetique#notion-fiche-1")
    expect(texts(lesson, ".ui-badge")).toEqual(["À revoir"])
    expect(one(lesson, "#lesson_essential_fiche-2").textContent).toContain("À revoir")
    const more = one(lesson, "button")
    expect(more.textContent).toBe("Voir les 5 fiches")
    await press(more)
    expect(lesson.querySelectorAll("li[hidden]")).toHaveLength(0)
    expect(lesson.querySelector("button")).toBeNull()
  })

  it("3 notions ou moins : pas de bouton ; aucune : pas de liste", async () => {
    const root = await show(student({ cards: cards([card(genetics, essentials.slice(0, 3)), card(cell)]) }))
    expect(root.querySelectorAll("#lesson_genetique li:not([hidden])")).toHaveLength(3)
    expect(root.querySelector("#lessons_list button, #lesson_cellule ul")).toBeNull()
  })

  it("la page suivante garde la matière lue", async () => {
    const next = "/courses?material=svt&page=2"
    stubApi({ [`GET /api${next}&frame=lessons`]: { body: cards([card(cell)], { page: 2, pages: 2, total: 2 }) } })
    const root = await mount(<CoursesIndex courses={student({ cards: cards([card(genetics)], { pages: 2, total: 2 }) })} />)
    await vi.waitFor(() => one(root, "#lessons_page_2 #lessons_list_page_2.mt-5 li#lesson_cellule"))
  })

  it("sans classe : ni pastille ni leçon ; une recherche vide s'efface", async () => {
    const alone = await show(student({ cards: null, hasClassroom: false, lessons: nothing }))
    expect(alone.querySelector("#lesson_materials, #lessons-filters, #lessons_list")).toBeNull()
    expect(one(alone, "#lessons_empty").textContent).toContain("Rejoins ta classe")
    const searched = await show(student({ filters: { q: "zzz" }, cards: cards([]) }))
    expect(href(searched, "#lessons_empty a")).toBe("/courses?material=svt")
    expect(one(await show(student({ cards: cards([]) })), "#lessons_empty").textContent).toContain("pour l'instant")
  })
})

describe("une matière de l'élève", () => {
  const material = (attributes: Partial<StudentMaterialModel> = {}): StudentMaterialModel => ({
    view: "material",
    filters: { material: "svt" },
    material: { slug: "svt", name: "SVT" },
    lessons: pageOf([{ ...genetics, subtitle: "Leçon 3 — progression DPFC 2026-2027" }, cell, row("z")]),
    ...attributes,
  })

  it("retour, titre, champ gris et tuiles par quatre, sans navigation", async () => {
    const root = await show(material())
    expect(href(root, "#student_material a#inner_back")).toBe("/students")
    expect(one(root, "h1").textContent).toBe("SVT")
    expect(one<HTMLInputElement>(root, "#courses-filters input[type=hidden][name=material]").value).toBe("svt")
    one(root, "#courses-filters input[name=q].bg-line[placeholder='Chercher une leçon']")
    expect(root.querySelector("header.sticky, aside, nav, details")).toBeNull()
    expect(one(root, "#student_lessons_title").textContent).toBe("Progression DPFC 2026-2027")
    const tile = one(root, "ul#lesson_tiles.grid-cols-4 li#course_genetique a[title='Génétique et évolution']")
    expect(tile.textContent).toBe("GénétiqueGénétique et évolutionLeçon 3")
    one(tile, "svg[data-icon=dna]")
    expect(texts(root, "#course_cellule .sr-only")).toEqual(["Leçon cellule", "Terminée"])
    one(root, "#course_cellule svg.text-success")
    // Sans pictogramme, l'image de la matière.
    expect(one(root, "#course_z img").getAttribute("src")).toContain("subjects/svt")
    expect(one(root, "#courses_total.sr-only").textContent).toBe("3 fiches de cours")
  })

  it("la page suivante, et la recherche gardée", async () => {
    const next = "/courses?material=svt&page=2&q=la"
    const lessons = pageOf([genetics], { pages: 2, total: 2 })
    stubApi({ [`GET /api${next}&frame=courses`]: { body: pageOf([cell], { page: 2, pages: 2, total: 2 }) } })
    const root = await mount(<CoursesIndex courses={material({ filters: { material: "svt", q: "la" }, lessons })} />)
    await vi.waitFor(() => one(root, "#courses_page_2 #lesson_tiles_page_2 li#course_cellule"))
    // Sans progression dans le sous-titre, le titre commun.
    expect(one(root, "#student_lessons_title").textContent).toBe("Fiches de cours")
  })

  it("rien : la recherche s'efface sans quitter la matière", async () => {
    const root = await show(material({ filters: { material: "svt", q: "zzz" }, lessons: pageOf<StudentLessonRow>([]) }))
    expect(one(root, "#courses_empty").textContent).toContain("Essaye un autre mot.")
    expect(href(root, "#courses_empty a")).toBe("/courses?material=svt")
    const empty = one(await show(material({ lessons: pageOf<StudentLessonRow>([]) })), "#courses_empty")
    expect(empty.textContent).toContain("Aucune fiche de cours pour l'instant")
  })
})

describe("les fiches de cours de l'enseignant", () => {
  const at = (slug: string, number: number | null, levelName = "Tle", seriesName: string | null = "D"): TeacherLessonRow => ({
    slug,
    name: `Titre ${slug}`,
    subtitle: number === null ? null : `Leçon ${number} · Progression DPFC 2026-2027`,
    materialSlug: "mathematiques",
    levelName,
    seriesName,
  })
  const maths = { slug: "mathematiques", name: "Mathématiques", shortname: "Maths" }
  const pc = { slug: "physique-chimie", name: "Physique-Chimie", shortname: "" }
  const teacher = (attributes: Partial<TeacherCoursesModel> = {}): TeacherCoursesModel => ({
    view: "teacher",
    filters: { material: "mathematiques" },
    levelLabel: null,
    materials: [maths],
    hasClassroom: true,
    lessons: pageOf([at("a", 1), at("b", 2), at("c", null, "Tle", null)]),
    ...attributes,
  })

  it("tous les niveaux : une carte de tuiles par niveau, titrée", async () => {
    const root = await show(teacher(), "teacher")
    expect(one(root, "h1").textContent).toBe("Fiches de cours")
    expect(one(root, "#inner_subtitle").textContent).toBe("Mathématiques")
    expect(href(root, "a#inner_back")).toBe("/teachers")
    expect(texts(root, "#courses_list h2:not(.sr-only)")).toEqual(["Tle D · 2 leçons", "Tle · 1 leçon"])
    expect(idsOf(root, "#courses_level_tle_d li")).toEqual(["course_a", "course_b"])
    expect(idsOf(root, "#courses_level_tle li")).toEqual(["course_c"])
    expect(root.querySelectorAll("#teacher_courses.lg\\:max-w-190 #courses_list ul.grid-cols-4.lg\\:grid-cols-8")).toHaveLength(2)
    expect(one(root, "#course_a a[href='/courses/a']").textContent).toContain("Leçon 1")
    expect(one(root, "#course_c").textContent).not.toContain("Leçon")
    expect(one(root, "#courses_total.sr-only").textContent).toBe("3 fiches de cours · Maths")
    expect(root.textContent).not.toMatch(/Progression DPFC|Terminée|Ouvrir la fiche/)
    expect(
      root.querySelector("#courses_material_chips, #courses_groups, #courses-filters select, #student_courses, #courses_reset"),
    ).toBeNull()
    one(
      root,
      "form#courses-filters[aria-label='Rechercher et filtrer les fiches de cours'] input[type=search][placeholder='Chercher une leçon']",
    )
  })

  it("un niveau de l'accueil : son titre, ses leçons, et les filtres gardés", async () => {
    const filters = { level: "tle", series: "d", material: "mathematiques", q: "derivees" }
    const lessons = pageOf([at("a", 1), at("b", 2)])
    const root = await show(teacher({ filters, levelLabel: "Tle D", materials: [maths, pc], lessons }), "teacher")
    expect(one(root, "h1").textContent).toBe("Tle D")
    expect(one(root, "#inner_subtitle").textContent).toBe("Mathématiques · 2 leçons")
    expect(texts(root, "#courses_list h2.sr-only")).toEqual(["Tle D · 2 leçons"])
    const kept = [...root.querySelectorAll<HTMLInputElement>("#courses-filters input[type=hidden]")]
    expect(kept.map(({ name, value }) => [name, value])).toEqual([
      ["level", "tle"],
      ["series", "d"],
      ["material", "mathematiques"],
    ])
    expect(texts(root, "#courses_material_chips a")).toEqual(["Maths", "Physique-Chimie"])
    expect(one(root, "#courses_material_chips a[aria-current=true]").textContent).toBe("Maths")
    expect(href(root, "#courses_material_chips a:last-child")).toBe("/courses?level=tle&material=physique-chimie&series=d")
    expect(href(root, "#courses_reset")).toBe("/courses?level=tle&material=mathematiques&series=d")
  })

  it.each([
    [
      { filters: { material: "mathematiques", q: "zzz" } },
      "Essayez un autre mot.",
      "Effacer la recherche",
      "/courses?material=mathematiques",
    ],
    [{ filters: {}, materials: [] }, "Choisissez vos matières", "Choisir mes matières", "/profile/materials/edit"],
    [{ hasClassroom: false }, "Déclarez vos classes pour voir", "Déclarer mes classes", "/teachers/classrooms"],
  ])("aucune leçon : %o", async (attributes, text, action, target) => {
    const root = await show(teacher({ lessons: pageOf<TeacherLessonRow>([]), ...attributes }), "teacher")
    const empty = one(root, "#courses_empty")
    expect(empty.textContent).toContain(text)
    expect([one(empty, "a").textContent, href(empty, "a")]).toEqual([action, target])
    expect(root.querySelector("#courses_list")).toBeNull()
  })

  it("aucune leçon publiée", async () => {
    const root = await show(teacher({ lessons: pageOf<TeacherLessonRow>([]) }), "teacher")
    expect(one(root, "#courses_empty").textContent).toContain("Aucune fiche de cours pour l'instant")
  })
})

describe("le catalogue de l'équipe et de la direction", () => {
  const lesson = {
    slug: "genetique",
    name: "Génétique et évolution",
    subtitle: "Leçon 3 · Progression DPFC 2026-2027",
    materialName: "SVT",
    materialCategory: "science",
    levelName: "Tle",
    seriesName: "D",
  }
  const staff = (attributes: Partial<StaffCoursesModel> = {}): StaffCoursesModel => ({
    view: "staff",
    filters: {},
    isTeam: true,
    options: {
      levels: [
        { slug: "3e", name: "3e" },
        { slug: "tle", name: "Tle" },
      ],
      series: [
        { slug: "c", name: "C" },
        { slug: "d", name: "D" },
      ],
      materials: [{ slug: "svt", name: "SVT" }],
    },
    lessons: pageOf([
      { ...lesson, status: "published" },
      { ...lesson, slug: "brouillon", status: "draft" },
    ]),
    ...attributes,
  })

  it("l'équipe crée, importe et lit le statut, sauf « Publié »", async () => {
    const root = await show(staff(), "team")
    expect(one(root, "h1").textContent).toBe("Cours")
    expect(root.textContent).toContain("Les fiches de cours du programme, par matière et par niveau.")
    expect(one(root, "a[href='/teams/courses/new']").textContent).toBe("Nouvelle fiche de cours")
    expect(one(root, "a[href='/teams/imports/new?kind=course_tree']").textContent).toBe("Importer des fiches de cours")
    expect(one(root, "#course_genetique h2").textContent).toBe("Génétique et évolution")
    expect(one(root, "#course_genetique .whitespace-nowrap").textContent).toBe("2026-2027")
    expect(one(root, "#course_genetique").textContent).toContain("Ouvrir la fiche de cours")
    expect(texts(root, "#course_genetique .ui-badge")).toEqual(["SVT", "Tle D"])
    expect(texts(root, "#course_brouillon .ui-badge")).toEqual(["SVT", "Tle D", "Brouillon — visible uniquement par l'équipe"])
    expect(one(root, "#courses_total").textContent).toBe("2 fiches de cours")
    expect(root.querySelector("details, #lesson_materials, #student_courses, #courses_groups, #courses_reset, svg.text-success")).toBeNull()
  })

  it("la recherche et trois listes ; « Filtrer » reste sans JavaScript", async () => {
    const model = staff({ filters: { level: "tle", series: "d", q: "généti" } })
    const root = await show(model, "team")
    const form = one(root, "form#courses-filters.grid.lg\\:grid-cols-4[role=search][aria-label='Filtrer les fiches de cours']")
    one(form, "div.sm\\:col-span-2.lg\\:col-span-4 input#q[type=search][name=q][value=généti][autocomplete=off]")
    expect(texts(form, "label")).toEqual(
      ["Rechercher une fiche de cours", "Niveau", "Série", "Matière"].map((text) => expect.stringContaining(text)),
    )
    expect(texts(form, "#filter_series option")).toEqual(["Toutes les séries", "C", "D"])
    expect(texts(form, "option[selected]")).toEqual(["Tle", "D", "Toutes les matières"])
    expect(texts(form, "button[type=submit]")).toEqual(["Filtrer"])
    expect(href(root, "#courses_reset")).toBe("/courses")
    const alive = await mount(<CoursesIndex courses={model} />, { role: "team", path: "/courses" })
    expect(alive.querySelector<HTMLElement>("button[type=submit]")?.closest("[hidden]")).not.toBeNull()
  })

  it("la direction lit, sans action ni statut", async () => {
    const root = await show(staff({ isTeam: false, lessons: pageOf([lesson]) }), "school_admin")
    one(root, "#course_genetique")
    expect(root.querySelector("a[href^='/teams'], [data-status]")).toBeNull()
  })

  it("la page suivante garde les filtres", async () => {
    const next = "/courses?level=tle&page=2"
    const rest = pageOf([{ ...lesson, slug: "rest", status: "published" }], { page: 2, pages: 2, total: 3 })
    stubApi({ [`GET /api${next}&frame=courses`]: { body: rest } })
    const model = staff({ filters: { level: "tle" }, lessons: { ...staff().lessons, pages: 2, total: 3 } })
    expect(href(await show(model, "team"), "#courses_page_2 a")).toBe(next)
    const root = await mount(<CoursesIndex courses={model} />, { role: "team", path: "/courses?level=tle" })
    await vi.waitFor(() => one(root, "ul#courses_list_page_2.mt-5 > li#course_rest"))
  })

  it("rien : la recherche s'efface, ou le catalogue est vide", async () => {
    const none = pageOf<StaffCoursesModel["lessons"]["rows"][number]>([])
    const searched = one(await show(staff({ filters: { material: "svt" }, lessons: none }), "team"), "#courses_empty")
    expect(searched.textContent).toContain("Essayez un autre nom, un autre niveau ou une autre matière.")
    expect(href(searched, "a")).toBe("/courses")
    expect(one(await show(staff({ lessons: none }), "team"), "#courses_empty").textContent).toContain("pour l'instant")
  })
})

describe("la page d'une leçon", () => {
  const course = {
    slug: "genetique",
    name: "Génétique et évolution",
    subtitle: null,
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
  const empty: PrepareModel = { interros: [], devoirs: [], bare: [] }
  const open = (model: CourseModel, role: "student" | "teacher" | "team" | "school_admin") =>
    withCourseView(model).then((course) => render(<CourseShow course={course} />, { role, path: "/courses/genetique" }))
  const student = (attributes: Partial<Extract<CourseModel, { view: "student" }>> = {}): CourseModel => ({
    view: "student",
    course: { ...course, materialSlug: "svt" },
    hasRevision: true,
    prepare: empty,
    ...attributes,
  })

  it("l'élève : retour à la matière, « Réviser », puis une ligne par feuille", async () => {
    const prepare = {
      interros: [sheet("notion", 1, "La méiose", { questions: 6 }), sheet("lesson_wide", 2, null, { questions: 1 })],
      devoirs: [sheet("subject", 1, "Sujet 1 · Brassage", { passed: 1 }), sheet("subject", 2, "Sujet 2", { total: 1 })],
      bare: [{ essentialSlug: "mitose", title: "La mitose" }],
    }
    const root = await open(student({ prepare }), "student")
    expect(one(root, "h1").textContent).toBe("Génétique et évolution")
    expect(one(root, "#inner_subtitle").textContent).toBe("SVT · Tle D")
    expect(href(root, "#student_lesson a#inner_back")).toBe("/courses?material=svt")
    expect(root.querySelector("header.sticky, aside, nav, #course_header, .ps-card, .sheet-box, #course-actions-menu")).toBeNull()
    expect(one(root, "#student_lesson_revise h2").textContent).toBe("Réviser")
    expect(href(root, "#student_lesson_revision_link a")).toBe("/courses/genetique/fiche")
    expect(one(root, "#prepare-interros h2").textContent).toBe("Prépare interros")
    expect(one(root, "li#notion-1 a[href='/courses/genetique/feuilles/notion-1']").textContent).toBe("Interro 1 · La méiose6 questions")
    expect(one(root, "li#lesson_wide-2 a").textContent).toBe("Interro 2 · Toute la leçon1 question")
    expect(texts(root, "#prepare-devoirs li a")).toEqual(["Sujet 1 · Brassage2 exercices1/2", "Sujet 21 exercice0/1"])
    expect(one(root, ".sr-only > #notion-mitose[tabindex='-1']").textContent).toBe("La mitose. Pas encore d'exercice pour cette notion.")
  })

  it("l'élève : un groupe sans ligne est absent, le numéro de la leçon ouvre le sous-titre", async () => {
    const numbered = { ...course, materialSlug: "svt", subtitle: "Leçon 3 · Progression DPFC 2026-2027" }
    const root = await open(student({ course: numbered, hasRevision: false }), "student")
    expect(one(root, "#inner_subtitle").textContent).toBe("Leçon 3 · SVT · Tle D")
    expect(root.querySelector("#student_lesson section")).toBeNull()
  })

  it("l'enseignant : la leçon hors d'une classe, sans action de l'équipe", async () => {
    const prepare = { ...empty, interros: [sheet("notion", 1, "La méiose")] }
    const lesson = { course, classroomName: null, hasRevision: true, gaps: null, prepare }
    const root = await open({ view: "teacher", courseSlug: "genetique", materialSlug: "svt", lesson }, "teacher")
    expect(href(root, "a#inner_back")).toBe("/courses?material=svt")
    expect(href(root, "#teacher_lesson_revise a")).toBe("/courses/genetique/fiche")
    expect(href(root, "li#notion-1 a")).toBe("/courses/genetique/feuilles/notion-1")
    expect(root.textContent).not.toMatch(/[Aa]ssign/)
    expect(root.querySelector("#teacher_lesson_class, #course-actions-menu, [id^=content_status_]")).toBeNull()
  })

  const staff = (status: string | null, attributes: Partial<Extract<CourseModel, { view: "staff" }>> = {}): CourseModel => ({
    view: "staff",
    course: { ...course, subtitle: "Leçon 3", materialCategory: "science" },
    status,
    revision: null,
    prepare: empty,
    ...attributes,
  })

  it("l'équipe : le statut et le menu, supprimer en dernier", async () => {
    const root = await open(staff("draft"), "team")
    expect(one(root, "#content_status_course_genetique").textContent).toBe("Brouillon — visible uniquement par l'équipe")
    expect(entries(one(root, "#course-actions-menu"))).toEqual([
      ["Modifier", "/teams/courses/genetique/edit"],
      ["Corrigé", "/teams/courses/genetique/answer-key"],
      ["Publier", "/teams/courses/genetique/publish"],
      ["Tout publier", "/teams/courses/genetique/publish-all"],
      ["Supprimer", "/teams/courses/genetique/deletion"],
    ])
    const published = await open(staff("published"), "team")
    expect(texts(published, "#content_transitions_course_genetique [role=menuitem]")).toEqual(["Archiver"])
  })

  it("« Tout publier » envoie PATCH, sans quitter la page avant la réponse", async () => {
    const calls = stubApi({ "PATCH /api/teams/courses/genetique/publish-all": { body: {} } })
    const root = await mount(<CourseShow course={staff("draft")} />, { role: "team", path: "/courses/genetique" })
    await press(one(root, "button[aria-controls=course-actions-menu]"))
    await press(one(root, "#course-actions-menu [href$='/publish-all']"))
    expect(calls[0]).toBe("PATCH /api/teams/courses/genetique/publish-all")
  })

  it("la direction : l'en-tête et la page entière, sans action ; une leçon vide le dit", async () => {
    const root = await open(staff(null), "school_admin")
    expect(one(root, "#course_header h1").textContent).toBe("Génétique et évolution")
    expect(texts(root, "#course_header .ui-badge")).toEqual(["SVT", "Tle D"])
    expect(one(root, "a.text-brand-strong[href='/courses'], nav a[href='/courses']:not([aria-current])").textContent).toContain("Cours")
    expect(one(root, "#fiche-de-revision").textContent).toContain("La fiche de révision arrive bientôt.")
    expect(one(root, "#prepare-interros").textContent).toContain("Les exercices arrivent bientôt.")
    expect(root.querySelector("#prepare-devoirs, #course-actions-menu, [id^=content_status_]")).toBeNull()
    const prepare = { ...empty, interros: [sheet("notion", 1, "La méiose")] }
    const revision = revisionLesson([{ slug: "meiose", name: "La méiose" }])
    const full = await open(staff(null, { prepare, revision }), "school_admin")
    one(full, "#fiche-de-revision #notion-meiose")
    expect(href(full, "a#notion-1.ps-card")).toBe("/courses/genetique/feuilles/notion-1")
  })
})

it("la fiche de révision sur sa page : retour, titre, notions et leurs ancres", async () => {
  const page = { path: "/courses/genetique/fiche" }
  const sheet = {
    name: "Génétique et évolution",
    backHref: "/courses/genetique",
    revision: revisionLesson([{ slug: "meiose", name: "La méiose" }]),
  }
  const root = await render(<CourseSheet sheet={sheet} />, page)
  expect(href(root, "#student_revision a#inner_back")).toBe("/courses/genetique")
  expect(one(root, "#student_revision h1").textContent).toBe("Fiche de révision")
  expect(one(root, "#inner_subtitle").textContent).toBe("Génétique et évolution")
  expect(one(root, "#fiche-de-revision h4").textContent).toBe("1. La méiose")
  one(root, "#fiche-de-revision #notion-meiose")
  expect(root.querySelector("header.sticky, aside, nav")).toBeNull()
  const none = await render(<CourseSheet sheet={{ ...sheet, revision: null }} />, page)
  expect(one(none, "#fiche-de-revision").textContent).toContain("La fiche de révision arrive bientôt.")
})
