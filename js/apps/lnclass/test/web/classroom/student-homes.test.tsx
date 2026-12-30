// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { FirstExercise } from "#contracts/classroom/student-first-exercises.ts"
import type { HomeHistoryModel, HomeHistoryRow, HomeNextStep } from "#contracts/classroom/student-homes.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { FirstExerciseWindow } from "#web/screens/classroom/student-first-exercises/show.tsx"
import { History } from "#web/screens/classroom/student-homes/history.tsx"
import { StudentHomePage } from "#web/screens/classroom/student-homes/show.tsx"
import { withHomeParts } from "#web/screens/classroom/student-homes/views.ts"
import { card, one, press, stubApi, texts } from "../communication/support.tsx"
import { exercise, home, mountFor, renderFor, step, TODAY, withoutClass } from "./student-support.tsx"

// Le `loader` de la page attend ces morceaux.
beforeAll(async () => {
  await withHomeParts({ ...withoutClass(), announcements })
})
afterEach(() => localStorage.clear())

const CARD = "section#student_next_step"
const INVITE = { teacherSignupUrl: "https://exemple.test/teacher-signup" }
const announcements = { cards: [card()], anyReadable: true }
const show = (model = home(), shell = {}) => renderFor(<StudentHomePage model={model} />, { shell })
const idsIn = (root: ParentNode, ...wanted: string[]) =>
  [...root.querySelectorAll("#student_home [id]")].map(({ id }) => id).filter((id) => wanted.includes(id))
const attributes = (element: Element, ...names: string[]) => names.map((name) => element.getAttribute(name))

