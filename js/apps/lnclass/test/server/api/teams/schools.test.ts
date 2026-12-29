import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { describe, expect, it } from "vitest"
import type { EditSchoolModel, SchoolModel, SchoolsModel } from "#contracts/teams/schools.ts"
import routes from "#server/api/teams/schools.routes.ts"
import { SchoolOptionsQuery } from "#server/infrastructure/school/queries/school-options-query.ts"
import { attach, countQueries, drena, material, school, teacher, teaches } from "../../../school/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, daysAgo, direction, enrol, outsiders, refusal, seen, structure, YEAR } from "./structure-support.ts"

withDatabase()
testApp(routes)

const LIST = "/api/teams/schools"
const path = ({ public_id }: { public_id: string }) => `${LIST}/${public_id}` as const
const done = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
const invalid = (errors: object) => ({ status: 422, json: { errors } })
const list = async (client: Awaited<ReturnType<typeof signInAs>>, query: Record<string, string> = {}) =>
  (await client.get<SchoolsModel>(`${LIST}?${new URLSearchParams(query)}`)).json
const namesIn = ({ schools }: SchoolsModel) => schools.map(({ name }) => name)
const statusOf = async ({ id }: { id: number }) =>
  (await db().selectFrom("schools").select("status").where("id", "=", id).executeTakeFirst())?.status ?? null
const account = (of: { id: number }, owner: { id: number } | null, stage = "prospect") =>
  create("crm_accounts", { school_id: of.id, owner_id: owner?.id ?? null, stage })
const values = (of: { public_id: string }, given: object = {}) => ({
  drena_public_id: of.public_id,
  name: "Lycée Classique d'Abidjan",
  sigle: "LCA",
  school_type: "public",
  status: "active",
  cycle: "both",
  ...given,
})

it(
  "l'équipe seule sur les huit routes ; un établissement inconnu donne 404",
  inRollback(async () => {
    const lycee = await school()
    const one = path(lycee)
    const body = values(await drena())
    const rights = { ...outsiders, team: 200 }
    for (const read of [LIST, one, `${one}/edit`, `${one}/deactivation`, `${one}/deletion`] as const)
      await expectRights(`GET ${read}`, rights)
    await expectRights(`PATCH ${one}`, rights, { body })
    await expectRights(`PATCH ${one}/deactivate`, rights)
    await expectRights(`DELETE ${one}`, rights)
    expect(await statusOf(lycee)).toBe("active")

    const member = await signInAs("team")
    const unknown = path({ public_id: "sch-inconnue" })
    for (const read of ["", "/edit", "/deactivation", "/deletion"]) expect((await member.get(`${unknown}${read}`)).status).toBe(404)
    expect((await member.patch(unknown, body)).status).toBe(404)
    expect((await member.patch(`${unknown}/deactivate`)).status).toBe(404)
    expect((await member.delete(unknown)).status).toBe(404)
  }),
)

it(
  "SC-03 : aucune route ne crée d'établissement",
  inRollback(async () => {
    const member = await signInAs("team")
    expect((await member.get(`${LIST}/new`)).status).toBe(404)
    expect((await member.post(LIST, values(await drena()))).status).toBe(404)
    expect(await db().selectFrom("schools").select("id").execute()).toEqual([])
  }),
)

