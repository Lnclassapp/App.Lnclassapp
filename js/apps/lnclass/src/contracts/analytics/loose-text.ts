import { z } from "zod"

/** Un paramètre que rien ne garantit : tout ce qui n'est pas un texte non vide (liste, objet forgé) vaut null, sans refus. */
export const LooseText = z
  .unknown()
  .optional()
  .transform((value) => (typeof value === "string" && value.trim() !== "" ? value : null))
