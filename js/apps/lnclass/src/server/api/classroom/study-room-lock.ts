import { transaction } from "@lnclass/db"
import type { AppContext } from "#server/http/env.ts"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import { StudyRoomActivityRepository } from "#server/infrastructure/classroom/repositories/study-room-activity-repository.ts"
import { studyRoomAccess } from "./study-room-activity.ts"

/** Sous le verrou de la salle, l'accès est relu : il a pu se perdre ou se réduire depuis l'entrée. */
export const inCurrentRoom = <T>(
  c: AppContext,
  access: StudyRoomAccess,
  work: (current: StudyRoomAccess) => Promise<T>,
): Promise<T | "not_found"> =>
  transaction<T | "not_found">(async () => {
    if (!(await new StudyRoomActivityRepository().lockRoom(access))) return "not_found"
    const current = await studyRoomAccess(c, { kind: access.kind, publicId: access.room.public_id })
    return current ? work(current) : "not_found"
  })
