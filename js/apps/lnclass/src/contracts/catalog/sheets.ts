import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"

/** « Prépare interros » : une feuille par notion, puis toute la leçon ; « Prépare devoirs » : une feuille par sujet. */
export type SheetKind = "interros" | "devoirs"

/** Une feuille vue de la leçon. `title` : null pour toute la leçon. `passed`, `questions` (leur nombre) : pour l'élève ; `assigned` : pour l'enseignant, dans une classe. */
export type SheetCard = {
  domId: string
  kind: "notion" | "lesson_wide" | "subject"
  number: number
  title: string | null
  total: number
  passed?: number
  questions?: number
  assigned?: number
}
/** `bare` : les notions sans exercice, dont l'ancre reste la cible des liens. */
export type PrepareModel = { interros: SheetCard[]; devoirs: SheetCard[]; bare: { essentialSlug: string; title: string }[] }

/** La leçon de l'enseignant. `classroomName` : null hors d'une classe. `gaps` : les élèves à revoir de la classe, null s'il n'y en a pas. */
export type TeacherLessonModel = {
  course: { name: string; subtitle: string | null; levelName: string; seriesName: string | null; materialName: string }
  classroomName: string | null
  hasRevision: boolean
  /** `names` : les deux premiers ; `firstNotion` : la première notion qui en a. */
  gaps: { pendingCount: number; names: string[]; liftedCount: number; firstNotion: string } | null
  prepare: PrepareModel
}

export type SheetImage = { publicId: string; alt: string | null; width: number; height: number }
export type SheetFigure = {
  kind: string
  params: Readonly<Record<string, unknown>>
  controls: readonly unknown[]
  description: string
}
type QuestionKind = "mcq" | "true_false" | "fill_in" | "calculation" | "other"
type SheetExerciseBase = {
  publicId: string
  number: number
  statement: string | null
  statementBlocks: unknown
  figure: SheetFigure | null
}

/** Une question de l'épreuve, à lire : ni identifiant, ni indice, ni réponse. `lists` : les éléments à relier, à ordonner ou à choisir. */
export type PaperQuestion = {
  number: number
  kind: QuestionKind
  content: string
  unit: string | null
  points: number
  /** Combien de réponses cocher ; null si une seule est juste. */
  expected: number | null
  choices: string[]
  lists: string[][]
  image: SheetImage | null
}
/** `title` : pour qui assigne (enseignant, équipe) ; `status` : pour l'équipe, et l'enseignant n'a que du publié. */
export type PaperExercise = SheetExerciseBase & { title?: string; status?: string; questions: PaperQuestion[] }

export type SheetTarget = { publicId: string; name: string; needsSessionDays: boolean; nextSessionOn: string | null }
export type SheetAssignment = { assignmentPublicId: string; dueOn: string | null }
/** `states` : les assignations actives, par exercice puis par classe. */
export type SheetTargets = { classrooms: SheetTarget[]; states: Record<string, Record<string, SheetAssignment>> }
/** La classe sur un exercice : les élèves présents, ceux qui l'ont fait, ceux qui l'ont réussi. */
export type SheetSuccess = { presentCount: number; doneCount: number; passedCount: number }
export type SheetTier = "gold" | "silver" | "bronze"
export type SheetMedals = Partial<Record<SheetTier, number>>
/** `done` : la meilleure copie de l'élève par exercice ; `due` : l'échéance de ses devoirs à rendre (null sans date) ; `today` : la date du serveur. */
export type SheetResults = {
  today: string
  done: Record<string, { sessionPublicId: string; tier: SheetTier | null; gradeOn20: number }>
  due: Record<string, string | null>
}

/** Une question de la feuille à remplir ; ses champs se postent sous son numéro, `copy[answers][<number>][…]`, sans identifiant interne. */
export type FillQuestion = {
  number: number
  kind: QuestionKind
  content: string
  unit: string | null
  expected: number | null
  choices: { index: number; letter: string; content: string; picked: boolean }[]
  /** Les autres types (ordre, relier, choisir, rédiger, cahier) : ce que lit le composant du type. */
  play: PlayQuestion | null
  image: SheetImage | null
  hint: string | null
  /** Le texte rendu et le verdict : null avant la vérification. */
  response: string | null
  verdict: "correct" | "wrong" | "empty" | null
}
/** `copy` : la copie vérifiée ; `due` : un devoir de la classe à rendre, qui ne se vérifie pas depuis la leçon. */
export type FillExercise = SheetExerciseBase & {
  hint: string | null
  questions: FillQuestion[]
  copy: { sessionPublicId: string; passed: boolean } | null
  due: boolean
}
