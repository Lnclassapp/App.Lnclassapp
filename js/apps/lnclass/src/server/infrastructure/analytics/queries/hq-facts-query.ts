import { createHmac, randomUUID } from "node:crypto"
import { db } from "@lnclass/db"
import type { HqClassroom, HqFact, HqFactContent, HqSchool, HqTeacher } from "@lnclass/domain/analytics/entities/hq-fact"
import type { HqFactsReadPort } from "@lnclass/domain/analytics/ports/hq-facts-read-port"
import { SessionDays } from "@lnclass/domain/classroom/entities/session-days"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { sql } from "kysely"

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** Au-delà, HQ a déjà appris l'archivage ou la suppression, ou n'a jamais connu l'objet. */
const REMEMBERED = 60 * DAY
/** Les classes, puis les enseignants, lus à la fois. */
const SLICE = 1_000

type SchoolRow = { school_id: string; school: string; drena_id: string; drena: string }
const SCHOOL = ["schools.public_id as school_id", "schools.name as school", "drenas.public_id as drena_id", "drenas.name as drena"] as const
type PlaceRow = SchoolRow & { classroom_id: string; classroom: string }
const PLACE = ["classrooms.public_id as classroom_id", "classrooms.name as classroom", ...SCHOOL] as const
const TEACHER = ["users.public_id as teacher_id", "users.first_name", "users.last_name", "users.contact"] as const
type ClassroomRow = PlaceRow & { id: number; status: string; school_status: string; students: number }
type TeacherRow = { teacher_id: string; first_name: string; last_name: string; contact: string | null }
type RegisteredRow = TeacherRow & { id: number; created_at: Date }

/** Les limites du contrat, en unités UTF-16 ; la base, elle, compte des caractères. */
const MAX = { drena: 80, school: 150, classroom: 40, teacher: 140, material: 40, label: 60 } as const
const MAX_SCHOOLS = 20
/** Un caractère de contrôle, un texte vide ou trop long ferait refuser le fait. */
const clean = (text: string, max: number): string =>
  text
    .replace(/\p{Cc}+/gu, " ")
    .trim()
    .slice(0, max)
    .toWellFormed()
    .trim() || "?"

const schoolOf = (row: SchoolRow): HqSchool => ({
  id: row.school_id,
  name: clean(row.school, MAX.school),
  drena: { id: row.drena_id, name: clean(row.drena, MAX.drena) },
})
const placeOf = (row: PlaceRow): HqClassroom => ({
  id: row.classroom_id,
  name: clean(row.classroom, MAX.classroom),
  school: schoolOf(row),
})
const teacherOf = (row: TeacherRow): HqTeacher => ({
  id: row.teacher_id,
  name: clean(`${row.first_name} ${row.last_name}`, MAX.teacher),
  contact: row.contact,
})

const fact = (content: HqFactContent, at: Date): HqFact => ({ id: randomUUID(), at, ...content })

/** Une tranche à la fois, dans l'ordre des identifiants ; la suivante ne se lit qu'à la demande. */
async function* inSlices<Row extends { id: number }>(read: (after: number) => Promise<Row[]>): AsyncGenerator<Row[]> {
  let rows = await read(0)
  for (let end = rows.at(-1); end; end = rows.at(-1)) {
    yield rows
    rows = await read(end.id)
  }
}

/** Lit ce que HQ reçoit : le nom et le numéro des enseignants ; des élèves, seulement des nombres et des faits sans auteur. */
export class HqFactsQuery implements HqFactsReadPort {
  readonly #idKey: Uint8Array
  readonly #slice: number

  constructor({ idKey, slice = SLICE }: { idKey: Uint8Array; slice?: number }) {
    this.#idKey = idKey
    this.#slice = slice
  }

