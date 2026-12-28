import { type FormEvent, useState } from "react"

const format = (count: number): string => count.toLocaleString("fr-FR")

/** Le compteur d'une réponse rédigée : « 1 234 » et « 2 000 ». */
export function useCounter(initial: string, max: number) {
  const [length, setLength] = useState(initial.length)
  const onInput = (event: FormEvent<HTMLTextAreaElement>) => setLength(event.currentTarget.value.length)
  return { count: format(length), max: format(max), onInput }
}