describe("l'accueil de l'élève", () => {
  it("CA-D1 : la carte, les matières, les annonces, « À faire », l'historique, l'invitation, dans cet ordre", async () => {
    const toDo = [{ publicId: "ex2", title: "Mitose", materialName: "SVT", dueOn: "2026-12-12" }]
    const page = await show(home({ toDo, ...INVITE }, { announcements }))
    const order = [
      "student_next_step",
      "student_subjects",
      "student_home_announcements",
      "student_to_do",
      "student_home_recent_activity",
      "student_invite_banner",
    ]
    expect(idsIn(page, ...order)).toEqual(order)
    expect(one(page, "h1.sr-only").textContent).toBe("Accueil")
    one(page, "main > div.lg\\:hidden > header.student-band.bg-brand.text-on-brand.min-h-wave-band")
    one(page, "#student_home > div.-mt-wave-lap.rounded-t-wave.bg-white")
    one(page, "header.sticky.max-lg\\:hidden")
    // L'historique se lit après la page : rien n'est promis avant.
    expect(one(page, "#student_home_recent_activity").textContent).toBe("")
    expect(page.querySelector("nav.fixed, #student_first_exercise, #student_home_help")).toBeNull()
    expect(one(page, "#main").textContent).not.toMatch(/Bonjour|Paiement|abonnement|Scanner|Entrer en classe|À faire ensuite/)
  })

  it("CA-D10 : sur ordinateur, une colonne de 720 px, huit matières par rangée, deux annonces visibles", async () => {
    const page = await show(home({}, { announcements }))
    one(page, "#student_home.lg\\:max-w-180.lg\\:mx-auto.lg\\:w-full")
    one(page, "nav#student_subjects[aria-labelledby=student_subjects_title] ul.grid-cols-4.lg\\:grid-cols-8")
    expect(one(page, "h2#student_subjects_title.sr-only").textContent).toBe("Mes matières")
    one(page, "#student_home_announcements.bg-mist.lg\\:bg-transparent article")
  })

  it("le bandeau : le compte, la classe et son sigle, l'aide ; l'ordinateur redit la classe au-dessus de la carte", async () => {
    const page = await show()
    const links = [...page.querySelectorAll("header.student-band a")]
    expect(links.map((link) => attributes(link, "id", "href", "aria-label"))).toEqual([
      [null, "/students/menu", "Mon compte, Awa"],
      ["student_band_class", "/students/classroom", "Ma classe, Tle D 1"],
      [null, "/aide", "Besoin d'aide ?"],
    ])
    expect(links.map(({ textContent }) => textContent)).toEqual(["A", "Tle D 1 · LCA", ""])
    expect(one(page, "#student_head.max-lg\\:hidden a#student_head_class").getAttribute("href")).toBe("/students/classroom")
  })

  it.each([
    [0, 0, null, null],
    [1, 1, "1 jour cette semaine", "1 jour de travail cette semaine sur 5"],
    [3, 3, "3 jours cette semaine", "3 jours de travail cette semaine sur 5"],
    [7, 5, "7 jours cette semaine", "7 jours de travail cette semaine"],
  ])("la série de %i jour(s) : %i segments pleins sur cinq, dits en mots", async (daysWorked, filled, text, label) => {
    const page = await show(home({ daysWorked }))
    for (const [id, on] of [
      ["student_week", "bg-on-brand"],
      ["student_head_week", "bg-brand"],
    ]) {
      const week = page.querySelector(`#${id}`)
      expect([week?.textContent ?? null, week?.getAttribute("aria-label") ?? null], id).toEqual([text, label])
      if (week) expect([week.querySelectorAll("i").length, week.querySelectorAll(`i.${on}`).length]).toEqual([5, filled])
    }
  })

  it("la coque Android n'a pas de bandeau : rien ne le recouvre", async () => {
    const page = await show(home(), { app: "android_student" })
    expect(page.querySelector("header.student-band, .-mt-wave-lap, .max-lg\\:-top-wave-card")).toBeNull()
    one(page, CARD)
  })

  it("« Inviter » : WhatsApp dans un nouvel onglet, avec la classe et le lien ; la croix la cache sur cet appareil", async () => {
    stubGlobals()
    const page = await mountFor(<StudentHomePage model={home(INVITE)} />)
    const link = one<HTMLAnchorElement>(page, "#student_invite_banner a")
    expect([link.textContent, ...attributes(link, "target", "rel", "aria-label")]).toEqual([
      "Inviter",
      "_blank",
      "noopener",
      "Inviter mon enseignant sur WhatsApp",
    ])
    expect(decodeURIComponent(link.href)).toBe(
      "https://wa.me/?text=Bonjour ! Je suis en Tle D 1 à Lycée Classique. Sur Lnclass, vous pouvez nous donner des exercices et suivre nos résultats. Inscrivez-vous ici : https://exemple.test/teacher-signup",
    )
    await press(one(page, '#student_invite_banner button[aria-label="Masquer l\'invitation"]'))
    expect(one(page, "#student_invite_banner").hidden).toBe(true)
    const next = await mountFor(<StudentHomePage model={home(INVITE)} />)
    expect(one(next, "#student_invite_banner").hidden).toBe(true)
    expect((await show()).querySelector("#student_invite_banner")).toBeNull()
  })

  it("« À faire » : trois lignes, puis « Voir plus (n) » ; l'échéance dessous, jamais de compte ; sans devoir, pas de titre", async () => {
    const toDo = ["Deux", "Trois", "Quatre", "Cinq"].map((title, index) => ({
      publicId: `ex${index}`,
      title,
      materialName: "SVT",
      dueOn: index === 3 ? null : "2026-12-12",
    }))
    const section = one(await show(home({ toDo })), "#student_to_do")
    expect(one(section, "h2.px-4").textContent).toBe("À faire")
    expect(texts(section, "li a span.text-brand-strong.font-semibold")).toEqual(["Deux", "Trois", "Quatre", "Cinq"])
    expect([section.querySelectorAll("li[hidden]").length, one(section, "button").textContent]).toEqual([1, "Voir plus (1)"])
    const [first, , , last] = section.querySelectorAll("li")
    expect(first?.querySelector("a")?.getAttribute("href")).toBe("/exercises/ex0")
    expect(first?.textContent).toMatch(/^DeuxSVT · À rendre /)
    expect(last?.textContent).toBe("CinqSVT")
    expect(section.textContent).not.toMatch(/\d+\s*\/\s*\d+/)
    expect((await show()).querySelector("#student_to_do")).toBeNull()
  })

  it("AN-11, AN-12 : rien à lire, pas de section ; tout masqué, elle reste pour les lecteurs d'écran, sans lien", async () => {
    expect((await show()).querySelector("#student_home_announcements")).toBeNull()
    const section = one(await show(home({}, { announcements: { cards: [], anyReadable: true } })), "#student_home_announcements.sr-only")
    expect(section.querySelector("ul, a")).toBeNull()
  })

  it("les jours gratuits se disent sous la grille ; l'accès bloqué, dans la carte seule", async () => {
    const notice = "section[aria-label='Abonnement']"
    const free = await show(home({}, { access: { status: "free", daysLeft: 6 } }))
    expect(one(free, notice).textContent).toContain("Il te reste 6 jours gratuits")
    const blocked = await show(home({}, { access: { status: "blocked", daysLeft: 0 } }))
    expect(blocked.querySelector(notice)).toBeNull()
    for (const status of ["beta", "subscribed"] as const)
      expect((await show(home({}, { access: { status, daysLeft: null } }))).querySelector(notice)).toBeNull()
  })

  it("la fenêtre du premier exercice suit la session, l'invitation à installer est toujours servie", async () => {
    const prompt = "#student_first_exercise_prompt"
    expect((await show()).querySelector(prompt)).toBeNull()
    const page = await show(home(), { firstExercisePrompt: true })
    expect(one(page, prompt).childNodes).toHaveLength(0)
  })
})

