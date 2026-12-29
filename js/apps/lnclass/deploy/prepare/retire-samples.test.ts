// Les leçons fictives quittent le site quand les vraies sont là ; rien n'est supprimé, et ce que l'équipe a fait ne bouge pas.
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"
import { config, configure } from "#server/config.ts"
import { fillSite } from "./fill-site.ts"
import { retireSamples } from "./retire-samples.ts"
import { SAMPLE_SLUGS, untouchedSamples } from "./samples.ts"
import { everyRow, query } from "./support.ts"
import { lessonsFolder, REAL_LESSONS, readySite } from "./support-lessons.ts"

let site: Awaited<ReturnType<typeof readySite>>
beforeEach(async () => {
  site = await readySite()
  return site.close
})

let folder: ReturnType<typeof lessonsFolder>
beforeAll(() => {
  folder = lessonsFolder(REAL_LESSONS)
})
afterAll(() => folder.remove())

const ask = <T extends Record<string, unknown>>(text: string): Promise<T[]> => query<T>(site.url, text)
/** Le passage complet, comme sur le serveur ; rend ce que le journal montre. */
async function fill(root = folder.root, failed = 0): Promise<string> {
  const lines: string[] = []
  expect(await fillSite({ root, say: (line) => lines.push(line) }), lines.join("\n")).toBe(failed)
  return lines.join("\n")
}
const statuses = async (): Promise<Record<string, string>> =>
  Object.fromEntries(
    (await ask<{ slug: string; status: string }>("SELECT slug, status FROM courses")).map(({ slug, status }) => [slug, status]),
  )

/** Les devoirs en cours : leur classe, leur leçon, et si le devoir vient d'avant les données d'essai. */
const homework = () =>
  ask<{ classroom: number; exercise: number; slug: string; dueOn: string | null; batch: string | null }>(`
    SELECT a.classroom_id::int AS classroom, e.id::int AS exercise, c.slug, a.due_on::text AS "dueOn", a.batch_public_id AS batch
    FROM classroom_assignments a JOIN exercises e ON e.id = a.assignable_id JOIN courses c ON c.id = e.course_id
    WHERE a.status = 'active' ORDER BY a.id`)

it("sans vraie leçon, rien ne bouge", async () => {
  expect((await untouchedSamples()).map(({ slug }) => slug).sort()).toEqual([...SAMPLE_SLUGS].sort())
  const before = await everyRow(site.url)
  expect(await retireSamples()).toMatchObject({
    archived: [],
    redirected: 0,
    moved: 0,
    left: expect.arrayContaining(["thales", "le-recit"]),
  })
  expect(await everyRow(site.url)).toEqual(before)
})

it("avec les vraies leçons : les fictives sont archivées, jamais supprimées ; les devoirs et la séance suivent ; un second passage ne change rien", async () => {
  // Le porteur donne Thalès à la 3ème 8, puis écrit sa propre leçon.
  await query(
    site.url,
    `INSERT INTO classroom_assignments (public_id, classroom_id, assignable_type, assignable_id, assigned_by_id, assigned_at, status, due_on, created_at, updated_at)
     SELECT 'DevoirPorteur1', 13, 'Exercise', (SELECT min(id) FROM exercises WHERE course_id = 3 AND status = 'published'), assigned_by_id, assigned_at, 'active', assigned_at::date + 2, created_at, updated_at
     FROM classroom_assignments WHERE id = 1`,
  )
  await query(
    site.url,
    `INSERT INTO courses (name, slug, level_id, material_id, author_id, status, subtitle, created_at, updated_at)
     SELECT 'Ma leçon', 'ma-lecon', level_id, material_id, author_id, 'published', subtitle, created_at, updated_at FROM courses WHERE id = 3`,
  )
  const [before] = await ask<{ rows: number }>("SELECT (SELECT count(*) FROM courses) + (SELECT count(*) FROM exercise_sessions) AS rows")
  const given = (await homework()).length

  const journal = await fill()

  expect(journal).toContain("leçons fictives : 4 archivée(s)")
  expect(await statuses()).toMatchObject({
    // Remplacées sur place par les vraies.
    "barycentre-et-lignes-de-niveaux": "published",
    "masse-et-poids-d-un-corps": "published",
    ...{ thales: "archived", "la-cellule": "archived", "limites-de-fonctions": "archived" },
    // la-respiration l'était déjà.
    ...{ "la-respiration": "archived", "la-colonisation": "archived" },
    // Aucune vraie leçon de français en 2nde A dans ce dossier.
    "le-recit": "published",
    "ma-lecon": "published",
  })
  const [after] = await ask<{ rows: number }>("SELECT (SELECT count(*) FROM courses) + (SELECT count(*) FROM exercise_sessions) AS rows")
  expect(Number(after?.rows)).toBeGreaterThan(Number(before?.rows))

  const now = await homework()
  expect(now.length).toBeGreaterThanOrEqual(given)
  for (const { slug } of now) expect(["thales", "la-cellule"]).not.toContain(slug)
  expect(new Set(now.map(({ classroom, exercise }) => `${classroom}-${exercise}`)).size).toBe(now.length)
  expect(now.filter(({ classroom }) => classroom === 13)).toEqual([
    expect.objectContaining({ slug: "proprietes-de-thales-dans-un-triangle", dueOn: expect.any(String) }),
  ])
  // L'ancien devoir garde ses copies, sur une leçon archivée.
  expect(await ask("SELECT status FROM classroom_assignments WHERE public_id = 'DevoirPorteur1'")).toEqual([{ status: "archived" }])
  // La séance à venir s'ouvre sur des exercices qui existent, d'une leçon publiée.
  expect(
    await ask(`SELECT c.status, (SELECT count(*)::int FROM exercises e WHERE e.public_id = ANY(s.exercise_public_ids) AND e.course_id = c.id) > 0 AS usable
      FROM study_room_sessions s JOIN courses c ON c.id = s.course_id WHERE s.closed_at IS NULL AND s.starts_at > now()`),
  ).toEqual(expect.arrayContaining([{ status: "published", usable: true }]))

  const settled = await everyRow(site.url)
  expect(await fill()).toContain("leçons fictives : 0 archivée(s), 0 devoir(s) et 0 séance(s)")
  expect(await everyRow(site.url)).toEqual(settled)
})

