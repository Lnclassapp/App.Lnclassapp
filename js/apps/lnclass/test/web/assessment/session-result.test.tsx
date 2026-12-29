// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { OwnerResult, ReaderResult, ReviewQuestionModel, SessionResultModel } from "#contracts/assessment/session-results.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { SessionResultShow } from "#web/screens/assessment/session-results/show.tsx"
import { mount, one, press, render, texts } from "../communication/support.tsx"

const t = scope(messages, "assessment.session_results.show")
afterEach(() => vi.useRealTimers())

const answer = (content: string, selected: boolean, correct: boolean | null) => ({ content, selected, correct })
const question = (number: number, more: Partial<ReviewQuestionModel> = {}): ReviewQuestionModel => ({
  number,
  kind: "choice",
  content: `Énoncé ${number}`,
  verdict: "correct",
  isHinted: false,
  explanation: null,
  responseText: null,
  answers: [answer("Deux", true, true), answer("Quatre", false, false)],
  pairs: [],
  solution: [],
  tolerance: null,
  unit: null,
  criteria: [],
  blanks: null,
  ...more,
})
const OWNER: OwnerResult = {
  cheer: "error",
  progress: null,
  gapOutcome: null,
  proposedExercise: null,
  resumeAt: null,
  returnTo: null,
  sheet: null,
  invitation: null,
}
const READER: ReaderResult = {
  studentName: "Mariam Traoré",
  correctCount: 1,
  questionCount: 2,
  points: null,
  received: null,
  packDeliveredAt: null,
}
const model = (more: Partial<SessionResultModel> = {}): SessionResultModel => ({
  sessionPublicId: "copie1",
  exercise: { publicId: "exo1", title: "Méiose" },
  statementBlocks: [],
  courseSlug: "genetique",
  essential: { slug: "division", name: "Division cellulaire" },
  gradeOn20: 8,
  badgeLevel: "bronze",
  earnedNow: false,
  appreciation: "fair",
  weakNumbers: [1],
  manualPoints: 0,
  isPerfect: false,
  canRestart: true,
  isRevealed: true,
  review: [
    question(1, {
      verdict: "wrong",
      explanation: "Quatre cellules.",
      answers: [answer("Deux", true, false), answer("Quatre", false, true)],
    }),
    question(2),
  ],
  owner: OWNER,
  reader: null,
  ...more,
})
const show = (more: Partial<SessionResultModel> = {}) =>
  render(<SessionResultShow {...model(more)} />, { role: more.reader ? "teacher" : "student", path: "/sessions/copie1/result" })
const owned = (owner: Partial<OwnerResult>, more: Partial<SessionResultModel> = {}) => show({ ...more, owner: { ...OWNER, ...owner } })
const read = (reader: Partial<ReaderResult> = {}, more: Partial<SessionResultModel> = {}) =>
  show({ canRestart: false, ...more, owner: null, reader: { ...READER, ...reader } })
const buttons = (page: HTMLElement) =>
  [...page.querySelectorAll("#session_result_side .ui-button-lg")].map((one) => [one.textContent, one.getAttribute("href")])
const REDO = "Refaire l'exercice"

