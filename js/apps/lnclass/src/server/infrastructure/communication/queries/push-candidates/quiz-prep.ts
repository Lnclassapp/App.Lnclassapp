import { AssignmentDue } from "./assignment-due.ts"

/** Motif quiz_prep : la feuille « interro » (1 ou 2 exercices) à rendre demain ; même lecture qu'assignment_due. */
export class QuizPrep extends AssignmentDue {
  protected override readonly kind = "interros"
  protected override readonly motive = "quiz_prep"
  protected override variables(material: string, count: number) {
    return { material, count }
  }
}
