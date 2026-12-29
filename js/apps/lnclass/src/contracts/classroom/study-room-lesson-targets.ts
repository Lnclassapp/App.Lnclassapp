type StudyRoomTarget = { publicId: string; name: string }

/** Les salles qui peuvent recevoir une feuille de leçon ; `sheet` : son ancre. */
export type StudyRoomLessonTargetsModel = {
  courseSlug: string
  sheet: string
  classrooms: StudyRoomTarget[]
  privateRooms: StudyRoomTarget[]
}
