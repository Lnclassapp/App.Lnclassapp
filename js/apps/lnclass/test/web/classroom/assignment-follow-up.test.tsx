// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import type {
  AssignmentFollowUpModel,
  FollowUpBadge,
  FollowUpComprehension,
  FollowUpStudent,
  RemediationModel,
  RemediationQuestion,
} from "#contracts/classroom/assignment-follow-ups.ts"
import comprehensionTexts from "#i18n/generated/assessment/comprehension.ts"
import { scope } from "#i18n/index.ts"
import { medalSummary, nextStepText } from "#web/screens/classroom/assignment-follow-ups/reading.ts"
import { Show } from "#web/screens/classroom/assignment-follow-ups/show.tsx"
import { mount, one, press, render, texts } from "../communication/support.tsx"

const t = scope(comprehensionTexts, "assessment.comprehension")
const none = { none: 0, bronze: 0, silver: 0, gold: 0, diamond: 0 }
const reading = (attributes: Partial<FollowUpComprehension> = {}): FollowUpComprehension => ({
  done: 3,
  present: 4,
  category: null,
  readable: false,
  badgeCounts: { ...none, none: 1, bronze: 1, gold: 1 },
  trendCounts: { decline: 0 },
  weakestQuestion: null,
  ...attributes,
})
const GRADES = { none: null, bronze: 11, silver: 14, gold: 17, diamond: 20 } as const
const pupil = (displayName: string, badge?: FollowUpBadge, packDeliveredAt: string | null = null): FollowUpStudent => ({
  publicId: `st-${displayName.split(" ")[0]?.toLowerCase()}`,
  displayName,
  done: badge ? { gradeOn20: GRADES[badge], badge, doneOn: "2026-10-22", packDeliveredAt } : null,
})
const followUp = (attributes: Partial<AssignmentFollowUpModel> = {}): AssignmentFollowUpModel => ({
  classroomPublicId: "cls1",
  classroomName: "3e 1",
  assignmentPublicId: "asg1",
  exercisePublicId: "exo1",
  exerciseTitle: "Calculer avec Thalès",
  materialShortname: "Maths",
  questionCount: 4,
  dueOn: "2026-10-26",
  assignedOn: "2026-10-20",
  isOverdue: false,
  canRemind: true,
  comprehension: reading(),
  weakestQuestions: [],
  remediation: null,
  filter: "pending",
  pendingCount: 1,
  students: [pupil("Zoé Aka")],
  ...attributes,
})
const page = { role: "teacher" as const, path: "/classrooms/cls1/assignments/asg1" }
const show = (attributes: Partial<AssignmentFollowUpModel> = {}) => render(<Show followUp={followUp(attributes)} />, page)
const sentence = (root: ParentNode) => one(root, "#comprehension_next_step").textContent?.replace(`${t(".next_step.label")} · `, "")

describe("l'en-tête", () => {
  it("la flèche vers la classe, le titre entier, « 3e 1 · Maths · 4 questions · à rendre lun. 26 oct. », « Voir l'exercice »", async () => {
    const root = await show()
    expect(one(root, "nav[aria-label=Retour] a#inner_back").getAttribute("href")).toBe("/classrooms/cls1")
    expect(one(root, "h1").textContent).toBe("Calculer avec Thalès")
    expect(one(root, "#inner_subtitle").textContent).toBe("3e 1 · Maths · 4 questions · à rendre lun. 26 oct.")
    expect(root.textContent).toContain("Assigné le 20 oct.")
    expect(one(root, "a[href='/exercises/exo1']").textContent).toBe("Voir l'exercice")
  })

  it("une question au singulier ; sans échéance, « sans date limite »", async () => {
    const root = await show({ questionCount: 1, dueOn: null })
    expect(one(root, "#inner_subtitle").textContent).toBe("3e 1 · Maths · 1 question · sans date limite")
  })
})

