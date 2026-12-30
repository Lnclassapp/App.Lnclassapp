// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { act } from "react"
import { afterEach, expect, it, vi } from "vitest"
import type { CopyModel, CopyQuestion } from "#contracts/assessment/exercise-sessions.ts"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { ExerciseSessionShow } from "#web/screens/assessment/exercise-sessions/show.tsx"
import { Solution, type SolutionQuestion } from "#web/screens/assessment/exercises/solution.tsx"
import { mount, one, press, render, stubApi, texts } from "../communication/support.tsx"

// La figure a ses propres tests ; ici, sa place dans le sujet.
vi.mock("#web/components/figure.tsx", () => ({
  Figure: ({ description, frame }: { description: string; frame: string }) => <figure data-frame={frame}>{description}</figure>,
}))

const t = scope(messages, "assessment.exercise_sessions.show")
const tk = scope(messages, "assessment.exercise_sessions.kinds")
const KEY = "lnclass:copy:copie1"
/** Le fichier d'icônes ne porte que les noms écrits en entier dans les écrans. */
const SPRITE = readFileSync("public/icons/outline.svg", "utf8")
const COPY = "POST /api/sessions/copie1/copy"

const question = (number: number, kind: CopyQuestion["kind"], content: string, more: Partial<CopyQuestion> = {}): CopyQuestion => ({
  number,
  kind,
  content,
  answers: [],
  items: [],
  prompts: [],
  image: null,
  unit: null,
  starter: null,
  blanks: 1,
  expectedCount: null,
  counted: true,
  hasHint: false,
  hint: null,
  ...more,
})
const answers = (...contents: string[]) => contents.map((content, index) => ({ index, content, blank: 0 }))
const items = (...contents: string[]) => contents.map((content, index) => ({ index, content }))
const choice = (number: number, more: Partial<CopyQuestion> = {}) =>
  question(number, "choice", `Combien font ${number} + 1 ?`, { answers: answers("juste", "faux"), expectedCount: 1, ...more })
const model = (questions: CopyQuestion[], more: Partial<CopyModel> = {}): CopyModel => ({
  sessionPublicId: "copie1",
  exercisePublicId: "exo1",
  exerciseTitle: "Méiose",
  statement: "Étudie la méiose.",
  statementBlocks: [],
  figure: null,
  questions,
  ...more,
})
const page = { path: "/sessions/copie1" }
const sheet = (questions: CopyQuestion[], more?: Partial<CopyModel>) => render(<ExerciseSessionShow {...model(questions, more)} />, page)
const live = (questions: CopyQuestion[]) => mount(<ExerciseSessionShow {...model(questions)} />, page)
const flat = (values: string[]) => values.map((value) => value.replace(/\s+/g, " ").trim())
const field = (number: number, name: string) => `[name='copy[answers][${number}]${name}']`
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    input.value = value
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

it("la feuille : le sujet ouvert, le compteur, les questions numérotées, un seul bouton, ni barème ni correction", async () => {
  const root = await sheet([choice(1), choice(2)])
  expect(texts(root, "h1.exam-title")).toEqual(["Méiose"])
  expect(texts(root, "#exam-header span")).toEqual([t(".exam_kind"), t(".exam_brand")])
  expect(texts(root, "#exam-instructions")).toEqual([t(".questions", { count: 2 })])
  expect(texts(root, "#copy-counter[aria-live=polite]")).toEqual([t(".counter", { answered: 0, total: 2 })])
  expect(one(root, "details#copy-statement[open]").textContent).toContain("Étudie la méiose.")
  one(root, "a[href='#copy-statement']")
  one(root, "a[href='/exercises/exo1']")
  expect(root.querySelectorAll("#copy-form ol > li[id^=question-]")).toHaveLength(2)
  expect(flat(texts(root, "#question-1 legend"))).toEqual([`${t(".question", { number: 1 })}Combien font 1 + 1 ?`])
  expect(flat(texts(root, "#question-1 label"))).toEqual(["Ajuste", "Bfaux"])
  expect(texts(root, "#copy-form > div > button[type=submit]")).toEqual([t(".submit")])
  expect(root.querySelector("[checked], [data-correct], #copy-errors, #copy-statement-blocks, #copy-statement-figure")).toBeNull()
  expect(root.textContent).not.toMatch(/barème|\d points?\b/)
})

