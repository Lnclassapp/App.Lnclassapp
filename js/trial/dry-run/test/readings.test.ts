import { afterAll, beforeAll, expect, test } from "vitest"
import { smallCount } from "../src/readings.ts"
import { browserOf, engineOf, systemOf } from "../src/user-agent.ts"
import { addSession, addUser, createDatabase, DAY, type Database, dryRun, encryption, leaks } from "./support.ts"

const android = (version: string, chrome: number, brand = "") =>
  `Mozilla/5.0 (Linux; Android ${version}) AppleWebKit/537.36 (KHTML, like Gecko) ${brand}Chrome/${chrome}.0.0.0 Mobile Safari/537.36`
const HIDDEN = android("10; K", 143)
const OLD = android("8.1.0; TECNO-PLANTE", 98)
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

let copy: Database
let students: number[]
beforeAll(async () => {
  copy = await createDatabase("essai_a_blanc_compat_readings")
  students = []
  for (let n = 0; n < 12; n++) students.push(await addUser(copy))
})
afterAll(() => copy.drop())

const readings = async () => {
  const outcome = await dryRun({ DATABASE_URL: copy.url, LNCLASS_ENCRYPTION: encryption })
  expect(outcome.stderr).toBe("")
  expect(leaks(outcome, ["TECNO", "Mozilla"])).toEqual([])
  if (outcome.report.status === "error") throw new Error(outcome.stdout)
  return outcome.report.readings
}

test("élèves actifs : 8 semaines complètes, chaque élève compté une fois, petits nombres cachés", async () => {
  const week = (back: number) => `(date_trunc('week', now()) - interval '${back} weeks')::date`
  const active = (back: number, ids: number[], role = "student", classroom = 1) =>
    copy.query(
      `insert into analytics_weekly_actives (week_start, user_id, role, classroom_id) select ${week(back)}, unnest($1::bigint[]), $2, $3`,
      [ids, role, classroom],
    )
  await active(0, students) // semaine en cours : incomplète, donc absente
  await active(1, students.slice(0, 7))
  await active(1, students.slice(0, 7), "student", 2) // les mêmes, dans une autre classe
  await active(1, students.slice(7), "teacher")
  await active(3, students.slice(0, 4))
  await active(8, students.slice(0, 5))
  await active(9, students)
  const { weekly_students } = await readings()
  expect(weekly_students.weeks.map(({ students: count }) => count)).toEqual([5, 0, 0, 0, 0, "<5", 0, 7])
  const { rows } = await copy.query(`select to_char(${week(8)}, 'YYYY-MM-DD') as first, to_char(${week(0)}, 'YYYY-MM-DD') as last`)
  expect(weekly_students.weeks[0]?.week).toBe(rows[0].first)
  expect(weekly_students.last_computed_week).toBe(rows[0].last)
})

