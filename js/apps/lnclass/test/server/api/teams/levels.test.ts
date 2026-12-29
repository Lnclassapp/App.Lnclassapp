import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { EditLevelModel, LevelsModel } from "#contracts/teams/levels.ts"
import levels from "#server/api/teams/levels.routes.ts"
import { createClassroom, createCourse, createLevel, createSeries, linkLevelSeries } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, invalid, modelOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(levels)

const PATH = "/api/teams/levels"
const input = (given: Record<string, string> = {}) => ({ name: "6ème", position: "1", cycle: "first", ...given })
const sixth = () => createLevel("6ème", 1, "first")
const names = async () =>
  (await db().selectFrom("levels").select(["name", "slug"]).orderBy("position").execute()).map((level) => level.name)

it(
  "réservé à l'équipe",
  inRollback(async () => {
    await createLevel("Tle", 7)
    await expectRights(`GET ${PATH}`, teamOnly(200))
    await expectRights(`GET ${PATH}/new`, teamOnly(200))
    await expectRights(`GET ${PATH}/tle/edit`, teamOnly(200))
    await expectRights(`POST ${PATH}`, teamOnly(200), { body: input() })
    await expectRights(`PATCH ${PATH}/tle`, teamOnly(200), { body: input({ name: "Terminale" }) })
    await expectRights(`PUT ${PATH}/tle`, teamOnly(200), { body: input({ name: "Terminale" }) })
    await expectRights(`DELETE ${PATH}/tle`, teamOnly(200))
    expect(await names()).toEqual(["Tle"])
  }),
)

it(
  "une base neuve n'a aucun niveau ; le premier proposé est en position 1",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await modelOf(team, PATH)).toEqual({ levels: [] })
    expect(await modelOf(team, `${PATH}/new`)).toEqual({ values: { name: null, position: "1", cycle: "first" } })
  }),
)

it(
  "la liste suit les positions, avec le code, les séries, les usages et « hors plan »",
  inRollback(async () => {
    const tle = await createLevel("Tle", 7)
    const first = await sixth()
    await linkLevelSeries(tle, await createSeries("D"))
    await createClassroom({ level_id: tle.id })
    await db()
      .insertInto("classroom_plan_entries")
      .values({ school_type: "public", level_id: first.id, count: 4, created_at: new Date(), updated_at: new Date() })
      .execute()

    const none = { seriesNames: [], classroomsCount: 0, coursesCount: 0 }
    expect(await modelOf<LevelsModel>(await signInAs("team"), PATH)).toEqual({
      levels: [
        { slug: "6eme", name: "6ème", position: 1, cycle: "first", ...none, generatesClassrooms: true },
        {
          slug: "tle",
          name: "Tle",
          position: 7,
          cycle: "second",
          seriesNames: ["D"],
          classroomsCount: 1,
          coursesCount: 0,
          generatesClassrooms: false,
        },
      ],
    })
  }),
)

it(
  "propose la position suivante",
  inRollback(async () => {
    await sixth()
    expect(await modelOf(await signInAs("team"), `${PATH}/new`)).toMatchObject({ values: { position: "2", cycle: "first" } })
  }),
)

it(
  "crée un niveau, à sa place, tracé, avec son plan de classes par défaut",
  inRollback(async () => {
    await createLevel("5ème", 2, "first")
    const team = await signInAs("team")
    expect(await team.post(PATH, input())).toMatchObject(said("Niveau « 6ème » créé."))

    const level = await db().selectFrom("levels").selectAll().where("name", "=", "6ème").executeTakeFirstOrThrow()
    expect(level).toMatchObject({ slug: "6eme", position: 1, cycle: "first" })
    expect((await audits()).filter(({ action }) => action === "taxonomy.changed")).toMatchObject([
      { actor_id: team.user.id, subject_type: "Level", subject_id: level.id },
    ])
    const plan = await db()
      .selectFrom("classroom_plan_entries")
      .select(["school_type", "count"])
      .where("level_id", "=", level.id)
      .orderBy("school_type")
      .execute()
    expect(plan).toEqual([
      { school_type: "private", count: 2 },
      { school_type: "public", count: 4 },
    ])
    expect((await modelOf<LevelsModel>(team, PATH)).levels[0]).toMatchObject({ slug: "6eme", generatesClassrooms: true })
  }),
)

