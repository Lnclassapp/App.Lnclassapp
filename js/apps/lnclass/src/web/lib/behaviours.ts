import { useEffect, useEffectEvent, useState } from "react"
import { pluralKey } from "#i18n/plural.ts"
import { readStored, store } from "./storage.ts"

/** Le contrôleur `dismissible` : un bandeau masqué une fois pour toutes sur ce téléphone. */
export function useDismissible(key: string): { hidden: boolean; hide(): void } {
  const [hidden, setHidden] = useState(false)
  const storageKey = `lnclass.dismissed.${key}`
  useEffect(() => setHidden(readStored("local", storageKey) === "1"), [storageKey])
  return {
    hidden,
    hide() {
      store("local", storageKey, "1")
      setHidden(true)
    },
  }
}

const REDIRECT_WINDOW = 10_000

/** Le contrôleur `hash-redirect` : une ancienne ancre mène à sa page, une fois toutes les 10 secondes au plus (pas de boucle avec « Retour »). */
export function useHashRedirect(hash: string, url: string): void {
  useEffect(() => {
    if (window.location.hash !== `#${hash}`) return
    const key = `hash-redirect:${hash}>${url}`
    const previous = Number(readStored("session", key))
    const now = Date.now()
    if (previous && now - previous < REDIRECT_WINDOW) return
    store("session", key, String(now))
    // Stockage refusé : la page reste, plutôt que de risquer une boucle.
    if (readStored("session", key) === String(now)) window.location.replace(url)
  }, [hash, url])
}

/** Le contrôleur `generation-poll` : `tick` toutes les 2 secondes tant que `active`, 45 secondes au plus. Rend vrai une fois le délai passé. */
export function usePolling(
  tick: () => unknown,
  { active, interval = 2000, timeout = 45_000 }: { active: boolean; interval?: number; timeout?: number },
): boolean {
  const [timedOut, setTimedOut] = useState(false)
  const run = useEffectEvent(() => void tick())
  useEffect(() => {
    if (!active) return
    setTimedOut(false)
    const ticker = setInterval(() => run(), interval)
    const deadline = setTimeout(() => {
      clearInterval(ticker)
      setTimedOut(true)
    }, timeout)
    return () => {
      clearInterval(ticker)
      clearTimeout(deadline)
    }
  }, [active, interval, timeout])
  return timedOut
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()

/** Le contrôleur `table-filter` : des lignes déjà là, filtrées pendant la frappe, sans accents ni majuscules. */
export function useTableFilter<T>(rows: readonly T[], textOf: (row: T) => string, status: { one: string; other: string }) {
  const [query, setQuery] = useState<string | null>(null)
  const wanted = plain(query ?? "")
  const shown = rows.filter((row) => plain(textOf(row)).includes(wanted))
  return {
    shown,
    /** À poser sur le champ de recherche. */
    input: { value: query ?? "", onChange: (event: { currentTarget: { value: string } }) => setQuery(event.currentTarget.value) },
    /** « 3 DRENA affichées », dite seulement après une frappe. */
    status:
      query === null ? "" : (pluralKey(shown.length, {}) === "one" ? status.one : status.other).replace("%{count}", String(shown.length)),
  }
}
