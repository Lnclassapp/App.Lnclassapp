// @vitest-environment happy-dom
import { act } from "react"
import { expect, it, vi } from "vitest"
import type { NewAssignmentModel } from "#contracts/classroom/assignments.ts"
import assignments from "#i18n/generated/classroom/assignments.ts"
import sessionDays from "#i18n/generated/classroom/session_days.ts"
import { scope } from "#i18n/index.ts"
import { New } from "#web/screens/classroom/assignments/new.tsx"
import { Edit } from "#web/screens/classroom/session-days/edit.tsx"
import { nextSessionAfter } from "#web/screens/classroom/use-next-session.ts"
import { mount, one, press, render, texts } from "../communication/support.tsx"

const t = scope(assignments, "classroom.assignments.new")
const te = scope(sessionDays, "classroom.session_days.edit")
// Le lundi 5 octobre 2026.
const today = "2026-10-05"
const model: NewAssignmentModel = { classroomPublicId: "cls1", classroomName: "3e 1", exercisePublicId: "exo1", today }
const teacher = { role: "teacher" as const, path: "/classrooms/cls1" }
const day = (root: ParentNode, prefix: string, number: number) => one<HTMLInputElement>(root, `#${prefix}_${number}`)
const names = (form: HTMLElement) =>
  [...form.querySelectorAll<HTMLInputElement>("input[type=hidden]")].map(({ name, value }) => [name, value])

/** Répond 422 sous le champ des jours et garde les corps envoyés. */
function refuse(message: string) {
  const sent: { url: string; method: string | undefined; body: unknown }[] = []
  vi.stubGlobal("fetch", async (url: string, { method, body }: RequestInit = {}) => {
    sent.push({ url, method, body: JSON.parse(String(body)) })
    return Response.json({ errors: { weekdays: [message] } }, { status: 422 })
  })
  return sent
}
const submit = (root: HTMLElement) =>
  act(async () => one(root, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))

it.each([
  ["le jour même ne compte pas : le lundi suivant", [1], "2026-10-12"],
  ["le premier des jours cochés", [4, 1], "2026-10-08"],
  ["le samedi", [6], "2026-10-10"],
  ["aucun jour", [], undefined],
  ["un dimanche n'est pas un jour de séance", [0, 7], "2026-10-11"],
])("la prochaine séance — %s", (_, weekdays, date) => {
  // 7 = dimanche ne se coche pas : la fonction, comme le contrôleur Stimulus, ne filtre pas les valeurs.
  expect(nextSessionAfter(today, weekdays)?.toISOString().slice(0, 10)).toBe(date)
})

it("« Assigner » : six jours vides, « Annuler » et « Assigner », jamais « Plus tard »", async () => {
  const root = await render(<New {...model} fromCard={false} />, teacher)
  const dialog = one(root, "dialog#session-days-modal.dialog-sheet[open]")
  expect(one(dialog, "h2").textContent).toBe(t(".title", { classroom: "3e 1" }))
  expect(texts(dialog, "label [aria-hidden]")).toEqual(["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."])
  expect(texts(dialog, "label span.sr-only")).toEqual(["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"])
  expect(dialog.querySelectorAll("input[type=checkbox][checked]")).toHaveLength(0)
  expect(texts(dialog, "[data-autofocus-footer] button")).toEqual([t(".cancel"), t(".submit")])
  expect(one(dialog, "button[type=submit]").getAttribute("form")).toBe("assignment-days-form")
  expect(dialog.textContent).not.toContain("Plus tard")
  expect(names(one(dialog, "form"))).toEqual([
    ["assignment[assignable_type]", "Exercise"],
    ["assignment[assignable_key]", "exo1"],
    ["assignment[weekdays][]", ""],
  ])
  one(dialog, "p[aria-live=polite][hidden]")
})

it("ouverte depuis la carte, elle le redit au serveur ; un jour coché annonce la prochaine séance", async () => {
  const sent = refuse(t(".weekdays_blank"))
  const root = await mount(<New {...model} fromCard />, teacher)
  const line = one(root, "p[aria-live=polite]")
  await press(day(root, "assignment_weekdays", 4))
  expect([line.hidden, line.textContent]).toEqual([false, `${t(".next_session")} jeudi 8 oct.`])
  await press(day(root, "assignment_weekdays", 4))
  expect(line.hidden).toBe(true)
  await submit(root)
  expect(sent).toEqual([
    {
      url: "/api/classrooms/cls1/assignments",
      method: "POST",
      body: { assignable_type: "Exercise", assignable_key: "exo1", card: "1", weekdays: [] },
    },
  ])
})

it("sans jour coché : l'erreur sur le groupe, cachée dès qu'un jour est coché, rendue si tout est décoché", async () => {
  refuse(t(".weekdays_blank"))
  const root = await mount(<New {...model} fromCard={false} />, teacher)
  await submit(root)
  const fieldset = one(root, "fieldset#assignment_weekdays[aria-invalid=true][aria-describedby=assignment_weekdays_error]")
  const error = one(fieldset, "#assignment_weekdays_error")
  expect([error.textContent, error.hidden]).toEqual([t(".weekdays_blank"), false])
  await press(day(root, "assignment_weekdays", 1))
  expect(error.hidden).toBe(true)
  await press(day(root, "assignment_weekdays", 1))
  expect(error.hidden).toBe(false)
})

it("« Modifier les jours » : les jours connus cochés, la prochaine séance déjà dite, les dates données ne changent pas", async () => {
  const sent = refuse(te(".blank"))
  const root = await mount(<Edit classroomPublicId="cls1" classroomName="3e 1" weekdays={[1, 4]} today={today} />, teacher)
  expect([...root.querySelectorAll<HTMLInputElement>("input:checked")].map(({ value }) => value)).toEqual(["1", "4"])
  const line = one(root, "p[aria-live=polite]")
  expect([line.hidden, ...texts(line, "span")]).toEqual([false, te(".next_session"), "jeudi 8 oct."])
  expect(one(root, "#session_days_unchanged").textContent).toBe(te(".unchanged"))
  expect(one(root, "#session_days_weekdays").getAttribute("aria-describedby")).toBe("session_days_unchanged")
  await submit(root)
  expect(sent).toEqual([{ url: "/api/classrooms/cls1/session_days", method: "PATCH", body: { weekdays: ["1", "4"] } }])
  expect(one(root, "#session_days_weekdays").getAttribute("aria-describedby")).toBe("session_days_unchanged session_days_weekdays_error")
})
