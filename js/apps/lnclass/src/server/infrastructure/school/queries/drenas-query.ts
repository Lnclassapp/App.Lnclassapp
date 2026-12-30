import { db, sql } from "@lnclass/db"

export type DrenasQueryRow = { publicId: string; slug: string; name: string; schoolsCount: number; classroomsCount: number }

/** Les DRENA avec leurs nombres d'établissements et de classes, par nom. */
export class DrenasQuery {
  call(): Promise<DrenasQueryRow[]> {
    return rows().execute()
  }

  async find({ publicId }: { publicId: string }): Promise<DrenasQueryRow | null> {
    return (await rows().where("drenas.public_id", "=", publicId).executeTakeFirst()) ?? null
  }
}

const rows = () =>
  db()
    .selectFrom("drenas")
    .leftJoin("schools", "schools.drena_id", "drenas.id")
    .leftJoin("classrooms", "classrooms.school_id", "schools.id")
    .groupBy("drenas.id")
    .orderBy("drenas.name")
    .select(["drenas.public_id as publicId", "drenas.slug", "drenas.name"])
    .select([sql<number>`COUNT(DISTINCT schools.id)`.as("schoolsCount"), sql<number>`COUNT(classrooms.id)`.as("classroomsCount")])
