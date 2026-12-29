import { useLayoutEffect, useRef, useState } from "react"
import { useInputSignal } from "./use-input-signal.ts"

/** pairs : rang à gauche → indice d'affichage à droite ; active : l'élément de gauche qui attend le sien. */
export type MatchingState = { readonly pairs: ReadonlyMap<number, number>; readonly active: number | null }

/** Les paires des listes : une par élément de gauche, vide s'il n'est pas relié. */
export const pairsFrom = (values: readonly string[], rights: readonly number[]): Map<number, number> =>
  new Map(values.flatMap((value, left) => (value !== "" && rights.includes(Number(value)) ? [[left, Number(value)] as const] : [])))

const without = (pairs: ReadonlyMap<number, number>, isGone: (left: number, right: number) => boolean) =>
  new Map([...pairs].filter(([left, right]) => !isGone(left, right)))

/** Toucher un élément déjà relié le délie ; sinon il attend sa droite. */
export function pickLeft({ pairs, active }: MatchingState, left: number): MatchingState {
  if (pairs.has(left)) return { pairs: without(pairs, (other) => other === left), active: null }
  return { pairs, active: active === left ? null : left }
}

/** Une droite déjà prise quitte son ancienne paire. */
export function pickRight({ pairs, active }: MatchingState, right: number): MatchingState {
  const free = without(pairs, (_, other) => other === right)
  return { pairs: active === null ? free : free.set(active, right), active: null }
}

/** Relier : toucher un élément à gauche, puis un à droite. */
export function useMatching(rights: readonly number[], initial: readonly string[]) {
  const root = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<MatchingState>(() => ({ pairs: pairsFrom(initial, rights), active: null }))
  useInputSignal(root, state)

  // biome-ignore lint/correctness/useExhaustiveDependencies: une fois, à l'arrivée du JavaScript : les paires choisies avant lui dans les listes
  useLayoutEffect(() => {
    const lists = [...(root.current?.querySelectorAll("select") ?? [])]
    const pairs = pairsFrom(
      lists.map(({ value }) => value),
      rights,
    )
    if (lists.some((_, left) => pairs.get(left) !== state.pairs.get(left))) setState({ pairs, active: null })
  }, [])

  const choose = (left: number, value: string) =>
    setState(({ pairs }) => {
      const next = without(pairs, (other) => other === left)
      return { pairs: value === "" ? next : next.set(left, Number(value)), active: null }
    })
  return {
    root,
    ...state,
    leftOf: (right: number) => [...state.pairs].find(([, value]) => value === right)?.[0] ?? null,
    pickLeft: (left: number) => setState((now) => pickLeft(now, left)),
    pickRight: (right: number) => setState((now) => pickRight(now, right)),
    choose,
  }
}