it("la figure citée par le sujet s'affiche dans le sujet", async () => {
  const figure = { kind: "geometry", params: {}, controls: [], description: "Un triangle" } as const
  const root = await sheet([choice(1)], { figure })
  expect(texts(root, "#copy-statement #copy-statement-figure figure[data-frame=app]")).toEqual(["Un triangle"])
})

it("plusieurs propositions à cocher : des cases et leur nombre ; une image de question, à ses dimensions", async () => {
  const image = { publicId: "img1", alt: "Une cellule", width: 640, height: 480 }
  const root = await sheet([choice(1, { answers: answers("a", "b", "c"), expectedCount: 2, image })])
  expect(root.querySelectorAll(`[data-expected-count='2'] input[type=checkbox]${field(1, "[display_order][]")}`)).toHaveLength(3)
  expect(texts(root, "[data-hint]")).toEqual(["Coche 2 propositions."])
  one(root, "#question-1 img[src='/images/questions/img1'][alt='Une cellule'][width='640'][height='480']")
})

it("CA-18, CA-19 — la liste remplace le trou, sa ponctuation collée ; sans trou, elle est sous la question en pleine largeur", async () => {
  const root = await sheet([
    question(1, "select", "Les points A, M et B doivent être ___.", { answers: answers("parallèles", "alignés", "proportionnelles") }),
    question(2, "select", "On cherche une longueur.", { answers: answers("Thalès", "Pythagore") }),
  ])
  const menu = one(root, `#question-1 [data-gap].whitespace-nowrap select${field(1, "[display_order][]")}`)
  expect(menu.getAttribute("aria-label")).toBe("Les points A, M et B doivent être blanc.")
  expect([...menu.querySelectorAll("option")].map((option) => option.getAttribute("value"))).toEqual(["", "0", "1", "2"])
  expect(texts(menu, "option")).toEqual([tk(".select.choose"), "parallèles", "alignés", "proportionnelles"])
  expect(menu.parentElement?.lastChild?.textContent).toBe(".")
  expect(root.querySelector("option[selected]:not([value=''])")).toBeNull()
  expect(one(root, "#question-1 legend").textContent).toContain(tk(".select.legend"))
  expect(one(root, "#question-2 legend").textContent).toContain("On cherche une longueur.")
  one(root, "#question-2 select.w-full")
})

it("une proposition en formule se lit à côté du menu, qui propose sa lettre", async () => {
  const root = await sheet([
    question(1, "select", "___ et ___", {
      blanks: 2,
      answers: [
        { index: 0, content: "$e^{7}$", blank: 0 },
        { index: 1, content: "$\\ln 7$", blank: 1 },
        { index: 2, content: "$7$", blank: 0 },
      ],
    }),
  ])
  const options = (blank: number) => [...one(root, field(1, `[blanks][${blank}]`)).querySelectorAll("option")]
  expect([0, 1].map((blank) => options(blank).map((option) => [option.getAttribute("value"), option.textContent]))).toEqual([
    [
      ["", tk(".select.choose")],
      ["0", "A"],
      ["2", "B"],
    ],
    [
      ["", tk(".select.choose")],
      ["1", "A"],
    ],
  ])
  expect(texts(root, "[data-select-propositions] > p")).toEqual([1, 2].map((index) => tk(".select.blank_propositions", { index })))
  expect(flat(texts(root, "[data-option-value]"))).toEqual(["A$e^{7}$", "B$7$", "A$\\ln 7$"])
})

it("CA-20 — l'unité suit le champ et le décrit ; une phrase à cases nomme chaque case avec son unité", async () => {
  const root = await sheet([
    question(1, "numeric", "Calcule AM.", { unit: "cm" }),
    question(2, "numeric", "AN = ___ et MN = ___", { unit: "cm", blanks: 2 }),
    question(3, "numeric", "Calcule x.", { unit: " " }),
  ])
  const described =
    one(root, `input${field(1, "[response_text]")}[inputmode=decimal]`)
      .getAttribute("aria-describedby")
      ?.split(" ") ?? []
  expect(described).toEqual(["q1-numeric-hint", "q1-numeric-unit"])
  expect(one(root, "#q1-numeric-unit").textContent).toBe("cm")
  expect([0, 1].map((at) => one(root, field(2, `[blanks][${at}]`)).getAttribute("aria-label"))).toEqual(
    [1, 2].map((index) => t(".blank_label_unit", { index, number: 2, unit: "cm" })),
  )
  expect(one(root, "#question-2 legend").textContent).toContain(tk(".fill_blank.legend"))
  expect(root.querySelector("#q3-numeric-unit")).toBeNull()
})

