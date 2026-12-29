// @vitest-environment happy-dom
import { act } from "react"
import { expect, it, vi } from "vitest"
import type { ExerciseTextModel } from "#contracts/teams/exercises.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { flashToast } from "#web/lib/toasts.ts"
import { CourseDeletion } from "#web/screens/teams/courses/deletion.tsx"
import { EditExerciseText } from "#web/screens/teams/exercises/edit-text.tsx"
import { mount, one, press, stubApi, texts } from "../communication/support.tsx"

it("« Tout publier » montre le résultat, puis ce qui reste en brouillon", async () => {
  const page = await mount(<Toasts flash={[]} />)
  await act(async () => flashToast({ kind: "notice", message: "Tout est publié", also: [{ kind: "warning", message: "Un reste" }] }))
  expect(texts(page, "#toasts > div").map((text) => /Tout est publié|Un reste/.exec(text)?.[0])).toEqual(["Tout est publié", "Un reste"])
  one(page, "#toasts svg.text-warning")
})

it("suppression refusée à l'envoi : la fenêtre passe au refus, sans bouton d'envoi", async () => {
  stubApi({ "DELETE /api/teams/courses/suites": { status: 422, body: { refused: true, flash: { kind: "alert", message: "Refusé" } } } })
  const page = await mount(<CourseDeletion slug="suites" name="Les suites" refused={false} />)
  await press(one(page, "#delete-course-suites-form button[type=submit]"))
  await vi.waitFor(() => expect(page.querySelector("#delete-course-suites-form")).toBeNull())
  one(page, "a[href='/teams/courses/suites/edit']")
})

it("texte refusé : l'erreur se lit en tête de la question, la saisie reste, la structure est celle relue", async () => {
  const question = (key: string) => ({ key, type: "text", content: `Énoncé ${key}`, explanation: "", hint: "", answers: [] })
  const exercise = (...keys: string[]): ExerciseTextModel => ({
    publicId: "Ab12",
    status: "draft",
    title: "Défi",
    statement: "",
    hint: "",
    questions: keys.map(question),
  })
  const errors = { "questions.1": ["L'énoncé est obligatoire."] }
  stubApi({ "PATCH /api/teams/exercises/Ab12/texte": { status: 422, body: { errors, exercise: exercise("q1", "q2") } } })
  const page = await mount(<EditExerciseText {...exercise("q1")} />)
  one<HTMLInputElement>(page, "#exercise_text_title").value = "Saisi"
  await press(one(page, "button[form=exercise-text-form]"))
  await vi.waitFor(() => expect(texts(page, "fieldset [role=alert]")).toEqual(["L'énoncé est obligatoire."]))
  expect(one<HTMLInputElement>(page, "#exercise_text_title").value).toBe("Saisi")
  expect(page.querySelectorAll("fieldset")).toHaveLength(2)
})
