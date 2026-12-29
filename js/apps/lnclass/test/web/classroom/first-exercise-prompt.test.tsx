// @vitest-environment happy-dom
import { act } from "react"
import { beforeEach, expect, it, vi } from "vitest"
import { FirstExercisePrompt, untilAlone } from "#web/components/first-exercise-prompt.tsx"
import type { FrameProps } from "#web/components/frame.tsx"
import { one } from "../communication/support.tsx"
import { mountFor, renderFor } from "./student-support.tsx"

/** Le cadre a son propre routeur : ici, ce que la fenêtre lui demande et ce qu'il lui répond. */
const frame = vi.hoisted((): { props: FrameProps | null } => ({ props: null }))
vi.mock("#web/components/frame.tsx", () => ({
  Frame: (props: FrameProps) => {
    frame.props = props
    return <dialog id="student_first_exercise_modal" open />
  },
}))
beforeEach(() => {
  frame.props = null
  sessionStorage.clear()
})
const settled = (page: ParentNode) => one(page, "#student_first_exercise_prompt").hasAttribute("data-settled")

it("la page d'abord : la fenêtre n'est lue qu'une fois la page vivante", async () => {
  expect((await renderFor(<FirstExercisePrompt />)).querySelector("dialog")).toBeNull()
  const page = await mountFor(<FirstExercisePrompt />)
  expect([frame.props?.src, settled(page)]).toEqual(["/students/first-exercise", false])
})

it("fermée, elle se tait pour la visite", async () => {
  const page = await mountFor(<FirstExercisePrompt />)
  await act(async () => {
    one(page, "dialog").dispatchEvent(new Event("close"))
    frame.props?.onClose()
  })
  expect(page.querySelector("dialog")).toBeNull()
  frame.props = null
  expect(settled(await mountFor(<FirstExercisePrompt />))).toBe(true)
  expect(frame.props).toBeNull()
})

it("rien à proposer ou un échec : aucune fenêtre, et la visite suivante la redemande", async () => {
  const page = await mountFor(<FirstExercisePrompt />)
  await act(async () => frame.props?.onMissing?.(404))
  expect([page.querySelector("dialog"), settled(page)]).toEqual([null, true])
  expect(sessionStorage).toHaveLength(0)
})

it("une autre fenêtre attend qu'elle ait parlé, puis qu'elle soit fermée", async () => {
  const page = await mountFor(<FirstExercisePrompt />)
  const alone = vi.fn()
  const waiting = untilAlone("student_school_qr_dialog", () => false).then(alone)
  await act(async () => frame.props?.onLoad?.("/students/first-exercise"))
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(alone).not.toHaveBeenCalled()
  const dialog = one<HTMLDialogElement>(page, "dialog")
  dialog.removeAttribute("open")
  dialog.dispatchEvent(new Event("close"))
  await waiting
  expect(alone).toHaveBeenCalledOnce()
})
