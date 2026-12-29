import { z } from "zod"

/** backup : la variante « code de secours », `?backup=1`. */
export type SecondFactorModel = { backup: boolean }

/** Une liste ou un objet se lit comme son texte, comme en Rails : un code mal écrit, et non un code vide. */
const codeText = z
  .unknown()
  .optional()
  .transform((code) => (typeof code === "string" || code == null ? (code ?? null) : JSON.stringify(code)))

export const SecondFactorBody = z.object({ code: codeText })
