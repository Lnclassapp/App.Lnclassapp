export type PosterCard = {
  classroomName: string
  schoolName: string
  /** « https://…/c/<jeton> » ; écrite sans son schéma, et dessinée en QR. */
  joinUrl: string
}
/** GET /classrooms/:public_id/poster. */
export type PosterModel = { classroomPublicId: string; poster: PosterCard }
