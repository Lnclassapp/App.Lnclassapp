import type { ZodType } from "zod"

/** params.expect(level: […]) : un corps sans aucun des champs attendus répond 400 ; un champ absent reste au use case. */
export const someField = <T extends object>(schema: ZodType<T>): ZodType<T> =>
  schema.refine((fields) => Object.values(fields).some((value) => value !== undefined))