describe("la note et la médaille", () => {
  it("l'élève lit sa note d'abord, puis sa médaille et la prochaine à viser, une phrase d'encouragement", async () => {
    const page = await show()
    const card = one(page, "#session_result")
    expect(one(card, "h1").textContent).toBe("Assez bien")
    const [grade, badge] = [one(card, "#session_grade"), one(card, "#session_badge")]
    expect(texts(grade, "span")).toEqual(["Note", "8/20"])
    expect(badge.getAttribute("aria-label")).toBe("Médaille Bronze")
    expect(grade.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(one(card, "#session_next_medal").textContent).toBe("Prochaine médaille : Argent")
    // String#sum de Ruby : la même copie garde sa phrase.
    expect(one(card, "p.text-balance").textContent).toBe(
      t.raw(".cheers").error[[..."copie1"].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 7],
    )
    expect(card.textContent).not.toMatch(/\d+\s*%|barème|Nouvelle médaille/)
    expect(card.querySelector("dl, #session_points")).toBeNull()
  })

  it.each([
    [
      { gradeOn20: 17, badgeLevel: "gold", earnedNow: true, appreciation: "very_good" },
      "Médaille Or",
      "Très bien",
      "Prochaine médaille : Diamant",
    ],
    [{ gradeOn20: 20, badgeLevel: "diamond", appreciation: "very_good" }, "Médaille Diamant", "Très bien", null],
    [
      { gradeOn20: null, badgeLevel: null, appreciation: "needs_work" },
      "À refaire",
      "À retravailler",
      "Réponds à au moins la moitié des questions pour avoir une note et une médaille.",
    ],
  ] as const)("%o", async (more, badge, headline, next) => {
    const card = one(await show(more), "#session_result")
    expect(one(card, "#session_badge").getAttribute("aria-label")).toBe(badge)
    expect(one(card, "h1").textContent).toBe(headline)
    expect(texts(card, "#session_grade span:last-child")).toEqual(more.gradeOn20 === null ? [] : [`${more.gradeOn20}/20`])
    const [line = null] = texts(card, "#session_next_medal, #session_no_medal")
    if (next) expect(line).toContain(next)
    else expect(line).toBeNull()
    expect(one(card, "#session_badge").textContent?.includes("Nouvelle médaille !")).toBe("earnedNow" in more)
  })

  it("les confettis tombent trois secondes quand c'est réussi, puis s'effacent ; jamais sinon", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "setTimeout", "clearInterval", "clearTimeout"] })
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
    const animate = vi.fn(() => ({ finished: new Promise(() => {}) }))
    Element.prototype.animate = animate as never
    const confetti = () => document.querySelectorAll("#confetti > span").length
    await mount(<SessionResultShow {...model()} />)
    expect(document.querySelector("#confetti")).toBeNull()
    await mount(<SessionResultShow {...model({ owner: { ...OWNER, cheer: "success" } })} />)
    expect(confetti()).toBe(4)
    await act(async () => vi.advanceTimersByTime(3000))
    const dropped = confetti()
    expect(dropped).toBeGreaterThan(70)
    await act(async () => vi.advanceTimersByTime(2499))
    expect(confetti()).toBe(dropped)
    await act(async () => vi.advanceTimersByTime(1))
    expect(document.querySelector("#confetti")).toBeNull()

    animate.mockClear()
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    await mount(<SessionResultShow {...model({ owner: { ...OWNER, cheer: "success" } })} />)
    expect(animate).not.toHaveBeenCalled()
  })
})

describe("l'enseignant et l'équipe", () => {
  it("le nom, la note, le compte des réponses justes, la correction entière ; ni bouton ni ligne de l'élève", async () => {
    const page = await read()
    expect(one(page, "#session_result").textContent).toContain("Session de Mariam Traoré")
    expect(one(page, "#session_grade").textContent).toBe("Note8/20")
    expect(one(page, "#session_result dd").textContent).toBe("1 sur 2")
    expect(page.querySelectorAll("#session_result dt")).toHaveLength(1)
    expect(
      page.querySelector("#session_next_medal, p.text-balance, #restart-exercise-form, #session_progress, #session_gap_outcome"),
    ).toBeNull()
    expect(texts(page, "#session_review > div:first-child > p")).toEqual([t(".review_hint_reveal")])
    expect(texts(await read({}, { isRevealed: false }), "#session_review > div:first-child > p")).toEqual([t(".review_hint_student")])
    const many = await read({}, { review: [1, 2, 3, 4, 5].map((number) => question(number)) })
    expect(many.querySelectorAll("#session_review ol > li:not([hidden])")).toHaveLength(5)
    expect(buttons(page)).toEqual([["Retour à la leçon", "/courses/genetique#notion-division"]])
  })

  it("les points, corrigés automatiquement pour lui seul ; ceux à comparer, pour tous", async () => {
    const lines = async (page: Promise<HTMLElement>) => texts(await page, "#session_points p")
    expect(await lines(read({ points: { earned: 6, graded: 11 } }, { manualPoints: 4 }))).toEqual([
      "6 points sur 11 corrigés automatiquement",
      "4 points à comparer au corrigé",
    ])
    expect(await lines(read({ points: { earned: 1.5, graded: 2.5 } }))).toEqual(["1,5 point sur 2,5 corrigés automatiquement"])
    expect(await lines(show({ manualPoints: 4 }))).toEqual(["4 points à comparer au corrigé"])
  })

  it("une copie rendue hors ligne et un corrigé remis avant", async () => {
    const page = await read({
      received: { completedAt: "2026-11-10T18:05:00Z", receivedAt: "2026-11-12T08:30:00Z" },
      packDeliveredAt: "2026-11-10T09:00:00Z",
    })
    expect(one(page, "#session_offline_received").textContent).toMatch(/hors ligne.*10 nov.*18.*12 nov.*8/)
    expect(one(page, "#session_offline_pack_marker").textContent).toMatch(/10 nov.*9/)
    expect((await read()).querySelector("#session_offline_received, #session_offline_pack_marker")).toBeNull()
  })
})

