import { inRollback } from "@lnclass/db/testing"
import { UpdateClassroom } from "@lnclass/domain/classroom/use-cases/update-classroom"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, expect, it, vi } from "vitest"
import type { LevelClassroomsReply } from "#contracts/school/level-classrooms.ts"
import levelClassrooms from "#server/api/school/level-classrooms.routes.ts"
import routes from "#server/api/teams/classroom-settings.routes.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { refused } from "../identity/support.ts"
import { audits, classroomOf, daysAgo, enrol, outsiders, refusal, seen, structure, update } from "./structure-support.ts"

withDatabase()
testApp([routes, levelClassrooms])
afterEach(() => vi.restoreAllMocks())

type Target = { public_id: string }
const saved = (name: string) => ({ status: 200, json: { flash: { kind: "notice", message: `Classe ${name} enregistrée.` } } })
const ARCHIVED = "Cette classe est archivée : restaurez-la pour la modifier."

async function setup() {
  const base = await structure()
  const { school, open, d } = base
  const path = (classroom: Target, { public_id }: Target = school) =>
    `/api/teams/schools/${public_id}/classroom-settings/${classroom.public_id}` as const
  const stored = async (classroom: { id: number }) => {
    const { name, max_students } = await classroomOf(classroom)
    return [name, max_students]
  }
  return { ...base, classroom: await open("6ème 3"), final: await open("Tle D 3", "tle", { series_id: d.id }), path, stored }
}

it(
  "seule l'équipe ouvre et enregistre",
  inRollback(async () => {
    const { classroom, path, stored } = await setup()
    await expectRights(`GET ${path(classroom)}/edit`, { ...outsiders, team: 200 })
    await expectRights(`PATCH ${path(classroom)}`, { ...outsiders, team: 200 }, { body: { suffix: "A", max_students: 95 } })
    await expectRights(`PUT ${path(classroom)}`, { ...outsiders, team: 200 }, { body: { suffix: "A", max_students: 95 } })
    expect(await stored(classroom)).toEqual(["6ème 3", 80])
    expect(await audits()).toEqual([])
  }),
)

it(
  "la fenêtre : préfixe, suffixe, plafond et effectif ; un nom libre n'a pas de suffixe ; une archivée n'a pas de saisie",
  inRollback(async () => {
    const { open, final, path } = await setup()
    await enrol(final, 2)
    const member = await signInAs("team")
    const edit = async (classroom: Target) => (await member.get(`${path(classroom)}/edit`)).json
    expect(await edit(final)).toEqual({
      archived: false,
      levelSlug: "tle",
      settings: {
        name: "Tle D 3",
        prefix: "Tle D",
        suffix: "3",
        suffixMax: 9,
        freeName: false,
        maxStudents: 80,
        maxStudentsLimit: 150,
        headcount: 2,
      },
    })
    expect(await edit(await open("Bilingue"))).toMatchObject({ settings: { name: "Bilingue", suffix: "", freeName: true } })
    expect(await edit(await open("6ème 9", "6eme", { status: "archived" }))).toEqual({ archived: true, levelSlug: "6eme" })
  }),
)

it(
  "renommer et relever le plafond : enregistré et tracé, même dans un établissement désactivé",
  inRollback(async () => {
    const { school, classroom, path, stored } = await setup()
    await update("schools", school, { status: "inactive" })
    const member = await signInAs("team")
    expect(seen(await member.patch(path(classroom), { suffix: "A", max_students: "95" }))).toEqual(saved("6ème A"))
    expect(await stored(classroom)).toEqual(["6ème A", 95])
    expect(await audits()).toMatchObject([
      {
        action: "school.changed",
        subject_id: school.id,
        metadata: {
          change: "classroom_updated",
          classroom_public_id: classroom.public_id,
          name: "6ème A",
          previous_name: "6ème 3",
          max_students: 95,
          previous_max_students: 80,
        },
      },
    ])
  }),
)

it(
  "le plafond relevé d'une classe complète : l'inscription ne la marque plus « Complète »",
  inRollback(async () => {
    const { school, levels, open, path } = await setup()
    const full = await open("6ème 5", "6eme", { max_students: 2 })
    await enrol(full, 2)
    const isFull = async () => {
      const { json } = await visitor().get<LevelClassroomsReply>(
        `/api/schools/${school.public_id}/levels/${levels["6eme"].slug}/classrooms`,
      )
      return json.classrooms.find(({ publicId }) => publicId === full.public_id)?.full
    }
    expect(await isFull()).toBe(true)
    const member = await signInAs("team")
    expect(seen(await member.patch(path(full), { suffix: "5", max_students: 3 }))).toEqual(saved("6ème 5"))
    expect(await isFull()).toBe(false)
  }),
)

