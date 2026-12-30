import { type FormEvent, type KeyboardEvent, type MouseEvent, useCallback, useEffect, useEffectEvent, useRef, useState } from "react"
import { useHydrated } from "#web/lib/shell-context.tsx"

const PHONE = /^\d{10}$/
const CLASSROOM_FIELD = /\[classroom_public_id\]$/
/** Le temps laissé après la dernière frappe de l'étape 2 avant de passer à la suite. */
const TYPING_DELAY = 1000
const SKIPS_ENTER = ["BUTTON", "A", "TEXTAREA"]

type Options = {
  /** L'étape ouverte par le serveur ; la première étape qui existe ; la dernière. */
  start: number
  floor: number
  total: number
  /** Ce que la région `aria-live` dit d'un changement d'étape. */
  announce: (step: number, title: string) => string
}

export type SignupSteps = ReturnType<typeof useSignupSteps>

/**
 * `classroom--signup-steps` : une inscription (élève ou enseignant) découpée en étapes dans un seul formulaire. Sans JavaScript, toutes
 * les étapes restent visibles. Un refus du serveur repart de `start` : l'écran pose la version du refus en `key`.
 */
export function useSignupSteps({ start, floor, total, announce }: Options) {
  const hydrated = useHydrated()
  const root = useRef<HTMLElement>(null)
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [{ step, moves }, setPlace] = useState({ step: start, moves: 0 })
  const [recapHidden, setRecapHidden] = useState(false)
  const [live, setLive] = useState("")

  const section = useCallback((number: number) => root.current?.querySelector<HTMLElement>(`fieldset[data-step="${number}"]`), [])
  const goTo = (target: number) => {
    clearTimeout(typing.current)
    setPlace((place) => ({ step: Math.min(Math.max(target, floor), total), moves: place.moves + 1 }))
  }
  useEffect(() => () => clearTimeout(typing.current), [])
  const say = useEffectEvent((title: string) => setLive(announce(step, title)))

  // Le titre de l'étape prend le focus, puis la région aria-live le dit, après coup.
  useEffect(() => {
    if (moves === 0) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const legend = section(step)?.querySelector("legend")
    legend?.focus({ preventScroll: false })
    setLive("")
    const frame = requestAnimationFrame(() => say(legend?.textContent.trim() ?? ""))
    return () => cancelAnimationFrame(frame)
  }, [moves, step, section])

  const continueStep = () => {
    const invalid = firstInvalid(section(step))
    if (!invalid) return goTo(step + 1)
    invalid.reportValidity()
    invalid.focus()
  }
  const back = () => goTo(step - 1)
  const personComplete = () => isPersonComplete(section(2))

  return {
    root,
    step,
    first: floor,
    total,
    live,
    recapHidden,
    isFirst: step === floor,
    back,
    continue: continueStep,
    /** Les attributs du `<fieldset>` d'une étape. */
    section: (number: number) => ({ "data-step": number, hidden: hydrated && step !== number }),
    /** Une classe disponible touchée dans la cascade ouvre l'étape 2 (une classe complète est désactivée). */
    cascadeChanged: ({ target }: FormEvent<HTMLElement>) => {
      if (!(target instanceof HTMLInputElement) || target.type !== "radio" || target.disabled || !CLASSROOM_FIELD.test(target.name)) return
      setRecapHidden(true)
      goTo(2)
    },
    /** « Ce n'est pas ta classe ? » sans lien : la cascade rouverte, à l'étape 1. */
    restart: (event: MouseEvent) => {
      event.preventDefault()
      setRecapHidden(true)
      goTo(1)
    },
    /** Étape 2 : la suite s'ouvre une seconde après la dernière frappe, si tous les champs sont valables. */
    personChanged: () => {
      clearTimeout(typing.current)
      typing.current = setTimeout(() => step === 2 && personComplete() && goTo(3), TYPING_DELAY)
    },
    /** « Entrée » ne crée jamais le compte avant la dernière étape ; sur une étape à bouton « Continuer », elle vaut ce bouton. */
    enter: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Enter" || step >= total) return
      if (event.target instanceof HTMLElement && SKIPS_ENTER.includes(event.target.tagName)) return
      event.preventDefault()
      if (section(step)?.hasAttribute("data-continue")) continueStep()
      else if (step === 2 && personComplete()) goTo(3)
    },
  }
}

/** Le numéro n'a pas de `pattern` (collé sans JavaScript, le serveur le nettoie) : ses 10 chiffres se vérifient ici. */
function firstInvalid(section: HTMLElement | null | undefined): HTMLInputElement | HTMLSelectElement | undefined {
  const fields = [...(section?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select") ?? [])].filter(
    (field) => field.type !== "hidden",
  )
  for (const field of fields) {
    if (field.type !== "tel") continue
    const valid = field.value === "" || PHONE.test(field.value)
    // Jamais un message vide : il validerait le champ.
    field.setCustomValidity(valid ? "" : field.dataset.invalidMessage || field.title || "✕")
  }
  return fields.find((field) => !field.checkValidity())
}

function isPersonComplete(section: HTMLElement | null | undefined): boolean {
  if (!section) return false
  const texts = [...section.querySelectorAll<HTMLInputElement>("input:not([type=radio])")]
  const lists = [...section.querySelectorAll<HTMLSelectElement>("select[required]")]
  return (
    texts.every((input) => input.value.trim() !== "" && input.checkValidity()) &&
    lists.every((list) => list.value !== "") &&
    section.querySelector("input[type=radio]:checked") !== null &&
    PHONE.test(section.querySelector<HTMLInputElement>("input[type=tel]")?.value ?? "")
  )
}
