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
  /** Suit la redirection de sa réponse : montrée sur la page d'arrivée. Les autres partent avec leur page. */
  carried?: boolean
}

let items: readonly ToastItem[] = []
let count = 0
const listeners = new Set<() => void>()

function set(next: readonly ToastItem[]): void {
  items = next
  for (const listener of listeners) listener()
}

/** Ajoute une notification sous les autres, comme `turbo_stream_toast` ; rend de quoi la fermer. */
export function toast(message: string, options: Omit<ToastItem, "id" | "message" | "type"> & { type?: ToastType } = {}): string {
  count += 1
  const id = `toast-${count}`
  set([...items, { ...options, id, message, type: options.type ?? "info" }])
  return id
}

export function flashToast({ kind, message, title, action, also = [] }: Flash, carried = false): void {
  toast(message, { type: toastTypeFor(kind), title: title ?? null, action: action ?? null, carried })
  for (const next of also) toast(next.message, { type: toastTypeFor(next.kind), carried })
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Le message gardé pour cette arrivée (`holdFlash`). */
    flash?: string
  }
}
const held = new Map<string, Flash>()

/** Garde le message d'une redirection : préparée au survol d'un lien, elle ne dit rien avant le clic. Rend sa clé. */
export function holdFlash(flash: Flash): string {
  count += 1
  const key = `${Date.now()}-${count}`
  held.set(key, flash)
  return key
}
/** La redirection est suivie : son message se montre, une seule fois (ni au retour en arrière, ni au rechargement). */
export function showHeldFlash(key: string | undefined, carried: boolean): void {
  const flash = key === undefined ? undefined : held.get(key)
  if (key === undefined || !flash) return
  held.delete(key)
  flashToast(flash, carried)
}

export const dismissToast = (id: string): void => set(items.filter((item) => item.id !== id))

/** La personne change de page : sans cela, une erreur la suivrait partout jusqu'à sa croix. */
export const leaveToasts = (): void => set(items.filter((item) => item.carried))
/** La page d'arrivée est là : ses notifications partiront avec elle. */
export function settleToasts(): void {
  if (items.some((item) => item.carried)) set(items.map((item) => ({ ...item, carried: false })))
}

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
