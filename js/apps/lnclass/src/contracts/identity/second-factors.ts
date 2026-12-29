import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

/** backup : la variante « code de secours », `?backup=1`. */
export type SecondFactorModel = { backup: boolean }

export const SecondFactorBody = z.object({ code: sentText })
