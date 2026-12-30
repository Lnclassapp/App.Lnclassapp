export type Flash = {
  kind: "notice" | "alert" | ToastType
  message: string
  title?: string | null
  /** `action:` de `turbo_stream_toast` : « Annuler », qui envoie une écriture. */
  action?: { label: string; href: string; method?: "post" | "patch" | "put" | "delete"; onSuccess?: (data: unknown) => unknown } | null
  /** D'autres notifications du même geste, montrées à la suite (« 2 exercices restent en brouillon »). */
  also?: readonly { kind: Flash["kind"]; message: string }[]
}
export type ToastType = "success" | "info" | "warning" | "error"

export const FLASH_COOKIE = "lnclass_flash"
const TYPES: Record<string, ToastType> = {
  notice: "success",
  alert: "error",
  success: "success",
  info: "info",
  warning: "warning",
  error: "error",
}

export const toastTypeFor = (kind: string): ToastType => (Object.hasOwn(TYPES, kind) ? (TYPES[kind] as ToastType) : "info")

export function isFlash(value: unknown): value is Flash {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof value.message === "string" &&
    "kind" in value &&
    typeof value.kind === "string"
  )
}

/** Le message qui survit à une redirection pendant le rendu serveur : un cookie d'une minute, lu une fois. */
export const flashCookie = (flash: Flash): string =>
  `${FLASH_COOKIE}=${encodeURIComponent(JSON.stringify(flash))}; Path=/; Max-Age=60; SameSite=Lax`
export const CLEAR_FLASH = `${FLASH_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`

export function readFlash(cookies: string | null): Flash[] {
  const raw = readCookie(cookies, FLASH_COOKIE)
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    return isFlash(value) ? [value] : []
  } catch (error) {
    console.warn("flash illisible, ignoré", error)
    return []
  }
}

export function readCookie(cookies: string | null, name: string): string | null {
  const found = cookies?.split(/;\s*/).find((pair) => pair.startsWith(`${name}=`))
  if (!found) return null
  try {
    return decodeURIComponent(found.slice(name.length + 1))
  } catch {
    return null // cookie mal encodé : comme s'il n'y en avait pas
  }
}