it("CA-21, CA-24 — la rédigée : une zone vide, son exemple, 2 000 caractères ; le cahier : aucun champ ; ni l'une ni l'autre ne compte", async () => {
  const uncounted = { counted: false }
  const root = await sheet([
    question(1, "written", "Le point est-il sur la droite ?", { ...uncounted, starter: "Non, car…" }),
    question(2, "notebook", "Trace la construction.", uncounted),
    choice(3),
  ])
  const area = one<HTMLTextAreaElement>(root, `textarea${field(1, "[response_text]")}[maxlength='2000'][rows='6'][placeholder='Non, car…']`)
  expect(area.textContent).toBe("")
  expect(one(root, "#q1-counter").textContent).toMatch(/^0 \/ 2.000$/)
  expect(one(root, "#question-2").textContent).toContain(tk(".notebook.to_do"))
  expect(root.querySelector("#question-2 :is(input, select, textarea)")).toBeNull()
  expect(texts(root, "#copy-counter")).toEqual([t(".counter", { answered: 0, total: 1 })])
  expect([...root.querySelectorAll("[data-counted]")].map((node) => node.closest("li")?.id)).toEqual(["question-3"])
})

it("un texte à trous : un champ dans la phrase, nommé par elle ; plusieurs cases, nommées par leur rang", async () => {
  const root = await sheet([
    question(1, "fill_blank", "Le côté opposé est l'___."),
    question(2, "fill_blank", "___ puis ___", { blanks: 2 }),
  ])
  expect(one(root, `input${field(1, "[response_text]")}[maxlength='200']`).getAttribute("aria-label")).toBe("Le côté opposé est l'blanc.")
  expect([0, 1].map((at) => one(root, field(2, `[blanks][${at}]`)).getAttribute("aria-label"))).toEqual(
    [1, 2].map((index) => t(".blank_label", { index, number: 2 })),
  )
})

const BLOCKS = [
  { type: "paragraph", text: "<script>alert(1)</script> **gras**" },
  { type: "box", label: "<img src=x onerror=alert(2)>", paragraphs: ["<b>x</b>"], tone: "remember" },
  { type: "table", caption: "<i>c</i>", headers: ["<u>h</u>"], rows: [["<script>z</script>"]] },
]
const blocks = (given: unknown[]) => sheet([choice(1)], { statementBlocks: given })

it("I9 — le sujet en blocs : paragraphe, encadré et tableau, tout texte échappé", async () => {
  const slot = one(await blocks(BLOCKS), "#copy-statement-blocks")
  expect(slot.querySelector("script, img, u, i, [data-statement-block] b")).toBeNull()
  for (const shown of [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(2)>",
    "<b>x</b>",
    "<i>c</i>",
    "<u>h</u>",
    "<script>z</script>",
  ])
    expect(slot.textContent).toContain(shown)
  expect(texts(slot, "b")).toEqual(["gras"])
  one(slot, "[data-statement-block=table][tabindex='0'][aria-label='<i>c</i>'] caption")
})

it("un tableau sans légende n'a pas de caption et se nomme « Sujet »", async () => {
  const root = await blocks([{ type: "table", headers: ["a", "b"], rows: [["1", "2"]] }])
  one(root, `[data-statement-block=table][aria-label='${t(".statement")}']`)
  expect([root.querySelector("caption"), texts(root, "th[scope=col]"), texts(root, "td")]).toEqual([null, ["a", "b"], ["1", "2"]])
})

it("I9 — un type inconnu n'est pas rendu, ne plante pas et laisse une trace sans le texte", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  const root = await blocks([
    { type: `iframe${"x".repeat(100)}`, text: "intrus" },
    "texte",
    null,
    { type: "paragraph", text: "Une lentille." },
  ])
  expect(texts(root, "#copy-statement-blocks p")).toEqual(["Une lentille."])
  expect(root.textContent).not.toContain("intrus")
  const log = warn.mock.calls.flat().join("\n")
  expect(log.match(/bloc ignoré/g)).toHaveLength(3)
  expect(log).toContain(`iframe${"x".repeat(34)}"`)
  expect(log).not.toContain("x".repeat(35))
  expect(log).not.toMatch(/intrus|texte/)
})

