import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import type { AlertModel, DirectionClassroomModel, DirectionClassroomsModel, NudgeModel } from "#contracts/school-admin/classrooms.ts"
import type { DirectionLevelModel, LevelClassroomModel } from "#contracts/school-admin/levels.ts"
import { Carousel } from "#web/screens/communication/messages/views.ts"
import { EditClassroomSettings } from "#web/screens/school-admin/classroom-settings/edit.tsx"
import { Index } from "#web/screens/school-admin/classrooms/index.tsx"
import { Show as ClassroomShow } from "#web/screens/school-admin/classrooms/show.tsx"
import { directionChangeText, directionRatio, gapText } from "#web/screens/school-admin/direction-home-helper.ts"
import { Show as LevelShow } from "#web/screens/school-admin/levels/show.tsx"
import { levelIllustration } from "#web/screens/school-admin/levels-helper.ts"
import { StudentSearchForm } from "#web/screens/school-admin/student-searches/form.tsx"
import { page, user } from "../public-support.tsx"

// Le `loader` de la page attend ce morceau.
beforeAll(() => Carousel.preload?.())

const shell = { user: user("school_admin") }

describe("les mots de l'accueil", () => {
  it("« N sur M », « — » quand rien n'était attendu", () => {
    expect([27, 0].map((done) => directionRatio({ done, total: 38 }))).toEqual(["27 sur 38", "0 sur 38"])
    expect(directionRatio({ done: 0, total: 0 })).toBe("—")
  })

  it("un écart en semaines puis en mois, accordé", () => {
    expect(gapText({ unit: "weeks", count: 1 })).toBe("1 semaine")
    expect(gapText({ unit: "weeks", count: 3 })).toBe("3 semaines")
    expect(gapText({ unit: "months", count: 2 })).toBe("2 mois")
  })

  it("l'écart d'élèves : un signe et une flèche ; rien sans comparaison", () => {
    const said = [13, -2, 0, null].map(directionChangeText)
    expect(said).toEqual(["↑ 13 de plus", "↓ 2 de moins", "= autant que la semaine d'avant", null])
  })
})

describe("le dessin d'un niveau", () => {
  const TINTS = { "6eme": "yellow", "5eme": "green", "4eme": "lilac", "3eme": "indigo", "2nde": "lavender", "1ere": "red", tle: "pink" }

  it("les sept niveaux ont le leur, sur sa teinte ; tout autre a le dessin générique", () => {
    for (const [slug, tint] of Object.entries(TINTS))
      expect(levelIllustration(slug)).toEqual({ path: `levels/${slug}.svg`, tint: `bg-tint-${tint}` })
    expect(levelIllustration("7eme")).toEqual({ path: "subjects/generique.svg", tint: "bg-mist" })
  })

  it("chaque dessin existe : un SVG de 48 × 48, sans style ni classe", () => {
    for (const slug of Object.keys(TINTS)) {
      const file = join(import.meta.dirname, `../../../public/images/levels/${slug}.svg`)
      expect(existsSync(file), slug).toBe(true)
      const svg = readFileSync(file, "utf8")
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 48 48">/)
      expect(svg).not.toMatch(/style=|class=/)
    }
  })
})

