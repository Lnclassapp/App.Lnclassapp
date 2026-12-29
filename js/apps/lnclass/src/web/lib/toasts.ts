import { useSyncExternalStore } from "react"
import type { Method } from "./api.ts"
import { type Flash, type ToastType, toastTypeFor } from "./flash.ts"

export type ToastAction = {
  label: string
  href: string
  method?: Method
  /** Comme pour `useAction` : rendre `false` garde la page telle quelle. */
  onSuccess?: (data: unknown) => unknown
}
export type ToastItem = {
  id: string
  message: string
  type: ToastType
  title?: string | null
  persistent?: boolean
  action?: ToastAction | null
}

let items: readonly ToastItem[] = []
let count = 0
const listeners = new Set<() => void>()

function set(next: readonly ToastItem[]): void {
  items = next
  for (const listener of listeners) listener()
}

/** Ajoute une notification en tête, qui reste à l'écran d'une page à l'autre ; rend de quoi la fermer. */
export function toast(message: string, options: Omit<ToastItem, "id" | "message" | "type"> & { type?: ToastType } = {}): string {
  count += 1
  const id = `toast-${count}`
  set([{ ...options, id, message, type: options.type ?? "info" }, ...items])
  return id
}

export function flashToast({ kind, message, title, action, also = [] }: Flash): void {
  // La dernière ajoutée est en tête : les annexes d'abord, à rebours, pour finir par le message principal.
  for (const next of also.toReversed()) toast(next.message, { type: toastTypeFor(next.kind) })
  toast(message, { type: toastTypeFor(kind), title: title ?? null, action: action ?? null })
}
export const dismissToast = (id: string): void => set(items.filter((item) => item.id !== id))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const NONE: readonly ToastItem[] = []
export const useToasts = (): readonly ToastItem[] =>
  useSyncExternalStore(
    subscribe,
    () => items,
    () => NONE,
  )
