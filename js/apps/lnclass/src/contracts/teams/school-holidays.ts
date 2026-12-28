import { z } from "zod"
import { someField } from "./some-field.ts"

export const SchoolHolidayBody = someField(
  z.object({ starts_on: z.string().optional(), ends_on: z.string().optional(), label: z.string().optional() }),
)