const inactive = (firstName: string, count: number | null = 3): NudgeModel => ({
  kind: "inactive",
  teacher: { publicId: firstName.toLowerCase(), firstName, name: `${firstName} Koné`, material: "SVT", classroomsCount: 1 },
  gap: count === null ? { unit: "never", count } : { unit: "weeks", count },
})
const withoutClassroom = (firstName: string): NudgeModel => ({
  kind: "without_classroom",
  teacher: { publicId: firstName.toLowerCase(), firstName, name: `${firstName} Yao`, material: null },
})
type Home = NonNullable<DirectionClassroomsModel["home"]>
const home = (given: Partial<Home> = {}): Home => ({
  schoolName: "Lycée Moderne de Bouaké",
  from: "2026-12-03",
  to: "2026-12-09",
  adoption: { total: 3, adopted: 2, nudges: [inactive("Awa")] },
  figures: { classrooms: 1, studentsWorked: { done: 2, total: 3 }, workedChange: 2, submitted: { done: 0, total: 0 } },
  levels: [
    { slug: "6eme", name: "6ème", submitted: 2, expected: 2, weakest: false },
    { slug: "2nde", name: "2nde", submitted: 2, expected: 40, weakest: true },
  ],
  alerts: [],
  ...given,
})
const NONE = { cards: [], anyReadable: false }
const index = (given: Partial<Home> | null = {}, rest: Partial<DirectionClassroomsModel> = {}) =>
  page(<Index home={given && home(given)} arrivals={[]} announcements={NONE} {...rest} />, shell)