describe("la liste", () => {
  it(
    "SC-03, SC-04, IE-21 : la liste nationale par nom, sans code ni identifiant interne",
    inRollback(async () => {
      const [abidjan, bouake] = [await drena("Abidjan 1"), await drena("Bouaké")]
      const lycee = await school({ drena_id: abidjan.id, name: "Lycée Classique", sigle: "LCA", school_type: "mixed", cycle: "first" })
      await create("classrooms", { school_id: lycee.id, school_year: YEAR })
      await teacher({ school: lycee })
      await school({ drena_id: bouake.id, name: "Collège Moderne" })
      const member = await signInAs("team", { team_role: "admin" })
      const reply = await member.get<SchoolsModel>(LIST)
      expect(reply.json).toMatchObject({ filters: {}, totalCount: 2, page: 1, pages: 1, schoolYear: YEAR })
      expect(reply.json).toMatchObject({ canManageCrm: true, canRegenerateCodes: true })
      expect(namesIn(reply.json)).toEqual(["Collège Moderne", "Lycée Classique"])
      expect(reply.json.schools[1]).toEqual({
        publicId: lycee.public_id,
        name: "Lycée Classique",
        sigle: "LCA",
        drenaName: "Abidjan 1",
        schoolType: "mixed",
        cycle: "first",
        status: "active",
        classroomsCount: 1,
        teachersCount: 1,
        crm: { stage: "registered", ownerName: null },
      })
      expect(reply.json.drenas).toEqual([
        { publicId: abidjan.public_id, name: "Abidjan 1" },
        { publicId: bouake.public_id, name: "Bouaké" },
      ])
      for (const secret of [lycee.school_code, SchoolCode.display(lycee.school_code), lycee.team_invite_token])
        expect(reply.text).not.toContain(secret)
      expect((await list(await signInAs("team", { team_role: "field" }))).canRegenerateCodes).toBe(false)
    }),
  )

  it(
    "SC-04 : les filtres se combinent et reviennent tels quels ; cinquante lignes par page",
    inRollback(async () => {
      const abidjan = await drena("Abidjan 1")
      for (let index = 0; index < 51; index++)
        await school({ drena_id: abidjan.id, name: `Lycée ${String(index).padStart(2, "0")}`, school_type: "private" })
      await school({ name: "Lycée public" })
      const member = await signInAs("team")
      const filters = { drena: abidjan.public_id, school_type: "private", cycle: "both", status: "active", search: "lycée" }
      const first = await list(member, filters)
      expect(first).toMatchObject({ filters, totalCount: 51, page: 1, pages: 2 })
      expect(first.schools).toHaveLength(50)
      expect(namesIn(await list(member, { drena: abidjan.public_id, school_type: "private", page: "2" }))).toEqual(["Lycée 50"])
    }),
  )

  it(
    "CP-10, FU-46 : cherché par nom ou sigle, sans casse ni accent ; pas par le code national",
    inRollback(async () => {
      await school({ name: "Lycée Classique", sigle: "LCA", national_code: "012345" })
      await school({ name: "Lycée Moderne de Cocody" })
      const member = await signInAs("team")
      for (const [search, found] of [
        ["012345", []],
        ["Lycee classique", ["Lycée Classique"]],
        ["LCA", ["Lycée Classique"]],
        ["COC", ["Lycée Moderne de Cocody"]],
      ] as const)
        expect(namesIn(await list(member, { search })), search).toEqual(found)
    }),
  )

  it(
    "CA-21 : étape et responsable ; « me » est le membre connecté, « none » les écoles de personne",
    inRollback(async () => {
      // Le collègue d'abord : « me » ne doit pas être le premier compte venu.
      const other = await create("users", { role: "team", team_role: "admin", first_name: "Yao", last_name: "Brou" })
      const field = await signInAs("team", { team_role: "field", first_name: "Awa", last_name: "Bamba" })
      await account(await school({ name: "Collège A" }), field.user, "demo_done")
      await account(await school({ name: "Collège B" }), other, "demo_done")
      await account(await school({ name: "Collège C" }), field.user)
      await school({ name: "Collège D" })
      const mine = await list(field, { stage: "demo_done", owner: "me" })
      expect(mine.filters).toEqual({ stage: "demo_done", owner: "me" })
      expect(mine.schools).toMatchObject([{ name: "Collège A", crm: { stage: "demo_done", ownerName: "Awa Bamba" } }])
      expect(mine.owners).toEqual([
        { publicId: field.user.public_id, name: "Awa Bamba" },
        { publicId: other.public_id, name: "Yao Brou" },
      ])
      expect(namesIn(await list(field, { owner: other.public_id }))).toEqual(["Collège B"])
      expect(namesIn(await list(field, { owner: "none" }))).toEqual(["Collège D"])
    }),
  )

  it(
    "CA-01 : « content » a la liste d'avant : ni étape, ni responsable, et leurs filtres ne comptent pas",
    inRollback(async () => {
      const owner = await create("users", { role: "team", team_role: "field" })
      await account(await school({ name: "Collège A" }), owner, "demo_done")
      await school({ name: "Collège B" })
      const seenBy = await list(await signInAs("team", { team_role: "content" }), { stage: "demo_done", owner: "me" })
      expect(seenBy).toMatchObject({ filters: {}, canManageCrm: false, owners: [], totalCount: 2 })
      expect(seenBy.schools.map(({ crm }) => crm)).toEqual([null, null])
    }),
  )

  it(
    "CA-21 : le nombre de requêtes ne suit pas le nombre d'établissements",
    inRollback(async () => {
      const field = await signInAs("team", { team_role: "field" })
      const seed = async (times: number) => {
        for (let index = 0; index < times; index++) {
          const lycee = await school()
          await teacher({ school: lycee })
          await account(lycee, field.user)
        }
      }
      const count = () => countQueries(() => list(field, { stage: "registered", owner: "me" }))
      await seed(2)
      const few = await count()
      await seed(8)
      expect(few).toBeGreaterThan(0)
      expect(await count()).toBe(few)
    }),
  )
})

