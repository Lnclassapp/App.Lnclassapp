import type { StudyRoomLessonTargetsModel } from "#contracts/classroom/study-room-lesson-targets.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { PrivateStudyRoomsQuery } from "#server/infrastructure/classroom/queries/private-study-rooms-query.ts"
import { StudyRoomLessonSourceQuery } from "#server/infrastructure/classroom/queries/study-room-lesson-source-query.ts"
import { StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import { refuseOutOfLevel, refuseOutOfMaterial } from "../catalog/reads-own-level.ts"

const target = ({ public_id, name }: { public_id: string; name: string }) => ({ publicId: public_id, name })

/** Depuis une feuille de leçon : les classes pilotes qui la reçoivent, puis les salles privées de l'élève. */
export default (router: Router): void => {
  router.get("/api/salle-de-revision/depuis-lecon/:course_slug/:sheet", roles("student", "teacher"), async (c) => {
    c.header("Cache-Control", "no-store")
    const { course_slug: courseSlug, sheet } = c.req.param()
    const { actor } = c.var
    const refused = (await refuseOutOfLevel(c, { courseSlug })) ?? (await refuseOutOfMaterial(c, { courseSlug }))
    if (refused) return refused

    const query = new StudyRoomLessonSourceQuery()
    const classrooms = []
    for (const classroom of await new StudyRoomPilotQuery().call({ actor }).orderBy("classrooms.name").execute())
      if (await query.call({ classroom, courseSlug, sheetKey: sheet, exercisePublicId: null, actor })) classrooms.push(classroom)
    // Sans classe pilote qui reçoit cette fiche, une salle privée ne la reçoit pas non plus.
    const privateRooms = classrooms.length === 0 ? [] : await new PrivateStudyRoomsQuery().call({ actor }).orderBy("name").execute()
    return c.json<StudyRoomLessonTargetsModel>({
      courseSlug,
      sheet,
      classrooms: classrooms.map(target),
      privateRooms: privateRooms.map(target),
    })
  })
}
