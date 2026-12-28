import { type RefObject, useEffect, useRef, useState } from "react"

const CLIP = 120

export type ExerciseCard = {
  /** À poser sur le contenu, que le repli ne rogne jamais : c'est lui qu'on mesure. */
  inner: RefObject<HTMLDivElement | null>
  /** Faux avant la première mesure : sans JavaScript, la carte reste dépliée et le bouton caché. */
  overflows: boolean
  expanded: boolean
  toggle(): void
}

/** Le contrôleur `catalog--exercise-card` : replie l'aperçu d'un exercice qui dépasse 120 px. */
export function useExerciseCard(): ExerciseCard {
  const inner = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const sync = () => {
    if (inner.current) setOverflows(inner.current.offsetHeight > CLIP + 24)
  }

  // Une page relue peut changer le sujet : on remesure après chaque rendu.
  useEffect(sync)
  // KaTeX et la police changent la hauteur après coup : on remesure à leur arrivée.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sync` ne lit que la référence
  useEffect(() => {
    let gone = false
    const later = () => {
      if (!gone) sync()
    }
    const timer = setTimeout(later, 400)
    document.fonts?.ready.then(later)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [])

  return { inner, overflows, expanded, toggle: () => setExpanded(!expanded) }
}
