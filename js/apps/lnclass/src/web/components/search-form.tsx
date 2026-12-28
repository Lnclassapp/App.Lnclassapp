import { useRouterState } from "@tanstack/react-router"
import { type ChangeEvent, type ComponentProps, type FormEvent, useEffect, useRef } from "react"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { Button, type ButtonProps } from "./button.tsx"

const FULL_NUMBER = /^(\d{10}|225\d{10}|00225\d{10})$/

export type SearchFormProps = Omit<ComponentProps<"form">, "action" | "method"> & {
  /** L'adresse de la liste ; les champs deviennent sa recherche (`?q=…`). */
  action: string
  delay?: number
  /** Le nombre de lettres à partir duquel la frappe cherche ; un champ vidé cherche aussi. */
  minLength?: number
  /** Recherche par téléphone : seul un numéro complet part tout seul. */
  digits?: boolean
}

/** Le contrôleur `search` : un formulaire GET qui part pendant la frappe, ou dès qu'un choix change. Le bouton est un `SearchButton`. */
export function SearchForm({ action, delay = 300, minLength = 2, digits = false, onSubmit, onChange, ...form }: SearchFormProps) {
  const visit = useVisit()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const send = (element: HTMLFormElement, replace: boolean) => {
    clearTimeout(timer.current)
    const fields = [...new FormData(element)].map(([name, value]) => [name, String(value)])
    // La frappe remplace l'entrée d'historique ; un choix ou le bouton en ajoute une.
    void visit(`${action}?${new URLSearchParams(fields)}`, { replace, keepScroll: true })
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    onSubmit?.(event as never)
    if (event.defaultPrevented) return
    event.preventDefault()
    send(event.currentTarget, false)
  }
  const change = (event: ChangeEvent<HTMLFormElement>) => {
    onChange?.(event)
    const field: unknown = event.target
    const element = event.currentTarget
    if (!(field instanceof HTMLInputElement) || ["checkbox", "radio", "date"].includes(field.type)) return send(element, false)
    const value = field.value.trim()
    const ready = digits ? FULL_NUMBER.test(value.replace(/\D/g, "")) : value.length === 0 || value.length >= minLength
    clearTimeout(timer.current)
    if (ready) timer.current = setTimeout(() => element.checkValidity() && send(element, true), delay)
  }
  return <form {...form} action={action} method="get" data-search-form="" onSubmit={submit} onChange={change} />
}

/** Le bouton « Rechercher », utile seulement sans JavaScript. */
export function SearchButton(props: ButtonProps) {
  const hydrated = useHydrated()
  return <Button {...props} type="submit" hidden={hydrated} />
}

/** Le cadre d'une liste cherchée ou filtrée : pâle pendant que la suivante arrive. */
export function SearchResults(props: ComponentProps<"div">) {
  const loading = useRouterState({
    select: ({ isLoading, location, resolvedLocation }) => isLoading && location.pathname === resolvedLocation?.pathname,
  })
  return <div className="block transition-opacity aria-busy:opacity-50" {...props} aria-busy={loading || undefined} />
}
