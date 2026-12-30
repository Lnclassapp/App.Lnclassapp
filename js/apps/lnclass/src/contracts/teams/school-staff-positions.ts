import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

export type EditStaffPositionModel = {
  schoolPublicId: string
  schoolType: string
  publicId: string
  displayName: string
  position: string | null
}
export const StaffPositionBody = someField(z.object({ position: sentText }))