it("I9 — au plus dix blocs ; le ton d'un encadré : connu, absent ou invalide", async () => {
  const many = await blocks(Array.from({ length: 11 }, (_, index) => ({ type: "paragraph", text: `P${index + 1}` })))
  expect(texts(many, "#copy-statement-blocks p").slice(-2)).toEqual(["P9", "P10"])
  const box = { type: "box", label: "L", paragraphs: ["t"] }
  const root = await blocks([{ ...box, tone: "remember" }, box, { ...box, tone: 'x" onclick="y' }, { ...box, tone: "toString" }])
  const tones = [...root.querySelectorAll("[data-statement-block=box]")].map(
    (node) => /border-(brand|success|team)/.exec(node.className)?.[1],
  )
  expect(tones).toEqual(["success", "brand", "brand", "brand"])
})

const DRAFT = JSON.stringify({ "copy[answers][1][display_order][]": ["1"], "copy[answers][2][display_order][]": [] })
it("chaque réponse met à jour le compteur et le brouillon du navigateur", async () => {
  const root = await live([choice(1), choice(2)])
  await press(one(root, "#q1-answer_1"))
  expect(texts(root, "#copy-counter")).toEqual([t(".counter", { answered: 1, total: 2 })])
  expect(localStorage.getItem(KEY)).toBe(DRAFT)
})

it("la page rechargée retrouve le brouillon ; une question vide se confirme ; l'envoi désigne les questions par leur numéro", async () => {
  const calls = stubApi({ [COPY]: { body: { redirect: "/sessions/copie1/result" } } })
  const answer = globalThis.fetch
  const bodies: unknown[] = []
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    bodies.push(JSON.parse(String(init.body)))
    return answer(url, init)
  })
  localStorage.setItem(KEY, DRAFT)
  const root = await live([choice(1), choice(2)])
  expect(texts(root, "#copy-counter")).toEqual([t(".counter", { answered: 1, total: 2 })])
  expect(one<HTMLInputElement>(root, "#q1-answer_1").checked).toBe(true)

  const dialog = one<HTMLDialogElement>(root, "dialog#copy-confirm")
  await press(one(root, "#copy-form > div > button[type=submit]"))
  expect(calls).toEqual([])
  expect(dialog.open).toBe(true)
  expect(texts(dialog, "#copy-missing")).toEqual([t(".missing", { count: 1 })])
  await press(one(dialog, "button[type=submit]"))
  expect(calls).toEqual([COPY])
  expect(bodies).toEqual([{ answers: { 1: { display_order: ["1"] }, 2: { display_order: [] } } }])
  // CA-20 : le brouillon est effacé une fois la copie rendue.
  expect(localStorage.getItem(KEY)).toBeNull()
})

it("copie refusée après la confirmation : la fenêtre se referme, le message mène à la question, les réponses restent", async () => {
  stubApi({ [COPY]: { status: 422, body: { errors: { 1: ["n'est pas une réponse"] } } } })
  const root = await live([choice(1), choice(2)])
  await press(one(root, "#q1-answer_0"))
  await press(one(root, "#copy-form > div > button[type=submit]"))
  await press(one(root, "dialog#copy-confirm button[type=submit]"))
  expect(one<HTMLDialogElement>(root, "dialog#copy-confirm").open).toBe(false)
  expect(texts(root, "#copy-errors[role=alert] a[href='#question-1']")).toEqual(["Question 1 : n'est pas une réponse"])
  one(root, "#question-1 fieldset[aria-invalid=true][aria-describedby=question-1-error]")
  expect(one<HTMLInputElement>(root, "#q1-answer_0").checked).toBe(true)
  expect(localStorage.getItem(KEY)).not.toBeNull()
  // Comme en Rails, l'élève revient à la première question vide.
  expect(document.activeElement?.id).toBe("q2-answer_0")
})