describe("à revoir", () => {
  it("les questions en cause, avec un lien vers chacune ; sans faute, rien", async () => {
    const sentence = async (weakNumbers: number[]) => one(await show({ weakNumbers }), "#session_to_review").textContent
    expect(await sentence([1])).toBe("À revoir : « Division cellulaire », question 1")
    expect(await sentence([1, 2])).toBe("À revoir : « Division cellulaire », questions 1 et 2")
    expect(await sentence([1, 2, 4])).toBe("À revoir : « Division cellulaire », questions 1, 2 et 4")
    const page = await show({ weakNumbers: [2] })
    expect(one(page, "#session_to_review a").getAttribute("href")).toBe("#question_review_2")
    expect(page.querySelector("#question_review_2")).not.toBeNull()
    expect((await show({ weakNumbers: [] })).querySelector("#session_to_review")).toBeNull()
  })

  it("un exercice de toute la leçon y renvoie", async () => {
    const page = await show({ essential: null })
    expect(texts(page, "#session_to_review p")).toEqual(["À revoir dans la leçon : question 1", "Toute la leçon"])
    expect(page.querySelectorAll("a[href='/courses/genetique#toute-la-lecon']")).toHaveLength(2)
  })
})

describe("le progrès", () => {
  const base = { trend: "progress", firstGrade: 8, bestGrade: 16, currentGrade: 16, currentMedal: "gold", medalDebut: false } as const
  const KEPT = "Ta meilleure note reste 16/20. Relis la correction, tu peux la retrouver."
  it.each([
    ["progrès", {}, "Tu passes de 8/20 à 16/20. Bravo !", "text-success"],
    ["première médaille", { firstGrade: 16, medalDebut: true }, "Tu gagnes ta première médaille : Or. Bravo !", "text-success"],
    ["même note", { firstGrade: 16 }, "Tu confirmes ton niveau : 16/20.", "text-success"],
    ["stable", { trend: "stable" }, "Tu confirmes ton niveau : 16/20.", "text-success"],
    ["en baisse", { trend: "decline", currentGrade: 9, currentMedal: "bronze" }, KEPT, "text-mute"],
    ["sans note aujourd'hui", { currentGrade: null, currentMedal: null }, KEPT, "text-mute"],
    ["en baisse, sa seule note", { trend: "decline" }, null, null],
    ["stagne", { trend: "stagnant" }, null, null],
    ["aucune note", { firstGrade: null, bestGrade: null, currentGrade: null, currentMedal: null }, null, null],
  ] as const)("%s", async (_, more, sentence, tone) => {
    const page = await owned({ progress: { ...base, ...more } })
    expect(texts(page, "#session_progress")).toEqual(sentence ? [sentence] : [])
    if (tone) {
      expect(one(page, "#session_progress svg").getAttribute("class")).toContain(tone)
      expect(one(page, "#session_progress").outerHTML).not.toMatch(/error|warning|struggling|fragile/)
    }
  })
})

