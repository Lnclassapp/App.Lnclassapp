import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { ClassroomCodeModel } from "#contracts/classroom/classroom-codes.ts"
import { expectRights, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { enrolled, SIGNUP_ROUTES, signupSetup } from "./signup-support.ts"

withDatabase()
testApp(SIGNUP_ROUTES)

const check = (code: string, client = visitor()) => client.get<ClassroomCodeModel>(`/api/classroom-codes/${code}`)
const NOTHING = { failed: false, preview: null }

it(
  "CA-B1, CA-B2 : le code, tapé en majuscules, dit la classe, son niveau et son établissement, rien d'autre",
  inRollback(async () => {
    const { classroom } = await signupSetup()
    const preview = { classroomName: "3e 2", levelName: "3ème", schoolLabel: "Lycée Moderne de Cocody", full: false }
    const { status, json } = await check(classroom.join_code.toUpperCase())
    expect([status, json]).toEqual([200, { failed: false, preview }])
  }),
)

it(
  "le sigle remplace le nom ; une classe complète le dit",
  inRollback(async () => {
    const school = await create("schools", { name: "Lycée Classique", sigle: "LCA" })
    const classroom = await create("classrooms", { school_id: school.id, max_students: 1 })
    await enrolled(classroom.id)
    expect((await check(classroom.join_code)).json.preview).toMatchObject({ schoolLabel: "LCA", full: true })
  }),
)

it(
  "CA-B3 : inconnu, mal formé, classe archivée ou établissement fermé : la même réponse",
  inRollback(async () => {
    const { open } = await signupSetup()
    const archived = await open("3e 3", { status: "archived" })
    const closed = await create("classrooms", { school_id: (await create("schools", { status: "inactive" })).id })
    for (const code of ["zzzzzz", "x", archived.join_code, closed.join_code]) expect((await check(code)).json, code).toEqual(NOTHING)
  }),
)

it(
  "CA-B4 : la onzième vérification d'une minute reçoit 429, même avec un code juste, et ne révèle rien",
  inRollback(async () => {
    const { classroom } = await signupSetup()
    for (let index = 0; index < 10; index++) expect((await check("abcdef")).status).toBe(200)
    const { status, json } = await check(classroom.join_code)
    expect([status, json]).toEqual([429, { failed: true, preview: null }])
  }),
)

it(
  "ouvert à tous",
  inRollback(() =>
    expectRights("GET /api/classroom-codes/abcdef", { visitor: 200, student: 200, teacher: 200, school_admin: 200, team: 200 }),
  ),
)
