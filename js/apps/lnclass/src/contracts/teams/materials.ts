import { z } from "zod"
import { someField } from "./some-field.ts"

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

export const MaterialBody = someField(
  z.object({ name: z.string().optional(), shortname: z.string().optional(), category: z.string().optional() }),
)
