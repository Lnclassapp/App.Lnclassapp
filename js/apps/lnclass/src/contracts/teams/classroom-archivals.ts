export type ClassroomCardModel = {
  publicId: string
  name: string
  status: string
  studentsCount: number
  teacherNames: string[]
  /** L'adresse complète de /c/<jeton> ; null pour une classe archivée ou un établissement qui n'est pas actif : le lien n'ouvre rien. */
  joinUrl: string | null
}
/** Les classes d'un niveau, sur la fiche d'un établissement ; les nombres d'élèves et d'enseignants sont ceux des classes actives. */
export type ClassroomGroupModel = {
  name: string
  slug: string
  classrooms: ClassroomCardModel[]
  archived: ClassroomCardModel[]
  hiddenCount: number
  studentsCount: number
  teachersCount: number
}
