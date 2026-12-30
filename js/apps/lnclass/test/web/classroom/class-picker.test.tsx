// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ClassPickerModel } from "#contracts/classroom/class-picker.ts"
import type { ConfirmClassroomChangeModel, StudentClassroomChangeModel } from "#contracts/classroom/student-classroom-changes.ts"
import type { StudentClassroomChoiceModel } from "#contracts/classroom/student-classroom-choices.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { ConfirmStudentClassroomChange } from "#web/screens/classroom/student-classroom-changes/confirm.tsx"
import { NewStudentClassroomChange } from "#web/screens/classroom/student-classroom-changes/new.tsx"
import { NewStudentClassroomChoice } from "#web/screens/classroom/student-classroom-choices/new.tsx"

vi.stubGlobal("__ASSETS_VERSION__", "test")
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

const chosen = { publicId: "sch_1", name: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" }
const levels = [
  { slug: "3eme", name: "3ème" },
  { slug: "2nde", name: "2nde" },
]
const classrooms = [
  { publicId: "clsA", name: "3e 1", full: false },
  { publicId: "clsB", name: "3e 2", full: true },
  { publicId: "clsC", name: "3e 3", full: false },
]
const start: ClassPickerModel = {
  search: { chosen, result: null, term: null },
  levels,
  levelSlug: null,
  classrooms: null,
  classroomPublicId: null,
}
const complete: ClassPickerModel = { ...start, levelSlug: "3eme", classrooms, classroomPublicId: "clsC" }
const nothing: ClassPickerModel = { ...start, search: { chosen: null, result: null, term: null }, levels: null }
const choice: StudentClassroomChoiceModel = { linkInvalid: false, joinCode: null, picker: start }
const current = { publicId: "clsA", name: "3e 1", schoolName: chosen.name }
const change: StudentClassroomChangeModel = { linkInvalid: false, current, picker: complete }
const confirmation: ConfirmClassroomChangeModel = {
  current: { name: "3e 1", levelName: "3ème", schoolName: chosen.name },
  destination: { name: "2nde C", levelName: "2nde", schoolName: "Collège Saint-Viateur" },
  otherSchool: true,
  viaLink: false,
  fields: { school_public_id: "sch_2", classroom_public_id: "clsZ" },
}

const user = { name: "Awa Koné", role: "student" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const page = (screen: ReactNode) => (
  <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/students/classroom/new" }}>{screen}</ShellContext>
)

/** Le rendu du serveur, sans JavaScript, relu comme un document. */
const served = (screen: ReactNode): Document => new DOMParser().parseFromString(renderToStaticMarkup(page(screen)), "text/html")
const textOf = (root: ParentNode, selector: string) => root.querySelector(selector)?.textContent ?? null

describe("sans JavaScript", () => {
  it("« Choisis ta classe » : trois étapes numérotées, l'établissement coché, le bouton jamais désactivé", () => {
    const html = served(<NewStudentClassroomChoice {...choice} />)
    expect(textOf(html, "h1")).toBe("Choisis ta classe")
    expect([...html.querySelectorAll("fieldset > legend:not(.sr-only)")].map((legend) => legend.textContent)).toEqual([
      "1 Ton établissement",
      "2 Ton niveau",
      "3 Ta classe",
    ])
    const school = html.querySelector<HTMLInputElement>("#school_results input[type=radio]")
    expect([school?.name, school?.value, school?.hasAttribute("checked")]).toEqual([
      "student_classroom_choice[school_public_id]",
      "sch_1",
      true,
    ])
    expect(html.querySelectorAll("#picker_levels input[name='student_classroom_choice[level_slug]']")).toHaveLength(2)
    expect(html.querySelector("#picker_classrooms")?.childNodes).toHaveLength(0)
    expect(html.querySelector("#student-classroom-choice-submit")?.hasAttribute("disabled")).toBe(false)
    expect(html.querySelector("#student-classroom-code-form, #classroom-link-invalid, [role=alert]")).toBeNull()
    // « Chercher », puis « Continuer » à l'établissement et au niveau.
    const markup = renderToStaticMarkup(page(<NewStudentClassroomChoice {...choice} />))
    expect(markup.match(/formaction="\/students\/classroom\/new" formmethod="get"/gi)).toHaveLength(3)
  })

  it("sans établissement, les trois listes sont vraiment vides", () => {
    const html = served(<NewStudentClassroomChoice {...choice} picker={nothing} />)
    for (const id of ["school_results", "picker_levels", "picker_classrooms"])
      expect(html.getElementById(id)?.childNodes, id).toHaveLength(0)
  })

  it("un code refusé revient dans son propre formulaire, son erreur dessous", () => {
    const html = served(
      <NewStudentClassroomChoice {...choice} joinCode="zzzzzz" errors={{ join_code: ["Ce code ne correspond à aucune classe."] }} />,
    )
    const code = html.querySelector<HTMLInputElement>("#student-classroom-code-form input[name='student_classroom_choice[join_code]']")
    expect([code?.getAttribute("value"), code?.getAttribute("aria-invalid")]).toEqual(["zzzzzz", "true"])
    expect(code?.getAttribute("aria-describedby")).toContain("student_classroom_choice_join_code_error")
    expect(textOf(html, "#student_classroom_choice_join_code_error")).toContain("aucune classe")
    expect(html.querySelector("#student-classroom-choice-form [name*=join_code]")).toBeNull()
  })

  it("lien mort, raison en tête, erreur sous la classe", () => {
    const errors = { base: ["Tu es déjà dans cette classe."], classroom_public_id: ["Choisis ta classe."] }
    const html = served(<NewStudentClassroomChange {...change} linkInvalid errors={errors} />)
    expect(textOf(html, "#classroom-link-invalid")).toBe("Ce lien n'est plus valable. Choisis ta nouvelle classe.")
    expect(textOf(html, "#student-classroom-change-refusal")).toBe("Tu es déjà dans cette classe.")
    expect(textOf(html, "#student_classroom_change_classroom_public_id_error")).toBe("Choisis ta classe.")
    expect(html.querySelector("#picker_classrooms input")?.getAttribute("aria-describedby")).toBe(
      "student_classroom_change_classroom_public_id_error",
    )
  })

  it("« Changer de classe » : la classe actuelle dit « Ta classe », une classe complète « Complète », toutes deux désactivées", () => {
    const html = served(<NewStudentClassroomChange {...change} />)
    expect(html.body.textContent).toContain("Tu es en 3e 1 · Lycée Moderne de Cocody.")
    const boxes = [...html.querySelectorAll("#picker_classrooms label")]
    expect(boxes.map((box) => [box.textContent, box.querySelector("input")?.hasAttribute("disabled")])).toEqual([
      ["3e 1Ta classe", true],
      ["3e 2Complète", true],
      ["3e 3", false],
    ])
    const form = html.querySelector("#student-classroom-change-form")
    expect([form?.getAttribute("action"), form?.getAttribute("method")]).toEqual(["/students/classroom/change/confirm", "get"])
  })

  it("la confirmation : quitter, rejoindre, ce qui suit, ce qui est quitté ; « Annuler » selon la voie", () => {
    const html = served(<ConfirmStudentClassroomChange {...confirmation} />)
    expect([...html.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Tu quittes", "Tu rejoins"])
    expect([...html.querySelectorAll("dd")].map((dd) => dd.textContent)).toEqual([
      "3e 13ème · Lycée Moderne de Cocody",
      "2nde CAutre établissement2nde · Collège Saint-Viateur",
    ])
    expect(html.querySelectorAll("section li")).toHaveLength(5)
    expect(html.body.textContent).toContain("Tu ne verras plus les devoirs ni les annonces de 3e 1.")
    expect([...html.querySelectorAll("form input[type=hidden]")].map((input) => input.getAttribute("name"))).toEqual([
      "school_public_id",
      "classroom_public_id",
    ])
    expect(html.querySelector("form a")?.getAttribute("href")).toBe("/students/classroom/change")

    const byLink = served(<ConfirmStudentClassroomChange {...confirmation} otherSchool={false} viaLink fields={{ link_token: "abc" }} />)
    expect(byLink.querySelectorAll("dd")[1]?.textContent).toBe("2nde C2nde · Collège Saint-Viateurpar le lien de la classe")
    expect(byLink.querySelector("form a")?.getAttribute("href")).toBe("/students")
  })
})

describe("avec JavaScript", () => {
  let root: Root
  const fetched = vi.fn()
  beforeEach(() => {
    vi.stubGlobal("fetch", fetched)
    document.body.innerHTML = "<main></main>"
    root = createRoot(document.querySelector("main") as HTMLElement)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    fetched.mockReset()
  })

  const show = (screen: ReactNode) => act(async () => root.render(page(screen)))
  const reply = (body: unknown, status = 200) => fetched.mockImplementationOnce(async () => Response.json(body, { status }))
  const click = (selector: string) => act(async () => document.querySelector<HTMLElement>(selector)?.click())
  const submit = () => document.querySelector<HTMLButtonElement>("#student-classroom-choice-submit")
  const urls = () => fetched.mock.calls.map(([url]) => url)

  it("le niveau charge ses classes ; l'envoi attend une classe cochée ; un autre niveau vide le choix", async () => {
    await show(<NewStudentClassroomChoice {...choice} />)
    expect(submit()?.disabled).toBe(true)
    reply({ classrooms })
    await click("#student_classroom_choice_level_slug_3eme")
    expect(urls()).toEqual(["/api/schools/sch_1/levels/3eme/classrooms"])
    expect([textOf(document, "#picker_classrooms .sr-only"), submit()?.disabled]).toEqual(["3 classes trouvées.", true])
    await click("#student_classroom_choice_classroom_public_id_clsc")
    expect(submit()?.disabled).toBe(false)
    reply({ classrooms: [] })
    await click("#student_classroom_choice_level_slug_2nde")
    expect(submit()?.disabled).toBe(true)
    expect(textOf(document, "#picker_classrooms")).toContain("Ta classe n'est pas encore sur Lnclass.")
  })

  it("une nouvelle recherche vide le niveau et la classe ; l'établissement trouvé charge ses niveaux", async () => {
    await show(<NewStudentClassroomChoice {...choice} picker={complete} />)
    expect(submit()?.disabled).toBe(false)
    reply({ result: { rows: [{ publicId: "sch 2", name: "Collège", drenaName: "Bouaké" }], more: false } })
    const input = document.querySelector("#school_q") as HTMLInputElement
    input.value = "college"
    await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })))
    for (const id of ["picker_levels", "picker_classrooms"]) expect(document.getElementById(id)?.childNodes, id).toHaveLength(0)
    expect(submit()?.disabled).toBe(true)

    reply({ error: "rate_limited" }, 429)
    await click("#school_results input[type=radio]")
    expect(urls().at(-1)).toBe("/api/schools/sch%202/levels")
    expect(textOf(document, "#picker_levels [role=alert]")).toContain("Réessaie dans une minute.")
    reply({ levels })
    await click("#picker_levels button")
    expect(document.querySelectorAll("#picker_levels input[type=radio]:not(:checked)")).toHaveLength(2)
  })

  it("un envoi refusé redessine la page avec le modèle du serveur, et le focus va à la raison", async () => {
    await show(<NewStudentClassroomChoice {...choice} picker={complete} />)
    const base = ["Cette classe est complète."]
    const refused = { ...choice, picker: { ...complete, classrooms: classrooms.map((row) => ({ ...row, full: true })) }, errors: { base } }
    reply(refused, 403)
    await click("#student-classroom-choice-submit")
    const [url, { body }] = fetched.mock.calls[0] ?? []
    expect([url, JSON.parse(body)]).toEqual([
      "/api/students/classroom",
      { school_q: "", school_public_id: "sch_1", level_slug: "3eme", classroom_public_id: "clsC" },
    ])
    expect(textOf(document, "#student-classroom-choice-refusal")).toBe(base[0])
    expect(document.activeElement?.id).toBe("student-classroom-choice-refusal")
    expect(submit()?.disabled).toBe(true)
  })

  it("une confirmation refusée rend « Changer de classe » avec la raison", async () => {
    await show(<ConfirmStudentClassroomChange {...confirmation} />)
    reply({ ...change, errors: { base: ["Ton changement n'a pas pu se faire. Réessaie."] } }, 409)
    await click("#student-classroom-change-confirm button[type=submit]")
    expect(JSON.parse(fetched.mock.calls[0]?.[1].body)).toEqual(confirmation.fields)
    expect(textOf(document, "h1")).toBe("Changer de classe")
    expect(textOf(document, "#student-classroom-change-refusal")).toBe("Ton changement n'a pas pu se faire. Réessaie.")
  })
})
