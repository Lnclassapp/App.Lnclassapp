import type { AssignedSheetHeading } from "#contracts/classroom/student-assigned-sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import classrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { l, scope } from "#i18n/index.ts"
import { sheetTitle } from "#web/screens/catalog/prepare-sheets/sheet.tsx"

const t = scope(classrooms, "classroom.student_classrooms.assigned_sheet")
const sheets = scope(courses, "catalog.courses.sheets")

/** Le titre de l'onglet : « Prépare devoirs n°2 · Thalès · Pythagore ». */
export const assignedSheetTitle = ({ kind, number, courses }: AssignedSheetHeading): string => sheetTitle(kind, number, courses.join(" · "))

/** `classroom/student_assigned_sheets/_sheet` : le cartouche d'un devoir reçu, le même à lire et à remplir. */
export function assignedFrame({ domId, kind, number, position, total, assignedOn, notion, courses, materials }: AssignedSheetHeading) {
  const dated = t(".title", { date: l(assignedOn, "long") })
  return {
    kind,
    number,
    material: materials.join(" · "),
    headerLeft: sheets(".brand_line", { course: courses.join(" · ") }),
    headerRight: t(".position", { n: position, total }),
    title: kind === "devoirs" ? dated : notion || dated,
    sheetId: domId,
  }
}
