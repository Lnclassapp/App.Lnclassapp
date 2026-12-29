import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { EditCourseModel, NewCourseModel } from "#contracts/teams/courses.ts"
import courses from "#server/api/teams/courses.routes.ts"
import {
  assign,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  exerciseOf,
  linkLevelSeries,
} from "../../../catalog/queries/support.ts"
import { contentAuthor, courseText, row, writeCourseText } from "../../../catalog/repositories/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, invalid, modelOf, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(courses)

const PATH = "/api/teams/courses"
const CONTENT = "<div><strong>ADN</strong></div><ul><li>Gène</li></ul>"
const input = (given: Record<string, string> = {}) => ({
  name: "génétique et évolution",
  subtitle: "Du gène à l'espèce",
  level_slug: "tle",
  series_slug: "d",
  material_slug: "svt",
  content: CONTENT,
  ...given,
})

/** Tle avec la série D, 2nde avec la série C, et la SVT. */
async function referential() {
  const [tle, second] = [await createLevel("Tle", 7), await createLevel("2nde", 5)]
  const [d, c] = [await createSeries("D"), await createSeries("C")]
  await linkLevelSeries(tle, d)
  await linkLevelSeries(second, c)
  return { tle, second, d, c, svt: await createMaterial("SVT", { shortname: "SVT" }) }
}
const statusOf = async (id: number) => (await row("courses", id)).status

it(
  "réservé à l'équipe ; rien n'est écrit pour les autres",
  inRollback(async () => {
    const { tle, svt } = await referential()
    const course = await createCourse({ name: "Optique", level: tle, material: svt, status: "draft" })
    const path = `${PATH}/${course.slug}` as const
    await expectRights(`GET ${PATH}/new`, teamOnly(200))
    await expectRights(`GET ${path}/edit`, teamOnly(200))
    await expectRights(`POST ${PATH}`, teamOnly(200), { body: input() })
    await expectRights(`PATCH ${path}`, teamOnly(200), { body: input() })
    await expectRights(`PUT ${path}`, teamOnly(200), { body: input() })
    await expectRights(`PATCH ${path}/publish`, teamOnly(200))
    await expectRights(`PATCH ${path}/archive`, teamOnly(422))
    await expectRights(`PATCH ${path}/publish-all`, teamOnly(200))
    expect([await countOf("courses"), await statusOf(course.id), await audits()]).toEqual([1, "draft", []])
  }),
)

it(
  "les choix : niveaux, séries rangées sous leur niveau, matières ; jamais un identifiant en base",
  inRollback(async () => {
    await referential()
    await createLevel("6ème", 1, "first")
    expect(await modelOf<NewCourseModel>(await signInAs("team"), `${PATH}/new`)).toEqual({
      options: {
        levels: [
          { slug: "6eme", name: "6ème" },
          { slug: "2nde", name: "2nde" },
          { slug: "tle", name: "Tle" },
        ],
        seriesGroups: [
          { level: "2nde", series: [{ slug: "c", name: "C" }] },
          { level: "Tle", series: [{ slug: "d", name: "D" }] },
        ],
        materials: [{ slug: "svt", name: "SVT" }],
      },
    })
  }),
)

it(
  "une leçon créée est un brouillon de son auteur, son nom gardé comme saisi",
  inRollback(async () => {
    const { tle, d, svt } = await referential()
    const team = await signInAs("team")
    const reply = await team.post(PATH, input())
    expect(reply).toMatchObject(said("Fiche de cours « génétique et évolution » créée (brouillon)."))
    expect(reply.json).toMatchObject({ slug: "genetique-et-evolution" })
    const course = await db().selectFrom("courses").selectAll().executeTakeFirstOrThrow()
    expect(course).toMatchObject({
      name: "génétique et évolution",
      slug: "genetique-et-evolution",
      status: "draft",
      author_id: team.user.id,
      published_at: null,
      level_id: tle.id,
      series_id: d.id,
      material_id: svt.id,
    })
    expect(await courseText(course.id)).toContain("<strong>ADN</strong>")
  }),
)

it(
  "une saisie refusée : 422 sous chaque champ, rien n'est créé ; un corps sans aucun champ : 400",
  inRollback(async () => {
    const { tle, d, svt } = await referential()
    const team = await signInAs("team")
    expect(await team.post(PATH, input({ name: "  ", material_slug: "" }))).toMatchObject(
      invalid({ name: ["Indiquez le nom de la fiche de cours."], material_slug: ["Choisissez une matière."] }),
    )
    expect((await team.post(PATH, {})).status).toBe(400)
    expect((await team.post(PATH, { name: ["forgé"] })).status).toBe(400)
    expect(await countOf("courses")).toBe(0)

    await createCourse({ name: "Génétique", level: tle, series: d, material: svt })
    expect(await team.post(PATH, input({ series_slug: "c" }))).toMatchObject(
      invalid({ series_slug: ["Cette série n'est pas ouverte à ce niveau."] }),
    )
    expect(await team.post(PATH, input({ name: "Génétique" }))).toMatchObject(
      invalid({ name: ["Une fiche de cours de ce niveau, de cette série et de cette matière porte déjà ce nom."] }),
    )
    expect(await countOf("courses")).toBe(1)
  }),
)