describe("la fiche", () => {
  const show = async (of: { public_id: string }, client: Awaited<ReturnType<typeof signInAs>>, query = "") =>
    (await client.get<SchoolModel>(`${path(of)}${query}`)).json

  it(
    "SC-05, CE-06, IE-08, RM-13 : l'en-tête, le code et le lien d'invitation de l'équipe",
    inRollback(async () => {
      const abidjan = await drena("Abidjan 1")
      const rotatedAt = new Date("2026-10-16T09:00:00.000Z")
      const code = { school_code: "k7m4qz", school_code_rotated_at: rotatedAt, national_code: "012345" }
      const lycee = await school({ drena_id: abidjan.id, name: "Lycée Classique", sigle: "LCA", ...code })
      const model = await show(lycee, await signInAs("team", { team_role: "field" }))
      expect(lycee.team_invite_token).toMatch(/^[0-9a-f]{12}$/)
      expect(model.school).toEqual({
        publicId: lycee.public_id,
        name: "Lycée Classique",
        sigle: "LCA",
        drenaName: "Abidjan 1",
        schoolType: "public",
        cycle: "both",
        status: "active",
        nationalCode: "012345",
        code: {
          schoolCode: "K7M-4QZ",
          inviteUrl: `http://localhost/i/${lycee.team_invite_token}`,
          rotatedAt: rotatedAt.toISOString(),
        },
        canRegenerateCodes: false,
      })
      expect(model).toMatchObject({ canManageCrm: true, schoolYear: YEAR, classroomsCount: 0, levels: [], teachers: [], joinRequests: [] })
      const never = await show(await school(), await signInAs("team", { team_role: "admin" }))
      expect(never.school).toMatchObject({ nationalCode: null, canRegenerateCodes: true, code: { rotatedAt: null } })
      expect((await show(lycee, await signInAs("team", { team_role: "content" }))).canManageCrm).toBe(false)
    }),
  )

  it(
    "CN-01, SC-05 : les classes actives de l'année, par niveau ; le lien d'une classe archivée ne part pas",
    inRollback(async () => {
      const { school: lycee, open, d } = await structure()
      const sixth = await open("6ème 1")
      await open("6ème 2")
      await open("6ème 9", "6eme", { school_year: "2020-2021" })
      const tle = await open("Tle D 1", "tle", { series_id: d.id, status: "archived", archived_at: daysAgo(1) })
      const old = await open("Tle D 2", "tle", { series_id: d.id, status: "archived", archived_at: daysAgo(30) })
      await enrol(sixth, 2)
      const awa = await teacher({ school: lycee, first_name: "Awa", last_name: "Koné" })
      await create("teacher_classrooms", { teacher_id: awa.id, classroom_id: sixth.id })
      const member = await signInAs("team")
      const model = await show(lycee, member)
      expect(model.classroomsCount).toBe(2)
      expect(model.levelClassrooms.map(({ key, count, open: isOpen }) => [key, count, isOpen])).toEqual([
        ["6eme", 2, true],
        ["5eme", 0, true],
        ["tle-d", 0, true],
      ])
      expect(model.levels.map(({ slug, hiddenCount }) => [slug, hiddenCount])).toEqual([
        ["6eme", 0],
        ["tle", 1],
      ])
      const joinUrl = `http://localhost/c/${sixth.link_token}`
      const shown = { name: "6ème 1", status: "active", studentsCount: 2, teacherNames: ["Awa Koné"], joinUrl }
      expect(model.levels[0]?.classrooms[0]).toEqual({ publicId: sixth.public_id, ...shown })
      expect(model.levels[1]?.archived).toMatchObject([{ publicId: tle.public_id, joinUrl: null }])
      expect(model.archivesShown).toBe(false)
      const all = await show(lycee, member, "?archives=1")
      expect(all.archivesShown).toBe(true)
      expect((await show(lycee, member, "?archives=1&archives=0")).archivesShown).toBe(false)
      expect(all.levels[1]?.archived.map(({ publicId }) => publicId)).toEqual([tle.public_id, old.public_id])
      const draft = await school({ status: "draft" })
      await open("6ème 1", "6eme", { school_id: draft.id })
      expect((await show(draft, member)).levels[0]?.classrooms).toMatchObject([{ joinUrl: null }])
    }),
  )

  it(
    "ME, IE-15 : chaque enseignant, ses matières ici, sa voie d'arrivée ; un parrain anonymisé n'est pas nommé",
    inRollback(async () => {
      const lycee = await school()
      const svt = await material("SVT")
      const arrive = (first_name: string, last_name: string, joinedVia: string, given: object = {}) =>
        teacher({ school: lycee, first_name, last_name, joinedVia, materials: [], ...given })
      const awa = await arrive("Awa", "Koné", "standard", { materials: [svt] })
      const yao = await arrive("Yao", "Brou", "colleague")
      const ama = await arrive("Ama", "Diallo", "direction", { anonymized_at: daysAgo(1) })
      const ali = await arrive("Ali", "Bamba", "colleague")
      const elsewhere = await teacher({ first_name: "Ibrahim", last_name: "Koné" })
      await attach(elsewhere, lycee)
      for (const [referrer, referee] of [
        [awa, yao],
        [ama, ali],
      ] as const)
        await create("referrals", { referrer_id: referrer.id, referee_id: referee.id, school_id: lycee.id, source: "link" })
      const { teachers } = await show(lycee, await signInAs("team"))
      expect(teachers.map(({ name, joinedVia, referrerName, primary }) => [name, joinedVia, referrerName, primary])).toEqual([
        ["Ali Bamba", "colleague", null, true],
        ["Yao Brou", "colleague", "Koné Awa", true],
        ["Ama Diallo", "direction", null, true],
        ["Awa Koné", "standard", null, true],
        ["Ibrahim Koné", "standard", null, false],
      ])
      expect(teachers[3]?.materials).toEqual([{ name: "SVT", category: "science" }])
    }),
  )

  it(
    "ID-18, CP-12 : la direction, celle qui est retirée, et les demandes en attente",
    inRollback(async () => {
      const lycee = await school()
      const kofi = await direction(lycee, { first_name: "Kofi", last_name: "Yao" }, { joined_via: "code", created_at: daysAgo(1) })
      await direction(lycee, { first_name: "Aya", last_name: "Koné" }, { archived_at: daysAgo(2) })
      const awa = await teacher({ school: null, first_name: "Awa", last_name: "Koné", contact: "0501020304" })
      await teaches(awa, lycee, [await material("SVT")])
      const request = await create("school_join_requests", { school_id: lycee.id, teacher_id: awa.id, status: "pending" })
      const other = { school_id: lycee.id, decided_at: new Date(), decided_via: "team" }
      await create("school_join_requests", { ...other, status: "rejected" })
      const { staff, joinRequests } = await show(lycee, await signInAs("team", { team_role: "field" }))
      expect(staff).toMatchObject({ staff: [{ publicId: kofi.public_id, removable: true }], byCodeCount: 1, codeCap: 3, canRestore: true })
      expect(staff.archived).toMatchObject([{ name: "Aya Koné" }])
      // ID-21 : « content » voit les deux blocs, sans aucun geste.
      const read = (await show(lycee, await signInAs("team", { team_role: "content" }))).staff
      expect(read).toMatchObject({
        staff: [{ removable: false }],
        archived: [{ name: "Aya Koné" }],
        canRestore: false,
        canChangePosition: false,
      })
      expect(joinRequests).toEqual([
        {
          publicId: request.public_id,
          name: "Awa Koné",
          contact: "0501020304",
          materials: [{ name: "SVT", category: "science" }],
          createdAt: request.created_at.toISOString(),
        },
      ])
    }),
  )
})