test("salles de révision : séances des 8 dernières semaines, élèves retirés et copies vides exclus", async () => {
  const held = async (daysAgo: number, classroom: number | null) => {
    const { rows } = await copy.query(
      `insert into study_room_sessions (public_id, classroom_id, private_study_room_id, organizer_id, custom_questions, title, starts_at, ends_at, created_at, updated_at)
       values (lpad((random() * 1e9)::int::text, 14, '0'), $1, $2, 1, '[{}]', 'x', now() - $3::int * interval '1 day', now() - $3::int * interval '1 day' + interval '1 hour', now(), now())
       returning id`,
      [classroom, classroom === null ? 1 : null, daysAgo],
    )
    return rows[0].id
  }
  const join = (session: string, ids: number[], removed = false) =>
    copy.query(
      `insert into study_room_participations (study_room_session_id, student_id, removed_at, created_at, updated_at)
       select $1, unnest($2::bigint[]), case when $3 then now() end, now(), now()`,
      [session, ids, removed],
    )
  const write = (session: string, ids: number[], answers: string) =>
    copy.query(
      `insert into study_room_copies (study_room_session_id, student_id, answers, saved_at, created_at, updated_at)
       select $1, unnest($2::bigint[]), $3, now(), now(), now()`,
      [session, ids, answers],
    )
  const classes = []
  for (let n = 1; n <= 6; n++) classes.push(await held(n * 5, 1))
  const alone = await held(3, null)
  const old = await held(60, 1)
  await held(-2, 1) // prévue, pas encore tenue
  for (const session of classes) await join(session, students.slice(0, 8))
  await join(alone, students.slice(8, 9))
  await join(alone, students.slice(9), true)
  await join(old, students)
  await write(classes[0], students.slice(0, 5), '{"1": "a"}')
  await write(classes[1], students.slice(0, 1), '{"1": "a"}')
  await write(classes[2], students, "{}")
  await write(old, students, '{"1": "a"}')
  expect((await readings()).study_rooms).toEqual({
    class_sessions: 6,
    private_sessions: "<5",
    sessions_joined: 7,
    students_in_a_session: 9,
    copies_written: 6,
    students_with_a_copy: 5,
  })
})

test("téléphones : on compte des élèves, pas des sessions ; les petits groupes vont dans « autres »", async () => {
  for (const student of students.slice(0, 6)) await addSession(copy, student, { agent: HIDDEN })
  for (let n = 0; n < 9; n++) await addSession(copy, students[6] ?? 0, { agent: OLD })
  await addSession(copy, students[7] ?? 0, { agent: IPHONE })
  await addSession(copy, students[8] ?? 0) // sans user agent
  for (const student of students) await addSession(copy, student, { agent: android("7; VIEUX-PLANTE", 80), seen: 60 * DAY })
  const teacher = await addUser(copy, { role: "teacher" })
  await addSession(copy, teacher, { agent: android("9; PROF-PLANTE", 90) })
  expect((await readings()).student_devices).toEqual({
    systems: { "Android, version cachée par le navigateur": 6, autres: "<5" },
    browsers: { Chrome: 7, autres: "<5" },
    engines: { "Chromium 140-149": 6, autres: "<5" },
  })
})

test("« autres » compte ses élèves s'ils sont assez nombreux", async () => {
  for (const [n, student] of students.slice(0, 6).entries())
    await addSession(copy, student, { agent: android(`${11 + n}; X`, 100 + 10 * n) })
  expect((await readings()).student_devices.systems).toEqual({ "Android, version cachée par le navigateur": 6, autres: 9 })
})

test("seuil", () => {
  expect([0, 1, 4, 5, 6].map(smallCount)).toEqual([0, "<5", "<5", 5, 6])
})

test.each([
  [HIDDEN, "Android, version cachée par le navigateur", "Chrome", "Chromium 140-149"],
  [OLD, "Android 8", "Chrome", "Chromium 90-99"],
  [android("13; SM-A045F", 129, "SamsungBrowser/28.0 "), "Android 13", "Samsung Internet", "Chromium 120-129"],
  [`${android("14; X; wv", 140)} [FB_IAB/FB4A;FBAV/500.0]`, "Android 14", "ouvert dans une autre application", "Chromium 140-149"],
  [`${android("12; X", 120)} OPR/80.0`, "Android 12", "Opera", "Chromium 120-129"],
  ["Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0", "Android 14", "Firefox", "Gecko"],
  [IPHONE, "iOS", "Safari", "WebKit"],
  ["Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36 Edg/143.0", "Windows", "Edge", "Chromium 140-149"],
  ["", "inconnu", "inconnu", "inconnu"],
  ["Android 99999 <script>Chrome/99999", "Android, version inconnue", "Chrome", "inconnu"],
])("user agent %#", (agent, system, browser, engine) => {
  expect([systemOf(agent), browserOf(agent), engineOf(agent)]).toEqual([system, browser, engine])
})