it(
  "refuse une saisie sur ses champs, sans rien écrire",
  inRollback(async () => {
    const team = await signInAs("team")
    const reply = await team.post<{ errors: Record<string, string[]> }>(PATH, input({ name: "a".repeat(21), position: "sept", cycle: "" }))
    expect(reply.status).toBe(422)
    expect(reply.json.errors).toMatchObject({ position: ["n'est pas un nombre"], cycle: [expect.any(String)], name: [expect.any(String)] })
    expect(await team.post(PATH, input({ position: "-1" }))).toMatchObject(invalid({ position: ["doit être supérieur ou égal à 0"] }))
    expect((await team.post(PATH, {})).status).toBe(400)
    expect((await team.post(PATH, { name: ["6ème"] })).status).toBe(400)
    // Un champ d'une autre forme parmi d'autres est ignoré, comme s'il manquait.
    expect(await team.post(PATH, { ...input(), name: ["6ème"] })).toMatchObject(invalid({ name: [expect.any(String)] }))
    expect(await countOf("levels")).toBe(0)
  }),
)

it(
  "un nom ou une position déjà pris est refusé sur son champ",
  inRollback(async () => {
    await sixth()
    const team = await signInAs("team")
    expect(await team.post(PATH, input({ position: "2" }))).toMatchObject(invalid({ name: ["est déjà pris par un autre niveau"] }))
    expect(await team.post(PATH, input({ name: "5ème" }))).toMatchObject(invalid({ position: ["est déjà prise par un autre niveau"] }))
    expect(await countOf("levels")).toBe(1)
  }),
)

it(
  "la fiche à modifier est remplie ; renommer garde le code",
  inRollback(async () => {
    await sixth()
    const team = await signInAs("team")
    expect(await modelOf<EditLevelModel>(team, `${PATH}/6eme/edit`)).toEqual({
      slug: "6eme",
      values: { name: "6ème", position: "1", cycle: "first" },
    })
    expect(await team.patch(`${PATH}/6eme`, input({ name: "" }))).toMatchObject(invalid({ name: [expect.any(String)] }))
    expect(await names()).toEqual(["6ème"])
    expect(await team.patch(`${PATH}/6eme`, input({ name: " Sixième " }))).toMatchObject(said("Niveau « Sixième » modifié."))
    expect(await db().selectFrom("levels").select(["name", "slug"]).execute()).toEqual([{ name: "Sixième", slug: "6eme" }])
  }),
)

it(
  "un niveau inconnu : 404",
  inRollback(async () => {
    const team = await signInAs("team")
    const replies = [
      await team.get(`${PATH}/inconnu/edit`),
      await team.patch(`${PATH}/inconnu`, input()),
      await team.delete(`${PATH}/inconnu`),
    ]
    expect(replies.map(({ status }) => status)).toEqual([404, 404, 404])
  }),
)

it(
  "un niveau inutilisé est supprimé",
  inRollback(async () => {
    await sixth()
    expect(await (await signInAs("team")).delete(`${PATH}/6eme`)).toMatchObject(said("Niveau supprimé."))
    expect(await countOf("levels")).toBe(0)
  }),
)

it(
  "un niveau utilisé est gardé, avec la raison : seul ce qui le retient est nommé",
  inRollback(async () => {
    const tle = await createLevel("Tle", 7)
    await linkLevelSeries(tle, await createSeries("D"))
    await createClassroom({ level_id: tle.id })
    await createCourse({ level: tle })
    await createCourse({ level: await sixth() })
    const team = await signInAs("team")

    const title = "Ce niveau est utilisé"
    expect(await team.delete(`${PATH}/tle`)).toMatchObject(
      refusedWith("« Tle » compte encore 1 série, 1 classe et 1 fiche de cours : il ne peut pas être supprimé.", title),
    )
    expect(await team.delete(`${PATH}/6eme`)).toMatchObject(
      refusedWith("« 6ème » compte encore 1 fiche de cours : il ne peut pas être supprimé.", title),
    )
    expect(await Promise.all((["levels", "level_series", "classrooms", "courses"] as const).map(countOf))).toEqual([2, 1, 1, 2])
  }),
)
