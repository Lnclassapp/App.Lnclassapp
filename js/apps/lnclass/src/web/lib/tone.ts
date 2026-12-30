import type { Args } from "#i18n/index.ts"
import { useShell } from "./shell-context.tsx"

type AnyTranslate = { maybe(key: string, args?: Args): string | null; dynamic(key: string, args?: Args): string }

/** `tone_t(".clé")` : « clé_student » pour un élève connecté si elle existe, sinon « clé ». L'élève est tutoyé. */
export function useTone(t: AnyTranslate): (key: string, args?: Args) => string {
  const { user } = useShell()
  return (key, args) => (user?.role === "student" && t.maybe(`${key}_student`, args)) || t.dynamic(key, args)
}
