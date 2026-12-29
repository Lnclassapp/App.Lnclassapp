import { type FormEvent, useLayoutEffect, useRef, useState } from "react"
import { numberWithDelimiter } from "#i18n/index.ts"

/** Pas `toLocaleString` : selon le navigateur, son espace n'est pas celle du serveur, et React refait toute la page. */
const format = (count: number): string => numberWithDelimiter(count, { delimiter: "\u202f" })

/** Le compteur d'une réponse rédigée : « 1 234 » et « 2 000 ». */
export function useCounter(initial: string, max: number) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [length, setLength] = useState(initial.length)
  // Le texte écrit avant l'arrivée du JavaScript compte aussi.
  useLayoutEffect(() => setLength(field.current?.value.length ?? 0), [])
  const onInput = (event: FormEvent<HTMLTextAreaElement>) => setLength(event.currentTarget.value.length)
  return { field, count: format(length), max: format(max), onInput }
}
