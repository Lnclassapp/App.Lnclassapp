import type { TeacherMaterialModel } from "#contracts/school-admin/teachers.ts"

/** Le badge d'une matière : son nom et sa couleur, rien d'autre de la lecture. */
export const materialModel = ({ name, category }: TeacherMaterialModel): TeacherMaterialModel => ({ name, category })