describe("« Ton prochain exercice »", () => {
  type Case = [title: string, step: HomeNextStep, texts: string[], button: string, target: string]
  const late = exercise({ title: "Retard ancien", dueOn: "2026-12-07" })
  const cases: Case[] = [
    [
      "en retard",
      step({ state: "late", exercise: late, otherLateCount: 1 }),
      ["Ton prochain exercice", "SVT · devoir de M. Touré · 6 questions"],
      "Commencer",
      "/exercises/ex1/sessions",
    ],
    [
      "à rendre, d'un auteur anonymisé",
      step({ assigner: null }),
      ["Ton prochain exercice", "SVT · devoir de ta classe · 6 questions"],
      "Commencer",
      "/exercises/ex1/sessions",
    ],
    [
      "commencé",
      step({ exercise: exercise({ startedSessionPublicId: "ses1", answeredCount: 2 }) }),
      ["Ton prochain exercice"],
      "Reprendre à la question 3",
      "/sessions/ses1",
    ],
    [
      "conseillé",
      step({
        state: "unassigned",
        exercise: null,
        assigner: null,
        recommended: exercise({ title: "Conseillé", dueOn: null, questionCount: 1 }),
      }),
      ["Ton prochain exercice", "SVT · conseillé pour ton niveau · 1 question"],
      "Faire cet exercice",
      "/exercises/ex1/sessions",
    ],
    [
      "tout est fait",
      step({
        state: "all_done",
        exercise: null,
        recommended: exercise({ title: "Pour continuer", dueOn: null }),
        doneCount: 2,
        totalCount: 2,
      }),
      ["Tout est fait", "2 exercices faits sur 2"],
      "Faire cet exercice",
      "/exercises/ex1/sessions",
    ],
    [
      "tout est fait, rien à conseiller",
      step({ state: "all_done", exercise: null, doneCount: 1, totalCount: 1 }),
      ["Tout est fait", "1 exercice fait sur 1"],
      "Choisir un exercice",
      "/courses",
    ],
    ["rien à conseiller", step({ state: "unassigned", exercise: null }), ["Ton prochain exercice"], "Choisir un exercice", "/courses"],
    [
      "une fiche à revoir",
      step({
        state: "review",
        exercise: null,
        review: { essentialName: "Ancienne fiche", essentialSlug: "ancienne", courseSlug: "genetique", materialName: "SVT" },
      }),
      ["À revoir", "SVT · Fiche de révision"],
      "Revoir la fiche",
      "/courses/genetique#notion-ancienne",
    ],
  ]
  it.each(cases)("%s : une seule carte, un seul bouton", async (_, nextStep, said, button, target) => {
    const page = await show(home({ nextStep }))
    const section = one(page, `${CARD}[aria-labelledby=student_next_step_title]`)
    expect(section.dataset.state).toBe(nextStep.state)
    expect(page.querySelector("#student_home section")?.id).toBe("student_next_step")
    expect(texts(section, "p")).toEqual(expect.arrayContaining(said))
    const title =
      nextStep.exercise?.title ?? nextStep.recommended?.title ?? nextStep.review?.essentialName ?? "Choisis un cours de ton niveau"
    expect(one(section, "h2#student_next_step_title.text-xl.font-medium.line-clamp-2").textContent).toBe(title)
    const main = one(section, ".ui-button-primary")
    expect([main.textContent, main.getAttribute("href") ?? main.closest("form")?.getAttribute("action")]).toEqual([button, target])
    // Le nom lu commence par le texte visible, puis dit lequel.
    const label = main.getAttribute("aria-label")
    if (label) expect([label.startsWith(button), label.endsWith(`« ${title} »`)]).toEqual([true, true])
  })

  it("le retard est dit en mots, les autres retards mènent à Ma classe ; à rendre, pas de lien", async () => {
    const section = one(await show(home({ nextStep: step({ state: "late", exercise: late, otherLateCount: 2 }) })), CARD)
    expect(section.textContent).toContain("En retard")
    expect(one(section, "a[href='/students/classroom']").textContent).toBe("Et 2 autres en retard")
    const due = one(await show(), CARD)
    expect(due.textContent).toContain("À rendre")
    expect(due.querySelector("a[href='/students/classroom']")).toBeNull()
  })

  it("pas encore activé : « Ton premier exercice »", async () => {
    expect(texts(await show(home({ activated: false })), `${CARD} p.uppercase`)).toEqual(["Ton premier exercice"])
  })

  it("accès bloqué : la carte le dit et mène à l'abonnement, sans exercice", async () => {
    const section = one(await show(home({}, { access: { status: "blocked", daysLeft: 0 } })), `${CARD}[data-state=blocked]`)
    expect(one(section, "h2").textContent).toBe("Ta période gratuite est terminée")
    expect(attributes(one(section, ".ui-button-primary"), "href")).toEqual(["/abonnement"])
    expect(section.querySelector("form")).toBeNull()
  })

  it("lecture en échec : dite dans la carte, « Réessayer », le reste s'affiche", async () => {
    const page = await show(home({ nextStep: step({ state: "failed", exercise: null }) }))
    const section = one(page, `${CARD}[data-state=failed][aria-label="Ton exercice ne s'est pas chargé"]`)
    expect(one(section, "[role=alert]").textContent).toContain("Réessaie dans un instant.")
    expect(one(section, "a[href='/students']").textContent).toBe("Réessayer")
    expect(section.querySelector(".ui-button-primary")).toBeNull()
    one(page, "a#subject_svt")
  })
})