describe("« Où en est la classe »", () => {
  it("faits + pas encore faits = élèves, une barre, une phrase, la relance de ceux qui restent", async () => {
    const root = await show()
    const section = one(root, "section#follow_up_progress")
    expect(texts(section, "dd")).toEqual(["3", "1", "4"])
    expect(texts(section, "dt")).toEqual(["faits", "pas encore fait", "élèves"])
    expect(one(section, "[role=progressbar]").getAttribute("aria-valuenow")).toBe("3")
    expect(sentence(section)).toBe("1 élève n'a pas encore rendu ce devoir. Parmi les 3 copies : 1 en Or, 1 en Bronze.")
    expect(one(section, "form[action='/classrooms/cls1/assignments/asg1/reminder'] #comprehension_remind").textContent).toBe(
      "Relancer l'élève sur WhatsApp",
    )
  })

  it("en retard : la phrase nomme la date ; la classe à l'Argent n'est pas félicitée tant qu'il manque des copies", async () => {
    const comprehension = reading({ done: 6, present: 9, readable: true, category: "acquired", badgeCounts: { ...none, gold: 6 } })
    const root = await show({ isOverdue: true, pendingCount: 3, comprehension })
    expect(sentence(root)).toBe("3 élèves n'ont pas rendu ce devoir, échu depuis le lun. 26 oct. Parmi les 6 copies : 6 en Or.")
    expect(one(root, "#comprehension_remind").textContent).toBe("Relancer les 3 sur WhatsApp")
  })

  it("tous l'ont fait : ni relance ni « pas encore », les médailles puis le geste", async () => {
    const comprehension = reading({ done: 4, badgeCounts: { ...none, silver: 4 } })
    const root = await show({ canRemind: false, pendingCount: 0, filter: "done", students: [pupil("Awa Koné", "silver")], comprehension })
    expect(root.querySelector("#comprehension_remind")).toBeNull()
    expect(sentence(root)).toBe(`Parmi les 4 copies : 4 en Argent. ${t(".next_step.look_at_each")}`)
  })

  it("personne dans la classe : l'état vide, ni liste ni relance", async () => {
    const root = await show({
      canRemind: false,
      pendingCount: 0,
      students: [],
      comprehension: reading({ done: 0, present: 0, badgeCounts: none }),
    })
    expect(root.textContent).toContain(t(".empty.title"))
    expect(root.querySelector("#comprehension_frame, #comprehension_remind, dl")).toBeNull()
  })
})

describe("le prochain geste", () => {
  const few = { none: 1, bronze: 3, silver: 0, gold: 0, diamond: 0 }
  it.each<[string, Partial<FollowUpComprehension>, string | null]>([
    ["personne ne l'a fait", { done: 0, present: 25 }, null],
    ["la relance est déjà dite par la page", { done: 3, present: 25 }, null],
    [
      "classe trop petite",
      { done: 4, present: 4 },
      "Tous les élèves l'ont fait. La classe est trop petite pour comparer les médailles : regardez chaque élève.",
    ],
    [
      "en difficulté, une question ressort",
      { category: "struggling", weakestQuestion: 3 },
      "4 élèves n'ont pas encore l'Argent. Reprenez la question 3 en classe, puis relancez-les.",
    ],
    [
      "en difficulté, sans tentative",
      { category: "struggling" },
      "4 élèves n'ont pas encore l'Argent. Reprenez la notion en classe, puis relancez-les.",
    ],
    [
      "fragile, une question ressort",
      { present: 9, category: "fragile", weakestQuestion: 2 },
      "La plupart des élèves en sont au Bronze : reprenez en classe la question 2, puis avancez.",
    ],
    [
      "fragile, sans tentative",
      { present: 9, category: "fragile" },
      "La plupart des élèves en sont au Bronze : reprenez en classe les questions les moins réussies, puis avancez.",
    ],
    [
      "deux élèves en baisse",
      { category: "acquired", trendCounts: { decline: 2 } },
      "La classe a atteint l'Argent ou mieux. 2 élèves sont en baisse : consultez leurs fiches.",
    ],
    [
      "un élève en baisse",
      { category: "acquired", trendCounts: { decline: 1 } },
      "La classe a atteint l'Argent ou mieux. Un élève est en baisse : consultez sa fiche.",
    ],
    ["acquis", { category: "acquired" }, "La classe a atteint l'Argent ou mieux : vous pouvez avancer."],
  ])("%s", (_, attributes, text) => {
    const read = { ...reading({ done: 6, present: 6, badgeCounts: few }), ...attributes }
    expect(nextStepText({ ...read, readable: read.done >= 5 })).toBe(text)
  })

  it("les médailles en une phrase, la plus haute d'abord ; rien sans médaille", () => {
    expect([medalSummary({ ...none, none: 1, bronze: 3, gold: 2 }), medalSummary(none)]).toEqual(["2 en Or, 3 en Bronze", ""])
  })
})

