import { type ZodType, z } from "zod"

/** params.expect(level: […]) : un corps sans aucun des champs attendus répond 400 ; un champ absent reste au use case. */
export const someField = <T extends object>(schema: ZodType<T>): ZodType<T> =>
  schema.refine((fields) => Object.values(fields).some((value) => value !== undefined))

/** Un champ texte de params.expect ou params.permit : une valeur d'une autre forme est ignorée, comme si elle manquait. */
export const sentText = z.string().optional().catch(undefined)
