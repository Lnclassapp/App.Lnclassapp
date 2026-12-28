import { useEffect, useRef, useState } from "react"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { readStored, store } from "#web/lib/storage.ts"
import { Frame } from "./frame.tsx"

const LATER = "lnclass:first-exercise-later"
const FRAME = "student_first_exercise_prompt"
const DIALOG = "student_first_exercise_modal"
const SETTLED = "first-exercise:settled"

/** La fenêtre « Ton premier exercice » de l'accueil : rien en cas d'échec ; fermée, elle se tait pour la visite. */
export function FirstExercisePrompt() {
  const hydrated = useHydrated()
  const [shown, setShown] = useState(true)
  const [settled, setSettled] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const silent = hydrated && readStored("session", LATER) === "1"

  useEffect(() => {
    const element = root.current
    const silence = (event: Event) => {
      if (event.target instanceof HTMLElement && event.target.id === DIALOG) store("session", LATER, "1")
    }
    element?.addEventListener("close", silence, true)
    return () => element?.removeEventListener("close", silence, true)
  }, [])
  const done = settled || silent
  useEffect(() => {
    if (done) root.current?.dispatchEvent(new CustomEvent(SETTLED))
  }, [done])

  return (
    <div ref={root} id={FRAME} data-settled={done ? "" : undefined}>
      {hydrated && shown && !silent && (
        <Frame
          src="/students/first-exercise"
          onClose={() => setShown(false)}
          onLoad={() => setSettled(true)}
          onMissing={() => {
            setSettled(true)
            setShown(false)
          }}
        />
      )}
    </div>
  )
}

/** Attend que la fenêtre du premier exercice ait parlé, puis que toute autre fenêtre soit fermée (sauf `except`). */
export async function untilAlone(except: string, gone: () => boolean): Promise<void> {
  const prompt = document.getElementById(FRAME)
  if (prompt && prompt.dataset["settled"] === undefined) {
    await new Promise((resolve) => prompt.addEventListener(SETTLED, resolve, { once: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  for (;;) {
    const other = gone() ? null : document.querySelector(`dialog[open]:not(#${except})`)
    if (!other) return
    await new Promise((resolve) => other.addEventListener("close", resolve, { once: true }))
  }
}
