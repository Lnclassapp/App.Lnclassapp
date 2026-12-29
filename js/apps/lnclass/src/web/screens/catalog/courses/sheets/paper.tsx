import type { ReactNode } from "react"
import type { PaperExercise, SheetMedals, SheetResults, SheetSuccess, SheetTargets } from "#contracts/catalog/sheets.ts"
import contentStatus from "#i18n/generated/catalog/content_status.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { dueText } from "#web/lib/due-date.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { ContentStatusMenu } from "#web/screens/catalog/content-status-helper.ts"
import { useExerciseCard } from "#web/screens/catalog/use-exercise-card.ts"
import { CardStat } from "./card-stat.tsx"
import { Header, type HeaderProps } from "./header.tsx"
import { StudentBar, TeamBar } from "./paper-bars.tsx"
import { PaperQuestions } from "./paper-questions.tsx"
import { ExerciseFigure, Statement } from "./statement.tsx"
import { SheetStyles } from "./styles.tsx"
import { TeacherBar } from "./teacher-bar.tsx"

const t = scope(courses, "catalog.courses.sheets.paper")
const status = scope(contentStatus, "catalog.content_status")

export type PaperProps = HeaderProps & {
  number: number
  title: string | null
  exercises: PaperExercise[]
  /** L'ancre de la feuille. */
  sheetId: string
  mode: "reading" | "teacher" | "team"
  heading?: "h1" | "b"
  /** Les classes où assigner, et ce qui y est déjà ; null sans bascules. */
  targets?: SheetTargets | null
  canAssign?: boolean
  /** Dans une classe : par exercice, la réussite et les médailles des élèves présents. */
  success?: Record<string, SheetSuccess> | null
  medals?: Record<string, SheetMedals> | null
  /** La page de lecture de l'élève : ce qu'il a fait, et la feuille à remplir. */
  student?: { results: SheetResults; fillPath: string } | null
  /** La page de l'équipe : par exercice, le nombre d'élèves qui l'ont fait. */
  studentsDone?: Record<string, number> | null
}

/**
 * `catalog/courses/sheets/_paper` : le sujet d'une feuille en forme d'épreuve, sans champ ni aide. À l'écran, l'élève, l'enseignant et l'équipe
 * lisent chaque exercice en carte ; l'épreuve complète reste celle de l'impression.
 */
export function Paper(props: PaperProps) {
  const { kind, number, title, material, exercises, sheetId, mode, heading: Heading = "h1", student = null, studentsDone = null } = props
  const { targets = null, canAssign = true } = props
  const { role } = useShellUser()
  const face =
    mode === "teacher" && role === "teacher"
      ? "teacher"
      : mode === "reading" && student
        ? "student"
        : mode === "team" && role === "team" && studentsDone
          ? "team"
          : null
  // Le premier « Assigner » de la page est plein.
  const primary = canAssign ? firstToAssign(exercises, targets) : null
  return (
    <div id={sheetId} className={cx("ps-sheet ps-paper", face && "ps-paper--cards")}>
      <SheetStyles />
      <Header kind={kind} material={material} headerLeft={props.headerLeft} headerRight={props.headerRight} />
      <div className="ps-paper-title">
        <Heading className="ps-paper-heading">{t(".heading", { material: (material ?? "").toUpperCase() })}</Heading>
        <p className="ps-paper-name">
          {t(`catalog.courses.sheets.numbered_title.${kind}`, { number })} · {title}
        </p>
        <p className="ps-paper-rubric">{t(".rubric", { count: exercises.length })}</p>
      </div>
      {exercises.map((exercise) => (
        <Exercise
          key={exercise.publicId}
          {...props}
          exercise={exercise}
          face={face}
          primaryClassroom={primary?.exerciseId === exercise.publicId ? primary.classroomPublicId : null}
        />
      ))}
      <p className="ps-paper-footer">{t(".footer")}</p>
    </div>
  )
}

function firstToAssign(exercises: PaperExercise[], targets: SheetTargets | null) {
  for (const { publicId: exerciseId, status } of exercises) {
    const free = status !== "draft" && targets?.classrooms.find(({ publicId }) => !targets.states[exerciseId]?.[publicId])
    if (free) return { exerciseId, classroomPublicId: free.publicId }
  }
  return null
}

type ExerciseProps = PaperProps & {
  exercise: PaperExercise
  /** La carte à montrer ; null : l'épreuve nue (direction, équipe sans compte des élèves). */
  face: "teacher" | "student" | "team" | null
  primaryClassroom: string | null
}