it("réseau coupé : la copie et son brouillon restent, l'élève peut renvoyer ; envoyée, le message d'échec s'en va", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("réseau coupé")
  })
  const root = await mount(
    <>
      <ExerciseSessionShow {...model([choice(1)])} />
      <Toasts flash={[]} />
    </>,
    page,
  )
  await press(one(root, "#q1-answer_0"))
  await press(one(root, "#copy-form > div > button[type=submit]"))
  expect(localStorage.getItem(KEY)).not.toBeNull()
  expect(one<HTMLButtonElement>(root, "#copy-form > div > button[type=submit]").disabled).toBe(false)
  expect(one(root, "[role=alert]").textContent).toContain(t(".offline"))

  stubApi({ [COPY]: { body: { redirect: "/sessions/copie1/result" } } })
  await press(one(root, "#copy-form > div > button[type=submit]"))
  expect(root.querySelector("[role=alert]")).toBeNull()
})

it.each<[string, () => Response]>([
  ["une page HTML, comme la connexion de Rails", () => new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } })],
  ["un JSON qui n'est pas le nôtre", () => Response.json({ status: "ok" })],
])("200 sans « copie rendue » de notre serveur (%s) : le brouillon reste, l'élève est prévenu et peut renvoyer", async (_title, reply) => {
  vi.stubGlobal("fetch", async () => reply())
  const root = await mount(
    <>
      <ExerciseSessionShow {...model([choice(1)])} />
      <Toasts flash={[]} />
    </>,
    page,
  )
  await press(one(root, "#q1-answer_0"))
  await press(one(root, "#copy-form > div > button[type=submit]"))
  expect(localStorage.getItem(KEY)).not.toBeNull()
  expect(one(root, "[role=alert]").textContent).toContain(t(".offline"))
  expect(one<HTMLInputElement>(root, "#q1-answer_0").checked).toBe(true)

  stubApi({ [COPY]: { body: { redirect: "/sessions/copie1/result" } } })
  await press(one(root, "#copy-form > div > button[type=submit]"))
  expect(localStorage.getItem(KEY)).toBeNull()
  expect(root.querySelector("[role=alert]")).toBeNull()
})

it("deux appuis coup sur coup sur « Vérifier ma copie » : un seul envoi", async () => {
  const calls = stubApi({ [COPY]: { body: { redirect: "/sessions/copie1/result" } } })
  const root = await live([choice(1)])
  await press(one(root, "#q1-answer_0"))
  const submit = one(root, "#copy-form > div > button[type=submit]")
  // Dans le même geste : le bouton n'a pas encore eu le temps de se griser.
  await act(async () => {
    submit.click()
    submit.click()
  })
  expect(calls).toEqual([COPY])
})

it("« Continuer ma copie » referme la fenêtre, ne rend rien et ramène à la première question vide", async () => {
  const calls = stubApi({})
  const root = await live([choice(1), choice(2)])
  await press(one(root, "#q1-answer_0"))
  await press(one(root, "#copy-form > div > button[type=submit]"))
  const keep = [...root.querySelectorAll<HTMLElement>("dialog#copy-confirm button")].find((b) => b.textContent === t(".keep_going"))
  await press(keep ?? document.body)
  expect([one<HTMLDialogElement>(root, "dialog#copy-confirm").open, calls]).toEqual([false, []])
  expect(document.activeElement?.id).toBe("q2-answer_0")
})

it("un nombre : « ± » change le signe ; illisible, le message s'écrit sous le champ et rien ne part", async () => {
  const calls = stubApi({ [COPY]: { body: { redirect: "/sessions/copie1/result" } } })
  const root = await live([question(1, "numeric", "Calcule.")])
  const input = one<HTMLInputElement>(root, "#q1-response_text")
  await type(input, "2")
  await press(one(root, `button[aria-label='${tk(".numeric.sign")}']`))
  expect(input.value).toBe("-2")
  expect(texts(root, "#copy-counter")).toEqual([t(".counter", { answered: 1, total: 1 })])

  await type(input, "deux")
  expect(texts(root, "#copy-counter")).toEqual([t(".counter", { answered: 0, total: 1 })])
  await press(one(root, "#copy-form > div > button[type=submit]"))
  expect(calls).toEqual([])
  expect(one(root, "#q1-numeric-error:not([hidden])").textContent).toBe(tk(".numeric.invalid"))
  expect([input.getAttribute("aria-invalid"), document.activeElement]).toEqual(["true", input])
})

