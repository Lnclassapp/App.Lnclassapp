import type { TeacherMaterialModel } from "#contracts/school-admin/teachers.ts"
import { SubjectBadges } from "#web/components/badge.tsx"

/** Un badge par matière dans cet établissement ; sans matière, un tiret à l'œil et `missing` au lecteur d'écran. */
export const Materials = ({ materials, missing }: { materials: readonly TeacherMaterialModel[]; missing: string }) =>
  materials.length > 0 ? (
    <SubjectBadges tags={materials} size="sm" gap="gap-1" />
  ) : (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{missing}</span>
    </>
  )
