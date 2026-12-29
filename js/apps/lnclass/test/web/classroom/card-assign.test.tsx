// @vitest-environment happy-dom
import { act } from "react"
import { expect, it, vi } from "vitest"
import assignments from "#i18n/generated/classroom/assignments.ts"
import { scope } from "#i18n/index.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { CardAssign } from "#web/screens/classroom/assignments/card-assign.tsx"
import { CardPick } from "#web/screens/classroom/assignments/card-pick.tsx"
import { Toggle, type ToggleProps } from "#web/screens/classroom/assignments/toggle.tsx"
import { mount, one, render, texts } from "../communication/support.tsx"

const t = scope(assignments, "classroom.assignments")
const teacher = { role: "teacher" as const, path: "/classrooms/cls1/courses/thales/feuilles/sujet-1" }
const card = { classroomPublicId: "cls1", classroomName: "3e 1", exerciseId: "exo1", title: "Exercice méiose" }
const toggle: ToggleProps = {
  classroomPublicId: "cls1",
  assignableType: "Exercise",
  assignableKey: "exo1",
  assignableName: "Exercice méiose",
  assignmentPublicId: null,
}
const DAYS = "/classrooms/cls1/assignments/new?assignable_key=exo1"

it("la date est écrite sous « Assigner » avant l'appui ; un appui envoie la carte, sans confirmation", async () => {
  const root = await render(<CardAssign {...card} nextOn="2026-10-12" />, teacher)
  const form = one(root, "#assignment_cls1_Exercise_exo1 form[action='/classrooms/cls1/assignments']")
  const button = one(form, "button.ps-xcard-up")
  expect([button.getAttribute("aria-label"), one(button, "small").textContent]).toEqual([
    "Assigner « Exercice méiose » à 3e 1",
    "pour lun. 12 oct.",
  ])
})

it("assignée, la pilule pleine porte la date gardée et son retrait ; hors classe, elle nomme la classe", async () => {
  const assigned = { ...card, assignmentId: "asg1", dueOn: "2026-10-15" }
  const root = await render(<CardAssign {...assigned} nextOn="2026-10-12" />, teacher)
  expect(one(root, ".ps-xcard-up--on[role=status]").textContent).toBe("Assigné pour jeu. 15 oct.")
  expect(one(root, "form[action='/assignments/asg1/archive'] button").getAttribute("aria-label")).toBe(
    "Retirer « Exercice méiose » de 3e 1",
  )
  const outside = await render(<CardAssign {...assigned} showClassroom />, teacher)
  expect(one(outside, "[role=status]").textContent).toBe("Assigné à 3e 1 pour jeu. 15 oct.")
})

it("sans jours de séance, ou sans date : un lien vers la fenêtre des jours, jamais une pilule sans sa date", async () => {
  for (const props of [{ needsSessionDays: true, nextOn: "2026-10-12" }, { nextOn: null }]) {
    const root = await render(<CardAssign {...card} {...props} />, teacher)
    expect(one(root, "a.ps-xcard-up").getAttribute("href")).toBe(`${DAYS}&card=1`)
    expect(one(root, "small").textContent).toBe(t(".card_assign.choose_days"))
  }
})

it("après l'envoi : « Assigné à la 3e 1 · pour lun. 12 oct. », avec « Annuler »", async () => {
  const message = "Assigné à la 3e 1 · pour lun. 12 oct."
  vi.stubGlobal("fetch", async () =>
    Response.json({
      flash: { kind: "notice", message, action: { label: t(".create.undo"), method: "patch", href: "/assignments/asg1/archive" } },
    }),
  )
  const page = (
    <>
      <CardAssign {...card} nextOn="2026-10-12" />
      <Toasts flash={[]} />
    </>
  )
  const root = await mount(page, teacher)
  await act(async () => one(root, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
  expect(document.body.textContent).toContain(message)
  expect(document.body.textContent).toContain(t(".create.undo"))
})

it("hors classe, plusieurs classes : la liste, chacune avec sa date ou « choisir les jours »", async () => {
  const classrooms = [
    { publicId: "cls1", name: "3e 1", needsSessionDays: false, nextSessionOn: "2026-10-12" },
    { publicId: "cls2", name: "3e 2", needsSessionDays: true, nextSessionOn: null },
  ]
  const root = await render(<CardPick exerciseId="exo1" title="Exercice méiose" classrooms={classrooms} />, teacher)
  expect(one(root, "details#pick_exo1 summary").getAttribute("aria-label")).toBe("Assigner « Exercice méiose » : choisir la classe")
  expect(texts(root, "li")).toEqual(["3e 1pour lun. 12 oct.", "3e 2choisir les jours"])
  expect(one(root, "li a").getAttribute("href")).toBe("/classrooms/cls2/assignments/new?assignable_key=exo1&card=1")
})

it("la bascule : assigner, retirer, et la fenêtre des jours qui garde la forme de la ligne", async () => {
  const names = async (props: Partial<ToggleProps>) => {
    const root = await render(<Toggle {...toggle} {...props} />, teacher)
    const [control] = root.querySelectorAll<HTMLElement>("button, a")
    return [control?.getAttribute("aria-label"), control?.getAttribute("href") ?? control?.closest("form")?.getAttribute("action")]
  }
  expect(await names({})).toEqual(["Assigner « Exercice méiose » à la classe", "/classrooms/cls1/assignments"])
  expect(await names({ assignmentPublicId: "asg1" })).toEqual(["Retirer « Exercice méiose » de la classe", "/assignments/asg1/archive"])
  expect(await names({ classroomName: "3e 1", compact: true, needsSessionDays: true })).toEqual([
    "Assigner « Exercice méiose » à 3e 1",
    `${DAYS}&compact=1`,
  ])
  const sheet = await render(<Toggle {...toggle} classroomName="3e 1" sheet primary />, teacher)
  expect(one(sheet, "button.ps-btn--primary").textContent).toBe("Assigner à 3e 1")
})
