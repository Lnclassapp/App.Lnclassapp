import { z } from "zod"
import { someField } from "./some-field.ts"

export type NotionTextModel = {
  slug: string
  status: string
  name: string
  remember: string
  methodSteps: string[]
  exampleStatement: string
  exampleSteps: string[]
  pitfall: string
}

const field = z.string().optional()
/** `method_steps[0]`, `method_steps[1]`… : numérotées, une étape vidée garde sa place. */
const steps = z
  .union([z.array(z.string()), z.record(z.string().regex(/^\d+$/), z.string())])
  .transform((given) => (Array.isArray(given) ? given : Object.values(given)))
  .optional()

export type NotionTextInput = {
  name?: string | undefined
  remember?: string | undefined
  example_statement?: string | undefined
  pitfall?: string | undefined
  method_steps?: string[] | undefined
  example_steps?: string[] | undefined
}
export const NotionTextBody = someField<NotionTextInput>(
  z.object({
    name: field,
    remember: field,
    example_statement: field,
    pitfall: field,
    method_steps: steps,
    example_steps: steps,
  }) as z.ZodType<NotionTextInput>,
)