describe("la modification", () => {
  it(
    "SC-06, SC-09 : la fiche change, tracée ; aucune classe n'est créée ni supprimée",
    inRollback(async () => {
      const lycee = await school({ name: "Lycée Classique" })
      for (let index = 0; index < 3; index++) await create("classrooms", { school_id: lycee.id })
      const classrooms = () => db().selectFrom("classrooms").select("id").orderBy("id").execute()
      const before = await classrooms()
      const bouake = await drena("Bouaké")
      const body = values(bouake, { school_type: "private", cycle: "first", status: "draft", national_code: "023 456" })
      // « content » modifie aussi un établissement (CA-01).
      const member = await signInAs("team", { team_role: "content" })
      expect(seen(await member.patch(path(lycee), body))).toEqual(done("Établissement « Lycée Classique d'Abidjan » enregistré."))
      const { json } = await member.get<EditSchoolModel>(`${path(lycee)}/edit`)
      expect(json.values).toEqual({ ...body, national_code: "023456" })
      expect(json.drenas.map(({ name }) => name)).toContain("Bouaké")
      expect(await classrooms()).toEqual(before)
      expect(await audits()).toMatchObject([{ action: "school.changed", actor_id: member.user.id, subject_id: lycee.id }])
    }),
  )

  it.each([
    ["un nom vide et un cycle inconnu", { name: "", cycle: "second" }, ["name", "cycle"]],
    ["un nom déjà pris", { name: "Lycée Moderne" }, ["name"]],
    ["un code national déjà pris", { national_code: "012345" }, ["national_code"]],
    ["une DRENA disparue", { drena_public_id: "drena-disparue" }, ["drena_public_id"]],
  ])("%s : refusé sous le champ, rien ne change", async (_title, given, fields) => {
    await inRollback(async () => {
      const abidjan = await drena()
      const lycee = await school({ drena_id: abidjan.id, name: "Lycée Classique" })
      await school({ drena_id: abidjan.id, name: "Lycée Moderne", national_code: "012345" })
      const reply = await (await signInAs("team")).patch<{ errors: object }>(path(lycee), values(abidjan, given))
      expect(reply.status).toBe(422)
      expect(Object.keys(reply.json.errors).sort()).toEqual([...fields].sort())
      const kept = await db().selectFrom("schools").select("name").where("id", "=", lycee.id).executeTakeFirst()
      expect(kept).toEqual({ name: "Lycée Classique" })
      expect(await audits()).toEqual([])
    })()
  })

  it(
    "les messages des refus ; un corps sans aucun champ répond 400",
    inRollback(async () => {
      const abidjan = await drena()
      const lycee = await school({ drena_id: abidjan.id })
      const member = await signInAs("team")
      expect(seen(await member.patch(path(lycee), values(abidjan, { national_code: "12" })))).toEqual(
        invalid({ national_code: ["Le code national compte 6 chiffres."] }),
      )
      expect((await member.patch(path(lycee), {})).status).toBe(400)
    }),
  )
})

