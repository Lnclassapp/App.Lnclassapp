import type { FillExercise, PaperExercise, SheetKind } from "#contracts/catalog/sheets.ts"

/** Un devoir reçu et son cartouche. `notion`, `remember` : la notion commune à tous ses exercices, null sinon. */
export type AssignedSheetHeading = {
  domId: string
  kind: SheetKind
  /** Son rang parmi les feuilles de même sorte ; `position` et `total` : parmi tous les devoirs. */
  number: number
  position: number
  total: number
  assignedOn: string
  dueOn: string | null
  notion: string | null
  remember: string | null
  notions: string[]
  courses: string[]
  materials: string[]
}

/** GET /students/classroom/devoirs/:sheet */
export type AssignedSheetModel = AssignedSheetHeading & { exercises: PaperExercise[] }

/** GET /students/classroom/devoirs/:sheet/remplir. `handIns` : l'assignation à rendre, par exercice ; `redo` : l'exercice à remettre à blanc. */
export type FillAssignedSheetModel = AssignedSheetHeading & {
  exercises: FillExercise[]
  handIns: Record<string, string>
  redo: string | null
}
