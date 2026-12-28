import { createContext, useContext, useSyncExternalStore } from "react"
import { EMPTY_SHELL, type ShellModel, type ShellUser } from "./shell.ts"

export type Theme = "light" | "dark"
export type PageContext = {
  shell: ShellModel
  /** Choix de l'interrupteur, lu dans le cookie ; null : le réglage du téléphone. */
  theme: Theme | null
  /** Le chemin de la page, sans la recherche. */
  path: string
}

export const ShellContext = createContext<PageContext>({ shell: EMPTY_SHELL, theme: null, path: "" })

export const useShell = (): ShellModel => useContext(ShellContext).shell
export const useThemePreference = (): Theme | null => useContext(ShellContext).theme
export const useCurrentPath = (): string => useContext(ShellContext).path

/** La personne connectée ; une erreur si l'écran est public : il lit alors `useShell().user`. */
export function useShellUser(): ShellUser {
  const { user } = useShell()
  if (!user) throw new Error("Cet écran demande une personne connectée")
  return user
}

// Une écriture peut changer le cadre (nom, classe, établissement) : la prochaine lecture de la page le redemande.
let stale = false
export const markShellStale = (): void => {
  stale = true
}
export const takeShellStale = (): boolean => {
  const was = stale
  stale = false
  return was
}

const never = () => () => {}
/** Faux au rendu serveur et à l'hydratation, puis vrai : pour ce que Rails cache tant que le JavaScript n'est pas là. */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
