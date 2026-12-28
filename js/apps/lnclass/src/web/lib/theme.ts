import { useSyncExternalStore } from "react"
import { useThemePreference } from "./shell-context.tsx"

const ONE_YEAR = 60 * 60 * 24 * 365
const CHANGED = "theme:changed"
const system = () => window.matchMedia("(prefers-color-scheme: dark)")

function subscribe(listener: () => void): () => void {
  const media = system()
  media.addEventListener("change", listener)
  window.addEventListener(CHANGED, listener)
  return () => {
    media.removeEventListener("change", listener)
    window.removeEventListener(CHANGED, listener)
  }
}

const isDark = (): boolean => {
  const chosen = document.documentElement.dataset["theme"]
  return chosen ? chosen === "dark" : system().matches
}

/** Le mode sombre : le choix de la personne, sinon le réglage du téléphone. */
export function useDarkMode(): { dark: boolean; toggle(): void } {
  const preference = useThemePreference()
  const dark = useSyncExternalStore(subscribe, isDark, () => preference === "dark")
  return { dark, toggle: () => choose(isDark() ? "light" : "dark") }
}

/** Un cookie, relu par le serveur au prochain rendu : la page arrive dans le bon thème, sans éclair. */
function choose(theme: "light" | "dark"): void {
  document.documentElement.dataset["theme"] = theme
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme)
  const secure = window.location.protocol === "https:" ? "; Secure" : ""
  // biome-ignore lint/suspicious/noDocumentCookie: cookieStore manque aux navigateurs visés
  document.cookie = `theme=${theme}; path=/; max-age=${ONE_YEAR}; SameSite=Lax${secure}`
  window.dispatchEvent(new CustomEvent(CHANGED))
}
