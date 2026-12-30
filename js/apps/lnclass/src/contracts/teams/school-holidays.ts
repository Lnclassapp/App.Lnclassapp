import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

export const SchoolHolidayBody = someField(z.object({ starts_on: sentText, ends_on: sentText, label: sentText }))