it("une leçon fictive retouchée par l'équipe, ou republiée après l'archivage, n'est plus touchée", async () => {
  await query(site.url, "UPDATE courses SET name = 'Thalès, ma version' WHERE slug = 'thales'")
  await fill()
  expect(await statuses()).toMatchObject({ thales: "published", "la-cellule": "archived" })
  await query(site.url, "UPDATE courses SET status = 'published' WHERE slug = 'la-cellule'")
  await fill()
  expect(await statuses()).toMatchObject({ thales: "published", "la-cellule": "published" })
})

it("tout contenu retouché compte, jusqu'à l'explication d'une question ; publier, archiver ou dater n'en est pas un", async () => {
  const first = (table: string, slug: string): string => {
    const exercises = `SELECT e.id FROM exercises e JOIN courses c ON c.id = e.course_id WHERE c.slug = '${slug}'`
    if (table === "exercises") return `(SELECT min(id) FROM (${exercises}) AS e)`
    const questions = `SELECT id FROM questions WHERE exercise_id IN (${exercises})`
    if (table === "questions") return `(SELECT min(id) FROM (${questions}) AS q)`
    return `(SELECT min(id) FROM answers WHERE question_id IN (${questions}))`
  }
  await ask(`UPDATE questions SET explanation = 'Mon explication' WHERE id = ${first("questions", "la-cellule")}`)
  await ask(`UPDATE exercises SET hint = 'Mon indice' WHERE id = ${first("exercises", "thales")}`)
  await ask(`UPDATE answers SET position = position + 10 WHERE id = ${first("answers", "le-recit")}`)
  await ask("UPDATE courses SET figures = '[{\"key\": \"ma-figure\"}]' WHERE slug = 'la-colonisation'")
  await ask("UPDATE exercises SET status = 'draft', published_at = now(), updated_at = now()")

  expect((await untouchedSamples()).map(({ slug }) => slug)).toEqual(
    expect.arrayContaining(["limites-de-fonctions", "la-respiration", "barycentre-et-lignes-de-niveaux", "masse-et-poids-d-un-corps"]),
  )
  expect(await untouchedSamples()).toHaveLength(4)

  await fill()
  expect(await statuses()).toMatchObject({ "la-cellule": "published", thales: "published", "limites-de-fonctions": "archived" })
})

it("refuse la production et une base qu'elle n'a pas préparée, sans rien écrire", async () => {
  const before = await everyRow(site.url)
  configure({ ...config(), deployment: "Production" })
  await expect(fillSite({ root: folder.root, say: () => {} })).rejects.toThrow("production")
  configure({ ...config(), deployment: "Staging" })
  await query(site.url, "DROP TABLE preparation.done")
  await expect(fillSite({ root: folder.root, say: () => {} })).rejects.toThrow("n'a pas été préparée")
  expect(await everyRow(site.url)).toEqual(before)
})

it("un dossier de leçons absent : la panne est dite, la suite tourne et rien n'est perdu", async () => {
  const before = await homework()
  const journal = await fill("/dossier/absent", 1)
  expect(journal).toContain("[essai] leçons EN PANNE, le site continue : aucune leçon trouvée dans le dossier")
  expect(journal).toContain("remises à plus tard")
  expect(await homework()).toEqual(before)
})
