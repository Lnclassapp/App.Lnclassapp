export type StudyRoomKind = "classe" | "privees" | "invite"
/** L'en-tête et les onglets d'une salle ; `members` compte le propriétaire d'une salle privée. */
export type StudyRoomHeader = { kind: StudyRoomKind; publicId: string; name: string; members: number }

/** Le dernier message visible, sinon la prochaine séance ; `at` : la date du message ou le début de la séance. */
export type StudyRoomPreviewModel =
  { type: "post"; author: string; excerpt: string; at: string } | { type: "session"; title: string; at: string }
export type StudyRoomRowModel = { publicId: string; name: string; preview: StudyRoomPreviewModel | null }
export type StudyRoomsModel = { classrooms: StudyRoomRowModel[]; privateRooms: StudyRoomRowModel[] }

export type ClassroomStudyRoomModel = {
  publicId: string
  name: string
  /** La séance en cours ou la prochaine. */
  next: { publicId: string; title: string; startsAt: string } | null
  sessionsCount: number
  postsCount: number
}
