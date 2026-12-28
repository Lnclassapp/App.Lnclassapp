import { type KeyboardEvent, useEffect, useRef, useState } from "react"
import { SCHOOL_TERM, type SchoolRow, type SchoolSearchModel, type SchoolSearchReply } from "#contracts/school/school-searches.ts"
import { useRemoteList } from "./use-remote-list.ts"

export type SchoolSearchEvents = {
  /** Un résultat coché : l'hôte charge la suite. */
  onPicked?: ((publicId: string) => void) | undefined
  /** Une nouvelle saisie a retiré le choix : l'hôte vide ce qui en dépendait. */
  onCleared?: (() => void) | undefined
}

const DELAY = 300
// La saisie compte sans ses espaces ni sa ponctuation, comme côté serveur.
const lettersOf = (term: string) => term.replace(/[^\p{L}\p{N}]/gu, "").length

/** Sans recherche faite, l'établissement déjà choisi, seul. */
const initialReply = ({ chosen, result }: SchoolSearchModel): SchoolSearchReply | null =>
  result ? { result } : chosen && { result: { rows: [chosen], more: false } }

export type SchoolSearch = ReturnType<typeof useSchoolSearch>

/** Le champ « Ton établissement » : la recherche part 300 ms après la frappe, ou tout de suite sur Entrée. */
export function useSchoolSearch(model: SchoolSearchModel, { onPicked, onCleared }: SchoolSearchEvents = {}) {
  const [picked, setPicked] = useState(model.chosen?.publicId ?? null)
  // Un résultat coché replie la liste sur lui.
  const [only, setOnly] = useState<SchoolRow | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  // Le choix précédent n'est plus envoyé.
  const release = () => {
    if (picked === null) return
    setPicked(null)
    onCleared?.()
  }
  const list = useRemoteList<SchoolSearchReply>(initialReply(model), (failure) => {
    if (failure === "failed") release()
    setPicked(null)
    setOnly(null)
  })

  const search = (value: string) => {
    const term = value.trim()
    if (lettersOf(term) >= SCHOOL_TERM.min) return list.load(`/schools/search?q=${encodeURIComponent(term)}`)
    list.clear()
    setOnly(null)
  }

  /** À chaque frappe : le délai repart, et un choix fait se retire aussitôt (la liste va changer). */
  const queue = (value: string) => {
    clearTimeout(timer.current)
    release()
    timer.current = setTimeout(() => search(value), DELAY)
  }

  /** Entrée : jamais l'envoi du formulaire hôte. */
  const searchOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return
    event.preventDefault()
    clearTimeout(timer.current)
    release()
    search(event.currentTarget.value)
  }

  const pick = (row: SchoolRow) => {
    setPicked(row.publicId)
    setOnly(row)
    onPicked?.(row.publicId)
  }

  return { list, picked, only, queue, searchOnEnter, pick }
}
