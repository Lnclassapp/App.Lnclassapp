// Les données d'essai : des élèves fictifs dans deux classes, des copies dont la note et la médaille se tiennent, une seule fois.
import { afterAll, beforeAll, expect, it } from "vitest"
import { fillSite } from "./fill-site.ts"
import { everyRow, query } from "./support.ts"
import { lessonsFolder, REAL_LESSONS, readySite } from "./support-lessons.ts"
import { addTrialData } from "./trial-data.ts"
import { turnOnNotifications } from "./trial-notifications.ts"

let site: Awaited<ReturnType<typeof readySite>>
let folder: ReturnType<typeof lessonsFolder>
let firstNewUser = 0
const ask = <T extends Record<string, unknown>>(text: string): Promise<T[]> => query<T>(site.url, text)

// Un seul site pour tout le fichier : les tests lisent, dans l'ordre, ce que le premier passage a laissé.
beforeAll(async () => {
  site = await readySite()
  folder = lessonsFolder(REAL_LESSONS)
  firstNewUser = (await ask<{ id: number }>("SELECT max(id)::int + 1 AS id FROM users"))[0]?.id ?? 0
})
afterAll(async () => {
  folder.remove()
  await site.close()
})

it("sans les vraies leçons, rien n'est posé et rien n'est noté comme fait", async () => {
  const before = await everyRow(site.url)
  expect(await addTrialData()).toBe("no real lessons")
  expect(await everyRow(site.url)).toEqual(before)
  expect(await ask("SELECT name FROM preparation.steps")).toEqual([])
})

it("douze élèves sans contact, six par classe ; la classe de l'enseignant a ses jours de séance et ses devoirs, tous réels", async () => {
  const lines: string[] = []
  expect(await fillSite({ root: folder.root, say: (line) => lines.push(line) }), lines.join("\n")).toBe(0)
  expect(lines).toContain("[essai] données d'essai : 12 élèves, 8 devoirs, 52 copies")
  expect(lines).toContain("[essai] notifications : allumées")

  expect(
    await ask(`SELECT m.classroom_id::int AS classroom, count(*)::int AS students, count(u.contact)::int AS contacts
      FROM users u JOIN classroom_students m ON m.student_id = u.id AND m.left_at IS NULL WHERE u.id >= ${firstNewUser} GROUP BY 1 ORDER BY 1`),
  ).toEqual([
    { classroom: 1, students: 6, contacts: 0 },
    { classroom: 13, students: 6, contacts: 0 },
  ])
  const days = await ask<{ weekday: number }>("SELECT weekday FROM classroom_session_days WHERE classroom_id = 1")
  expect(days.length).toBeGreaterThan(0)
  for (const { weekday } of days) expect([1, 2, 3, 4, 5]).toContain(weekday)
  const lessons = await ask<{ status: string; real: boolean }>(`SELECT DISTINCT c.status, c.subtitle LIKE 'Leçon %' AS real
    FROM classroom_assignments a JOIN exercises e ON e.id = a.assignable_id JOIN courses c ON c.id = e.course_id
    WHERE a.classroom_id = 1 AND a.status = 'active'`)
  expect(lessons).toEqual([{ status: "published", real: true }])
})

type Copy = { score: number; classroom: number; badge: string | null; answered: number; questions: number; daysAgo: number }

/** Les paliers de l'écran de l'élève, sur la note sur 20 ; sous 10, aucune médaille ici : l'élève s'est arrêté avant la moitié. */
function medalFor(score: number): string | null {
  if (score === 100) return "diamond"
  const grade = Math.round(score / 5)
  if (grade >= 16) return "gold"
  if (grade >= 14) return "silver"
  return grade >= 10 ? "bronze" : null
}

it("chaque copie est rendue ces derniers jours, sa médaille suit sa note, et chaque classe montre les cinq résultats", async () => {
  const copies = await ask<Copy>(`
    SELECT s.score_percent AS score, m.classroom_id::int AS classroom, b.level AS badge,
      (SELECT count(*)::int FROM question_attempts t WHERE t.exercise_session_id = s.id AND NOT t.unanswered) AS answered,
      s.question_count AS questions, (now() AT TIME ZONE 'UTC')::date - s.completed_at::date AS "daysAgo"
    FROM exercise_sessions s JOIN classroom_students m ON m.student_id = s.student_id
    LEFT JOIN exercise_badges b ON b.exercise_session_id = s.id
    WHERE s.student_id >= ${firstNewUser} AND s.status = 'completed'`)
  expect(copies).toHaveLength(52)
  for (const { score, badge, answered, questions, daysAgo } of copies) {
    expect({ score, badge }).toEqual({ score, badge: medalFor(score) })
    expect(answered * 2 >= questions).toBe(badge !== null)
    expect(daysAgo).toBeGreaterThanOrEqual(1)
    expect(daysAgo).toBeLessThanOrEqual(10)
  }
  const shown = (classroom: number): Set<string | null> =>
    new Set(copies.filter((copy) => copy.classroom === classroom).map(({ badge }) => badge))
  for (const classroom of [1, 13]) expect(shown(classroom)).toEqual(new Set([null, "bronze", "silver", "gold", "diamond"]))
})

it("un second passage n'ajoute rien, même quand l'équipe a retiré un élève", async () => {
  await query(site.url, `UPDATE classroom_students SET left_at = joined_at WHERE student_id = ${firstNewUser}`)
  const before = await everyRow(site.url)
  expect(await addTrialData()).toBe("already done")
  expect(await everyRow(site.url)).toEqual(before)
})

it("les deux notifications sont signées par l'équipe de démonstration ; éteintes à l'écran, elles le restent", async () => {
  expect(
    await ask("SELECT motive FROM push_motive_settings WHERE automatic AND motive IN ('assignment_new', 'result') ORDER BY 1"),
  ).toEqual([{ motive: "assignment_new" }, { motive: "result" }])
  expect(await ask("SELECT count(*)::int AS n FROM push_motive_setting_changes WHERE motive IN ('assignment_new', 'result')")).toEqual([
    { n: 2 },
  ])
  await query(site.url, "UPDATE push_motive_settings SET automatic = false WHERE motive = 'result'")
  expect(await turnOnNotifications()).toBe(false)
  expect(await ask("SELECT automatic FROM push_motive_settings WHERE motive = 'result'")).toEqual([{ automatic: false }])
})
