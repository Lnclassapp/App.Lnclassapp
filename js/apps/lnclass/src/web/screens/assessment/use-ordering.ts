import { useLayoutEffect, useRef, useState } from "react"
import { useInputSignal } from "./use-input-signal.ts"

/** L'ordre des listes s'il range chaque étape une fois (brouillon, copie refusée), sinon l'ordre de départ. */
export function orderFrom(values: readonly string[], steps: readonly number[]): readonly number[] {
  const order = values.filter((value) => value !== "").map(Number)
  const isPermutation =
    values.length === steps.length && new Set(order).size === steps.length && order.every((step) => steps.includes(step))
  return isPermutation ? order : steps
}

/** Null si l'étape est déjà au bout. */
export function moveStep(order: readonly number[], rank: number, delta: -1 | 1): readonly number[] | null {
  const step = order[rank]
  const other = order[rank + delta]
  if (step === undefined || other === undefined) return null
  return order.map((current, at) => (at === rank ? other : at === rank + delta ? step : current))
}

/** Remettre dans l'ordre avec « Monter » et « Descendre » : le focus suit l'étape, movedTo est sa place à annoncer. */
export function useOrdering(steps: readonly number[], initial: readonly string[]) {
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const [order, setOrder] = useState(() => orderFrom(initial, steps))
  const [moved, setMoved] = useState<{ rank: number; direction: "up" | "down" } | null>(null)
  useInputSignal(root, order)

  // biome-ignore lint/correctness/useExhaustiveDependencies: une fois, à l'arrivée du JavaScript : l'ordre choisi avant lui dans les listes
  useLayoutEffect(() => {
    const lists = [...(root.current?.querySelectorAll("select") ?? [])]
    const chosen = orderFrom(
      lists.map(({ value }) => value),
      order,
    )
    // Un ordre impossible (la même étape deux fois) laisse place à l'ordre affiché, que React croit déjà écrit.
    lists.forEach((select, rank) => {
      select.value = String(chosen[rank])
    })
    if (chosen.some((step, rank) => step !== order[rank])) setOrder(chosen)
  }, [])

  useLayoutEffect(() => {
    if (!moved) return
    const item = list.current?.children[moved.rank]
    const button = item?.querySelector<HTMLButtonElement>(`[data-direction="${moved.direction}"]`)
    // Au bout de la liste, la flèche est désactivée : le focus passe à l'autre.
    ;(button?.disabled ? item?.querySelector<HTMLButtonElement>("button:not(:disabled)") : button)?.focus()
  }, [moved])

  const move = (rank: number, direction: "up" | "down") => {
    const delta = direction === "up" ? -1 : 1
    const next = moveStep(order, rank, delta)
    if (!next) return
    setOrder(next)
    setMoved({ rank: rank + delta, direction })
  }
  return { root, list, order, move, movedTo: moved && moved.rank + 1 }
}