describe("l'accueil de la direction", () => {
  const SECTIONS = ["adoption", "figures", "levels", "watch", "student_search"].map((name) => `direction_home_${name}`)
  const alert = (kind: AlertModel["kind"], given: Partial<AlertModel> = {}): AlertModel => ({
    kind,
    names: ["2nde C 1"],
    others: 0,
    count: 1,
    lead: { publicId: "c1", levelSlug: "2nde" },
    ...given,
  })

  it("§3.1 : salue par le prénom, dit l'établissement et les 7 jours, ses sections dans l'ordre, aucun rouge", async () => {
    const { texts, attributes, html, count } = await index({ alerts: [alert("without_teacher")] })
    expect(texts("h1")).toEqual(["Bonjour, Awa"])
    expect(texts("p").some((text) => /^Lycée Moderne de Bouaké · 7 derniers jours \(du 3 déc\.? au 9 déc\.?\)$/.test(text))).toBe(true)
    expect(attributes("main [id]", "id").filter((id) => SECTIONS.includes(id ?? ""))).toEqual(SECTIONS)
    expect(count("[class*=signal-], [class*=text-error], [class*=bg-error]")).toBe(0)
    expect(html).not.toMatch(/Rien à signaler|Travail des élèves|Faits seul/)
  })

  it("§3.2 : l'adoption en toutes lettres et en barre, jamais en pourcentage ; au singulier", async () => {
    const { texts, attributes } = await index()
    expect(texts("#direction_home_adoption h2")[0]).toBe("2 sur 3 ont donné un devoir")
    const bar = "#direction_home_adoption [role=progressbar]"
    expect(["aria-label", "aria-valuenow", "aria-valuemax"].map((name) => attributes(bar, name)[0])).toEqual([
      "2 sur 3 ont donné un devoir",
      "2",
      "3",
    ])
    expect(texts("#direction_home_adoption").join()).not.toMatch(/\d\s?%/)
    const one = await index({ adoption: { total: 1, adopted: 1, nudges: [] } })
    expect(one.texts("#direction_home_adoption h2")).toEqual(["1 sur 1 a donné un devoir"])
    expect(one.count("#direction_home_adoption ul")).toBe(0)
  })

  it("§3.2 : « Lui écrire », un partage WhatsApp avec son message et sans numéro ; « jamais » sans compte de jours", async () => {
    const { texts, attributes, html } = await index({
      adoption: { total: 2, adopted: 0, nudges: [inactive("Awa"), inactive("Bintou", null)] },
    })
    const rows = texts("#direction_home_adoption li")
    expect(rows[0]).toContain("Awa Koné · SVT")
    expect(rows[0]).toContain("aucun devoir depuis 3 semaines · 1 classe")
    expect(rows[1]).toContain("n'a jamais donné de devoir · 1 classe")
    const link = "#nudge_awa a"
    expect([attributes(link, "target"), attributes(link, "rel")]).toEqual([["_blank"], ["noopener"]])
    const href = new URL(attributes(link, "href")[0] ?? "")
    expect(`${href.origin}${href.pathname}`).toBe("https://wa.me/")
    expect(href.searchParams.get("text")).toBe(
      "Bonjour Awa, je n'ai pas vu de devoir sur Lnclass ces dernières semaines. Je peux vous aider ?",
    )
    expect(html).not.toMatch(/tel:|wa\.me\/\d/)
    expect(texts("#nudge_awa .bg-warning-soft .text-warning")).toEqual(["AK"])
  })

  it("§3.2 : sans classe, « Envoyer le lien » ; trois lignes, puis « Voir plus (n) »", async () => {
    const nudges = [inactive("Awa"), inactive("Bintou"), withoutClassroom("Koffi"), withoutClassroom("Ali")]
    const { texts, count } = await index({ adoption: { total: 4, adopted: 0, nudges } })
    expect(texts("#nudge_koffi")[0]).toContain("inscrit, pas encore de classe")
    expect(texts("#nudge_koffi button")).toEqual(["Envoyer le lien"])
    expect(texts("#nudge_koffi .bg-tint-green .text-ink")).toEqual(["KY"])
    expect(count("#direction_home_adoption li[hidden]")).toBe(1)
    expect(texts("#direction_home_adoption button")).toContain("Voir plus (1)")
  })

  it("§3.5 : un établissement sans enseignant les invite, jamais « 0 sur 0 »", async () => {
    const { texts, links, count, html } = await index({ adoption: { total: 0, adopted: 0, nudges: [] } })
    expect(texts("#direction_home_adoption h2")).toEqual(["Aucun enseignant inscrit"])
    expect(links("#direction_home_adoption a")).toEqual([["Inviter vos enseignants", "/school-admin/school#school_link"]])
    expect(count("#direction_home_adoption [role=progressbar]")).toBe(0)
    expect(html).not.toContain("0 sur 0")
  })

  it("§3.3 : trois chiffres, l'écart en mots, « — » sans dénominateur", async () => {
    const { texts } = await index()
    expect(texts("ul#direction_home_figures > li > span")).toEqual([
      "2 sur 3",
      "Élèves qui ont travaillé",
      "↑ 2 de plus",
      "—",
      "Devoirs rendus",
      "1",
      "classe",
    ])
  })

  it("§3.4 : une ligne par niveau, qui y mène, d'une même couleur ; un détail pour le seul plus faible", async () => {
    const { texts, attributes, count } = await index()
    expect(attributes("#direction_home_levels a", "href")).toEqual(["/school-admin/levels/6eme", "/school-admin/levels/2nde"])
    const [sixth, seconde] = texts("#direction_home_levels li")
    expect(sixth).toMatch(/6ème.*2 sur 2/)
    expect(sixth).not.toContain("attendus")
    expect(seconde).toContain("2nde : 2 devoirs rendus sur 40 attendus ces 7 jours")
    expect(count("#direction_home_levels [role=progressbar]")).toBe(2)
    expect(count("#direction_home_levels [class*=signal]")).toBe(0)
  })

  it("§3.4 : au-delà de trois niveaux, « Voir plus » ; sans devoir « — » ; sans classe, « Établissement »", async () => {
    const levels = ["6eme", "5eme", "4eme", "2nde"].map((slug) => ({ slug, name: slug, submitted: 0, expected: 0, weakest: false }))
    const many = await index({ levels })
    expect(many.count("#direction_home_levels li[hidden]")).toBe(1)
    expect(many.texts("#direction_home_levels button")).toEqual(["Voir plus (1)"])
    expect(many.texts("#direction_home_levels li")[0]).toContain("—")
    const none = await index({ levels: [] })
    expect(none.count("#direction_home_levels ul")).toBe(0)
    expect(none.texts("#direction_home_levels").join()).toContain("Aucune classe cette année")
    expect(none.links("#direction_home_levels a")).toEqual([["Voir l'établissement", "/school-admin/school"]])
  })

  it("§3.5 : chaque alerte mène où agir ; l'ambre pour la seule inactivité", async () => {
    const { texts, links, count, attributes } = await index({
      alerts: [
        alert("inactive", { names: [], lead: null }),
        alert("without_teacher", { names: ["2nde C 1", "2nde C 2", "2nde C 3"], others: 2, count: 5 }),
        alert("without_students"),
        alert("idle_classrooms", { names: ["2nde C 1", "2nde C 2", "2nde C 3"], count: 3 }),
      ],
    })
    expect(attributes("#direction_home_watch li", "id")[0]).toBe("alert_inactive")
    expect(links("#direction_home_watch a")).toEqual([
      ["Voir l'établissement", "/school-admin/school"],
      ["Inviter des enseignants", "/school-admin/school#school_link"],
      ["Voir la classe", "/school-admin/classrooms/c1"],
      ["Voir le niveau", "/school-admin/levels/2nde"],
    ])
    expect(texts("#alert_without_teacher")[0]).toContain("5 classes sans enseignant : 2nde C 1, 2nde C 2, 2nde C 3 et 2 autres")
    expect(texts("#alert_idle_classrooms")[0]).toContain("3 classes sans devoir depuis 7 jours : 2nde C 1, 2nde C 2 et 2nde C 3")
    expect([count("#alert_without_teacher svg.text-mute"), count("svg.text-warning")]).toEqual([1, 1])
    const alone = await index({ alerts: [alert("idle_classrooms")] })
    expect(alone.links("#alert_idle_classrooms a")).toEqual([["Voir la classe", "/school-admin/classrooms/c1"]])
  })

  it("§3.5, §3.6 : sans alerte, pas de section ; la recherche d'élève, un champ gris nommé, sans bouton visible", async () => {
    const { count, attributes, links } = await index()
    expect(count("#direction_home_watch")).toBe(0)
    const form = "#direction_home_student_search form[role=search]"
    expect([attributes(form, "method"), attributes(form, "action")]).toEqual([["get"], ["/school-admin/students/search"]])
    expect(count(`${form} input[type=search][name=q].bg-line.min-h-tap[aria-label][placeholder]`)).toBe(1)
    expect([count(`${form} button.sr-only`), count(`${form} button`)]).toEqual([1, 1])
    expect(links("#departed-students-link")).toEqual([["Anciens élèves", "/school-admin/students/departed"]])
  })

  it("§3.7 : chiffres illisibles : l'erreur et « Réessayer », les arrivées et la recherche restent", async () => {
    const arrivals = [{ name: "Aya Koné", joinedVia: "invitation", joinedOn: "2026-12-08" as const }]
    const { texts, links, count } = await index(null, { arrivals })
    expect(texts("[role=alert]").join()).toContain("Les chiffres de votre établissement ne se sont pas chargés.")
    expect(links("[role=alert] a")).toEqual([["Réessayer", "/school-admin/classrooms"]])
    expect([count("#staff_arrivals"), count("#direction_home_student_search form")]).toEqual([1, 1])
    expect(count("#direction_home_adoption, #direction_home_figures, #direction_home_levels")).toBe(0)
    expect(texts("h1")).toEqual(["Bonjour, Awa"])
  })

  it("ID-10 : une ligne par arrivée, « 1er » le premier du mois ; rien sans arrivée", async () => {
    const { texts, count } = await index(
      {},
      {
        arrivals: [
          { name: "Aya Koné", joinedVia: "code", joinedOn: "2026-10-01" },
          { name: "Kofi Yao", joinedVia: "invitation", joinedOn: "2026-10-04" },
        ],
      },
    )
    expect(texts("#staff_arrivals p")).toEqual([
      "Aya Koné a rejoint la direction le 1er octobre 2026 (avec le code de l'établissement).",
      "Kofi Yao a rejoint la direction le 4 octobre 2026 (sur invitation de l'équipe).",
    ])
    expect(count("#staff_arrivals button, #staff_arrivals a")).toBe(0)
    expect((await index()).count("#staff_arrivals")).toBe(0)
  })

  it("AD-14 à AD-16 : les annonces entre les niveaux et la recherche, sans croix ; sans annonce, pas de section", async () => {
    const card = {
      publicId: "m1",
      title: "Rentrée numérique",
      body: "Bonne rentrée",
      illustration: "info",
      theme: "blue",
      authorRole: "team",
      gender: null,
      lastName: null,
      materials: null,
      official: true,
      image: false,
      audio: false,
      dismissed: false,
    }
    const { html, texts, count } = await index({}, { announcements: { cards: [card], anyReadable: true } })
    expect(texts("#student_home_announcements li").join()).toContain("Rentrée numérique")
    expect(count("#student_home_announcements button[aria-label]")).toBe(0)
    const order = ["direction_home_levels", "student_home_announcements", "direction_home_student_search"].map((id) =>
      html.indexOf(`id="${id}"`),
    )
    expect(order).toEqual([...order].sort((first, second) => first - second))
    expect((await index()).count("#student_home_announcements")).toBe(0)
  })
})

