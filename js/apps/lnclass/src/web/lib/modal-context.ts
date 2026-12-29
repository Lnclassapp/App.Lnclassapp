import { createContext } from "react"

/** La fenêtre qui entoure un composant : un envoi réussi la ferme, puis mène à `home` si elle était seule à son adresse. */
export const ModalContext = createContext<{ close(): void; home?: string | undefined } | null>(null)