describe("« Mes matières »", () => {
  const subjects = [
    { slug: "physique-chimie", name: "Physique-Chimie", late: false },
    { slug: "svt", name: "SVT", late: true },
  ]
  it("un rond par matière : le nom court affiché, le nom entier et le retard lus ; « Plus » ferme la grille", async () => {
    const nav = one(await show(home({}, { subjects })), "nav#student_subjects")
    expect([...nav.querySelectorAll("ul.lg\\:grid-cols-8 > li")].map((cell) => cell.querySelector("a, button")?.id)).toEqual([
      "subject_physique-chimie",
      "subject_svt",
      "student_more_button",
    ])
    const physics = one(nav, "a#subject_physique-chimie[href='/courses?material=physique-chimie']")
    expect([texts(physics, "span.break-words[aria-hidden=true]"), texts(physics, ".sr-only")]).toEqual([["PC"], ["Physique-Chimie"]])
    expect(physics.querySelector(".bg-warning-dot")).toBeNull()
    const svt = one(nav, "a#subject_svt.font-semibold.text-ink")
    one(svt, "span.bg-warning-dot[aria-hidden=true]")
    expect(texts(svt, ".sr-only")).toEqual([", exercice en retard"])
    expect(one(svt, ".bg-tint-green.size-14 img").getAttribute("src")).toContain("subjects/svt")
    expect(nav.querySelector("#student_invite_cell, #subject_invite, #student_study_room_cell")).toBeNull()
  })

  it("aucune matière : la phrase, et « Plus » reste ; « Révisions » chez un pilote", async () => {
    const nav = one(await show(home({}, { subjects: [] })), "nav#student_subjects")
    expect(one(nav, ":scope > p").textContent).toBe("Les cours de ton niveau arrivent bientôt.")
    one(nav, "li#student_more_cell.lg\\:hidden")
    const pilot = await show(home(), { studyRoom: true })
    expect(one(pilot, "#study_room_home_link").getAttribute("href")).toBe("/salle-de-revision")
  })

  it("CA-3 à CA-8 : la feuille « Plus » ; l'abonnement n'y est qu'après la bêta", async () => {
    const page = await show()
    expect(attributes(one(page, "#student_more_button"), "aria-haspopup", "aria-controls")).toEqual(["dialog", "student_more_sheet"])
    const sheet = one(page, "dialog#student_more_sheet.dialog-phone-sheet[aria-labelledby=student_more_sheet-title]")
    expect(one(sheet, "#student_more_sheet-title").textContent).toBe("Plus")
    const entries = (root: ParentNode) =>
      [...root.querySelectorAll("#student_more_sheet ul.grid-cols-4 > li a")].map((link) => [link.textContent, link.getAttribute("href")])
    const fiches = ["Fiches de révision", "/student/fiches"]
    expect(entries(page)).toEqual([fiches])
    expect(entries(await show(home(), { billingBeta: false }))).toEqual([["S'abonner", "/abonnement"], fiches])
  })
})

