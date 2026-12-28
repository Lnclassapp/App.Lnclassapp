import { z } from "zod"
import { someField } from "./some-field.ts"

export type DrenaRowModel = { publicId: string; slug: string; name: string; schoolsCount: number; classroomsCount: number }
/** GET /teams/drenas, par nom */
export type DrenasModel = { drenas: DrenaRowModel[] }
/** GET /teams/drenas/:public_id/edit ; slug : figé à la création */
export type EditDrenaModel = { publicId: string; slug: string; values: { name: string } }
/** GET /teams/drenas/:public_id/deletion */
export type DrenaDeletionModel = { publicId: string; name: string }

export const DrenaBody = someField(z.object({ name: z.string().optional() }))
