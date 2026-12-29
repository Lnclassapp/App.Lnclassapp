import type { AnyRouter } from "@tanstack/react-router"
import { createContext, useContext } from "react"

export type FrameState = {
  /** Le routeur de la page en dessous : les liens et les redirections ordinaires passent par lui. */
  outer: AnyRouter
  close(): void
  /** Affiche un autre écran dans le même cadre (`ModalLink` depuis une fenêtre). */
  go(href: string): void
  /** Vrai si cette adresse s'affiche dans le cadre ; sinon la page entière y va. */
  keeps(href: string): boolean
  /** Un envoi n'a pas pu partir : le cadre le dit lui-même. */
  onOffline?: (() => void) | undefined
  /** Ce qui a ouvert le cadre : sa seconde fenêtre (« Invitation créée ») lui rend aussi le focus. */
  opener?: { current: Element | null }
}

/** Rempli dans un écran ouvert par-dessus une page (`ModalLink`, panneau « Mon compte », fenêtre de la salle de révision). */
export const FrameContext = createContext<FrameState | null>(null)
export const useFrame = (): FrameState | null => useContext(FrameContext)