function Exercise(props: ExerciseProps) {
  const { exercise, face, mode, targets = null, canAssign = true, success, student, studentsDone, sheetId } = props
  const { publicId, number, questions } = exercise
  const domId = `sheet-exercise-${publicId}`
  const draft = exercise.status === "draft"
  const sum = questions.reduce((total, { points }) => total + points, 0)
  const points = String(sum).replace(".", ",")
  const label = <span className="ps-paper-exercise-number">{t("catalog.courses.sheets.exercise", { number })}</span>
  const total = questions.length > 0 && t(".points", { count: sum, points })
  const bar = (shown: SheetSuccess | null) => (
    <TeacherBar
      exercise={exercise}
      targets={targets}
      canAssign={canAssign && !draft}
      success={shown}
      primaryClassroom={props.primaryClassroom}
    />
  )
  const menu = mode === "team" && exercise.status && (
    <ContentStatusMenu
      type="exercise"
      contentKey={publicId}
      status={exercise.status}
      label={status(".menu.exercise", { number, name: exercise.title ?? "" })}
    />
  )
  const subject = (
    <>
      <div className={cx("ps-paper-top", exercise.figure && "ps-paper-top--figure")}>
        <div className="ps-paper-statement">
          <Statement statement={exercise.statement} blocks={exercise.statementBlocks} />
        </div>
        <ExerciseFigure figure={exercise.figure} className="ps-paper-figure" />
      </div>
      <PaperQuestions exerciseNumber={number} questions={questions} />
    </>
  )

  if (!face)
    return (
      <section id={domId} className="ps-paper-exercise" aria-labelledby={`${domId}-title`}>
        <h2 id={`${domId}-title`} className="ps-paper-exercise-title">
          {label} {total} {mode === "team" && draft && <span className="ps-status">{status(".draft")}</span>}
        </h2>
        {menu}
        {subject}
        {mode !== "reading" && <div className="ps-actions">{bar(success?.[publicId] ?? null)}</div>}
      </section>
    )

  return (
    <CardFrame
      id={domId}
      number={number}
      title={
        <>
          {label} {total && <span className="ps-xcard-print-points">{total}</span>}
        </>
      }
      meta={
        questions.length > 0 &&
        t(".card.meta", {
          points: t(".card.points", { count: sum, points }),
          questions: t(".card.questions", { count: questions.length }),
        })
      }
      menu={menu}
      subject={subject}
    >
      <Tags {...props} />
      {face === "student" && student && (
        <StudentBar exerciseId={publicId} results={student.results} fillPath={student.fillPath} sheetId={sheetId} />
      )}
      {face === "team" && (
        <TeamBar draft={draft} studentsDone={studentsDone?.[publicId] ?? 0}>
          {bar(success?.[publicId] ?? null)}
        </TeamBar>
      )}
      {face === "teacher" && (
        <div className="ps-xcard-bar">
          <div className="ps-xcard-assign">{bar(null)}</div>
          <ClassStat {...props} />
        </div>
      )}
    </CardFrame>
  )
}

/** Dans une classe seulement : hors classe, l'enseignant a plusieurs classes, ou une seule sans réussite lue. */
const onlyClassroom = ({ targets }: PaperProps) => (targets?.classrooms.length === 1 ? targets.classrooms[0] : undefined)

function ClassStat(props: ExerciseProps) {
  const { exercise, targets, success, medals } = props
  const classroom = onlyClassroom(props)
  const classSuccess = success?.[exercise.publicId]
  if (!classroom || !classSuccess) return null
  return (
    <CardStat
      exerciseId={exercise.publicId}
      classroomPublicId={classroom.publicId}
      assignmentPublicId={targets?.states[exercise.publicId]?.[classroom.publicId]?.assignmentPublicId ?? null}
      success={classSuccess}
      medals={medals?.[exercise.publicId] ?? null}
    />
  )
}

/** Les étiquettes de la carte : les types de questions, l'échéance de l'élève, et « n/N faits » à côté des médailles seulement (la barre le dit sinon). */
function Tags(props: ExerciseProps) {
  const { exercise, targets, success, medals, student } = props
  const { publicId } = exercise
  const kinds = [...new Set(exercise.questions.map(({ kind }) => kind))].filter((kind) => kind !== "other")
  const classroom = onlyClassroom(props)
  const assigned = classroom && targets?.states[publicId]?.[classroom.publicId]
  const classSuccess = success?.[publicId]
  const hasMedal = Object.values(medals?.[publicId] ?? {}).some((count) => count > 0)
  const done =
    assigned && hasMedal && classSuccess && classSuccess.doneCount > 0
      ? t(".card.done", { done: classSuccess.doneCount, total: classSuccess.presentCount })
      : null
  const due = student && Object.hasOwn(student.results.due, publicId)
  if (kinds.length === 0 && !done && !due) return null
  return (
    <div className="ps-xcard-tags">
      {kinds.map((kind) => (
        <span key={kind} className="ps-xcard-tag">
          {t(`.card.kinds.${kind}`)}
        </span>
      ))}
      {due && (
        <span className="ps-xcard-tag ps-xcard-tag--due">
          {dueText(student.results.due[publicId] ?? null, student.results.today) ?? t(".card.due")}
        </span>
      )}
      {done && <span className="ps-xcard-tag ps-xcard-tag--done">{done}</span>}
    </div>
  )
}

type CardFrameProps = {
  id: string
  number: number
  title: ReactNode
  meta: ReactNode
  menu: ReactNode
  subject: ReactNode
  children: ReactNode
}

/** La carte d'un exercice : son en-tête, l'aperçu replié (tout le sujet est dans la page), puis sa barre. */
function CardFrame({ id, number, title, meta, menu, subject, children }: CardFrameProps) {
  const { inner, overflows, expanded, toggle } = useExerciseCard()
  return (
    <section
      id={id}
      className="ps-paper-exercise ps-xcard"
      aria-labelledby={`${id}-title`}
      data-clipped={overflows && !expanded ? "" : undefined}
    >
      <div className="ps-xcard-head">
        <span className="ps-xcard-badge" aria-hidden="true">
          {number}
        </span>
        <div className="ps-xcard-headtext">
          <h2 id={`${id}-title`} className="ps-paper-exercise-title ps-xcard-title">
            {title}
          </h2>
          {meta && <p className="ps-xcard-meta">{meta}</p>}
        </div>
        {menu}
      </div>
      <div className="ps-xcard-body" id={`${id}-body`}>
        <div className="ps-xcard-inner" ref={inner}>
          {subject}
        </div>
      </div>
      <button
        type="button"
        className="ps-xcard-toggle"
        hidden={!overflows}
        aria-expanded={expanded}
        aria-controls={`${id}-body`}
        onClick={toggle}
      >
        {t(expanded ? ".card.less" : ".card.more")}
      </button>
      {children}
    </section>
  )
}
