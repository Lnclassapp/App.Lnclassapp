import { type ChangeEvent, useState } from "react"

const NEAR = 20
/** Classes écrites en entier, pour que Tailwind les compile (UDR-0067 §3.9). */
const TONES = { calm: "text-mute", near: "text-warning", full: "text-error" } as const
type Level = keyof typeof TONES

type CharacterCountOptions = {
  max: number
  /** Le texte de départ du champ. */
  initial?: string | null
  /** « Il reste 20 caractères. » */
  near: (left: number) => string
  /** « Limite atteinte : 200 caractères. » */
  full: (max: number) => string
}

const levelOf = (left: number): Level => (left <= 0 ? "full" : left <= NEAR ? "near" : "calm")

/**
 * `communication--character-count` : le compteur d'un champ borné. L'annonce (`status`, pour un lecteur d'écran) ne change qu'au
 * passage d'un seuil : dire chaque frappe couvrirait la lecture. `onChange` se pose sur le champ.
 */
export function useCharacterCount({ max, initial, near, full }: CharacterCountOptions) {
  const [{ length, status }, setState] = useState({ length: (initial ?? "").length, status: "" })
  const level = levelOf(max - length)
  const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const typed = event.currentTarget.value.length
    const left = max - typed
    const next = levelOf(left)
    setState((before) => ({
      length: typed,
      status: next === levelOf(max - before.length) ? before.status : next === "full" ? full(max) : next === "near" ? near(left) : "",
    }))
  }
  return { length, tone: TONES[level], status, onChange }
}
