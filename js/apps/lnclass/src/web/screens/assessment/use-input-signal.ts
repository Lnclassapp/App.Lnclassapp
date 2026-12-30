import { type RefObject, useEffect, useRef } from "react"

/** Un choix fait par des boutons change des listes cachées : on le dit au formulaire, qui compte les réponses et garde le brouillon. */
export function useInputSignal(root: RefObject<HTMLElement | null>, state: unknown): void {
  const told = useRef(state)
  useEffect(() => {
    if (told.current === state) return
    told.current = state
    root.current?.dispatchEvent(new Event("input", { bubbles: true }))
  }, [root, state])
}
