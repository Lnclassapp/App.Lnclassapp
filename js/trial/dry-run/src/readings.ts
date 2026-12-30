import type { ClientBase } from "pg"
import { one } from "./shapes.ts"
import { browserOf, engineOf, systemOf } from "./user-agent.ts"

/** En dessous de 5, un nombre peut désigner quelqu'un : on écrit « <5 ». */
export type SmallCount = number | "<5"
const SMALLEST_GROUP = 5
export const smallCount = (count: number): SmallCount => (count === 0 || count >= SMALLEST_GROUP ? count : "<5")

export type WeeklyStudents = {
  /** Dernière semaine calculée par Rails, toutes périodes confondues : plus ancienne que les 8 semaines, les zéros ne veulent rien dire. */
  last_computed_week: string | null
  /** Les 8 dernières semaines complètes, la plus ancienne d'abord. */
  weeks: { week: string; students: SmallCount }[]
}

export const readWeeklyStudents = async (client: ClientBase): Promise<WeeklyStudents> => {
  const { last } = await one<{ last: string | null }>(
    client,
    "select to_char(max(week_start), 'YYYY-MM-DD') as last from analytics_weekly_actives",
  )
  const { rows } = await client.query<{ week: string; students: number }>(
    `select to_char(monday, 'YYYY-MM-DD') as week, count(distinct a.user_id)::int as students
     from generate_series(date_trunc('week', now()) - interval '8 weeks', date_trunc('week', now()) - interval '1 week', interval '1 week') monday
     left join analytics_weekly_actives a on a.week_start = monday::date and a.role = 'student'
     group by monday order by monday`,
  )
  return { last_computed_week: last, weeks: rows.map(({ week, students }) => ({ week, students: smallCount(students) })) }
}

const STUDY_ROOM_COUNTS = [
  "class_sessions",
  "private_sessions",
  "sessions_joined",
  "students_in_a_session",
  "copies_written",
  "students_with_a_copy",
] as const
/** Séances commencées pendant les 8 dernières semaines. */
export type StudyRooms = Record<(typeof STUDY_ROOM_COUNTS)[number], SmallCount>

export const readStudyRooms = async (client: ClientBase): Promise<StudyRooms> => {
  const counts = await one<Record<keyof StudyRooms, number>>(
    client,
    `with held as (
       select id, classroom_id from study_room_sessions where starts_at between now() - interval '8 weeks' and now()
     ), joined as (
       select p.study_room_session_id, p.student_id from study_room_participations p join held on held.id = p.study_room_session_id
       where p.removed_at is null
     ), written as (
       select c.student_id from study_room_copies c join held on held.id = c.study_room_session_id where c.answers <> '{}'::jsonb
     )
     select (select count(*) from held where classroom_id is not null)::int as class_sessions,
            (select count(*) from held where classroom_id is null)::int as private_sessions,
            (select count(distinct study_room_session_id) from joined)::int as sessions_joined,
            (select count(distinct student_id) from joined)::int as students_in_a_session,
            (select count(*) from written)::int as copies_written,
            (select count(distinct student_id) from written)::int as students_with_a_copy`,
  )
  return Object.fromEntries(STUDY_ROOM_COUNTS.map((name) => [name, smallCount(counts[name])])) as StudyRooms
}

export type Groups = Record<string, SmallCount>
/** Nombre d'élèves, et non de sessions : un élève qui se reconnecte cinq fois ne fait pas un groupe de cinq. */
export type Devices = { systems: Groups; browsers: Groups; engines: Groups }

export const readDevices = async (client: ClientBase): Promise<Devices> => {
  const { rows } = await client.query<{ student: string; agent: string }>(
    `select distinct s.user_id::text as student, coalesce(s.user_agent, '') as agent
     from sessions s join users u on u.id = s.user_id
     where u.role = 'student' and s.last_seen_at > now() - interval '8 weeks'`,
  )
  const by = (label: (agent: string) => string): Groups => groups(rows.map(({ student, agent }) => [label(agent), student] as const))
  return { systems: by(systemOf), browsers: by(browserOf), engines: by(engineOf) }
}

const groups = (pairs: (readonly [label: string, student: string])[]): Groups => {
  const students = new Map<string, Set<string>>()
  for (const [label, student] of pairs) students.set(label, (students.get(label) ?? new Set()).add(student))
  const large = [...students].filter(([, members]) => members.size >= SMALLEST_GROUP).sort(([, a], [, b]) => b.size - a.size)
  const others = new Set([...students.values()].filter(({ size }) => size < SMALLEST_GROUP).flatMap((members) => [...members]))
  return Object.fromEntries([...large.map(([label, { size }]) => [label, size]), ["autres", smallCount(others.size)]])
}
