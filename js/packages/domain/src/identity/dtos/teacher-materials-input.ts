import { TeacherMaterials } from "../entities/teacher-materials.ts"
import { Validated } from "../validation.ts"

/** Un slug figé (ADR-0029) ; toute autre forme (tableau imbriqué, octet nul…) est oubliée avant la base. */
const SLUG = /^[a-z0-9-]{1,64}$/
/** Au-delà, la liste est déjà refusée (« 3 matières au plus ») : on n'en garde pas davantage à résoudre. */
const KEPT = TeacherMaterials.MAX + 1

export class TeacherMaterialsInput extends Validated {
  static readonly modelKey = "dtos/identity/teacher_materials_input"
  static readonly SLUG = SLUG
  static readonly KEPT = KEPT

  readonly materialSlugs: readonly string[]

  constructor({ materialSlugs = [] }: { readonly materialSlugs?: unknown } = {}) {
    super()
    const raw: unknown[] = Array.isArray(materialSlugs) ? materialSlugs : [materialSlugs]
    const slugs = raw.filter((slug): slug is string => typeof slug === "string" && SLUG.test(slug))
    this.materialSlugs = [...new Set(slugs)].slice(0, KEPT)
  }

  /** Rien ici : TeacherMaterials.build juge la liste une fois les slugs résolus. */
  protected validate(): void {}
}
