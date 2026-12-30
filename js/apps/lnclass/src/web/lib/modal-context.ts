import { createContext } from "react"

export type ModalState = {
  close(): void
  home?: string | undefined
  /** La fermer ferme aussi le cadre qui l'affiche (`Frame`). */
  closesFrame?: boolean
}

/** La fenêtre qui entoure un composant : un envoi réussi la ferme, puis mène à `home` si elle était seule à son adresse. */
export const ModalContext = createContext<ModalState | null>(null)