it(
  "la fiche à modifier : valeurs enregistrées, contenu compris, et statut ; sans série ; inconnue",
  inRollback(async () => {
    const { tle, d, svt } = await referential()
    const course = await createCourse({ name: "Génétique", subtitle: "Du gène", level: tle, series: d, material: svt })
    await writeCourseText(course, "<div><strong>ADN</strong></div>")
    const team = await signInAs("team")
    const model = await modelOf<EditCourseModel>(team, `${PATH}/${course.slug}/edit`)
    expect(model).toMatchObject({ slug: "genetique", status: "published", options: { materials: [{ slug: "svt" }] } })
    expect(model.values).toEqual({
      name: "Génétique",
      subtitle: "Du gène",
      level_slug: "tle",
      series_slug: "d",
      material_slug: "svt",
      content: "<div><strong>ADN</strong></div>",
    })

    const philo = await createCourse({ name: "Philo", level: tle, material: svt })
    expect((await modelOf<EditCourseModel>(team, `${PATH}/${philo.slug}/edit`)).values).toMatchObject({ series_slug: null, content: "" })
    expect((await team.get(`${PATH}/inconnu/edit`)).status).toBe(404)
  }),
)

it(
  "une leçon modifiée garde son adresse, son statut et son auteur",
  inRollback(async () => {
    const { tle, second, d, svt } = await referential()
    const author = await contentAuthor()
    const course = await createCourse({ name: "Génétique", level: tle, series: d, material: svt, author_id: author.id, status: "draft" })
    const team = await signInAs("team")
    const changed = input({ name: "Génétique et évolution", series_slug: "", level_slug: "2nde", content: "<div>Nouveau</div>" })
    expect(await team.patch(`${PATH}/genetique`, changed)).toMatchObject(said("Fiche de cours « Génétique et évolution » modifiée."))
    expect(await row("courses", course.id)).toMatchObject({
      name: "Génétique et évolution",
      slug: "genetique",
      status: "draft",
      author_id: author.id,
      level_id: second.id,
      series_id: null,
    })
    expect(await courseText(course.id)).toBe("<div>Nouveau</div>")

    expect(await team.patch(`${PATH}/genetique`, input({ name: "" }))).toMatchObject(
      invalid({ name: ["Indiquez le nom de la fiche de cours."] }),
    )
    expect((await row("courses", course.id)).name).toBe("Génétique et évolution")
    expect((await team.patch(`${PATH}/inconnu`, input())).status).toBe(404)
  }),
)

it(
  "une leçon assignée ne quitte pas le niveau ni la série de la classe ; elle s'élargit, et change une fois l'assignation retirée",
  inRollback(async () => {
    const { tle, d, c, svt } = await referential()
    const third = await createLevel("3ème", 4, "first")
    await linkLevelSeries(tle, c)
    const course = await createCourse({ name: "Génétique", level: tle, series: d, material: svt })
    const classroom = await createClassroom({ level_id: tle.id, series_id: d.id })
    const assignment = await assign(classroom, await exerciseOf(await createEssential(course)))
    const team = await signInAs("team")
    const update = (given: Record<string, string>) => team.patch(`${PATH}/genetique`, input({ name: "Génétique", ...given }))
    const placed = async () => {
      const { level_id, series_id } = await row("courses", course.id)
      return [level_id, series_id]
    }

    for (const taxonomy of [{ level_slug: "3eme", series_slug: "" }, { series_slug: "c" }]) {
      const reply = await update(taxonomy)
      expect(reply.status).toBe(422)
      expect(reply.json).toEqual({ errors: { level_slug: [expect.stringContaining("est assignée à des classes d'un autre niveau")] } })
    }
    expect(await placed()).toEqual([tle.id, d.id])

    expect((await update({ series_slug: "" })).status).toBe(200)
    expect(await placed()).toEqual([tle.id, null])
    expect((await update({ series_slug: "", name: "Génétique humaine" })).status).toBe(200)
    await db()
      .updateTable("classroom_assignments")
      .set({ status: "archived", archived_at: new Date() })
      .where("id", "=", assignment.id)
      .execute()
    expect((await update({ level_slug: "3eme", series_slug: "" })).status).toBe(200)
    expect(await placed()).toEqual([third.id, null])
  }),
)

