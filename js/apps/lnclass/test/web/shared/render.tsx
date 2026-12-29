import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, vi } from "vitest"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
/** Le HTML d'un écran de l'équipe, apostrophes lisibles. */
export const render = (screen: ReactNode, path = "/teams/schools/lycee"): string =>
  renderToStaticMarkup(<ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path }}>{screen}</ShellContext>).replaceAll(
    "&#x27;",
    "'",
  )
/** Le morceau de page d'un élément, de son identifiant à la balise fermante donnée. */
export const part = (html: string, id: string, tag: string): string => {
  const start = html.indexOf(`id="${id}"`)
  expect(start, id).toBeGreaterThan(-1)
  return html.slice(start, html.indexOf(`</${tag}>`, start))
}
/** La première balise qui porte cet attribut. */
export const tag = (html: string, attribute: string): string => html.match(new RegExp(`<[a-z]+[^>]*${attribute}[^>]*>`))?.[0] ?? ""
export const text = (html: string): string => html.replace(/^[^<>]*>/, "").replace(/<[^>]*>/g, "")