it(
  "les erreurs sous leur champ, rien n'est écrit",
  inRollback(async () => {
    const { open, classroom, final, path, stored } = await setup()
    await open("6ème A", "6eme", { status: "archived" })
    await enrol(classroom, 42)
    const member = await signInAs("team")
    const send = (suffix: string, max_students: number | string, target = classroom) => member.patch(path(target), { suffix, max_students })
    const range = ["Entre 1 et 150 élèves."]
    refused(await send(" ", 151), { suffix: ["Saisissez la fin du nom."], max_students: range })
    refused(await send("B", "beaucoup"), { max_students: range })
    refused(await member.patch(path(classroom), { suffix: "B", max_students: ["90"] }), { max_students: range })
    refused(await send("A", 95), { suffix: ["Ce nom est déjà pris dans l'établissement cette année (classes archivées comprises)."] })
    refused(await send("B", 40), { max_students: ["La classe compte déjà 42 élèves : le plafond ne peut pas être plus bas."] })
    refused(await send("Excellence", 80, final), { suffix: ["Le nom complet tient en 15 caractères au plus (Tle D + 9)."] })
    expect([await stored(classroom), await stored(final)]).toEqual([
      ["6ème 3", 80],
      ["Tle D 3", 80],
    ])
    expect(await audits()).toEqual([])
  }),
)

it(
  "archivée entre l'ouverture et l'envoi : message neutre, la fenêtre se referme et la page se relit",
  inRollback(async () => {
    const { classroom, path, stored } = await setup()
    await update("classrooms", classroom, { status: "archived", archived_at: daysAgo(0) })
    const member = await signInAs("team")
    expect(seen(await member.patch(path(classroom), { suffix: "A", max_students: 95 }))).toEqual(refusal(422, "info", ARCHIVED, true))
    expect(await stored(classroom)).toEqual(["6ème 3", 80])
  }),
)

it(
  "un échec sans erreur nommée garde un message dans la fenêtre",
  inRollback(async () => {
    const { classroom, path } = await setup()
    vi.spyOn(UpdateClassroom.prototype, "call").mockResolvedValue(failure("conflict"))
    const reply = await (await signInAs("team")).patch(path(classroom), { suffix: "A", max_students: 95 })
    refused(reply, { base: ["Cette opération n'a pas pu aboutir. Réessayez."] })
  }),
)

it(
  "le niveau, la série et le nom complet ne se changent pas ; enregistrer sans rien changer ne trace rien",
  inRollback(async () => {
    const { levels, classroom, final, path, stored } = await setup()
    const member = await signInAs("team")
    const forged = { suffix: "3", max_students: 90, name: "Tle C 3", level_id: levels["6eme"].id, series_id: null }
    expect(seen(await member.patch(path(classroom), { suffix: "3", max_students: 80 }))).toEqual(saved("6ème 3"))
    expect(await audits()).toEqual([])
    expect((await member.patch(path(final), forged)).status).toBe(200)
    expect(await stored(final)).toEqual(["Tle D 3", 90])
    expect(await classroomOf(final)).toMatchObject({ level_id: final.level_id, series_id: final.series_id })
  }),
)

it(
  "établissement inconnu, classe d'un autre établissement ou d'une année passée : 404, rien n'est écrit",
  inRollback(async () => {
    const { schoolWith, open, classroom, path, stored } = await setup()
    const elsewhere = await open("6ème 3", "6eme", { school_id: (await schoolWith()).id })
    const past = await open("6ème 3", "6eme", { school_year: "2020-2021" })
    const member = await signInAs("team")
    expect((await member.get(`${path(classroom, { public_id: "inconnu" })}/edit`)).status).toBe(404)
    for (const target of [elsewhere, past]) {
      expect((await member.get(`${path(target)}/edit`)).status).toBe(404)
      expect((await member.patch(path(target), { suffix: "A", max_students: 95 })).status).toBe(404)
      expect(await stored(target)).toEqual(["6ème 3", 80])
    }
  }),
)