describe("« Questions les moins réussies »", () => {
  const questions = [3, 1, 4, 2].map((number, rank) => ({ number, content: `Question en $x^${number}$`, correct: rank, answered: 4 }))

  it("dans l'ordre reçu, « 0/4 » « justes », trois puis « Voir plus (1) » ; les formules gardent leurs repères", async () => {
    const root = await mount(<Show followUp={followUp({ weakestQuestions: questions })} />, page)
    const section = one(root, "section#comprehension_questions")
    expect(texts(section, "li > span[aria-hidden]")).toEqual(["3", "1", "4", "2"])
    expect(texts(section, "li > span:last-child")).toEqual(["0/4justes", "1/4justes", "2/4justes", "3/4justes"])
    expect(one(section, "li:first-child").textContent).toContain("Question 3 · ")
    const hidden = () => section.querySelectorAll("li[hidden]").length
    expect([hidden(), one(section, "button").textContent]).toEqual([1, "Voir plus (1)"])
    await press(one(section, "button"))
    expect([hidden(), section.querySelector("button")]).toEqual([0, null])
  })

  it("le gras de l'énoncé est écrit, le HTML échappé ; personne n'a répondu : pas de liste", async () => {
    const root = await show({ weakestQuestions: [{ number: 1, content: "**Calcule** <b>AM</b>", correct: 0, answered: 1 }] })
    const text = one(root, "#comprehension_questions li > span:nth-child(2) > span:last-child")
    expect(text.innerHTML).toBe("<b>Calcule</b> &lt;b&gt;AM&lt;/b&gt;")
    expect((await show()).querySelector("#comprehension_questions")).toBeNull()
  })
})

