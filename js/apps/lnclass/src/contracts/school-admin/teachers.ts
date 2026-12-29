export type TeacherMaterialModel = { name: string; category: string }
export type SchoolTeacherModel = { publicId: string; name: string; materials: TeacherMaterialModel[]; classroomNames: string[] }
/** manageable : « Retirer » est offert. rankNote : la phrase qui dit pourquoi il ne l'est pas à cette fonction. */
export type TeachersModel = { schoolName: string | null; teachers: SchoolTeacherModel[]; manageable: boolean; rankNote: string | null }
/** La confirmation « Retirer <nom> de l'établissement ? ». */
export type TeacherRemovalModel = { publicId: string; firstName: string; name: string }
