import { createContext } from "react"

/** La fenêtre qui entoure un composant : un envoi réussi la ferme. */
export const ModalContext = createContext<{ close(): void } | null>(null)
