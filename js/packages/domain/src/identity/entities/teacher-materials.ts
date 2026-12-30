import { failure, type Result, success } from "../../shared/result.ts"

const MIN = 1
const MAX = 3

export const TeacherMaterials = {
  MIN,
  MAX,

  /** ids : identifiants de matières, dans l'ordre voulu ; rend les ids dédoublonnés, ordre gardé. */
  build(ids: readonly (number | null)[]): Result<number[]> {
    const unique = [...new Set(ids.filter((id) => id !== null))]
    if (unique.length < MIN) return failure("invalid", { material_slugs: ["blank"] })
    if (unique.length > MAX) return failure("invalid", { material_slugs: ["too_many"] })
    return success(unique)
  },
}
