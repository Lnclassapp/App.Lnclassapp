import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import schoolStaffRegistrations from "#server/api/identity/school-staff-registrations.routes.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "./support.ts"

// Sans transaction de test : chaque inscription a la sienne.
withDatabase()
testApp(schoolStaffRegistrations)

const register = (index: number, given: { position: string; school_code: string }) =>
  visitor().post<{ errors?: object }>(
    "/api/school-staff-signup",
    {
      last_name: "Kouassi",
      first_name: "Aya",
      gender: "female",
      contact: `070900${String(index).padStart(4, "0")}`,
      pin: "2468",
      pin_confirmation: "2468",
      ...given,
    },
    // Une adresse chacun : la limite de débit n'est pas le sujet.
    { headers: { "X-Forwarded-For": `41.0.0.${index}` } },
  )
const active = (schoolId: number) =>
  db().selectFrom("school_staffs").select("position").where("school_id", "=", schoolId).where("archived_at", "is", null).execute()

it("ID-04 : six inscriptions en même temps sur la troisième place : un compte, cinq refus annulés", async () => {
  const school = await create("schools", { school_code: "k7m4qz" })
  for (let index = 0; index < 2; index++) {
    const user = await create("users", { role: "school_admin" })
    await create("school_staffs", { user_id: user.id, school_id: school.id, joined_via: "code", position: "deputy" })
  }
  const replies = await Promise.all([1, 2, 3, 4, 5, 6].map((index) => register(index, { position: "secretary", school_code: "K7M-4QZ" })))
  expect(replies.map(({ status }) => status).sort()).toEqual([200, 422, 422, 422, 422, 422])
  expect(await db().selectFrom("users").select("id").where("contact", "like", "070900%").execute()).toHaveLength(1)
  expect(await auditsOf("school_staff.registered")).toHaveLength(1)
  expect(await active(school.id)).toHaveLength(3)
})

it("ED-13 : deux chefs en même temps : un chef, l'autre refusé sur la fonction, annulé", async () => {
  const school = await create("schools", { school_code: "h3d7qa" })
  const replies = await Promise.all([11, 12].map((index) => register(index, { position: "head", school_code: "H3D-7QA" })))
  expect(replies.map(({ status }) => status).sort()).toEqual([200, 422])
  expect(Object.keys(replies.find(({ status }) => status === 422)?.json.errors ?? {})).toEqual(["position"])
  expect(await db().selectFrom("users").select("id").where("contact", "in", ["0709000011", "0709000012"]).execute()).toHaveLength(1)
  expect(await active(school.id)).toEqual([{ position: "head" }])
})