describe("la fiche à revoir", () => {
  const lines = async (owner: Partial<OwnerResult>, more: Partial<SessionResultModel> = {}) => {
    const card = one(await owned(owner, more), "#session_gap_outcome")
    return { said: texts(card, "p"), links: [...card.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]) }
  }
  it("ouverte ou encore à revoir : l'exercice proposé puis la fiche ; levée : aucun lien", async () => {
    expect(await lines({ gapOutcome: "opened", proposedExercise: "exo3" })).toEqual({
      said: ["Cette notion passe à revoir.", "Refais l'exercice de « Division cellulaire » et vise l'Or."],
      links: [
        ["Refais un exercice sur cette notion", "/courses/genetique/feuilles/notion-division#sheet-exercise-exo3"],
        [REDO, "/courses/genetique#notion-division"],
      ],
    })
    expect(await lines({ gapOutcome: "still_pending" })).toEqual({
      said: ["Encore à revoir.", "Pour lever « Division cellulaire », vise l'Or."],
      links: [[REDO, "/courses/genetique#notion-division"]],
    })
    expect(await lines({ gapOutcome: "lifted" })).toEqual({
      said: ["Notion levée !", "« Division cellulaire » n'est plus à revoir."],
      links: [],
    })
  })

  it("venue d'une feuille, elle y ramène ; pas pendant la pause", async () => {
    const owner = { gapOutcome: "opened", returnTo: "sheet", sheet: { anchor: "notion-division", isFound: true, next: null } } as const
    expect((await lines(owner)).links).toEqual([
      [REDO, "/courses/genetique/feuilles/notion-division/remplir?redo=exo1#sheet-exercise-exo1"],
    ])
    const paused = await lines({ ...owner, resumeAt: "2026-10-28T10:50:00Z" }, { canRestart: false })
    expect(paused.links).toEqual([[REDO, "/courses/genetique#notion-division"]])
  })
})

describe("refaire ou continuer", () => {
  const COURSE = "/courses/genetique"
  const CLASS = "/students/classroom"
  const found = (anchor: string, next: string | null) => ({ anchor, isFound: true, next })
  const lost = { anchor: "disparue", isFound: false, next: null }
  it.each([
    ["sans feuille", {}, [REDO, null], ["Retour à la leçon", `${COURSE}#notion-division`]],
    ["leçon, ancre refusée", { returnTo: "sheet" }, [REDO, null], ["Retour à la leçon", `${COURSE}#sheet-exercise-exo1`]],
    ["leçon, feuille introuvable", { returnTo: "sheet", sheet: lost }, [REDO, null], ["Retour à la leçon", `${COURSE}#notion-division`]],
    [
      "leçon, un suivant",
      { returnTo: "sheet", sheet: found("s1", "exo2") },
      [REDO, `${COURSE}/feuilles/s1/remplir?redo=exo1#sheet-exercise-exo1`],
      ["Continuer les exercices", `${COURSE}/feuilles/s1/remplir#sheet-exercise-exo2`],
    ],
    [
      "leçon, tout est fait",
      { returnTo: "sheet", sheet: found("s1", null) },
      [REDO, `${COURSE}/feuilles/s1/remplir?redo=exo1#sheet-exercise-exo1`],
      ["Retour à la leçon", `${COURSE}#s1`],
    ],
    [
      "devoir, un suivant",
      { returnTo: "class", sheet: found("devoir-a", "exo2") },
      [REDO, `${CLASS}/devoirs/devoir-a/remplir?redo=exo1#sheet-exercise-exo1`],
      ["Reprendre le devoir", `${CLASS}/devoirs/devoir-a/remplir#sheet-exercise-exo2`],
    ],
    [
      "devoir, tout est fait",
      { returnTo: "class", sheet: found("devoir-a", null) },
      [REDO, `${CLASS}/devoirs/devoir-a/remplir?redo=exo1#sheet-exercise-exo1`],
      ["Retour à Ma classe", `${CLASS}#devoir-a`],
    ],
    ["devoir d'une autre classe", { returnTo: "class", sheet: lost }, [REDO, null], ["Retour à Ma classe", CLASS]],
  ] as [string, Partial<OwnerResult>, unknown[], unknown[]][])("%s", async (_, owner, redo, back) => {
    const page = await owned(owner)
    expect(buttons(page)).toEqual([redo, back])
    // Sans feuille, « Refaire » est le formulaire d'avant ; sinon, un lien.
    const form = page.querySelector("#restart-exercise-form")
    expect([form?.getAttribute("action"), page.querySelectorAll("#restart-exercise-link").length]).toEqual(
      redo[1] ? [undefined, 1] : ["/exercises/exo1/sessions", 0],
    )
  })

  it("sans-faute : plus de « Refaire », « Continuer » reste ; en pause, l'heure de reprise", async () => {
    const owner = { returnTo: "sheet", sheet: found("s1", "exo2") } as const
    expect(buttons(await owned(owner, { isPerfect: true })).map(([label]) => label)).toEqual(["Continuer les exercices"])
    const paused = await owned({ resumeAt: "2026-10-28T10:50:00Z" }, { canRestart: false })
    expect(one(paused, "#restart_pause").textContent).toBe("Tu pourras recommencer à 10 h 50.")
    expect(buttons(paused).map(([label]) => label)).toEqual(["Retour à la leçon"])
    const perfect = await owned({ resumeAt: "2026-10-28T10:50:00Z" }, { canRestart: false, isPerfect: true })
    expect(perfect.querySelector("#restart_pause")).toBeNull()
  })
})

