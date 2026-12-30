import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { AnswerKeyExercise, AnswerKeyModel, AnswerKeyQuestion } from "#contracts/teams/answer-keys.ts"
import type { QuestionTextModel } from "#contracts/teams/exercises.ts"
import { FormContext } from "#web/lib/forms.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import {
  ContentStatusBadge,
  ContentStatusMenu,
  ContentStatusPanel,
  ContentTransitionItems,
} from "#web/screens/catalog/content-status-helper.ts"
import { AnswerKey } from "#web/screens/teams/answer-keys/show.tsx"
import { CourseDeletion } from "#web/screens/teams/courses/deletion.tsx"
import { EditCourse } from "#web/screens/teams/courses/edit.tsx"
import { NewCourse } from "#web/screens/teams/courses/new.tsx"
import { EditNotionText } from "#web/screens/teams/essentials/edit-text.tsx"
import { EditExerciseText } from "#web/screens/teams/exercises/edit-text.tsx"
import { TextCorrectionField } from "#web/screens/teams/text-correction-helper.ts"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const render = (screen: ReactNode): string =>
  renderToStaticMarkup(<ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/courses" }}>{screen}</ShellContext>)
const textOf = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
/** Les balises d'un nom donné, avec leurs attributs. */
const tags = (html: string, name: string): string[] => html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? []
const tagWith = (html: string, name: string, attribute: string): string => {
  const found = tags(html, name).find((tag) => tag.includes(attribute))
  if (!found) throw new Error(`<${name} … ${attribute}> absent`)
  return found
}

describe("le statut d'un contenu", () => {
  it("le badge nomme chaque statut ; un statut inconnu est une erreur", () => {
    const badges = ["draft", "published", "archived"].map((status) => textOf(render(<ContentStatusBadge status={status} />)).trim())
    expect(badges).toEqual(["Brouillon — visible uniquement par l'équipe", "Publié", "Archivé"])
    expect(() => render(<ContentStatusBadge status="deleted" />)).toThrow(RangeError)
  })

  it("le panneau ne montre que le statut ; le menu ne propose que le changement permis", () => {
    const panel = render(<ContentStatusPanel type="course" contentKey="genetique" status="draft" />)
    expect(panel).toContain('id="content_status_course_genetique"')
    expect(panel).not.toMatch(/<(form|button|a)\b/)

    const items = (type: "course" | "essential" | "exercise", contentKey: string, status: string) => {
      const html = render(<ContentTransitionItems type={type} contentKey={contentKey} status={status} />)
      expect(html).toContain(`id="content_transitions_${type}_${contentKey}"`)
      return [...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(([, href]) => `${href} ${textOf(html).trim()}`)
    }
    expect(items("course", "genetique", "draft")).toEqual(["/teams/courses/genetique/publish Publier"])
    expect(items("course", "genetique", "published")).toEqual(["/teams/courses/genetique/archive Archiver"])
    expect(items("essential", "mitose", "archived")).toEqual([expect.stringContaining("/teams/essentials/mitose/publish")])
    expect(items("exercise", "Ab12", "published")).toEqual(["/teams/exercises/Ab12/archive Archiver"])
  })

  it("le menu d'une notion ouvre aussi son texte", () => {
    const html = render(<ContentStatusMenu type="essential" contentKey="mitose" status="published" label="Actions" />)
    expect(html).toContain('href="/teams/essentials/mitose/texte"')
    expect(html).toContain('id="content_status_essential_mitose"')
  })
})

const options = {
  levels: [
    { slug: "2nde", name: "2nde" },
    { slug: "tle", name: "Tle" },
  ],
  seriesGroups: [{ level: "Tle", series: [{ slug: "d", name: "D" }] }],
  materials: [{ slug: "svt", name: "SVT" }],
}

describe("la fiche d'une leçon", () => {
  it("nouvelle : un brouillon, les séries sous leur niveau, les longueurs permises ; aucun choix de statut", () => {
    const html = render(<NewCourse options={options} />)
    expect(textOf(html)).toContain("Brouillon — visible uniquement par l'équipe")
    expect(tagWith(html, "input", 'name="course[name]"')).toMatch(/maxLength="200"/i)
    expect(tagWith(html, "input", 'name="course[subtitle]"')).toMatch(/maxLength="150"/i)
    expect(html).toMatch(/<optgroup label="Tle"><option value="d">D<\/option><\/optgroup>/)
    expect(tagWith(html, "input", 'name="course[content]"')).toContain('type="hidden"')
    expect(tags(html, "select")).toHaveLength(3)
    expect(html).not.toContain("course[status]")
    expect(tagWith(html, "form", 'id="course-form"')).toContain('action="/teams/courses"')
  })

  it("à modifier : chaque valeur enregistrée, et le lien vers l'import", () => {
    const values = {
      name: "Génétique",
      subtitle: "Du gène",
      level_slug: "tle",
      series_slug: "d",
      material_slug: "svt",
      content: "<div>ADN</div>",
    }
    const html = render(<EditCourse slug="genetique" status="published" values={values} options={options} />)
    expect(tagWith(html, "input", 'name="course[name]"')).toContain('value="Génétique"')
    expect(tagWith(html, "input", 'name="course[content]"')).toContain('value="&lt;div&gt;ADN&lt;/div&gt;"')
    expect(tags(html, "option").filter((tag) => tag.includes("selected"))).toEqual([
      expect.stringContaining('value="tle"'),
      expect.stringContaining('value="d"'),
      expect.stringContaining('value="svt"'),
    ])
    expect(tagWith(html, "form", 'id="course-form"')).toContain('action="/teams/courses/genetique"')
    expect(html).toContain('href="/teams/imports/new?kind=course_tree"')
    expect(textOf(html)).toContain("Publié")
  })

  it("à supprimer : la confirmation, ou le refus avec « Modifier » et sans aucun envoi", () => {
    const open = render(<CourseDeletion slug="suites" name="Les suites" refused={false} />)
    expect(tagWith(open, "form", 'id="delete-course-suites-form"')).toContain('action="/teams/courses/suites"')
    expect(tagWith(open, "a", 'id="back-to-course"')).toContain('href="/courses/suites"')
    expect(textOf(open)).toContain("Les suites")

    const refused = render(<CourseDeletion slug="suites" name="Les suites" refused />)
    expect(refused).not.toContain("delete-course-suites-form")
    expect(refused).toContain('href="/teams/courses/suites/edit"')
    expect(textOf(refused)).not.toBe(textOf(open))
  })
})

describe("les fenêtres « Modifier le texte »", () => {
  it("une notion : chaque bloc rempli, chaque étape numérotée", () => {
    const html = render(
      <EditNotionText
        slug="mitose"
        status="published"
        name="La mitose"
        remember="Retiens."
        methodSteps={["Étape A", "Étape B"]}
        exampleStatement="Énoncé"
        exampleSteps={["Pas A"]}
        pitfall="Piège."
      />,
    )
    expect(tagWith(html, "input", 'id="notion_text_name"')).toContain('value="La mitose"')
    const names = tags(html, "textarea").map((tag) => /name="notion_text([^"]+)"/.exec(tag)?.[1])
    expect(names).toEqual([
      "[remember]",
      "[method_steps][0]",
      "[method_steps][1]",
      "[example_statement]",
      "[example_steps][0]",
      "[pitfall]",
    ])
    for (const text of ["Retiens.", "Étape B", "Énoncé", "Pas A", "Piège."]) expect(html).toContain(`>${text}</textarea>`)
    expect(html).toContain('id="notion_text_method_1"')
    expect(html).toContain('id="notion_text_example.steps_0"')
  })

  const answer = (key: string, given: Partial<QuestionTextModel["answers"][number]> = {}) => ({
    key,
    content: `Texte ${key}`,
    matchContent: null,
    correct: false,
    blank: 0,
    ...given,
  })
  const question = (key: string, type: string, answers: QuestionTextModel["answers"]): QuestionTextModel => ({
    key,
    type,
    content: "Énoncé",
    explanation: "",
    hint: "",
    answers,
  })

  it("un exercice : le contrôle de la bonne réponse suit le type de la question", () => {
    const html = render(
      <EditExerciseText
        publicId="Ab12"
        status="draft"
        title="Défi"
        statement="Sujet."
        hint=""
        questions={[
          question("q1", "single_choice", [answer("a1"), answer("a2", { correct: true })]),
          question("q2", "select", [answer("b1", { correct: true }), answer("b2", { blank: 1 })]),
          question("q3", "multiple_correct_2", [answer("c1", { correct: true })]),
          question("q4", "matching", [answer("d1", { matchContent: "France" })]),
        ]}
      />,
    )
    const controls = tags(html, "input").filter((tag) => /type="(radio|checkbox)"/.test(tag))
    expect(
      controls.map((tag) => [
        /name="exercise_text\[questions\]([^"]+)"/.exec(tag)?.[1],
        /value="([^"]+)"/.exec(tag)?.[1],
        tag.includes("checked"),
      ]),
    ).toEqual([
      ["[q1][key]", "a1", false],
      ["[q1][key]", "a2", true],
      ["[q2][keys][0]", "b1", true],
      ["[q2][keys][1]", "b2", false],
      ["[q3][answers][c1][correct]", "1", true],
    ])
    // Une case décochée part quand même.
    expect(tagWith(html, "input", "[q3][answers][c1][correct]")).toContain('value="0"')
    expect(tagWith(html, "input", "[q4][answers][d1][match_content]")).toContain('value="France"')
    expect(html).not.toContain("[q1][answers][a1][match_content]")
    expect(tagWith(html, "form", 'id="exercise-text-form"')).toContain('action="/teams/exercises/Ab12/texte"')
  })

  it("un champ refusé garde sa valeur et dit pourquoi", () => {
    const form = {
      scope: null,
      values: {},
      pending: false,
      accepted: false,
      offline: false,
      errors: { "method[0]": ["Ce champ est obligatoire."] },
    }
    const html = renderToStaticMarkup(
      <FormContext value={form}>
        <TextCorrectionField id="etape" name="etape" label="Étape" value="Un" errorKey="method[0]" />
      </FormContext>,
    )
    expect(tagWith(html, "textarea", 'id="etape"')).toMatch(/aria-invalid="true" aria-describedby="etape_error"/)
    expect(html).toContain(">Un</textarea>")
    expect(html).toMatch(/<p id="etape_error"[^>]*>Ce champ est obligatoire\.<\/p>/)
  })
})