  async events(window: { after: Date; upTo: Date }): Promise<HqFact[]> {
    const found = await Promise.all([this.#assignments(window), this.#completions(window), this.#offlineCompletions(window)])
    return found.flat().sort((a, b) => a.at.getTime() - b.at.getTime())
  }

  /** Le même fait garde le même identifiant, et la clé empêche HQ de remonter à la copie de l'élève. */
  #idOf(source: string): string {
    const hex = createHmac("sha256", this.#idKey).update(source).digest("hex")
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
  }

  async #assignments({ after, upTo }: { after: Date; upTo: Date }): Promise<HqFact[]> {
    const rows = await db()
      .selectFrom("classroom_assignments")
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .innerJoin("users", "users.id", "classroom_assignments.assigned_by_id")
      .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .select([...PLACE, ...TEACHER, "classroom_assignments.public_id", "classroom_assignments.assigned_at", "materials.name as material"])
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where("classroom_assignments.assigned_at", ">", after)
      .where("classroom_assignments.assigned_at", "<=", upTo)
      .where("users.role", "=", "teacher")
      .execute()
    return rows.map((row) => ({
      id: this.#idOf(`assignment:${row.public_id}`),
      at: row.assigned_at,
      kind: "assignment_created",
      classroom: placeOf(row),
      teacher: teacherOf(row),
      material: clean(row.material, MAX.material),
    }))
  }

  #completions({ after, upTo }: { after: Date; upTo: Date }): Promise<HqFact[]> {
    return this.#finished((query) =>
      query
        .where("exercise_sessions.received_at", "is", null)
        .where("exercise_sessions.completed_at", ">", after)
        .where("exercise_sessions.completed_at", "<=", upTo),
    )
  }

  /**
   * Une copie faite hors connexion arrive jusqu'à 30 jours après avoir été finie : on la suit à sa réception, sans changer son heure.
   * `received_at` n'a pas d'index ; mais la ligne naît à la réception, donc après la dernière créée avant la fenêtre.
   */
  #offlineCompletions({ after, upTo }: { after: Date; upTo: Date }): Promise<HqFact[]> {
    const margin = new Date(after.getTime() - HOUR)
    return this.#finished((query) =>
      query
        .where("exercise_sessions.received_at", ">", after)
        .where("exercise_sessions.received_at", "<=", upTo)
        .where(
          "exercise_sessions.id",
          ">",
          sql<number>`coalesce((SELECT older.id FROM exercise_sessions older WHERE older.created_at <= ${margin} ORDER BY older.id DESC LIMIT 1), 0)`,
        ),
    )
  }

  async #finished(within: (query: ReturnType<typeof finishedSessions>) => ReturnType<typeof finishedSessions>): Promise<HqFact[]> {
    const rows = await within(finishedSessions()).execute()
    return rows.flatMap((row) =>
      row.completed_at
        ? [
            {
              id: this.#idOf(`session:${row.public_id}`),
              at: row.completed_at,
              kind: "exercise_completed" as const,
              classroom: placeOf(row),
              material: clean(row.material, MAX.material),
            },
          ]
        : [],
    )
  }

  async *state({ at }: { at: Date }): AsyncGenerator<Map<string, HqFact>> {
    const remembered = new Date(at.getTime() - REMEMBERED)
    for await (const classrooms of inSlices((after) => this.#classrooms(remembered, after)))
      yield await this.#classroomState(classrooms, at)
    for await (const teachers of inSlices((after) => this.#teachers(after))) yield await this.#teacherState(teachers, at)
    yield await this.#sharedState(remembered, at)
  }

  async #classroomState(classrooms: readonly ClassroomRow[], at: Date): Promise<Map<string, HqFact>> {
    const ids = classrooms.map(({ id }) => id)
    const [teachings, days] = await Promise.all([
      this.#teachings(ids),
      db()
        .selectFrom("classroom_session_days")
        .select(["teacher_id", "classroom_id", "weekday", "created_at"])
        .where("classroom_id", "in", ids)
        .where("weekday", "in", SessionDays.WEEKDAYS)
        .orderBy("weekday")
        .execute(),
    ])
    const state = new Map<string, HqFact>()
    const put = (key: string, content: HqFactContent, since = at) => state.set(key, fact(content, since))
    const byClassroom = Map.groupBy(teachings, (row) => row.classroom_id)
    const weekdays = Map.groupBy(days, (row) => `${row.teacher_id}:${row.classroom_id}`)

    for (const row of classrooms) {
      const classroom = placeOf(row)
      const staff = byClassroom.get(row.id) ?? []
      const active = row.status === "active" && row.school_status === "active"
      put(`classroom:${classroom.id}`, {
        kind: "classroom_saved",
        classroom,
        active,
        students: row.students,
        teachers: staff.map(teacherOf),
      })
      if (!active) continue
      for (const teaching of staff) {
        const chosen = weekdays.get(`${teaching.user_id}:${row.id}`) ?? []
        // Chaque enregistrement récrit ses lignes : leur date est celle du choix. Des jours retirés, eux, ne laissent pas de date.
        const since = chosen.reduce<Date | null>((latest, { created_at }) => (latest && latest > created_at ? latest : created_at), null)
        put(
          `days:${teaching.teacher_id}:${classroom.id}`,
          { kind: "session_days_set", classroom, teacher: teacherOf(teaching), weekdays: chosen.map((day) => day.weekday) },
          since && since < at ? since : at,
        )
      }
    }
    return state
  }

  async #teacherState(teachers: readonly RegisteredRow[], at: Date): Promise<Map<string, HqFact>> {
    const attachments = await this.#attachments(teachers.map(({ id }) => id))
    const schools = Map.groupBy(attachments, (row) => row.user_id)
    return new Map(
      teachers.map((row) => {
        const content: HqFactContent = {
          kind: "teacher_saved",
          teacher: teacherOf(row),
          // HQ refuse une date à venir : l'horloge de la base peut avancer un peu sur la nôtre.
          joined_at: row.created_at < at ? row.created_at : at,
          schools: (schools.get(row.id) ?? []).slice(0, MAX_SCHOOLS).map(schoolOf),
        }
        return [`teacher:${row.teacher_id}`, fact(content, at)]
      }),
    )
  }

  /** Ce qui ne tient à aucune classe ni à aucun enseignant inscrit. */
  async #sharedState(remembered: Date, at: Date): Promise<Map<string, HqFact>> {
    const [erased, holidays] = await Promise.all([
      db()
        .selectFrom("users")
        .select("public_id")
        .where("role", "=", "teacher")
        // Sans limite de temps : si l'envoi reste coupé longtemps, HQ doit quand même oublier le nom et le numéro.
        .where("anonymized_at", "is not", null)
        .orderBy("id")
        .execute(),
      db()
        .selectFrom("school_holidays")
        .select(["starts_on", "ends_on", "label"])
        .where("ends_on", ">=", toCalendarDate(remembered))
        .orderBy("starts_on")
        .orderBy("id")
        .execute(),
    ])
    const state = new Map<string, HqFact>()
    for (const { public_id } of erased) state.set(`erased:${public_id}`, fact({ kind: "teacher_erased", teacher: { id: public_id } }, at))
    const named = holidays.map((row) => ({ ...row, label: clean(row.label, MAX.label) }))
    return state.set("holidays", fact({ kind: "holidays_set", holidays: named }, at))
  }

  #classrooms(remembered: Date, after: number) {
    return db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .select([...PLACE, "classrooms.id", "classrooms.status", "schools.status as school_status"])
      .select((eb) =>
        eb
          .selectFrom("classroom_students")
          .select(sql<number>`count(*)::int`.as("count"))
          .whereRef("classroom_students.classroom_id", "=", "classrooms.id")
          .where("classroom_students.left_at", "is", null)
          .$asScalar()
          .$notNull()
          .as("students"),
      )
      .where((eb) => eb.or([eb("classrooms.status", "=", "active"), eb("classrooms.archived_at", ">", remembered)]))
      .where("classrooms.id", ">", after)
      .orderBy("classrooms.id")
      .limit(this.#slice)
      .execute()
  }

  #teachers(after: number): Promise<RegisteredRow[]> {
    return db()
      .selectFrom("users")
      .select([...TEACHER, "users.id", "users.created_at"])
      .where("users.role", "=", "teacher")
      .where("users.anonymized_at", "is", null)
      .where("users.id", ">", after)
      .orderBy("users.id")
      .limit(this.#slice)
      .execute()
  }

  #attachments(teacherIds: readonly number[]) {
    return db()
      .selectFrom("teacher_schools")
      .innerJoin("schools", "schools.id", "teacher_schools.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .select([...SCHOOL, "teacher_schools.teacher_id as user_id"])
      .where("teacher_schools.teacher_id", "in", teacherIds)
      .orderBy("teacher_schools.primary", "desc")
      .orderBy("teacher_schools.created_at")
      .orderBy("teacher_schools.id")
      .execute()
  }

  #teachings(classroomIds: readonly number[]) {
    return db()
      .selectFrom("teacher_classrooms")
      .innerJoin("users", "users.id", "teacher_classrooms.teacher_id")
      .select([...TEACHER, "teacher_classrooms.classroom_id", "users.id as user_id"])
      .where("teacher_classrooms.classroom_id", "in", classroomIds)
      .where("users.role", "=", "teacher")
      .where("users.anonymized_at", "is", null)
      .orderBy("teacher_classrooms.id")
      .execute()
  }
}

/**
 * Une copie compte pour une seule classe : celle du devoir, sinon la classe principale de l'élève quand il l'a finie, sinon la plus
 * récente. Un élève qui n'a jamais eu de classe ne compte pas.
 */
function finishedSessions() {
  return db()
    .selectFrom("exercise_sessions")
    .leftJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
    .innerJoin("classrooms", (join) =>
      join.on(sql<boolean>`classrooms.id = coalesce(classroom_assignments.classroom_id, (
        SELECT cs.classroom_id FROM classroom_students cs
        WHERE cs.student_id = exercise_sessions.student_id AND cs."primary"
        ORDER BY (cs.joined_at <= exercise_sessions.completed_at AND (cs.left_at IS NULL OR cs.left_at > exercise_sessions.completed_at)) DESC,
          (cs.left_at IS NULL) DESC, cs.joined_at DESC
        LIMIT 1))`),
    )
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .innerJoin("drenas", "drenas.id", "schools.drena_id")
    .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .select([...PLACE, "exercise_sessions.public_id", "exercise_sessions.completed_at", "materials.name as material"])
    .where("exercise_sessions.status", "=", "completed")
}