describe("« Élèves »", () => {
  const four = ["Awa Koné", "Bakary Yao", "Clé Bamba", "Zoé Aka"]

  it("les filtres qui ont quelqu'un, chiffrés ; « Pas encore faits » d'abord", async () => {
    const root = await show()
    const chips = [...root.querySelectorAll("#comprehension_frame nav a")]
    expect(chips.map((chip) => [chip.textContent, chip.getAttribute("href"), chip.getAttribute("aria-current")])).toEqual([
      ["Pas encore faits 1", "/classrooms/cls1/assignments/asg1?filter=pending", "true"],
      ["Faits 3", "/classrooms/cls1/assignments/asg1?filter=done", null],
      ["Or 1", "/classrooms/cls1/assignments/asg1?filter=gold", null],
      ["Bronze 1", "/classrooms/cls1/assignments/asg1?filter=bronze", null],
    ])
  })

  it("pas encore fait : chaque nom mène à sa fiche ; « En retard » seulement l'échéance passée ; trois puis « Voir plus (1) »", async () => {
    const students = four.map((name) => pupil(name))
    const root = await mount(<Show followUp={followUp({ students, pendingCount: 4 })} />, page)
    const list = one(root, "#comprehension_students")
    expect([...list.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toEqual(
      ["awa", "bakary", "clé", "zoé"].map((name) => `/classrooms/cls1/students/st-${name}`),
    )
    expect(one(list, "li:first-child").textContent).toBe("AKAwa KonéPas encore fait")
    expect(list.querySelectorAll("li[hidden]")).toHaveLength(1)
    await press(one(list, "button"))
    expect([list.querySelectorAll("li[hidden]").length, one(list, "[role=status]").textContent]).toEqual([0, "1 ligne de plus affichée."])
    const late = await show({ students, pendingCount: 4, isOverdue: true })
    expect(texts(late, "#comprehension_students .ui-badge")).toEqual(Array(4).fill(t(".student.late")))
  })

  it("faits : « Fait le 22 oct. » puis la note et la médaille ; « À refaire » seul, sans note ni trophée", async () => {
    const root = await show({ filter: "done", students: [pupil("Awa Koné", "gold"), pupil("Bakary Yao", "none")] })
    const [gold, redo] = [...root.querySelectorAll("#comprehension_students li")]
    expect([gold?.textContent, redo?.textContent]).toEqual([
      "AKAwa KonéFait le 22 oct.17/20OrMédaille Or",
      "BYBakary YaoFait le 22 oct.À refaire",
    ])
    expect([gold?.querySelectorAll("svg.text-gold").length, redo?.querySelector("svg")]).toEqual([1, null])
    expect(one(root, "#comprehension_students").textContent).not.toMatch(/%|moyenne/i)
  })

  it("le corrigé reçu avant la copie se dit sur cette ligne seulement", async () => {
    const students = [pupil("Awa Koné", "gold", "2026-10-21T08:30:00Z"), pupil("Bakary Yao", "gold")]
    const root = await show({ filter: "done", students })
    const mark = one(root, "[data-pack-mark]")
    expect([mark.textContent, mark.closest("li")?.textContent?.includes("Awa")]).toEqual(["Corrigé reçu avant", true])
    expect(mark.getAttribute("aria-label")).toMatch(/^Corrigé reçu sur le téléphone le 21 oct\..*, avant cette copie$/)
    expect(mark.getAttribute("title")).toBe(mark.getAttribute("aria-label"))
  })
})

describe("« Remédiation à faire en classe »", () => {
  const question = (attributes: Partial<RemediationQuestion>): RemediationQuestion => ({
    kindName: "choice",
    content: "Calcule AM.",
    explanation: "On applique **Thalès**.",
    numericTolerance: null,
    answers: [
      { content: "4 cm", correct: true, matchContent: null },
      { content: "5 cm", correct: false, matchContent: null },
    ],
    ...attributes,
  })
  const remediation = (attributes: Partial<RemediationModel> = {}): RemediationModel => ({
    exerciseTitle: "Reprendre Thalès",
    targets: [3, 1],
    essentialName: "Le théorème de Thalès",
    gapCount: 2,
    present: 4,
    pitfall: "Confondre **AM** et <i>MB</i>.",
    questions: [question({})],
    ...attributes,
  })
  const read = async (attributes?: Partial<RemediationModel>) =>
    one(await show({ remediation: remediation(attributes) }), "section#class_remediation")

  it("l'exercice, pourquoi, l'erreur fréquente, puis la bonne réponse et l'explication ; aucun bouton, lien ni formulaire", async () => {
    const section = await read()
    expect(one(section, "h3").textContent).toBe("Reprendre Thalès")
    expect(section.textContent).toContain(
      "Même fiche que le devoir, pour reprendre les questions 3 et 1, les moins réussies : 2 sur 4 ont la lacune « Le théorème de Thalès ».",
    )
    expect(texts(section, ".ui-badge")).toEqual(["1 question", "Corrigé détaillé"])
    expect(one(section, "p.text-warning").innerHTML).toBe("Erreur fréquente : <span>Confondre <b>AM</b> et &lt;i&gt;MB&lt;/i&gt;.</span>")
    expect(one(section, ".bg-success-soft").textContent).toBe("Bonne réponse4 cm")
    expect(one(section, ".bg-info-soft p").innerHTML).toBe("On applique <b>Thalès</b>.")
    expect(section.querySelector("a, button, form")).toBeNull()
  })

  it("une seule question à reprendre se dit au singulier ; sans erreur fréquente ni explication, rien n'en parle", async () => {
    const section = await read({ targets: [2], pitfall: " ", questions: [question({ explanation: null })] })
    expect(section.textContent).toContain("reprendre la question 2, la moins réussie")
    expect(section.querySelector(".text-warning, p.whitespace-pre-line:not(.mt-1)")).toBeNull()
  })

  it("chaque type a sa correction : plusieurs réponses, la solution, ou l'explication seule", async () => {
    const answers = ["un", "deux"].map((content) => ({ content, correct: true, matchContent: null }))
    const section = await read({
      questions: [
        question({ kindName: "select", answers }),
        question({ kindName: "ordering", answers }),
        question({ kindName: "written" }),
      ],
    })
    const [several, ordered, written] = [...section.querySelectorAll("li.border-t")]
    expect(several?.querySelector(".bg-success-soft")?.textContent).toBe("Bonnes réponsesun · deux")
    expect(texts(ordered as Element, ".bg-success-soft ol li")).toEqual(["un", "deux"])
    expect([written?.querySelector(".bg-success-soft"), written?.querySelector(".bg-info-soft")?.textContent]).toEqual([
      null,
      "On applique Thalès.",
    ])
  })

  it("deux questions, puis « Voir plus (1) »", async () => {
    const model = remediation({ questions: [question({}), question({}), question({})] })
    const root = await mount(<Show followUp={followUp({ remediation: model })} />, page)
    const section = one(root, "#class_remediation")
    expect([section.querySelectorAll("ol > li[hidden]").length, one(section, "button").textContent]).toEqual([1, "Voir plus (1)"])
    await press(one(section, "button"))
    expect(section.querySelectorAll("ol > li[hidden]")).toHaveLength(0)
  })
})
