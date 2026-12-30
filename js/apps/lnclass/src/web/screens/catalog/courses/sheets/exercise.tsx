import type { FillExercise } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"
import { SheetCheckError } from "#web/screens/assessment/sheet-checks/error.tsx"
import type { ExerciseDraft } from "./draft.ts"
import { resultPath } from "./paper-bars.tsx"
import { letterOf } from "./paper-questions.tsx"
import { Question } from "./question.tsx"
import { ExerciseFigure, Statement } from "./statement.tsx"

const t = scope(courses, "catalog.courses.sheets")

type ExerciseProps = {
  exercise: FillExercise
  draft: ExerciseDraft
  /** Un devoir reçu (« Ma classe ») : l'assignation que « Rendre à l'enseignant » poste. */
  assignmentPublicId?: string | null
  /** Où la page de résultat ramène l'élève : la leçon ou « Ma classe » ; jamais une adresse. */
  returnTo: "sheet" | "class"
  /** L'ancre de la feuille, où la page de résultat ramène. */
  sheet: string
}

/** `catalog/courses/sheets/_exercise`, à remplir : énoncé, figure, questions, indice, boutons. */
export function Exercise({ exercise, draft, assignmentPublicId = null, returnTo, sheet }: ExerciseProps) {
  const { publicId, questions, copy } = exercise
  const { checked } = draft
  // Un seul « Indice » par exercice : le sien, puis ceux de ses questions.
  const questionHints = questions.filter(({ hint }) => hint)
  const hinted = exercise.hint !== null || questionHints.length > 0
  // Pas encore rendu : « Rendre à l'enseignant » et le devoir posté ; une fois rendu (ou refait), « Vérifier ma réponse », sans devoir.
  const handIn = assignmentPublicId !== null && copy === null
  return (
    <div id={`sheet-exercise-${publicId}`} className="ps-exercise">
      <ActionForm action={`/exercises/${publicId}/sheet_check`} className="contents" noValidate top onFailure={draft.refused}>
        {({ pending, accepted }) => (
          <>
            <input type="hidden" name="return_to" value={returnTo} />
            <input type="hidden" name="sheet" value={sheet} />
            <div className="ps-exercise-top">
              <div className="ps-exercise-main">
                <div className="ps-exercise-head">
                  <b>{t(".exercise", { number: exercise.number })}</b>{" "}
                  <span className="ps-status" hidden={!checked}>
                    {copy && t(copy.passed ? ".passed" : ".to_review")}
                  </span>
                </div>
                <Statement statement={exercise.statement} blocks={exercise.statementBlocks} />
              </div>
              <ExerciseFigure figure={exercise.figure} className="ps-exercise-figure" />
            </div>
            {/* min-w-0 : un fieldset ne rétrécit pas sous son contenu ; une formule longue élargirait la page à 390 px. */}
            <fieldset className="m-0 min-w-0 border-0 p-0">
              {questions.map((question) => (
                <Question key={question.number} question={question} draft={draft} domId={`${publicId}-${question.number}`} />
              ))}
            </fieldset>
            {hinted && (
              <div id={`hint-${publicId}`} className="ps-hint" hidden={!draft.hintOpen}>
                <b>{t(".hint_label")}</b> {exercise.hint && <MathText text={exercise.hint} />}
                {questionHints.map((question) => (
                  <MathText key={question.number} as="div" text={`${letterOf(question)}. ${unwrapParagraph(question.hint ?? "")}`} />
                ))}
              </div>
            )}
            <div className="ps-actions">
              {exercise.due && assignmentPublicId === null ? (
                // CA-17 : un devoir à rendre ne se vérifie pas depuis la leçon ; ni « Vérifier ma réponse », ni « Indice ».
                <SheetCheckError exercisePublicId={publicId} code="assigned_pending" alert={false} />
              ) : (
                <>
                  {handIn && <input type="hidden" name="assignment_public_id" value={assignmentPublicId} />}
                  <button type="submit" className="ps-btn ps-btn--primary" hidden={checked} disabled={pending || accepted}>
                    {pending || accepted ? t(".checking") : t(handIn ? ".hand_in" : ".check")}
                  </button>
                  {hinted && (
                    <button
                      type="button"
                      className="ps-btn ps-btn--hint"
                      hidden={checked}
                      aria-expanded={draft.hintOpen}
                      aria-controls={`hint-${publicId}`}
                      onClick={draft.toggleHint}
                    >
                      {t(draft.hintOpen ? ".hide_hint" : ".hint")}
                    </button>
                  )}
                  {copy && checked && (
                    <A href={resultPath(copy.sessionPublicId, returnTo, sheet)} className="ps-btn ps-btn--redo" preload={false} top>
                      {t(".see_correction")}
                    </A>
                  )}
                  <button type="button" className="ps-btn ps-btn--redo" hidden={!checked} onClick={draft.redo}>
                    {t(".redo")}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </ActionForm>
      {draft.error}
    </div>
  )
}
