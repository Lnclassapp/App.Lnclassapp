import { z } from "zod"
import { LooseText } from "./loose-text.ts"

/** Un fait que seul le navigateur connaît. Tout autre champ est ignoré : jamais de texte libre dans le journal. */
export const BrowserEventBody = z.object({
  name: LooseText,
  /** `push_opened` : la clé d'envoi lue dans l'adresse de la notification. */
  delivery: LooseText,
  /** `class_link_shared` : la classe ou l'établissement, copié ou montré en QR. */
  kind: LooseText,
  channel: LooseText,
})