/** Le navigateur que happy-dom n'a pas : la lecture à l'apparition. */
function stubGlobals() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  )
}

describe("sans classe active", () => {
  it("CA-D7 : le code, la liste des classes, puis les matières et les annonces de son dernier niveau", async () => {
    const page = await show(withoutClass(null, true, { announcements }))
    const order = ["student_choose_class", "student_subjects", "student_home_announcements"]
    expect(idsIn(page, ...order)).toEqual(order)
    const section = one(page, "section#student_choose_class")
    expect(one(section, "h2").textContent).toBe("Choisis ta classe")
    const form = one(section, "form#student-home-code-form[method=post]")
    expect(form.getAttribute("action")).toBe("/students/classroom")
    const code = one<HTMLInputElement>(form, "input[name='student_classroom_choice[join_code]']")
    expect([code.getAttribute("maxlength"), code.required]).toEqual(["6", true])
    expect(texts(section, ".ui-button-primary")).toEqual(["Rejoindre"])
    expect([...section.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Je n'ai pas de code", "/students/classroom/new"],
      ["Voir mon historique", "/students/archive"],
    ])
    expect(
      page.querySelector(
        `${CARD}, #student_band_class, #student_week, #student_head, #student_to_do, #student_invite_banner, #student_home_recent_activity`,
      ),
    ).toBeNull()
  })

  it("jamais de classe : la carte seule, sans historique ni grille", async () => {
    const page = await show(withoutClass(null, false, { subjects: [] }))
    expect(idsIn(page, "student_choose_class", "student_subjects")).toEqual(["student_choose_class"])
    expect(page.querySelector("#student_choose_class a[href='/students/archive']")).toBeNull()
  })

  it("IL-14 : un retrait récent se dit en avertissement", async () => {
    stubGlobals()
    const removed = "Tu ne fais plus partie de cette classe. Choisis ta classe."
    const page = await mountFor(
      <>
        <Toasts flash={[]} />
        <StudentHomePage model={withoutClass(removed)} />
      </>,
    )
    const toast = one(page, "#toasts > div")
    expect(toast.textContent).toContain(removed)
    one(toast, "svg.text-warning")
  })

  it("un code refusé ouvre « Choisis ta classe » avec son erreur", async () => {
    stubGlobals()
    const refusal = {
      linkInvalid: false,
      joinCode: "ZZZZZZ",
      picker: {
        search: { chosen: null, result: null, term: null },
        levels: null,
        levelSlug: null,
        classrooms: null,
        classroomPublicId: null,
      },
      errors: { join_code: ["Ce code ne correspond à aucune classe."] },
    }
    const calls = stubApi({ "POST /api/students/classroom": { status: 422, body: refusal } })
    const page = await mountFor(<StudentHomePage model={withoutClass()} />)
    const form = one<HTMLFormElement>(page, "#student-home-code-form")
    one<HTMLInputElement>(form, "input[name='student_classroom_choice[join_code]']").value = "ZZZZZZ"
    await press(one(form, "button[type=submit]"))
    // L'écran du refus se télécharge à ce moment : il remplace l'accueil une fois prêt.
    await vi.waitFor(() => expect(page.querySelector("#student_home")).toBeNull())
    expect(page.textContent).toContain("Ce code ne correspond à aucune classe.")
    expect(calls).toEqual(["POST /api/students/classroom"])
  })
})

