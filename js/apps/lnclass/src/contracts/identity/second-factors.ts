import { z } from "zod"

/** backup : la variante « code de secours », `?backup=1`. */
export type SecondFactorModel = { backup: boolean }

export const SecondFactorBody = z.object({ code: z.string().optional() })