it(
  "SC-07 : désactivé, l'établissement garde classes et élèves mais quitte l'inscription ; on ne le désactive pas deux fois",
  inRollback(async () => {
    const abidjan = await drena()
    const lycee = await school({ drena_id: abidjan.id, name: "Lycée Classique" })
    await enrol(await create("classrooms", { school_id: lycee.id }))
    const offered = async () => (await new SchoolOptionsQuery().schoolsFor({ drenaPublicId: abidjan.public_id })).map(({ name }) => name)
    expect(await offered()).toEqual(["Lycée Classique"])
    const member = await signInAs("team")
    const model = { publicId: lycee.public_id, name: "Lycée Classique" }
    expect(seen(await member.get(`${path(lycee)}/deactivation`))).toEqual({ status: 200, json: model })
    expect(seen(await member.patch(`${path(lycee)}/deactivate`))).toEqual(done("Établissement « Lycée Classique » désactivé."))
    expect(await statusOf(lycee)).toBe("inactive")
    expect(await offered()).toEqual([])
    expect(await db().selectFrom("classroom_students").select("id").execute()).toHaveLength(1)
    expect((await member.get(`${path(lycee)}/deactivation`)).status).toBe(404)
    expect(seen(await member.get(`${path(lycee)}/deletion`))).toEqual({ status: 200, json: model })
  }),
)