describe("les dernières copies", () => {
  const row = (given: Partial<HomeHistoryRow> = {}): HomeHistoryRow => ({
    publicId: "ses1",
    exercisePublicId: "ex1",
    exerciseTitle: "Méiose",
    materialName: "SVT",
    materialSlug: "svt",
    scorePercent: 90,
    medal: "gold",
    day: TODAY,
    inProgress: false,
    answeredCount: 6,
    questionCount: 6,
    canRedo: true,
    ...given,
  })
  const model = (sessions: HomeHistoryRow[], moreCount = 0): HomeHistoryModel => ({ today: TODAY, sessions, moreCount })
  const shown = (given: HomeHistoryModel) => renderFor(<History model={given} />)

  it("par jour : la note, la médaille, « Refaire » ; jamais de pourcentage ni de rouge", async () => {
    const page = await shown(
      model(
        [row(), row({ publicId: "ses2", day: "2026-12-08", scorePercent: 0, medal: null }), row({ publicId: "ses3", day: "2026-12-01" })],
        2,
      ),
    )
    const section = one(page, "section#student_history")
    expect(one(section, "h2").textContent).toBe("Historique")
    expect(texts(section, "h3")).toEqual(["Aujourd'hui", "Hier", "mardi 1 déc."])
    const line = one(section, "a[href='/sessions/ses1/result']")
    expect(line.textContent).toContain("Méiose")
    expect(attributes(one(line, "img"), "alt")).toEqual([""])
    expect(texts(section, "[data-medal]")[0]).toMatch(/^18\/20.*Or/)
    expect(one(line, "[data-grade]").textContent).toBe("18/20")
    expect(texts(section, "[data-medal]")[1]).toBe("À refaire")
    const redo = section.querySelector("form[action='/exercises/ex1/sessions'] button.ui-button-secondary")
    expect([redo?.textContent, redo?.getAttribute("aria-label")]).toEqual(["Refaire", "Refaire l'exercice « Méiose »"])
    const more = one(section, "a#student_history_more")
    expect([more.textContent, more.getAttribute("href")]).toEqual(["Voir plus (2)", "/students/archive"])
    expect(section.textContent).not.toContain("%")
    expect(section.querySelector("[class*=error], [class*=bg-warning]")).toBeNull()
  })

  it("en cours : toute la ligne reprend la copie, sans « Refaire » ; en pause non plus", async () => {
    const copy = row({ inProgress: true, scorePercent: null, medal: null, answeredCount: 2, questionCount: 5, canRedo: false })
    const page = await shown(model([copy, row({ publicId: "ses2", canRedo: false })]))
    expect(attributes(one(page, "a[href='/sessions/ses1']"), "aria-label")).toEqual(["Reprendre l'exercice « Méiose »"])
    expect(one(page, "[data-progress]").textContent).toBe("En cours · 2/5")
    expect(page.querySelector("form, #student_history_more")).toBeNull()
  })

  it("aucune copie : rien, ni titre ni phrase", async () => {
    expect((await shown(model([]))).textContent).toBe("")
  })

  it("se lit à la première apparition", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        readonly #seen: (entries: { isIntersecting: boolean }[]) => void
        constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
          this.#seen = seen
        }
        observe() {
          this.#seen([{ isIntersecting: true }])
        }
        disconnect() {}
      },
    )
    const calls = stubApi({ "GET /api/students/recent-activity": { body: model([row()]) } })
    const page = await mountFor(<StudentHomePage model={home()} />)
    await vi.waitFor(() => one(page, "#student_home_recent_activity #student_history"))
    expect(calls).toEqual(["GET /api/students/recent-activity"])
  })
})

describe("« Ton premier exercice »", () => {
  const first: FirstExercise = {
    kind: "start",
    exercisePublicId: "ex1",
    title: "Les étapes de la méiose",
    lessonName: "Génétique",
    materialName: "SVT",
    sessionPublicId: null,
    resumeNumber: null,
    assigned: false,
  }
  const window = (given: Partial<FirstExercise> = {}) => renderFor(<FirstExerciseWindow model={{ exercise: { ...first, ...given } }} />)

  it("CA-13 : une fenêtre ouverte, un geste pour commencer, un pour fermer", async () => {
    const dialog = one(await window(), "dialog#student_first_exercise_modal")
    expect([texts(dialog, "h2"), texts(dialog, "h3")]).toEqual([["Ton premier exercice"], ["Les étapes de la méiose"]])
    expect(texts(dialog, "p")).toContain("SVT · Génétique")
    const start = one(dialog, "form[action='/exercises/ex1/sessions'] button#student_first_exercise_start")
    expect(start.getAttribute("aria-label")).toContain("Les étapes de la méiose")
    one(dialog, "#student_first_exercise_later")
  })

  it("une copie commencée se reprend ; un devoir le dit ; rien à proposer, aucune fenêtre", async () => {
    const start = one(
      await window({ kind: "resume", sessionPublicId: "ses1", resumeNumber: 2 }),
      "a#student_first_exercise_start[href='/sessions/ses1']",
    )
    expect(start.textContent).toBe("Reprendre à la question 2")
    expect(texts(await window({ assigned: true, lessonName: null }), "dialog p")).toContain("SVT · Donné par ta classe")
    expect((await renderFor(<FirstExerciseWindow model={{ exercise: null }} />)).querySelector("dialog")).toBeNull()
  })
})
