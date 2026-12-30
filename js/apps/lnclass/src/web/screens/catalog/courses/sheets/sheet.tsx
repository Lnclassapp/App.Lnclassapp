import type { FillExercise } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { usePrepareSheet } from "#web/screens/assessment/use-prepare-sheet.ts"
import { Exercise } from "./exercise.tsx"
import { Header, type HeaderProps } from "./header.tsx"
import { SheetText } from "./sheet-text.tsx"
import { SheetStyles } from "./styles.tsx"

const t = scope(courses, "catalog.courses.sheets")

export type SheetProps = HeaderProps & {
  number: number
  title: string | null
  /** Sous la progression : « À rendre le … ». */
  subtitle?: string | null
  exercises: FillExercise[]
  /** « À retenir » ou « Notions mobilisées ». */
  box?: { label: string | null; text: string } | null
  footer: string
  /** Sans lui, pas de « Recommencer… » (un devoir reçu). */
  resetLabel?: string | null
  /** L'ancre de la feuille. */
  sheetId: string
  heading?: "h1" | "b"
  returnTo?: "sheet" | "class"
  /** « Ma classe » : l'assignation de chaque exercice. */
  handIns?: Record<string, string>
  /** À qui est le brouillon gardé par le navigateur. */
  owner: string
  /** L'exercice que la correction demande de remettre à blanc. */
  redoExercise?: string | null
}

/** `catalog/courses/sheets/_sheet`, à remplir par l'élève. La feuille à lire (élève, enseignant, équipe) est `Paper`. */
export function Sheet(props: SheetProps) {
  const { kind, number, title, subtitle, exercises, box, footer, resetLabel, sheetId, heading: Heading = "b", returnTo = "sheet" } = props
  const { handIns = {}, owner, redoExercise = null } = props
  const draft = usePrepareSheet({ owner, redo: redoExercise, exercises })
  return (
    <div id={sheetId} className="ps-sheet" ref={draft.ref}>
      <SheetStyles />
      <Header kind={kind} material={props.material} headerLeft={props.headerLeft} headerRight={props.headerRight} />
      <div className="ps-title-block">
        <Heading className="ps-title">{t(`.numbered_title.${kind}`, { number })}</Heading>
        <span className="ps-progress ps-subject">{title}</span>
        <i id={`sheet-progress-${sheetId}`} className="ps-progress" aria-live="polite">
          {t(".progress", { count: exercises.filter(({ copy }) => copy?.passed).length, total: exercises.length })}
        </i>
        {subtitle && <span className="ps-progress">{subtitle}</span>}
      </div>
      {box?.text && (
        <div className="ps-remember">
          <b>{box.label}</b> <SheetText text={box.text} />
        </div>
      )}
      {exercises.map((exercise) => (
        <Exercise
          key={exercise.publicId}
          exercise={exercise}
          draft={draft.of(exercise)}
          assignmentPublicId={handIns[exercise.publicId] ?? null}
          returnTo={returnTo}
          sheet={sheetId}
        />
      ))}
      <div className="ps-footer">
        <span>{footer}</span>
        {resetLabel && (
          <button type="button" className="ps-link-button" onClick={draft.resetAll}>
            {resetLabel}
          </button>
        )}
      </div>
    </div>
  )
}