const student = (publicId: string, displayName: string, given: Partial<DirectionClassroomModel["students"][number]> = {}) => ({
  publicId,
  displayName,
  newcomer: false,
  joinedVia: "code",
  submittedCount: 0,
  medals: {},
  ...given,
})
const classroom = (given: Partial<DirectionClassroomModel> = {}): DirectionClassroomModel => ({
  publicId: "c1",
  name: "2nde C 1",
  levelName: "2nde",
  levelSlug: "2nde",
  studentsCount: 2,
  assignmentsCount: 2,
  submittedCount: 1,
  medals: { silver: 1 },
  newStudentsCount: 1,
  link: { publicId: "c1", name: "2nde C 1", joinUrl: "https://exemple.test/c/jeton", joinCode: "K7M 4Q2" },
  gaps: [],
  search: "",
  students: [
    student("koffi", "Koffi Yao", { newcomer: true, joinedVia: "standard" }),
    student("aya", "Aya Bamba", { joinedVia: "link", submittedCount: 1, medals: { silver: 1 } }),
  ],
  ...given,
})
const show = (given: Partial<DirectionClassroomModel> = {}) => page(<ClassroomShow classroom={classroom(given)} />, shell)

describe("la page d'une classe", () => {
  it("DS-09, AD-13 : le retour au niveau, trois chiffres, puis chaque élève ; ni moyenne ni pourcentage", async () => {
    const { texts, links, count, html } = await show()
    expect(texts("h1")).toEqual(["2nde C 1"])
    expect(links("main a")[0]).toEqual(["2nde", "/school-admin/levels/2nde"])
    expect(texts("p")).toContain("2nde · 2 élèves")
    const figures = texts("ul#classroom_figures > li > span:first-child")
    expect(figures).toEqual(["2", "1 sur 4", "1 Argent"])
    expect(texts("#classroom_students caption")).toEqual(["Élèves de 2nde C 1"])
    expect(count("#classroom_students th[scope=col]")).toBe(4)
    expect(texts("#student_aya td").slice(0, 2)).toEqual(["1 / 2", "1 Argent"])
    expect(texts("#student_koffi td").slice(0, 2)).toEqual(["0 / 2", "Pas encore"])
    expect(html).not.toMatch(/moyenne|taux de rendu|arrow-left/i)
  })

  it("IL-12 : le bloc du lien au-dessus des chiffres, avec le code, sans l'adresse en clair", async () => {
    const { html, texts } = await show()
    expect(html.indexOf('id="classroom_link"')).toBeGreaterThan(-1)
    expect(html.indexOf('id="classroom_link"')).toBeLessThan(html.indexOf('id="classroom_figures"'))
    expect(texts("#classroom_code p.select-all")).toEqual(["K7M 4Q2"])
    expect(texts("#classroom_link").join()).not.toContain("https://exemple.test/c/jeton")
  })

  it("IL-13 : « Nouveau » et la voie d'arrivée sous le nom, rien pour le code", async () => {
    const { texts } = await show({ students: [...classroom().students, student("ali", "Ali Cissé")], studentsCount: 3 })
    expect(texts("#classroom_roster_title").join()).toMatch(/3.*1 nouveau/)
    expect(texts("#student_koffi th")[0]).toMatch(/Koffi Yao.*Nouveau/)
    expect(texts("#student_aya th")[0]).not.toContain("Nouveau")
    expect(texts("#student_aya th p")).toHaveLength(2)
    expect(texts("#student_ali th p")).toEqual(["Ali Cissé"])
  })

  it("IL-14 : le menu ⋮ retire l'élève après une confirmation qui le nomme", async () => {
    const { texts, count, attributes } = await show()
    expect(count("#student_koffi button[aria-haspopup=menu]")).toBe(1)
    expect(count("#student_koffi [role=menuitem]")).toBe(1)
    expect(texts("dialog#remove-student-koffi h2").join()).toContain("Koffi Yao")
    expect(attributes("#remove-student-koffi-form", "action")).toEqual(["/classrooms/c1/students/koffi"])
    expect(attributes("dialog#remove-student-koffi button[type=submit]", "form")).toEqual(["remove-student-koffi-form"])
  })

  it("CA-12 : les fiches à revoir ouvrent la leçon dans la classe ; sans fiche, pas d'encadré", async () => {
    const gaps = [{ essentialSlug: "thales", essentialName: "Théorème de Thalès", courseSlug: "geometrie", pendingCount: 2 }]
    const { links } = await show({ gaps })
    expect(links("#classroom_gaps li a").map(([, href]) => href)).toEqual(["/classrooms/c1/courses/geometrie#notion-thales"])
    expect((await show()).count("#classroom_gaps, #classroom_session_days")).toBe(0)
  })

  it("FU-21 : les chiffres et les médailles s'expliquent", async () => {
    const { texts } = await show()
    expect(texts("#classroom_figures details div").join()).toContain("Les devoirs rendus : un devoir est rendu quand")
    expect(texts("#classroom_figures details")).toHaveLength(2)
    expect(texts("#classroom_students th details summary .sr-only")).toEqual(["Aide : Médailles"])
  })

  it("FU-49 : la recherche garde sa valeur et compte ; sans résultat, « Effacer la recherche »", async () => {
    const found = await show({ search: "DIABATE", students: [student("fanta", "Fanta Diabaté")], studentsCount: 3 })
    expect(found.attributes("form#student-work-search input[name=q]", "value")).toEqual(["DIABATE"])
    expect(found.attributes("form#student-work-search", "aria-label")).toEqual(["Chercher un élève"])
    expect(found.texts("#student_work_students [aria-live=polite]")).toEqual(["1 élève"])
    expect(found.count("#classroom_students tbody tr")).toBe(1)
    const none = await show({ search: "int", students: [] })
    expect(none.texts("#student_work_students [aria-live=polite]")).toEqual(["Aucun élève ne correspond"])
    expect(none.links("#student_work_students a")).toEqual([["Effacer la recherche", "/school-admin/classrooms/c1"]])
    expect(none.count("table")).toBe(0)
  })

  it("une classe sans élève : ses chiffres, « — » non calculé, pas de recherche", async () => {
    const { texts, count } = await show({ studentsCount: 0, submittedCount: 0, newStudentsCount: 0, medals: {}, students: [] })
    expect(texts("#classroom_figures > li > span:first-child")).toEqual(["2", "—non calculé", "Pas encore"])
    expect(texts("#classroom_students").join()).toContain("Aucun élève dans cette classe")
    expect(count("#student-work-search, #classroom_students table")).toBe(0)
  })
})