describe("la correction", () => {
  it("la réponse de l'élève et la bonne, marquées ; l'explication dans un seul bloc", async () => {
    const page = await show({
      review: [
        question(1, {
          verdict: "wrong",
          isHinted: true,
          explanation: "Quatre cellules.",
          answers: [answer("Deux", true, false), answer("Quatre", false, true), answer("Huit", false, false)],
        }),
        question(2),
        question(3, { verdict: "unanswered", explanation: "Trois." }),
        question(4, { kind: "written", verdict: "compare", explanation: "Corrigé type.", answers: [] }),
      ],
    })
    const first = one(page, "#question_review_1")
    expect(texts(first, "li[data-correct]")).toEqual(["QuatreProposition correcte"])
    expect(texts(first, "li[data-selected]")).toEqual(["DeuxChoix de l'élève"])
    expect(first.querySelectorAll("li")).toHaveLength(3)
    expect(first.textContent).toMatch(/Question 1Indice ouvertFaux/)
    expect(first.textContent).not.toContain("Quatre cellules.")
    expect(page.querySelectorAll("#question_review_2 li[data-correct][data-selected]")).toHaveLength(1)
    expect(one(page, "#question_review_3").textContent).toContain("Sans réponse")
    expect(one(page, "#question_review_4").textContent).toMatch(/À comparer au corrigé.*Tu n'as rien écrit\..*Corrigé type\./)
    expect(texts(page, "#session_correction p")).toEqual(["a. Quatre cellules.", "c. Trois."])
    expect((await show({ review: [question(1)] })).querySelector("#session_correction")).toBeNull()
  })

  it("trois questions, puis « Voir plus » trois par trois", async () => {
    const page = await mount(<SessionResultShow {...model({ review: [1, 2, 3, 4, 5, 6, 7].map((number) => question(number)) })} />)
    const shown = () => page.querySelectorAll("#session_review ol > li:not([hidden])").length
    expect(shown()).toBe(3)
    await press(one(page, "#session_review button"))
    expect(shown()).toBe(6)
    await press(one(page, "#session_review button"))
    expect(shown()).toBe(7)
    expect(page.querySelector("#session_review button")).toBeNull()
  })

  it("sans le droit à la correction, la réponse de l'élève seule", async () => {
    const page = await show({
      isRevealed: false,
      review: [
        question(1, { verdict: "wrong", answers: [answer("Deux", true, null), answer("Trois", true, null)] }),
        question(2, { kind: "numeric", verdict: "wrong", responseText: "5", answers: [] }),
      ],
    })
    expect(texts(page, "#session_review [data-correct]")).toEqual([])
    expect(one(page, "#question_review_1 .text-mute").textContent).toBe("Ta réponse : Deux ; Trois")
    expect(one(page, "#question_review_2 .text-mute").textContent).toBe("Ta réponse : 5")
  })

  const blanks = { responses: ["12", ""], results: [true, false], solutions: [["12"], ["8", "8,0"]], earned: 1, total: 2 }
  it.each([
    ["fill_blank", { responseText: "Paris", solution: ["Abidjan", "Bouaké"] }, ["Réponses acceptées : Abidjan ; Bouaké"]],
    ["numeric", { responseText: "5", solution: ["4,8"], unit: "cm", tolerance: 0.25 }, ["Valeur attendue : 4,8 cm (à 0,25 près)"]],
    ["numeric", { solution: ["4,8"], tolerance: 0 }, ["Valeur attendue : 4,8"]],
    ["ordering", { answers: [answer("B", true, null), answer("A", true, null)], solution: ["A", "B"] }, ["Bon ordre :1. A2. B"]],
    ["matching", { pairs: [{ left: "chat", right: "aboie" }], solution: ["chat → miaou"] }, ["Bonnes paires :chat → miaou"]],
    ["select", { answers: [answer("Juste", false, true), answer("Fausse", true, false)] }, ["JusteProposition correcte"]],
    ["numeric", { content: "AN = ___ MN = ___", unit: "cm", blanks }, ["attendu : 8 ; 8,0 cm"]],
    ["select", { content: "Un ___ et ___", blanks }, ["attendu : 8 ; 8,0"]],
  ] as const)("%s %o", async (kind, more, expected) => {
    const page = await show({ review: [question(1, { kind, verdict: "wrong", answers: [], ...more } as Partial<ReviewQuestionModel>)] })
    expect(texts(page, "#question_review_1 [data-correct]")).toEqual(expected)
    if (!("blanks" in more)) return
    expect(texts(page, "[data-blank-verdict=correct] strong")).toEqual([kind === "numeric" ? "12 cm" : "12"])
    expect(texts(page, "[data-blank-verdict=wrong] strong")).toEqual(["—"])
    expect(one(page, "#question_review_1").textContent).toContain("1 / 2 pt")
    expect(one(page, "#question_review_1").textContent).not.toContain("___")
  })

  it("un texte rédigé est montré tel quel, échappé, avec sa grille à cocher qui ne part pas ; le cahier, sans champ", async () => {
    const responseText = "Non, car <b>AM/AB</b> <script>alert(1)</script>"
    const written = question(1, {
      kind: "written",
      verdict: "compare",
      responseText,
      explanation: "Corrigé : oui.",
      criteria: ["Je cite", "Je conclus"],
    })
    const notebook = question(2, { kind: "notebook", verdict: "compare", explanation: "La construction." })
    const page = await read({}, { review: [written, notebook] })
    const text = one(page, "[data-written-answer]")
    expect(text.textContent).toBe(responseText)
    expect(text.querySelector("b, script")).toBeNull()
    expect(texts(page, "#question_review_1 fieldset label")).toEqual(["Je cite", "Je conclus"])
    expect(page.querySelectorAll("fieldset input[name]")).toHaveLength(0)
    expect(one(page, "#question_review_2").textContent).toContain("La construction.")
    expect(page.querySelector("#question_review_2 input")).toBeNull()
  })

  it("le sujet en blocs se lit au-dessus de la correction ; l'invitation aux notifications, sous les boutons", async () => {
    const page = await owned(
      { invitation: { vapidKey: "cle-publique" } },
      { statementBlocks: [{ type: "document", title: "Document 1", text: "Un extrait." }] },
    )
    expect(one(page, "#session_statement + #session_review")).toBeTruthy()
    expect(one(page, "#session_result_side").className).toContain("lg:row-span-2")
    expect(one(page, "#session_result_side > :last-child").id).toBe("push_invitation")
  })
})