describe("le corrigé d'une leçon", () => {
  const right = (content: string, given: Partial<AnswerKeyQuestion["blanks"][number][number]> = {}) => ({
    content,
    matchContent: null,
    correct: true,
    ...given,
  })
  const question = (given: Partial<AnswerKeyQuestion>): AnswerKeyQuestion => ({
    position: 1,
    content: "Combien ?",
    kind: "choice",
    unit: null,
    tolerance: null,
    explanation: null,
    hint: null,
    blanks: [],
    ...given,
  })
  const exercise = (publicId: string, given: Partial<AnswerKeyExercise> = {}): AnswerKeyExercise => ({
    publicId,
    title: `Titre ${publicId}`,
    essentialName: "Simplifier",
    statement: null,
    statementBlocks: [],
    figure: null,
    questions: [],
    ...given,
  })
  const show = (exercises: AnswerKeyModel["exercises"]) =>
    render(<AnswerKey courseSlug="racines" courseName="Racines" status="draft" questionsCount={1} exercises={exercises} />)
  const only = (given: Partial<AnswerKeyQuestion>) => show([exercise("un", { questions: [question(given)] })])

  it("les notions puis la leçon entière, numérotée ; bonne réponse et correction, sans aucun point", () => {
    const blanks = [[right("Un"), right("Deux", { correct: false })]]
    const html = show([
      exercise("un", { statement: "Sujet.", questions: [question({ explanation: "Rédigée.", blanks })] }),
      exercise("deux", { essentialName: null }),
      exercise("trois", { essentialName: null }),
    ])
    const text = textOf(html)
    expect(html.match(/id="exercise-title-\w+"/g)).toEqual(["un", "deux", "trois"].map((id) => `id="exercise-title-${id}"`))
    expect(text).toMatch(/problème 1 .*problème 2 /)
    expect(text).toContain("3 exercices · 1 question")
    expect(text).toMatch(/Bonne réponse Un .*Deux .*Correction Rédigée\./)
    expect(text.match(/Bonne réponse/g)).toHaveLength(1)
    expect(html).toContain('href="/courses/racines"')
    expect(text).not.toMatch(/\bpoints?\b|\bnoté/i)
  })

  it("une valeur par case avec son unité, l'indice à la fin ; une seule case se lit « Valeur attendue »", () => {
    const two = textOf(
      only({ kind: "numeric", unit: "cm", tolerance: "0,5", hint: "Pense au coefficient.", blanks: [[right("3")], [right("4,5")]] }),
    )
    expect(two).toMatch(/Case 1 de la question 1 .*3 cm .*Case 2 de la question 1 .*4,5 cm .*à 0,5 près .*Indice : Pense au coefficient\./)
    expect(two).not.toContain("Valeur attendue")

    const one = textOf(only({ kind: "numeric", blanks: [[right("7")]] }))
    expect(one).toContain("Valeur attendue : 7")
    expect(one).not.toMatch(/Case|Indice|près/)
  })

  it("une rédaction montre son corrigé type une seule fois ; une paire, ses deux côtés", () => {
    const written = textOf(only({ kind: "written", explanation: "Modèle." }))
    expect(written).toContain("Corrigé type Modèle.")
    expect(written).not.toContain("Correction")
    expect(textOf(only({ kind: "matching", blanks: [[right("Paris", { matchContent: "France" })]] }))).toContain("Paris → France")
  })

  it("une leçon sans exercice le dit", () => {
    expect(textOf(show([]))).toContain("Cette fiche de cours n'a pas encore d'exercice.")
  })
})