const active = (publicId: string, given: Partial<Extract<LevelClassroomModel, { archived: false }>> = {}): LevelClassroomModel => ({
  publicId,
  name: `3ème ${publicId}`,
  studentsCount: 6,
  teachersCount: 1,
  archived: false,
  assignmentsCount: 1,
  submittedCount: 5,
  medals: { bronze: 2, silver: 1, gold: 2 },
  ...given,
})
const archived: LevelClassroomModel = { publicId: "a", name: "3ème 9", studentsCount: 1, teachersCount: 0, archived: true }
const level = (given: Partial<DirectionLevelModel> = {}) => {
  const model: DirectionLevelModel = {
    name: "3ème",
    slug: "3eme",
    activeCount: 2,
    studentsCount: 9,
    teachersCount: 1,
    classrooms: [active("1"), active("2", { studentsCount: 3, assignmentsCount: 0, submittedCount: 0, medals: {} })],
    olderArchivesCount: 0,
    archivesShown: false,
    manageable: true,
    rankNote: null,
    ...given,
  }
  return page(<LevelShow level={model} />, shell)
}

describe("la page d'un niveau", () => {
  it("AD-09, AD-22 : une carte par classe : dessin, effectif, devoirs, barre et médailles", async () => {
    const { texts, links, attributes, count, html } = await level()
    expect(texts("h1")).toEqual(["3ème"])
    expect(texts("p")).toContain("2 classes · 9 élèves")
    expect(links("main nav a")).toEqual([["Accueil", "/school-admin/classrooms"]])
    expect(attributes("ul#level_classrooms > li > a", "href")).toEqual(["/school-admin/classrooms/1", "/school-admin/classrooms/2"])
    expect(attributes("#classroom_1 .bg-tint-indigo img", "src")[0]).toContain("levels/3eme")
    expect(texts("#classroom_1 > a li")).toEqual(["6 élèves", "1 devoir donné", "5 devoirs rendus sur 6", "2 Bronze1 Argent2 Or"])
    const bar = "#classroom_1 [role=progressbar].bg-line"
    expect(["aria-label", "aria-valuenow", "aria-valuemax"].map((name) => attributes(bar, name)[0])).toEqual([
      "5 devoirs rendus sur 6",
      "5",
      "6",
    ])
    expect(texts("#classroom_2 > a li")).toEqual(["3 élèves", "Aucun devoir donné", "Pas encore"])
    expect(count("#classroom_2 [role=progressbar], [class*=signal-]")).toBe(0)
    expect(html).not.toMatch(/moyenne|taux de rendu/i)
  })

  it("les confirmations comptent l'effet : une classe, puis le niveau", async () => {
    const { texts, attributes, count } = await level()
    expect(count("a a")).toBe(0)
    expect(texts("dialog#archive-classroom-1 p").join()).toContain("6 élèves et 1 enseignant ne la verront plus. Rien n'est supprimé")
    expect(attributes("dialog#archive-classroom-1 form", "action")).toEqual(["/school-admin/school/classroom-archivals/1/archive"])
    expect(attributes("#classroom_1 a[href$='/edit']", "href")).toEqual(["/school-admin/school/classroom-settings/1/edit"])
    expect(texts("dialog#archive-level-3eme h2")).toEqual(["Archiver les 2 classes de 3ème ?"])
    expect(texts("dialog#archive-level-3eme p").join()).toContain("9 élèves et 1 enseignant ne les verront plus")
    expect(attributes("dialog#archive-level-3eme form", "action")).toEqual(["/school-admin/school/level-archivals"])
  })

  it("une archivée récente : son badge et « Restaurer », ni lien ni confirmation ; les anciennes derrière un lien", async () => {
    const { texts, count, links, attributes } = await level({ classrooms: [active("1"), archived], olderArchivesCount: 1 })
    expect(texts("#classroom_a").join()).toMatch(/3ème 9.*Archivée.*1 élève/)
    expect(texts("#classroom_a").join()).toContain("Restaurer")
    expect(count("#classroom_a dialog, #classroom_a a[href='/school-admin/classrooms/a']")).toBe(0)
    expect(attributes("a[aria-expanded]", "aria-expanded")).toEqual(["false"])
    expect(links("a[aria-expanded]")[0]?.[1]).toBe("/school-admin/levels/3eme?archives=1")
    const all = await level({ olderArchivesCount: 1, archivesShown: true })
    expect(all.links("a[aria-expanded=true]")).toEqual([["Masquer les archives", "/school-admin/levels/3eme"]])
    expect((await level()).count("a[aria-expanded]")).toBe(0)
  })

  it("toutes archivées depuis longtemps : la page le dit, sans menu de niveau", async () => {
    const { count, texts } = await level({ classrooms: [], activeCount: 0, studentsCount: 0, teachersCount: 0, olderArchivesCount: 1 })
    expect(count("ul#level_classrooms, dialog#archive-level-3eme")).toBe(0)
    expect(texts("main p")).toContain("Aucune classe à afficher pour ce niveau.")
  })

  it("ED-33 : sans le droit, aucun menu, et la note de la fonction", async () => {
    const rankNote = "Votre fonction (Secrétaire) ne permet pas ces gestes."
    const { count, texts } = await level({ manageable: false, rankNote, classrooms: [active("1"), archived] })
    expect(texts("#rank_note")).toEqual([rankNote])
    expect(count("main dialog, main form, main [aria-haspopup=menu]")).toBe(0)
    expect((await level()).count("#rank_note")).toBe(0)
  })
})