it("remettre dans l'ordre : les flèches déplacent l'étape, l'annoncent et changent l'envoi ; l'ordre de départ est déjà une réponse", async () => {
  const root = await live([question(1, "ordering", "Range.", { items: items("Séparer", "Décomposer", "Calculer") })])
  const lists = () => [...root.querySelectorAll<HTMLSelectElement>(field(1, "[display_order][]"))].map(({ value }) => value)
  expect([lists(), texts(root, "#copy-counter")]).toEqual([["0", "1", "2"], [t(".counter", { answered: 1, total: 1 })]])
  one(root, "li[data-index='0'] button[data-direction=up][disabled]")
  for (const use of root.querySelectorAll("#question-1 use")) expect(SPRITE).toContain(`id="${use.getAttribute("href")?.split("#")[1]}"`)
  await press(one(root, "li[data-index='1'] button[data-direction=up]"))
  expect(lists()).toEqual(["1", "0", "2"])
  expect(texts(root, "#question-1 [role=status]")).toEqual([tk(".ordering.moved", { n: 1 })])
  // La flèche « Monter » est au bout : le focus passe à l'autre.
  expect(document.activeElement?.getAttribute("data-direction")).toBe("down")
  expect(localStorage.getItem(KEY)).toContain('["1","0","2"]')
})

it("relier : à gauche puis à droite, la paire porte le même numéro ; relier tout répond à la question, délier la vide", async () => {
  const root = await live([question(1, "matching", "Relie.", { prompts: ["√9", "√16"], items: items("4", "3") })])
  const button = (side: string, at: number) => root.querySelectorAll<HTMLElement>(`button[data-side=${side}]`)[at] ?? document.body
  const lists = () => [...root.querySelectorAll<HTMLSelectElement>(field(1, "[display_order][]"))].map(({ value }) => value)
  for (const [left, right] of [
    [0, 1],
    [1, 0],
  ] as const) {
    await press(button("left", left))
    await press(button("right", right))
  }
  expect(lists()).toEqual(["1", "0"])
  expect(texts(root, "[data-side=right] [data-pair]")).toEqual(["2", "1"])
  expect(texts(root, "[data-linked]")).toEqual(["3", "4"].map((x) => tk(".matching.linked", { x })))
  expect(texts(root, "#copy-counter")).toEqual([t(".counter", { answered: 1, total: 1 })])
  await press(button("left", 0))
  expect([lists(), texts(root, "#copy-counter")]).toEqual([["", "0"], [t(".counter", { answered: 0, total: 1 })]])
})

it("l'indice : son bouton l'ouvre dans sa question sans toucher à la copie ; déjà ouvert, son texte est là", async () => {
  const calls = stubApi({ "POST /api/exercise_sessions/copie1/hints": { body: { hint: "Pense au rapport." } } })
  const root = await live([choice(1, { hasHint: true }), choice(2, { hasHint: true, hint: "Déjà ouvert." }), choice(3)])
  expect(root.textContent).toContain(t(".hint_notice"))
  expect(texts(root, "[id^=hint_]")).toEqual([t(".hint_text", { text: "Déjà ouvert." })])
  await press(one(root, "#q1-answer_0"))
  const open = [...root.querySelectorAll<HTMLElement>("button")].filter((button) => button.textContent === t(".hint_button"))
  expect(open).toHaveLength(1)
  for (const button of open) await press(button)
  expect(calls).toEqual(["POST /api/exercise_sessions/copie1/hints"])
  expect(texts(root, "#hint_1")).toEqual([t(".hint_text", { text: "Pense au rapport." })])
  expect(one<HTMLInputElement>(root, "#q1-answer_0").checked).toBe(true)
})

it.each<[string, SolutionQuestion, string]>([
  ["un texte à trous : toutes les réponses admises", { kind: "fill_blank", answers: [{ content: "a" }, { content: "b" }] }, "a ou b"],
  [
    "un nombre et sa marge, à la virgule",
    { kind: "numeric", answers: [{ content: "4,8" }], numericTolerance: "0.25" },
    "4,8 (à 0,25 près)",
  ],
  ["un nombre sans marge", { kind: "numeric", answers: [{ content: "4,8" }], numericTolerance: "0.0" }, "4,8"],
  ["un ordre", { kind: "ordering", answers: [{ content: "un" }, { content: "deux" }] }, "undeux"],
  ["des paires", { kind: "matching", answers: [{ content: "√9", matchContent: "3" }] }, "√9 → 3"],
])("la solution pour qui a le droit de la voir : %s", async (_title, asked, shown) => {
  const root = await render(<Solution question={asked} />)
  expect(flat([texts(root, "p, ol, ul").slice(1).join("")])).toEqual([shown])
})
