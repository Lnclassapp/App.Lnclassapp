import { type FormEvent, useEffect, useRef, useState } from "react"
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"
import { currentKey, deletePack, getPack, putPack } from "./store.ts"

/** Un refus d'accès retire le paquet déjà rangé ; limite, panne ou réseau le gardent. */
const REFUSALS = [402, 403, 404]
const pathsOf = (exercisePublicId: string) => ({
  copy: `/exercises/${exercisePublicId}/offline_copy`,
  pack: `/api/exercises/${exercisePublicId}/offline_pack`,
})

async function hasPack(exercisePublicId: string): Promise<boolean> {
  try {
    const key = currentKey()
    return key !== null && (await getPack(key, exercisePublicId)) !== null
  } catch (error) {
    console.warn("exercice hors ligne : base locale illisible", error)
    return false
  }
}

/**
 * D'abord la copie hors ligne, que le programme d'arrière-plan garde au passage, puis le paquet : un paquet sans copie mènerait hors
 * ligne à une page vide. Rien ne gêne le démarrage : l'exercice se fait en ligne.
 */
async function keepPack(exercisePublicId: string): Promise<void> {
  try {
    const key = currentKey()
    if (!key) return
    const paths = pathsOf(exercisePublicId)
    const copy = await fetch(paths.copy, { credentials: "same-origin", headers: { Accept: "text/html" } })
    if (!copy.ok) return console.warn(`exercice hors ligne : copie non gardée (${copy.status})`)

    const response = await fetch(paths.pack, { credentials: "same-origin", headers: { Accept: "application/json" } })
    if (response.ok) {
      const pack = (await response.json()) as OfflinePackModel
      await putPack(key, pack)
      // Le résultat s'affichera hors ligne : le programme d'arrière-plan garde ici son code.
      await import("../assessment/offline-copies/result.tsx")
      // Les formules du corrigé se dessineront hors ligne : le programme d'arrière-plan garde ici leur code.
      if (JSON.stringify(pack).includes("$")) await import("#web/lib/math.ts")
    } else if (REFUSALS.includes(response.status)) await deletePack(key, exercisePublicId)
    else console.warn(`exercice hors ligne : paquet non rangé (${response.status})`)
  } catch (error) {
    console.warn("exercice hors ligne : paquet non rangé", error)
  }
}

/** « Faire l'exercice » : en ligne, le paquet de corrigé se range ; hors ligne, le bouton mène à la copie gardée ou se désactive. */
export function useStart(exercisePublicId: string) {
  const [isAvailable, setAvailable] = useState(true)
  const checking = useRef<Promise<boolean>>(Promise.resolve(false))

  useEffect(() => {
    let gone = false
    const show = (available: boolean) => {
      if (!gone) setAvailable(available)
    }
    /** Vrai : hors ligne, avec le paquet. */
    const check = async (): Promise<boolean> => {
      if (navigator.onLine === false) {
        const packed = await hasPack(exercisePublicId)
        show(packed)
        return packed
      }
      show(true)
      await keepPack(exercisePublicId)
      return false
    }
    const refresh = () => {
      checking.current = check()
    }
    window.addEventListener("online", refresh)
    window.addEventListener("offline", refresh)
    refresh()
    return () => {
      gone = true
      window.removeEventListener("online", refresh)
      window.removeEventListener("offline", refresh)
    }
  }, [exercisePublicId])

  /** Hors ligne seulement : attend la vérification en cours, puis mène à la copie ; sans paquet, rien ne part. */
  const go = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    if (navigator.onLine !== false) return
    event.preventDefault()
    // Une navigation ordinaire : c'est la page gardée qui répond.
    if (await checking.current) window.location.assign(pathsOf(exercisePublicId).copy)
  }
  return { isAvailable, go }
}
