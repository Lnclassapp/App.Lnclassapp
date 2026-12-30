// Le chargement des vraies leçons sur le site de test : ce qu'une personne a décidé à l'écran reste, et une panne se voit.
import pg from "pg"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { fillSite } from "./fill-site.ts"
import { query } from "./support.ts"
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
/** Le passage complet, comme sur le serveur : ce que le journal montre, et le nombre d'étapes en panne. */
async function pass(root = folder.root): Promise<{ failed: number; journal: string }> {
  const lines: string[] = []
  const failed = await fillSite({ root, say: (line) => lines.push(line) })
  return { failed, journal: lines.join("\n") }
}
/** Le même dossier avec une leçon de plus ou changée, effacé après usage. */
async function passWith(lessons: Parameters<typeof lessonsFolder>[0]): Promise<{ failed: number; journal: string }> {
  const other = lessonsFolder(lessons)
  try {
    return await pass(other.root)
  } finally {
    other.remove()
  }
}
const lesson = async (name: string) =>
  (
    await ask<{ slug: string; status: string; drafts: number; published: number }>(`
      SELECT c.slug, c.status, count(e.id) FILTER (WHERE e.status = 'draft')::int AS drafts,
             count(e.id) FILTER (WHERE e.status = 'published')::int AS published
      FROM courses c LEFT JOIN exercises e ON e.course_id = c.id WHERE c.name = '${name}' GROUP BY c.id ORDER BY c.id`)
  )[0]

describe("un fichier inchangé", () => {
  it("la leçon que l'équipe a archivée et l'exercice qu'elle a remis en brouillon restent ainsi", async () => {
    expect(await pass()).toMatchObject({ failed: 0 })
    await ask("UPDATE courses SET status = 'archived', archived_at = now() WHERE name = 'Les forces'")
    await ask(`UPDATE exercises SET status = 'draft'
      WHERE id = (SELECT min(e.id) FROM exercises e JOIN courses c ON c.id = e.course_id WHERE c.name = 'La digestion des aliments')`)

    expect(await pass()).toMatchObject({ failed: 0 })

    expect(await lesson("Les forces")).toMatchObject({ status: "archived" })
    expect(await lesson("La digestion des aliments")).toMatchObject({ status: "published", drafts: 1 })
  })

  it("une publication qui n'a jamais abouti est reprise, et le journal nomme la leçon", async () => {
    await pass()
    // Une leçon créée, puis une leçon remplacée sur place : la seconde reste publiée, son contenu neuf attend.
    await ask("UPDATE courses SET status = 'draft', published_at = NULL WHERE name = 'Les forces'")
    for (const table of ["essentials", "exercises"])
      await ask(`UPDATE ${table} SET status = 'draft', published_at = NULL
        WHERE course_id IN (SELECT id FROM courses WHERE name = 'Les forces' OR slug = 'masse-et-poids-d-un-corps')`)

    const { failed, journal } = await pass()

    expect(failed).toBe(0)
    expect(await lesson("Les forces")).toMatchObject({ status: "published", drafts: 0 })
    expect(await lesson("Masse et poids d'un corps".replace("'", "''"))).toMatchObject({ status: "published", drafts: 0 })
    expect(journal).toMatch(/forces\.json : republished/)
  })
})

describe("une leçon écrite à l'écran, du même nom qu'une leçon du dépôt", () => {
  const written = () =>
    ask(`INSERT INTO courses (name, slug, subtitle, level_id, material_id, author_id, status, created_at, updated_at)
      SELECT 'Les forces', 'les-forces-du-prof', 'Ma version', c.level_id, c.material_id, c.author_id, 'published', now(), now()
      FROM courses c WHERE c.slug = 'masse-et-poids-d-un-corps'`)

  it("reste telle quelle, le journal la nomme à chaque passage, et rien d'autre n'est retenu", async () => {
    await written()
    for (const _ of [1, 2]) {
      const { failed, journal } = await pass()
      expect(failed).toBe(0)
      expect(journal).toContain("leçon écrite à l'écran et laissée en place : les-forces-du-prof")
      expect(await ask("SELECT slug, subtitle FROM courses WHERE name = 'Les forces'")).toEqual([
        { slug: "les-forces-du-prof", subtitle: "Ma version" },
      ])
    }
    // Les fictives connues, elles, sont devenues vraies.
    expect(await lesson("Barycentre et lignes de niveaux")).toMatchObject({ status: "published", slug: "barycentre-et-lignes-de-niveaux" })
  })

  it("une leçon venue d'un chargement automatique suit son fichier quand il change", async () => {
    await pass()
    const [before] = await ask<{ id: number }>("SELECT id::int AS id FROM courses WHERE name = 'Les forces'")
    const changed = await passWith(REAL_LESSONS.map((one) => (one.name === "Les forces" ? { ...one, name: "Les  forces" } : one)))

    expect(changed.failed).toBe(0)
    expect(changed.journal).not.toContain("laissée en place")
    const [last] = await ask<{ replaced: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM essentials WHERE course_id = ${before?.id} AND created_at > (SELECT created_at FROM courses WHERE id = ${before?.id})) AS replaced`,
    )
    expect(last).toEqual({ replaced: true })
  })
})

describe("un chargement en panne compte pour une étape en panne, et la suite tourne", () => {
  const broken = ({ failed, journal }: { failed: number; journal: string }): string => {
    expect(failed, journal).toBe(1)
    expect(journal).toContain("[essai] notifications")
    return journal.split("\n").find((line) => line.startsWith("[essai] leçons EN PANNE")) ?? journal
  }

  it("un autre démarrage tient le verrou", async () => {
    const other = new pg.Client({ connectionString: site.url })
    await other.connect()
    try {
      await other.query("SELECT pg_advisory_lock(hashtext('contenus:charger'))")
      expect(broken(await pass())).toContain("rien n'a été chargé")
    } finally {
      await other.end()
    }
  })

  it("le dossier est absent ou vide", async () => {
    expect(broken(await pass("/dossier/absent"))).toContain("aucune leçon trouvée")
  })

  it("une leçon est refusée : les autres sont chargées", async () => {
    const result = await passWith(REAL_LESSONS.map((one) => (one.name === "Les forces" ? { ...one, level: "Niveau inconnu" } : one)))
    expect(broken(result)).toContain("1 leçon(s) en échec sur 9")
    expect(await lesson("La digestion des aliments")).toMatchObject({ status: "published" })
  })
})
