import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

export type MaterialRowModel = {
  slug: string
  name: string
  shortname: string
  category: string
  coursesCount: number
  teachersCount: number
}
export type MaterialsModel = { materials: MaterialRowModel[] }
export type MaterialValues = { name: string; shortname: string; category: string | null }
export type NewMaterialModel = { values: MaterialValues }
export type EditMaterialModel = { slug: string; values: MaterialValues }

export const MaterialBody = someField(z.object({ name: sentText, shortname: sentText, category: sentText }))