it("FU-06, AD-20 : l'onglet « Page · Direction · Lnclass », et « Accueil » marqué, sur les trois pages", async () => {
  for (const [screen, title] of [
    [await index(), "Accueil"],
    [await show(), "2nde C 1"],
    [await level(), "3ème"],
  ] as const) {
    expect(screen.texts("title")[0]).toBe(`${title} · Direction · Lnclass`)
    const current = screen.links("nav a[aria-current=page]")
    expect(current.length, title).toBeGreaterThan(0)
    for (const link of current) expect(link).toEqual(["Accueil", "/school-admin/classrooms"])
  }
})

describe("les formulaires", () => {
  const url = "/school-admin/school/classroom-settings/c1"

  it("« Modifier la classe » : le préfixe « Tle D », le suffixe et le plafond ; une archivée n'a pas de saisie", async () => {
    const settings = {
      name: "Tle D 2",
      prefix: "Tle D",
      suffix: "2",
      suffixMax: 9,
      freeName: false,
      maxStudents: 80,
      maxStudentsLimit: 150,
      headcount: 0,
    }
    const { texts, attributes } = await page(
      <EditClassroomSettings url={url} archived={false} levelSlug="tle" settings={settings} />,
      shell,
    )
    expect(attributes("form#classroom-settings-form", "action")).toEqual([url])
    expect(texts("form#classroom-settings-form").join()).toContain("Tle D")
    expect(attributes("form#classroom-settings-form input", "value")).toEqual(["2", "80"])
    expect(attributes("form#classroom-settings-form input", "name")).toEqual([
      "classroom_settings[suffix]",
      "classroom_settings[max_students]",
    ])
    const closed = await page(<EditClassroomSettings url={url} archived levelSlug="tle" />, shell)
    expect(closed.count("form#classroom-settings-form")).toBe(0)
    expect(closed.texts("main").join()).toMatch(/archivée/)
  })

  it("« Chercher un élève », hors de l'accueil : un bouton visible et la valeur de l'adresse", async () => {
    const { attributes, count } = await page(<StudentSearchForm value="Aya" />, shell)
    expect(attributes("#student_search_q", "value")).toEqual(["Aya"])
    expect([attributes("#student_search_q", "minlength"), attributes("#student_search_q", "maxlength")]).toEqual([["3"], ["80"]])
    expect([count("#student_search_form button"), count("#student_search_form button.sr-only")]).toEqual([1, 0])
  })
})
