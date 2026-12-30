/** Une classe ne dit que son nom et si elle est complète (IL-04). */
export type LevelClassroomRow = { publicId: string; name: string; full: boolean }
/** GET /schools/:id/levels/:slug/classrooms */
export type LevelClassroomsReply = { classrooms: LevelClassroomRow[] }
