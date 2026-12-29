import type { QrDrawing } from "#contracts/identity/second-factor-enrollments.ts"

/** Un envoi de l'enseignant. notion null : ses exercices n'ont pas tous la même ; rendered : une copie rendue pour chacun. */
export type StudentAssignedSheet = {
  domId: string
  kind: "interros" | "devoirs"
  number: number
  notion: string | null
  assignedOn: string
  dueOn: string | null
  rendered: boolean
}
/** exercisePublicId : l'exercice à refaire ; null, la notion de la leçon. */
export type StudentPendingGap = { essentialName: string; essentialSlug: string; courseSlug: string; exercisePublicId: string | null }
export type StudentClassroomCourse = { slug: string; name: string; materialName: string; materialSlug: string; assignedCount: number }
/** bestScorePercent : null, que des copies « À refaire », sans note. */
export type StudentTreatedExercise = {
  lastSessionPublicId: string
  title: string
  materialName: string
  materialSlug: string
  exerciseType: string
  bestScorePercent: number | null
  medal: "bronze" | "silver" | "gold" | "diamond" | null
}

/** GET /students/classroom : jamais la liste nominative ni le travail d'un autre élève. */
export type StudentClassroomModel = {
  classroomName: string
  levelName: string
  seriesName: string | null
  schoolName: string
  schoolYear: string
  /** L'adresse publique de l'établissement et son QR : ni élève, ni classe, ni jeton. */
  school: { url: string; qr: QrDrawing }
  /** Pour inviter son enseignant ; null si la classe en a un. */
  teacherSignupUrl: string | null
  assignedSheets: StudentAssignedSheet[]
  pendingGaps: StudentPendingGap[]
  courses: StudentClassroomCourse[]
  treatedExercises: StudentTreatedExercise[]
}
