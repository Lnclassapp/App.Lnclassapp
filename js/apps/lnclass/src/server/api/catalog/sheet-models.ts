import type {
  FillExercise,
  FillQuestion,
  PaperExercise,
  PaperQuestion,
  PrepareModel,
  SheetCard,
  SheetTargets,
  TeacherLessonModel,
} from "#contracts/catalog/sheets.ts"
import { playQuestion } from "#server/api/assessment/play-question.ts"
import type { ClassroomGapsDetail } from "#server/infrastructure/assessment/queries/classroom-gaps-query.ts"
import type {
  Prepare,
  PrepareExercise,
  PrepareQuestion,
  PrepareSheet,
} from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { stateKey, type Targets } from "#server/infrastructure/classroom/queries/catalog-assignment-targets-query.ts"

type PrepareOptions = {
  /** Ajoute à chaque feuille ses exercices réussis et le nombre de ses questions. */
  student?: boolean
  /** Ajoute à chaque feuille ses exercices assignés dans cette classe. */
  classroomPublicId?: string | null
}

/** Les cases de la page d'une leçon ; le contenu des feuilles se lit sur leur page. */
export function prepareModel(prepare: Prepare, { student = false, classroomPublicId = null }: PrepareOptions = {}): PrepareModel {
  const card = (sheet: PrepareSheet): SheetCard => ({
    domId: sheet.domId,
    kind: sheet.kind,
    number: sheet.number,
    title: sheet.title,
    total: sheet.exercises.length,
    ...(student && { passed: sheet.passed, questions: sheet.exercises.reduce((sum, { questions }) => sum + questions.length, 0) }),
    ...(classroomPublicId !== null && {
      assigned: sheet.exercises.filter(({ publicId }) => prepare.targets?.states.has(stateKey(classroomPublicId, publicId))).length,
    }),
  })
  return { interros: prepare.interros.map(card), devoirs: prepare.devoirs.map(card), bare: prepare.bare }
}

/** « Dans votre classe » : un élève compte une fois, même s'il a plusieurs notions à revoir. Ni identifiant, ni liste entière. */
export function teacherGaps(gaps: ReadonlyMap<string, ClassroomGapsDetail>): TeacherLessonModel["gaps"] {
  const details = [...gaps.values()]
  const pending = new Map<number, string>()
  for (const { studentId, displayName } of details.flatMap((detail) => detail.pending))
    if (!pending.has(studentId)) pending.set(studentId, displayName)
  const first = [...gaps].find(([, detail]) => detail.pending.length > 0)
  if (!first) return null
  return {
    pendingCount: pending.size,
    names: [...pending.values()].slice(0, 2),
    liftedCount: details.reduce((sum, { lifted }) => sum + lifted.length, 0),
    firstNotion: first[0],
  }
}

const exerciseBase = ({ publicId, number, statement, statementBlocks, figure }: PrepareExercise) => ({
  publicId,
  number,
  statement,
  statementBlocks,
  figure: figure && { kind: figure.kind, params: figure.params, controls: figure.controls, description: figure.description },
})

/** Le sujet à lire : ni indice, ni réponse, ni verdict ne quittent le serveur. `named` : le titre, pour qui assigne ; `status` : pour l'équipe. */
export const paperExercises = (
  exercises: readonly PrepareExercise[],
  { named = false, status = false }: { named?: boolean; status?: boolean } = {},
): PaperExercise[] =>
  exercises.map((exercise) => ({
    ...exerciseBase(exercise),
    ...(named && { title: exercise.title }),
    ...(status && { status: exercise.status }),
    questions: exercise.questions.map(paperQuestion),
  }))

const paperQuestion = ({ number, kind, content, unit, points, choices, play, image, ...question }: PrepareQuestion): PaperQuestion => ({
  number,
  kind,
  content,
  unit,
  points,
  expected: question.multiple ? question.expected : null,
  choices: (choices ?? []).map((choice) => choice.content),
  lists: play
    ? [play.prompts, play.items.map((item) => item.content ?? ""), play.answers.map((answer) => answer.content)].filter(
        (list) => list.length > 0,
      )
    : [],
  image,
})

/** La feuille à remplir ; réponses et verdicts viennent de la copie de l'élève, déjà null avant la vérification. */
export const fillExercises = (exercises: readonly PrepareExercise[]): FillExercise[] =>
  exercises.map((exercise) => ({
    ...exerciseBase(exercise),
    hint: exercise.hint,
    questions: exercise.questions.map(fillQuestion),
    copy: exercise.copy,
    due: exercise.due,
  }))

const fillQuestion = (question: PrepareQuestion): FillQuestion => ({
  number: question.number,
  kind: question.kind,
  content: question.content,
  unit: question.unit,
  expected: question.multiple ? question.expected : null,
  choices: question.choices ?? [],
  play: question.play && playQuestion(question.play),
  image: question.image,
  hint: question.hint,
  response: question.response,
  verdict: question.verdict,
})

/** Les classes où assigner ; `classroomPublicId` : celle de la page seulement. */
export function sheetTargets(targets: Targets | null, classroomPublicId: string | null = null): SheetTargets | null {
  if (!targets) return null
  const classrooms = targets.classrooms.filter(({ publicId }) => classroomPublicId === null || publicId === classroomPublicId)
  const states: SheetTargets["states"] = {}
  for (const [key, state] of targets.states) {
    const [classroom = "", exercise = ""] = key.split("/")
    if (classrooms.some(({ publicId }) => publicId === classroom)) states[exercise] = { ...states[exercise], [classroom]: state }
  }
  return {
    classrooms: classrooms.map((target) => ({
      publicId: target.publicId,
      name: target.name,
      needsSessionDays: target.needsSessionDays,
      nextSessionOn: target.nextSessionOn(),
    })),
    states,
  }
}
