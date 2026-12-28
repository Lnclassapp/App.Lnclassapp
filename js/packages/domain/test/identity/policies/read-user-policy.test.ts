import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { User } from "../../../src/identity/entities/user.ts"
import { ReadUserPolicy } from "../../../src/identity/policies/read-user-policy.ts"

const actor = (role: string) => new Actor({ userId: 1, role })
const target = (id: number, role: string) => new User({ id, role })
const call = (by: Actor | null, facts: { target?: User; teachesTarget?: boolean } = {}) =>
  new ReadUserPolicy().call({ actor: by, ...facts })

test("l'équipe lit tout compte, contact compris, même sans cible", () => {
  expect(call(actor("team"))).toMatchObject({ value: { showContact: true } })
  expect(call(actor("team"), { target: target(2, "teacher") })).toMatchObject({ value: { showContact: true } })
})

test("chacun se lit lui-même", () => {
  expect(call(actor("student"), { target: target(1, "student") })).toMatchObject({ value: { showContact: true } })
})

test("l'enseignant lit ses élèves, sans leur contact", () => {
  expect(call(actor("teacher"), { target: target(2, "student"), teachesTarget: true })).toMatchObject({ value: { showContact: false } })
})

test("refuse un élève d'ailleurs, un autre enseignant, une recherche hors équipe et l'anonyme", () => {
  expect(call(actor("teacher"), { target: target(2, "student") })).toMatchObject({ code: "forbidden" })
  expect(call(actor("teacher"), { target: target(2, "teacher"), teachesTarget: true })).toMatchObject({ code: "forbidden" })
  expect(call(actor("teacher"))).toMatchObject({ code: "forbidden" })
  expect(call(actor("student"), { target: target(2, "student") })).toMatchObject({ code: "forbidden" })
  expect(call(null)).toMatchObject({ code: "forbidden" })
})