it(
  "SC-07 : un établissement jamais utilisé est supprimé avec ses classes ; la liste filtrée n'en compte plus",
  inRollback(async () => {
    const abidjan = await drena()
    const lycee = await school({ drena_id: abidjan.id })
    await create("classrooms", { school_id: lycee.id })
    const member = await signInAs("team")
    expect(seen(await member.delete(path(lycee)))).toEqual(done("Établissement supprimé."))
    expect(await statusOf(lycee)).toBeNull()
    expect(await db().selectFrom("classrooms").select("id").execute()).toEqual([])
    const filters = { drena: abidjan.public_id }
    expect(await list(member, filters)).toMatchObject({ filters, totalCount: 0, schools: [] })
  }),
)

it.each<[string, (of: { id: number }) => Promise<unknown>]>([
  ["un élève", async (of) => enrol(await create("classrooms", { school_id: of.id }))],
  ["un enseignant", (of) => teacher({ school: of })],
  [
    "B1 : une demande, même refusée",
    (of) => create("school_join_requests", { school_id: of.id, status: "rejected", decided_at: new Date(), decided_via: "team" }),
  ],
  ["B1 : un parrainage", (of) => create("referrals", { school_id: of.id })],
])("SC-07 : un établissement qui a %s ne se supprime pas ; la confirmation se referme", async (_reference, make) => {
  await inRollback(async () => {
    const lycee = await school()
    await make(lycee)
    const message =
      "Cet établissement a des élèves, des enseignants ou des assignations : il ne peut pas être supprimé. Désactivez plutôt cet établissement."
    expect(seen(await (await signInAs("team")).delete(path(lycee)))).toEqual(refusal(422, "alert", message, true))
    expect(await statusOf(lycee)).toBe("active")
    expect(await audits()).toEqual([])
  })()
})