it(
  "publier, archiver, republier ; un second envoi est refusé et la page se relit",
  inRollback(async () => {
    const course = await createCourse({ name: "Génétique", status: "draft" })
    const exercise = await exerciseOf(await createEssential(course))
    const assignment = await assign(await createClassroom(), exercise)
    const team = await signInAs("team")
    const send = (action: string, slug = "genetique") => team.patch(`${PATH}/${slug}/${action}`)
    const published = said("Fiche de cours « Génétique » publiée : elle est visible des élèves et des enseignants.")

    expect(await send("publish")).toMatchObject(published)
    const first = await row("courses", course.id)
    expect(first).toMatchObject({ status: "published", published_at: expect.any(Date) })
    expect(await send("archive")).toMatchObject(
      said("Fiche de cours « Génétique » archivée : elle n'est plus visible des élèves ni des enseignants."),
    )
    expect(await statusOf(course.id)).toBe("archived")
    expect((await row("classroom_assignments", assignment.id)).status).toBe("active")
    expect(await send("publish")).toMatchObject(published)
    expect(await row("courses", course.id)).toMatchObject({ archived_at: null, published_at: first.published_at })

    const refusal = await send("publish")
    expect(refusal.status).toBe(422)
    expect(refusal.json).toEqual({
      flash: { kind: "alert", message: expect.stringContaining("« Génétique » est déjà dans cet état") },
      refresh: true,
    })
    expect((await audits()).map(({ action, actor_id, subject_id }) => [action, actor_id, subject_id])).toEqual(
      ["archived", "published", "published"].map((status) => [`content.${status}`, team.user.id, course.id]),
    )
    expect([(await send("publish", "inconnu")).status, (await send("archive", "inconnu")).status]).toEqual([404, 404])
  }),
)

it(
  "« Tout publier » : la leçon, ses notions et leurs exercices complets ; le reste ne bouge pas et se dit à la suite",
  inRollback(async () => {
    const course = await createCourse({ name: "Génétique", status: "draft" })
    const meiosis = await createEssential(course, { name: "La méiose", status: "draft" })
    const archived = await createEssential(course, { status: "archived" })
    const complete = await exerciseOf(meiosis, { status: "draft" })
    const incomplete = await exerciseOf(meiosis, { status: "draft", questions: 0 })
    const waiting = await exerciseOf(archived, { status: "draft" })
    const imageless = await exerciseOf(meiosis, { status: "draft", questions: 1 })
    await db().updateTable("questions").set({ image_description: "Un circuit" }).where("exercise_id", "=", imageless.id).execute()

    const reply = await (await signInAs("team")).patch(`${PATH}/genetique/publish-all`)
    expect(reply.status).toBe(200)
    expect(reply.json).toEqual({
      flash: {
        kind: "notice",
        message: "Tout est publié dans « Génétique » : 1 fiche de révision publiée, 1 exercice publié.",
        also: [
          {
            kind: "warning",
            message: "1 exercice reste en brouillon : une de ses images manque ou n'a pas de texte de remplacement.",
          },
          // L'exercice d'une notion archivée n'est pas compté : il ne descend pas.
          { kind: "warning", message: "1 exercice reste en brouillon : il n'a pas de question complète." },
        ],
      },
    })
    expect(await statusOf(course.id)).toBe("published")
    expect((await row("essentials", meiosis.id)).status).toBe("published")
    expect((await row("essentials", archived.id)).status).toBe("archived")
    const exercises = [complete, incomplete, waiting, imageless]
    expect(await Promise.all(exercises.map(async ({ id }) => (await row("exercises", id)).status))).toEqual([
      "published",
      "draft",
      "draft",
      "draft",
    ])
    expect((await audits()).map(({ action, subject_type, subject_id }) => [action, subject_type, subject_id])).toEqual([
      ["content.published", "Course", course.id],
      ["content.published", "Essential", meiosis.id],
      ["content.published", "Exercise", complete.id],
    ])
  }),
)

it(
  "« Tout publier » quand tout l'est déjà le dit et n'écrit rien ; une leçon inconnue est introuvable",
  inRollback(async () => {
    await exerciseOf(await createEssential(await createCourse({ name: "Génétique" })))
    const team = await signInAs("team")
    expect((await team.patch(`${PATH}/genetique/publish-all`)).json).toEqual({
      flash: {
        kind: "notice",
        message: "Tout est publié dans « Génétique » : aucune nouvelle fiche de révision, aucun nouvel exercice.",
        also: [],
      },
    })
    expect(await audits()).toEqual([])
    expect((await team.patch(`${PATH}/inconnu/publish-all`)).status).toBe(404)
  }),
)
